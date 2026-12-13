package generate

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"sort"
	"strings"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

// Learners bring their own key (BYOK) for one of these providers. The key
// lives on their device and comes with each request; it is used for that
// request and never stored.

// Provider names.
const (
	ProviderOpenAI = "openai"
	ProviderGroq   = "groq"
	ProviderGemini = "gemini"
	ProviderClaude = "claude"
)

// providerBase is each OpenAI-compatible provider's API base. Claude uses
// its own SDK instead.
var providerBase = map[string]string{
	ProviderOpenAI: "https://api.openai.com/v1",
	ProviderGroq:   "https://api.groq.com/openai/v1",
	ProviderGemini: "https://generativelanguage.googleapis.com/v1beta/openai",
}

// Providers lists the providers a learner can bring a key for.
var Providers = []string{ProviderOpenAI, ProviderGroq, ProviderGemini, ProviderClaude}

// ErrUnknownProvider means the provider is not one of Providers.
var ErrUnknownProvider = errors.New("unknown AI provider")

// Key is a learner's key for a provider, and the model they chose.
type Key struct {
	Provider string `json:"provider"`
	Key      string `json:"key"`
	Model    string `json:"model"`
}

// NewModel returns the language model a key names.
func NewModel(k Key) (Model, error) {
	if k.Key == "" || k.Model == "" {
		return nil, errors.New("a key and a model are both needed")
	}
	if k.Provider == ProviderClaude {
		return NewClaudeModel(k.Key, k.Model), nil
	}
	base, ok := providerBase[k.Provider]
	if !ok {
		return nil, ErrUnknownProvider
	}
	// These providers' current models all read images, so the chosen model
	// doubles as the vision model; a model that cannot gets an error back
	// from the provider, which the app shows.
	m := NewOpenAICompatible(OpenAIConfig{BaseURL: base, APIKey: k.Key, Model: k.Model, VisionModel: k.Model})
	// OpenAI's newer models take max_completion_tokens instead of max_tokens.
	m.completionTokens = k.Provider == ProviderOpenAI
	return m, nil
}

// NewTranscriber returns the speech-to-text a key names. Claude cannot
// transcribe audio.
func NewTranscriber(k Key) (Transcriber, error) {
	switch k.Provider {
	case ProviderOpenAI, ProviderGroq:
		return NewWhisper(providerBase[k.Provider], k.Key, k.Model), nil
	case ProviderGemini:
		// Gemini has no transcription endpoint; its chat models take audio.
		return &chatTranscriber{o: NewOpenAICompatible(OpenAIConfig{BaseURL: providerBase[k.Provider], APIKey: k.Key, Model: k.Model})}, nil
	case ProviderClaude:
		return nil, errors.New("Claude can't transcribe recordings; add an OpenAI, Groq or Gemini key for lectures")
	}
	return nil, ErrUnknownProvider
}

// Models lists the models a key can use, best first for each job, and checks
// the key works. It asks the provider, so the list is always current.
type Models struct {
	// Text are models that write text, with the suggested one first.
	Text []string `json:"text"`
	// Speech are models that transcribe recordings, with the suggested one
	// first. Empty for Claude.
	Speech []string `json:"speech"`
}

// ErrBadKey means the provider refused the key.
var ErrBadKey = errors.New("the provider refused this key")

// ErrRateLimited means the provider turned the request away for now: too
// many requests, or the account is out of quota or credit.
var ErrRateLimited = errors.New("the AI provider is turning requests away")

// ListModels asks a provider which models a key can use.
func ListModels(ctx context.Context, provider, key string) (*Models, error) {
	var ids []string
	var err error
	if provider == ProviderClaude {
		ids, err = claudeModels(ctx, key)
	} else if base, ok := providerBase[provider]; ok {
		ids, err = openAIModels(ctx, base, key)
	} else {
		return nil, ErrUnknownProvider
	}
	if err != nil {
		return nil, err
	}
	return sortModels(provider, ids), nil
}

