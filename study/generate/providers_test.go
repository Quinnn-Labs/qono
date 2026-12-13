package generate

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSortModelsSplitsTextFromSpeechAndSuggestsOne(t *testing.T) {
	m := sortModels(ProviderGroq, []string{
		"whisper-large-v3", "llama-guard-4-12b", "llama-3.1-8b-instant", "whisper-large-v3-turbo",
		"llama-4-scout-17b-16e-instruct", "gemma2-9b-it", "playai-tts",
	})
	if len(m.Text) != 3 || m.Text[0] != "llama-4-scout-17b-16e-instruct" {
		t.Errorf("text = %v", m.Text)
	}
	if len(m.Speech) != 2 || m.Speech[0] != "whisper-large-v3-turbo" {
		t.Errorf("speech = %v", m.Speech)
	}

	g := sortModels(ProviderGemini, []string{"gemini-pro-x", "gemini-flash-x", "text-embedding-004", "imagen-3"})
	if len(g.Text) != 2 || g.Text[0] != "gemini-flash-x" {
		t.Errorf("gemini text = %v", g.Text)
	}
	if len(g.Speech) != 2 {
		t.Errorf("gemini chat models should transcribe too: %v", g.Speech)
	}

	c := sortModels(ProviderClaude, []string{"claude-haiku-x", "claude-sonnet-x", "claude-opus-x"})
	if c.Text[0] != "claude-opus-x" || len(c.Speech) != 0 {
		t.Errorf("claude = %+v", c)
	}
}

func TestListModelsChecksTheKey(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer good" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_, _ = io.WriteString(w, `{"data":[{"id":"models/gemini-flash-x"},{"id":"models/text-embedding-004"}]}`)
	}))
	defer srv.Close()
	old := providerBase[ProviderGemini]
	providerBase[ProviderGemini] = srv.URL
	defer func() { providerBase[ProviderGemini] = old }()

	m, err := ListModels(context.Background(), ProviderGemini, "good")
	if err != nil || len(m.Text) != 1 || m.Text[0] != "gemini-flash-x" {
		t.Fatalf("ListModels = %+v, %v", m, err)
	}
	if _, err := ListModels(context.Background(), ProviderGemini, "bad"); !errors.Is(err, ErrBadKey) {
		t.Errorf("bad key: %v", err)
	}
	if _, err := ListModels(context.Background(), "mistral", "k"); !errors.Is(err, ErrUnknownProvider) {
		t.Errorf("unknown provider: %v", err)
	}
}

func TestNewModelAndTranscriber(t *testing.T) {
	if _, err := NewModel(Key{Provider: "mistral", Key: "k", Model: "m"}); !errors.Is(err, ErrUnknownProvider) {
		t.Errorf("unknown provider: %v", err)
	}
	m, err := NewModel(Key{Provider: ProviderOpenAI, Key: "k", Model: "gpt-x"})
	if err != nil || !m.(*OpenAICompatible).completionTokens || !m.CanSee() {
		t.Errorf("openai model = %+v, %v", m, err)
	}
	if c, _ := NewModel(Key{Provider: ProviderClaude, Key: "k", Model: "claude-haiku-4-5"}); c.Name() != "claude-haiku-4-5" || c.(*Claude).modern() {
		t.Errorf("claude haiku should get plain requests")
	}
	if _, err := NewTranscriber(Key{Provider: ProviderClaude, Key: "k", Model: "x"}); err == nil {
		t.Error("Claude cannot transcribe")
	}
}

func TestStatusErrors(t *testing.T) {
	if !errors.Is(statusError(401, nil, "x"), ErrBadKey) || !errors.Is(statusError(429, nil, "x"), ErrRateLimited) || statusError(200, nil, "x") != nil {
		t.Error("status mapping")
	}
}
