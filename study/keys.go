package study

import (
	"context"
	"errors"
	"slices"
	"strings"

	"encore.app/study/generate"
)

// CheckKey checks a key a learner wants to bring, and lists the models it
// can use. The app calls it when a key is added, and stores the key on the
// device only if this succeeds. The key is not stored here.
//
//encore:api auth method=POST path=/ai/keys/check
func (s *Service) CheckKey(ctx context.Context, p *CheckKeyParams) (*KeyModels, error) {
	if !slices.Contains(generate.Providers, p.Provider) {
		return nil, invalid("pick OpenAI, Groq, Gemini or Claude")
	}
	models, err := generate.ListModels(ctx, p.Provider, strings.TrimSpace(p.Key))
	switch {
	case errors.Is(err, generate.ErrBadKey):
		return nil, invalid("that key didn't work. Check you copied all of it, and that it's for " + providerName(p.Provider))
	case err != nil:
		return nil, internal("checking the key", err)
	}
	if len(models.Text) == 0 && len(models.Speech) == 0 {
		return nil, invalid("this key can't use any models Qono needs")
	}
	return &KeyModels{Text: models.Text, Speech: models.Speech}, nil
}

func providerName(p string) string {
	switch p {
	case generate.ProviderOpenAI:
		return "OpenAI"
	case generate.ProviderGroq:
		return "Groq"
	case generate.ProviderGemini:
		return "Gemini"
	case generate.ProviderClaude:
		return "Claude"
	}
	return p
}
