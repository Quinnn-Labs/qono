package generate

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// fakeModel records the request it gets and replies with a fixed text.
type fakeModel struct {
	reply  string
	err    error
	canSee bool
	got    Request
}

func (f *fakeModel) Name() string { return "fake" }
func (f *fakeModel) CanSee() bool { return f.canSee }
func (f *fakeModel) Complete(_ context.Context, r Request) (string, error) {
	f.got = r
	return f.reply, f.err
}

func TestAIDeckReadsJSONWrappedInThinkingAndFences(t *testing.T) {
	m := &fakeModel{reply: "<think>hmm, cells</think>\nSure! ```json\n" +
		`{"title":"Cells","subject":"Biology","summary":"s","cards":[{"front":"What is a cell?","back":"The unit of life"}],"questions":[]}` +
		"\n```"}
	d, err := NewAI(m).Deck(context.Background(), Notes{Text: "Cells are the unit of life.", Subject: "Bio"})
	if err != nil {
		t.Fatal(err)
	}
	if d.Title != "Cells" || len(d.Cards) != 1 {
		t.Errorf("deck = %+v", d)
	}
	if m.got.Schema == nil || !strings.Contains(m.got.Text, "<notes>") || !strings.Contains(m.got.Text, "Bio") {
		t.Errorf("request = %+v", m.got)
	}
}

func TestAIRefusesImagesWhenTheModelCannotSee(t *testing.T) {
	ai := NewAI(&fakeModel{})
	if _, err := ai.Deck(context.Background(), Notes{Image: &Image{Bytes: []byte{1}, MediaType: "image/png"}}); !errors.Is(err, ErrUnavailable) {
		t.Errorf("deck from photo: %v", err)
	}
	if _, err := ai.ReadHandwriting(context.Background(), []Image{{Bytes: []byte{1}}}); !errors.Is(err, ErrUnavailable) {
		t.Errorf("handwriting: %v", err)
	}
}

func TestAIAskMapsCitationsToSourceIDs(t *testing.T) {
	m := &fakeModel{reply: "Mitochondria release energy [2]. Cells divide [1][2]. Not real [9]."}
	sources := []Source{{ID: "a", Title: "Cells", Text: "..."}, {ID: "b", Title: "Energy", Text: "..."}}
	ans, err := NewAI(m).Ask(context.Background(), "what releases energy?", sources)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(ans.Sources, ",") != "b,a" {
		t.Errorf("sources = %v, want b,a", ans.Sources)
	}
	if !strings.Contains(m.got.Text, `<source n="2" title="Energy">`) {
		t.Errorf("sources not numbered in the request: %s", m.got.Text)
	}
}

func TestRankFindsTheRelevantNote(t *testing.T) {
	sources := []Source{
		{ID: "hist", Title: "French Revolution", Text: "The revolution began in 1789 with the storming of the Bastille."},
		{ID: "bio", Title: "Cells", Text: "Mitochondria release energy from glucose. Cells divide by mitosis."},
		{ID: "chem", Title: "Acids", Text: "Acids have a pH below seven."},
	}
	got := Rank("How do cells get energy from glucose?", sources, 2)
	if len(got) == 0 || got[0].ID != "bio" {
		t.Errorf("Rank = %+v, want bio first", got)
	}
	if none := Rank("quantum chromodynamics", sources, 2); len(none) != 2 {
		t.Errorf("with no match, want the first 2 sources, got %d", len(none))
	}
	if none := Matching("quantum chromodynamics", sources, 2); len(none) != 0 {
		t.Errorf("Matching with no match = %+v, want none", none)
	}
	if got := Matching("pH of acids", sources, 3); len(got) != 1 || got[0].ID != "chem" {
		t.Errorf("Matching = %+v, want chem only", got)
	}
	p := Passages("when did the revolution begin", sources, 1)
	if len(p) != 1 || p[0].Source != 0 || !strings.Contains(p[0].Text, "1789") {
		t.Errorf("Passages = %+v", p)
	}
}