func openAIModels(ctx context.Context, base, key string) ([]string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/models", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+key)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("reaching the provider: %w", err)
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden || res.StatusCode == http.StatusBadRequest {
		return nil, ErrBadKey
	}
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("the provider answered %d: %s", res.StatusCode, snippet(data))
	}
	var out struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(data, &out); err != nil {
		return nil, fmt.Errorf("reading the model list: %w", err)
	}
	ids := make([]string, 0, len(out.Data))
	for _, m := range out.Data {
		// Gemini lists models as "models/gemini-...".
		ids = append(ids, strings.TrimPrefix(m.ID, "models/"))
	}
	return ids, nil
}

func claudeModels(ctx context.Context, key string) ([]string, error) {
	client := anthropic.NewClient(option.WithAPIKey(key))
	iter := client.Models.ListAutoPaging(ctx, anthropic.ModelListParams{})
	var ids []string
	for iter.Next() {
		ids = append(ids, iter.Current().ID)
	}
	if err := iter.Err(); err != nil {
		var apiErr *anthropic.Error
		if errors.As(err, &apiErr) && (apiErr.StatusCode == http.StatusUnauthorized || apiErr.StatusCode == http.StatusForbidden) {
			return nil, ErrBadKey
		}
		return nil, fmt.Errorf("reaching Claude: %w", err)
	}
	return ids, nil
}

// notText are model ID fragments for models that do not write text replies.
var notText = []string{"whisper", "transcribe", "tts", "embed", "image", "dall-e", "moderation", "guard", "audio", "realtime", "search", "computer-use", "aqa", "imagen", "veo", "omni-moderation", "babbage", "davinci", "codex", "live"}

// textPreference ranks text models: earlier fragments win. A capable,
// reasonably priced default suits note-taking; the learner can pick any.
var textPreference = map[string][]string{
	ProviderOpenAI: {"-mini", "gpt-"},
	ProviderGroq:   {"llama-4", "llama-3.3-70b", "qwen", "llama", "gemma", "mixtral"},
	ProviderGemini: {"flash", "pro", "gemini"},
	ProviderClaude: {"opus", "sonnet", "haiku"},
}

func sortModels(provider string, ids []string) *Models {
	out := &Models{Text: []string{}, Speech: []string{}}
	for _, id := range ids {
		low := strings.ToLower(id)
		switch {
		case strings.Contains(low, "whisper") || strings.Contains(low, "transcribe"):
			out.Speech = append(out.Speech, id)
		case slices.ContainsFunc(notText, func(f string) bool { return strings.Contains(low, f) }):
		default:
			out.Text = append(out.Text, id)
		}
	}
	if provider == ProviderGemini {
		// Gemini's chat models hear audio, so they transcribe too.
		out.Speech = append(out.Speech, out.Text...)
	}
	rank := func(prefs []string) func(a, b string) bool {
		score := func(id string) int {
			low := strings.ToLower(id)
			for i, p := range prefs {
				if strings.Contains(low, p) {
					return i
				}
			}
			return len(prefs)
		}
		return func(a, b string) bool {
			if sa, sb := score(a), score(b); sa != sb {
				return sa < sb
			}
			// Within a family, newer IDs sort higher (they carry larger
			// version numbers or dates), and "preview" models go last.
			pa, pb := strings.Contains(a, "preview"), strings.Contains(b, "preview")
			if pa != pb {
				return pb
			}
			return a > b
		}
	}
	sort.SliceStable(out.Text, func(i, j int) bool { return rank(textPreference[provider])(out.Text[i], out.Text[j]) })
	sort.SliceStable(out.Speech, func(i, j int) bool {
		return rank([]string{"whisper-large-v3-turbo", "gpt-4o-mini-transcribe", "transcribe", "whisper", "flash"})(out.Speech[i], out.Speech[j])
	})
	return out
}

// chatTranscriber transcribes by sending audio to a chat model that hears,
// which is how Gemini does it.
type chatTranscriber struct {
	o *OpenAICompatible
}

func (c *chatTranscriber) Transcribe(ctx context.Context, audio []byte, fileName string) (string, error) {
	format := "m4a"
	if i := strings.LastIndexByte(fileName, '.'); i >= 0 && i < len(fileName)-1 {
		format = strings.ToLower(fileName[i+1:])
	}
	return c.o.transcribeByChat(ctx, audio, format)
}
