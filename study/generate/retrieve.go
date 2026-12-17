package generate

import (
	"math"
	"regexp"
	"sort"
	"strings"
	"unicode"
)

// Retrieval picks which notes a question is about, by keyword: each note is
// scored with BM25 on the question's words. There are no embeddings, so the
// whole thing runs anywhere with no model and no vector store; the model then
// reads the chosen notes in full.

// stopwords are words too common to say what a question is about.
var stopwords = map[string]bool{}

func init() {
	for _, w := range strings.Fields(`a an and are as at be but by can did do does for from has have how i if in is it its of on or so that the their them then there these they this to was what when where which who why will with you your about into than also not no explain describe tell me my notes note`) {
		stopwords[w] = true
	}
}

func words(s string) []string {
	var out []string
	for _, w := range strings.FieldsFunc(strings.ToLower(s), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	}) {
		if len([]rune(w)) > 1 && !stopwords[w] {
			out = append(out, stem(w))
		}
	}
	return out
}

// stem folds a few English endings so "cells" finds "cell".
func stem(w string) string {
	for _, suf := range []string{"ies", "es", "s", "ing", "ed"} {
		if len(w) > len(suf)+3 && strings.HasSuffix(w, suf) {
			if suf == "ies" {
				return w[:len(w)-3] + "y"
			}
			return w[:len(w)-len(suf)]
		}
	}
	return w
}

// Rank returns up to k sources most relevant to the question, best first.
// Sources that share no word with the question are left out, unless none
// do, in which case the first k are returned so the model still sees
// something to say "not in your notes" about.
func Rank(question string, sources []Source, k int) []Source {
	out := Matching(question, sources, k)
	if len(out) == 0 {
		return sources[:min(k, len(sources))]
	}
	return out
}

// Matching returns up to k sources that share a word with the query, best
// first, and none when none do: for reference material, which is only worth
// sending when it is on topic.
func Matching(query string, sources []Source, k int) []Source {
	scores := bm25(words(query), sources)
	idx := make([]int, len(sources))
	for i := range idx {
		idx[i] = i
	}
	sort.SliceStable(idx, func(a, b int) bool { return scores[idx[a]] > scores[idx[b]] })
	var out []Source
	for _, i := range idx {
		if len(out) == k || scores[i] <= 0 {
			break
		}
		out = append(out, sources[i])
	}
	return out
}

func bm25(query []string, sources []Source) []float64 {
	const k1, b = 1.2, 0.75
	docs := make([]map[string]int, len(sources))
	lengths := make([]float64, len(sources))
	df := map[string]int{}
	var total float64
	for i, s := range sources {
		docs[i] = map[string]int{}
		for _, w := range words(s.Title + " " + s.Title + " " + s.Text) {
			docs[i][w]++
			lengths[i]++
		}
		for w := range docs[i] {
			df[w]++
		}
		total += lengths[i]
	}
	avg := math.Max(total/math.Max(float64(len(sources)), 1), 1)
	scores := make([]float64, len(sources))
	for _, q := range query {
		if df[q] == 0 {
			continue
		}
		idf := math.Log(1 + (float64(len(sources))-float64(df[q])+0.5)/(float64(df[q])+0.5))
		for i, d := range docs {
			tf := float64(d[q])
			if tf > 0 {
				scores[i] += idf * tf * (k1 + 1) / (tf + k1*(1-b+b*lengths[i]/avg))
			}
		}
	}
	return scores
}

// Passage is a sentence from a source that matches a question.
type Passage struct {
	Source int // index into the sources
	Text   string
}

var sentenceEnd = regexp.MustCompile(`[^.!?\n]+[.!?]?`)

// Passages returns up to k sentences that best match the question.
func Passages(question string, sources []Source, k int) []Passage {
	q := map[string]bool{}
	for _, w := range words(question) {
		q[w] = true
	}
	type scored struct {
		Passage
		score int
	}
	var all []scored
	for i, s := range sources {
		for _, sent := range sentenceEnd.FindAllString(s.Text, -1) {
			sent = strings.TrimSpace(sent)
			n := 0
			for _, w := range words(sent) {
				if q[w] {
					n++
				}
			}
			if n > 0 && len(sent) > 12 {
				all = append(all, scored{Passage{i, sent}, n})
			}
		}
	}
	sort.SliceStable(all, func(a, b int) bool { return all[a].score > all[b].score })
	out := make([]Passage, 0, k)
	for _, s := range all[:min(k, len(all))] {
		out = append(out, s.Passage)
	}
	return out
}
