package store

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	interlude "github.com/quinnn-labs/interlude-go"
)

// fakeInterlude holds rows and files in memory, and answers the calls Erase
// makes the way Interlude does, including its bulk delete limits.
type fakeInterlude struct {
	mu     sync.Mutex
	tables map[string][]map[string]any
	files  map[string]string // file ID to uploader
	// onDelete runs before each bulk delete, for changes that race with it.
	onDelete func(table string)
	fail     string // a table whose bulk deletes fail
}

func (f *fakeInterlude) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	reply := func(status int, data any, more bool) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		json.NewEncoder(w).Encode(map[string]any{"data": data, "meta": map[string]any{"has_more": more}})
	}
	refuse := func(status int, code string) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		json.NewEncoder(w).Encode(map[string]any{"error": map[string]any{"code": code, "message": code}})
	}
	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")

	if i := slices.Index(parts, "objects"); i >= 0 {
		if len(parts) == i+1 {
			objects := []map[string]any{}
			for id, by := range f.files {
				objects = append(objects, map[string]any{"id": id, "end_user_id": by})
			}
			reply(200, map[string]any{"objects": objects}, false)
			return
		}
		id := parts[i+1]
		by, ok := f.files[id]
		switch {
		case !ok:
			refuse(404, "storage_object_not_found")
		case r.Method == http.MethodDelete:
			delete(f.files, id)
			reply(200, nil, false)
		default:
			reply(200, map[string]any{"object": map[string]any{"id": id, "end_user_id": by}}, false)
		}
		return
	}

	table := ""
	for _, p := range parts {
		if slices.ContainsFunc(Schema, func(s TableSpec) bool { return s.Name == p }) {
			table = p
		}
	}
	if table == "" {
		refuse(404, "table_not_found")
		return
	}
	q := r.URL.Query()
	if r.Method == http.MethodDelete && f.onDelete != nil {
		f.onDelete(table)
	}
	var match, rest []map[string]any
	for _, row := range f.tables[table] {
		if matches(row, q["filter"]) {
			match = append(match, row)
		} else {
			rest = append(rest, row)
		}
	}
	switch {
	case r.Method == http.MethodDelete:
		expected, _ := strconv.Atoi(q.Get("expected"))
		switch {
		case table == f.fail:
			refuse(500, "internal")
		case len(q["filter"]) == 0 || len(match) > 10000:
			refuse(400, "invalid_request")
		case expected != len(match):
			refuse(409, "row_count_mismatch")
		default:
			f.tables[table] = rest
			reply(200, map[string]any{"affected": len(match)}, false)
		}
	case parts[len(parts)-1] == "summary":
		reply(200, map[string]any{"groups": []any{map[string]any{"key": nil, "value": len(match)}}}, false)
	default:
		if q.Get("order_by") == "created_at" {
			slices.SortStableFunc(match, func(a, b map[string]any) int {
				return strings.Compare(a["created_at"].(string), b["created_at"].(string))
			})
		}
		offset, _ := strconv.Atoi(q.Get("offset"))
		limit, _ := strconv.Atoi(q.Get("limit"))
		start := min(offset, len(match))
		end := min(start+limit, len(match))
		reply(200, append([]map[string]any{}, match[start:end]...), end < len(match))
	}
}

func matches(row map[string]any, filters []string) bool {
	for _, f := range filters {
		p := strings.SplitN(f, ".", 3)
		have := fmt.Sprint(row[p[0]])
		ok := map[string]bool{"eq": have == p[2], "lt": have < p[2], "lte": have <= p[2]}[p[1]]
		if !ok {
			return false
		}
	}
	return true
}

func (f *fakeInterlude) add(table, owner, at string, more ...string) {
	row := map[string]any{"owner_id": owner, "created_at": at}
	for i := 0; i+1 < len(more); i += 2 {
		row[more[i]] = more[i+1]
	}
	f.tables[table] = append(f.tables[table], row)
}

func (f *fakeInterlude) owned(table, owner string) (n int) {
	for _, row := range f.tables[table] {
		if row["owner_id"] == owner {
			n++
		}
	}
	return n
}

const (
	yesterday = "2026-12-28T10:00:00Z"
	morning   = "2026-12-29T08:00:00Z"
)