func TestOfflineAskQuotesPassages(t *testing.T) {
	ans, err := Offline{}.Ask(context.Background(), "what is a pH below seven", []Source{{ID: "chem", Text: "Acids have a pH below seven."}})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(ans.Text, "Acids have a pH below seven.") || len(ans.Sources) != 1 {
		t.Errorf("answer = %+v", ans)
	}
}

func TestOpenAICompatibleSendsImagesToTheVisionModelAndFallsBackToJSONMode(t *testing.T) {
	var calls []chatRequest
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer k" {
			t.Errorf("request %s auth %q", r.URL.Path, r.Header.Get("Authorization"))
		}
		var req chatRequest
		_ = json.NewDecoder(r.Body).Decode(&req)
		calls = append(calls, req)
		if req.ResponseFormat["type"] == "json_schema" {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = io.WriteString(w, `{"error":"response_format json_schema is not supported"}`)
			return
		}
		_, _ = io.WriteString(w, `{"choices":[{"message":{"content":"{\"ok\":true}"},"finish_reason":"stop"}]}`)
	}))
	defer srv.Close()

	m := NewOpenAICompatible(OpenAIConfig{BaseURL: srv.URL + "/v1/", APIKey: "k", Model: "qwen3:8b", VisionModel: "qwen2.5vl:7b"})
	out, err := m.Complete(context.Background(), Request{
		System: "sys", Text: "read this", Schema: map[string]any{"type": "object"},
		Images: []Image{{Bytes: []byte("png"), MediaType: "image/png"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if out != `{"ok":true}` || len(calls) != 2 {
		t.Fatalf("out = %q after %d calls", out, len(calls))
	}
	if calls[0].Model != "qwen2.5vl:7b" || calls[1].ResponseFormat["type"] != "json_object" {
		t.Errorf("calls = %+v", calls)
	}
	parts, _ := json.Marshal(calls[0].Messages[1].Content)
	if !strings.Contains(string(parts), "data:image/png;base64,cG5n") {
		t.Errorf("image not sent as a data URL: %s", parts)
	}
}

func TestOpenAICompatibleReportsLengthAndRefusal(t *testing.T) {
	reply := ""
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = io.WriteString(w, reply) }))
	defer srv.Close()
	m := NewOpenAICompatible(OpenAIConfig{BaseURL: srv.URL, Model: "m"})

	reply = `{"choices":[{"message":{"content":"half"},"finish_reason":"length"}]}`
	if _, err := m.Complete(context.Background(), Request{Text: "x"}); err == nil || !strings.Contains(err.Error(), "cut off") {
		t.Errorf("length: %v", err)
	}
	reply = `{"choices":[{"message":{"content":"","refusal":"no"},"finish_reason":"stop"}]}`
	if _, err := m.Complete(context.Background(), Request{Text: "x"}); !errors.Is(err, ErrDeclined) {
		t.Errorf("refusal: %v", err)
	}
	if _, err := m.Complete(context.Background(), Request{Text: "x", Images: []Image{{}}}); !errors.Is(err, ErrUnavailable) {
		t.Errorf("image without a vision model: %v", err)
	}
}

func TestWhisperUploadsTheAudio(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, params, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		form, err := multipart.NewReader(r.Body, params["boundary"]).ReadForm(1 << 20)
		if err != nil {
			t.Fatal(err)
		}
		if r.URL.Path != "/v1/audio/transcriptions" || form.Value["model"][0] != "whisper-large-v3" || form.File["file"][0].Filename != "lecture.m4a" {
			t.Errorf("bad upload: %s %v", r.URL.Path, form.Value)
		}
		_, _ = io.WriteString(w, "  Today we cover mitosis.\n")
	}))
	defer srv.Close()
	text, err := NewWhisper(srv.URL+"/v1", "", "whisper-large-v3").Transcribe(context.Background(), []byte("audio"), "lecture.m4a")
	if err != nil || text != "Today we cover mitosis." {
		t.Errorf("Transcribe = %q, %v", text, err)
	}
}
