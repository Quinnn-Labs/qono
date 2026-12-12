// Package study is Qono's backend: it turns a learner's notes into a deck
// with AI, schedules their reviews, and explains cards they get stuck on.
//
// Learners sign in on the phone with Interlude; the app sends their access
// token here. Everything this service reads or writes for a learner goes
// through Interlude as that learner, so each table's access rules, not this
// code, are what keep one learner out of another's decks.
//
// Layout: service.go (setup), auth.go (who is calling), decks.go and
// cards.go (endpoints), types.go (requests and responses). Subpackages hold
// the parts with no Encore in them: store (Interlude), generate (AI) and
// srs (the review schedule).
package study

import (
	"context"
	"strings"

	interlude "github.com/quinnn-labs/interlude-go"

	"encore.app/study/generate"
	"encore.app/study/store"
)

// secrets are set per environment with `encore secret set`, or for local
// development in .secrets.local.cue. See README.md.
var secrets struct {
	// InterludeProjectID and InterludePublishableKey are not secret, but they
	// differ per deployment, like the rest.
	InterludeProjectID      string
	InterludePublishableKey string
	// InterludeAPIKey is a DEVELOPER key (il_sk_...).
	InterludeAPIKey string
	// InterludeBaseURL is empty for Interlude itself, or a local Interlude
	// such as http://localhost:8080.
	InterludeBaseURL string
	// AnthropicAPIKey is optional. Without it, decks are made by the offline
	// generator, page photos are refused, and cards cannot be explained.
	AnthropicAPIKey string
}

// Service holds the study service's dependencies.
//
//encore:service
type Service struct {
	interlude *interlude.Client
	store     *store.Store
	gen       generate.Generator
}

func initService() (*Service, error) {
	opts := []interlude.Option{
		interlude.WithProjectID(secrets.InterludeProjectID),
		interlude.WithPublishableKey(secrets.InterludePublishableKey),
		interlude.WithAPIKey(secrets.InterludeAPIKey),
	}
	if base := strings.TrimSpace(secrets.InterludeBaseURL); base != "" {
		opts = append(opts, interlude.WithBaseURL(base))
	}
	client := interlude.NewClient(opts...)

	var gen generate.Generator = generate.Offline{}
	if key := strings.TrimSpace(secrets.AnthropicAPIKey); key != "" {
		gen = generate.NewClaude(key)
	}
	return &Service{interlude: client, store: store.New(client), gen: gen}, nil
}

// Shutdown is called by Encore when the app stops.
func (s *Service) Shutdown(force context.Context) {}