var today = time.Date(2026, 12, 29, 0, 0, 0, 0, time.UTC)

// newFake has two learners, ada and eve, each with a row in every table.
func newFake(t *testing.T) (*fakeInterlude, *Store) {
	f := &fakeInterlude{tables: map[string][]map[string]any{}, files: map[string]string{}}
	for _, who := range []string{"ada", "eve"} {
		for _, spec := range Schema {
			f.add(spec.Name, who, yesterday)
		}
		f.add(GenerationsTable, who, morning)
		f.files[who+"-photo"] = who
		f.files[who+"-orphan"] = who // no row names it
		f.files[who+"-cover"] = ""   // the server uploaded it
		f.add(SourcesTable, who, yesterday, "cover_file_id", who+"-cover")
	}
	srv := httptest.NewServer(f)
	t.Cleanup(srv.Close)
	return f, New(interlude.NewClient(interlude.WithBaseURL(srv.URL), interlude.WithProjectID("p"),
		interlude.WithPublishableKey("pk"), interlude.WithAPIKey("sk")))
}

func checkErased(t *testing.T, f *fakeInterlude) {
	t.Helper()
	for _, spec := range Schema {
		want := 0
		if spec.Name == GenerationsTable {
			want = 1 // today's
		}
		if n := f.owned(spec.Name, "ada"); n != want {
			t.Errorf("%s: ada has %d rows left, want %d", spec.Name, n, want)
		}
		if n := f.owned(spec.Name, "eve"); n == 0 {
			t.Errorf("%s: eve's rows were deleted", spec.Name)
		}
	}
	for id := range f.files {
		if strings.HasPrefix(id, "ada") {
			t.Errorf("file %s is left", id)
		}
	}
	for _, id := range []string{"eve-photo", "eve-orphan", "eve-cover"} {
		if _, ok := f.files[id]; !ok {
			t.Errorf("eve's file %s was deleted", id)
		}
	}
}

func TestEraseDeletesOnlyTheLearner(t *testing.T) {
	f, s := newFake(t)
	// Ada points a source at a file of Eve's, and one at a file already gone.
	f.add(SourcesTable, "ada", yesterday, "cover_file_id", "eve-photo")
	f.add(SourcesTable, "ada", yesterday, "cover_file_id", "gone")
	for range 2 { // and again, which finds nothing to do
		if err := s.As("ada", "token").Erase(context.Background(), today); err != nil {
			t.Fatal(err)
		}
		checkErased(t, f)
	}
}

func TestEraseNeedsALearner(t *testing.T) {
	f, s := newFake(t)
	f.add(NotesTable, "", yesterday)
	if err := s.As("", "token").Erase(context.Background(), today); err == nil {
		t.Fatal("erased with no learner")
	}
	if len(f.files) != 6 || f.owned(NotesTable, "") != 1 {
		t.Error("something was deleted")
	}
}

func TestEraseTakesManyRowsInBatches(t *testing.T) {
	f, s := newFake(t)
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	for i := range 23000 { // written 100 at a time, sharing a created_at
		f.add(ReviewsTable, "ada", start.Add(time.Duration(i/100)*time.Minute).Format(time.RFC3339))
	}
	if err := s.As("ada", "token").Erase(context.Background(), today); err != nil {
		t.Fatal(err)
	}
	checkErased(t, f)
}

func TestEraseCountsAgainWhenARowArrives(t *testing.T) {
	f, s := newFake(t)
	added := false
	f.onDelete = func(table string) {
		if table == DevicesTable && !added {
			added = true
			f.add(DevicesTable, "ada", morning)
		}
	}
	if err := s.As("ada", "token").Erase(context.Background(), today); err != nil {
		t.Fatal(err)
	}
	checkErased(t, f)
}

func TestEraseFinishesAfterAFailure(t *testing.T) {
	f, s := newFake(t)
	f.fail = NotesTable
	if err := s.As("ada", "token").Erase(context.Background(), today); err == nil {
		t.Fatal("no error from a failed delete")
	}
	f.fail = ""
	if err := s.As("ada", "token").Erase(context.Background(), today); err != nil {
		t.Fatal(err)
	}
	checkErased(t, f)
}
