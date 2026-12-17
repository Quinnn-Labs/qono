// Package study is Qono's backend: the AI behind a learner's notes. It
// reads handwriting and lectures into text, writes study guides, answers
// questions from the notes, makes flashcard decks and quizzes, and schedules
// reviews.
//
// Learners sign in on the phone with Interlude; the app sends their access
// token here. Everything this service reads or writes for a learner goes
// through Interlude as that learner, so each table's access rules, not this
// code, are what keep one learner out of another's decks.
//
// Layout: service.go (setup), auth.go (who is calling), limits.go (daily AI
// limits), notes.go, decks.go and cards.go (endpoints), types.go (requests
// and responses). Subpackages hold the parts with no Encore in them: store
// (Interlude), generate (AI) and srs (the review schedule).
package study

import (
	"context"
	"strings"

	"encore.dev/rlog"
	interlude "github.com/quinnn-labs/interlude-go"

	"encore.app/study/document"
	"encore.app/study/generate"
	"encore.app/study/store"
)

// secrets are set per environment with `encore secret set`, or for local
// development in .secrets.local.cue. See README.md. Every AI setting is
// optional: with none, Qono runs offline.
var secrets struct {
	// InterludeProjectID and InterludePublishableKey are not secret, but they
	// differ per deployment, like the rest.
	InterludeProjectID      string
	InterludePublishableKey string
	// InterludeAPIKey is a DEVELOPER key (il_sk_...).
	InterludeAPIKey string
	// InterludeWebhookSecret checks that page changes posted to
	// /hooks/interlude came from Interlude. cmd/setup prints it when it
	// creates the webhook. Empty turns the webhook, and reading handwriting
	// without the app, off.
	InterludeWebhookSecret string

	// AIBaseURL is an OpenAI-compatible server: a provider such as
	// https://api.groq.com/openai/v1, or a local one such as Ollama's
	// http://localhost:11434/v1. With AIModel set, it is used before Claude.
	AIBaseURL string
	// AIAPIKey is the server's key, if it needs one.
	AIAPIKey string
	// AIModel writes text, such as qwen3:8b or llama-3.3-70b-versatile.
	AIModel string
	// AIVisionModel reads photos and handwriting, such as qwen2.5vl:7b.
	// Empty turns photos and handwriting off.
	AIVisionModel string
	// TranscribeModel is a Whisper model on the transcription server, such
	// as whisper-large-v3. Empty turns lecture transcription off.
	TranscribeModel string
	// TranscribeBaseURL and TranscribeAPIKey default to AIBaseURL and AIAPIKey.
	TranscribeBaseURL string
	TranscribeAPIKey  string

	// AnthropicAPIKey uses Claude when no OpenAI-compatible model is set.
	AnthropicAPIKey string
}

// The settings above are the server's own AI, the operator's. Learners can
// bring their own key instead (see auth.go), which takes precedence for
// their requests.

// Service holds the study service's dependencies.
//
//encore:service
type Service struct {
	interlude *interlude.Client
	store     *store.Store
	gen       generate.Generator
	// transcriber is nil when lecture transcription is off.
	transcriber generate.Transcriber
}

func initService() (*Service, error) {
	opts := []interlude.Option{
		interlude.WithProjectID(secrets.InterludeProjectID),
		interlude.WithPublishableKey(secrets.InterludePublishableKey),
		interlude.WithAPIKey(secrets.InterludeAPIKey),
	}
	client := interlude.NewClient(opts...)
	gen, transcriber := chooseAI()
	// Covers need PDFium, which takes seconds to start: start it now, not
	// during the first import.
	go func() {
		if err := document.WarmUp(); err != nil {
			rlog.Error("starting PDFium for document covers", "err", err)
		}
	}()
	return &Service{interlude: client, store: store.New(client), gen: gen, transcriber: transcriber}, nil
}

// chooseAI picks the generator from the secrets: an open model if one is
// configured, else Claude if its key is set, else offline.
func chooseAI() (generate.Generator, generate.Transcriber) {
	base, key := strings.TrimSpace(secrets.AIBaseURL), strings.TrimSpace(secrets.AIAPIKey)
	var gen generate.Generator = generate.Offline{}
	switch {
	case base != "" && strings.TrimSpace(secrets.AIModel) != "":
		gen = generate.NewAI(generate.NewOpenAICompatible(generate.OpenAIConfig{
			BaseURL:     base,
			APIKey:      key,
			Model:       strings.TrimSpace(secrets.AIModel),
			VisionModel: strings.TrimSpace(secrets.AIVisionModel),
		}))
	case strings.TrimSpace(secrets.AnthropicAPIKey) != "":
		gen = generate.NewAI(generate.NewClaude(strings.TrimSpace(secrets.AnthropicAPIKey)))
	}

	var transcriber generate.Transcriber
	if model := strings.TrimSpace(secrets.TranscribeModel); model != "" {
		tBase, tKey := strings.TrimSpace(secrets.TranscribeBaseURL), strings.TrimSpace(secrets.TranscribeAPIKey)
		if tBase == "" {
			tBase, tKey = base, key
		}
		if tBase != "" {
			transcriber = generate.NewWhisper(tBase, tKey, model)
		}
	}
	return gen, transcriber
}

// Shutdown is called by Encore when the app stops.
func (s *Service) Shutdown(force context.Context) {}
