package generate

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

// ClaudeModel is the Claude model the server uses when its operator sets an
// Anthropic key. Learners bringing their own key pick any model.
const ClaudeModel = "claude-opus-5-5"

// Claude is a Model backed by Claude.
type Claude struct {
	client anthropic.Client
	model  string
}

// NewClaude returns Claude's default model, using the given API key.
func NewClaude(apiKey string) *Claude { return NewClaudeModel(apiKey, ClaudeModel) }

// NewClaudeModel returns the named Claude model, using the given API key.
func NewClaudeModel(apiKey, model string) *Claude {
	return &Claude{client: anthropic.NewClient(option.WithAPIKey(apiKey)), model: model}
}

// Name implements Model.
func (c *Claude) Name() string { return c.model }

// modern reports whether the model takes the effort setting and server-side
// refusal fallbacks: the 5-series models other than Haiku. Older models a
// learner may pick get plain requests.
func (c *Claude) modern() bool {
	for _, p := range []string{"claude-opus-5", "claude-sonnet-5-5", "claude-fable-5"} {
		if strings.HasPrefix(c.model, p) {
			return true
		}
	}
	return false
}

// CanSee implements Model.
func (c *Claude) CanSee() bool { return true }

// Complete implements Model. It streams, so long replies don't hit request
// timeouts. On current models it asks for server-side fallbacks, so a request
// Claude's safety classifiers decline is re-served by another model inside
// the same call. A refusal that still comes back is ErrDeclined.
func (c *Claude) Complete(ctx context.Context, r Request) (string, error) {
	var blocks []anthropic.BetaContentBlockParamUnion
	for _, img := range r.Images {
		blocks = append(blocks, anthropic.NewBetaImageBlock(anthropic.BetaBase64ImageSourceParam{
			Data:      base64.StdEncoding.EncodeToString(img.Bytes),
			MediaType: anthropic.BetaBase64ImageSourceMediaType(img.MediaType),
		}))
	}
	blocks = append(blocks, anthropic.NewBetaTextBlock(r.Text))

	params := anthropic.BetaMessageNewParams{
		Model:     c.model,
		MaxTokens: int64(r.MaxTokens),
		System:    []anthropic.BetaTextBlockParam{{Text: r.System, CacheControl: anthropic.NewBetaCacheControlEphemeralParam()}},
		Messages:  []anthropic.BetaMessageParam{anthropic.NewBetaUserMessage(blocks...)},
	}
	if r.Schema != nil {
		params.OutputConfig.Format = anthropic.BetaJSONOutputFormatParam{Schema: r.Schema}
	}
	if c.modern() {
		params.OutputConfig.Effort = anthropic.BetaOutputConfigEffort(r.Effort)
		params.Fallbacks = anthropic.BetaFallbacksParamOfDefault()
		params.Betas = []anthropic.AnthropicBeta{anthropic.AnthropicBetaServerSideFallback2026_07_01}
	}
	stream := c.client.Beta.Messages.NewStreaming(ctx, params)
	msg := anthropic.BetaMessage{}
	for stream.Next() {
		if err := msg.Accumulate(stream.Current()); err != nil {
			return "", fmt.Errorf("reading Claude's reply: %w", err)
		}
	}
	if err := stream.Err(); err != nil {
		var apiErr *anthropic.Error
		if errors.As(err, &apiErr) {
			switch apiErr.StatusCode {
			case 401, 403:
				return "", ErrBadKey
			case 429:
				return "", ErrRateLimited
			}
		}
		return "", fmt.Errorf("calling Claude: %w", err)
	}
	switch msg.StopReason {
	case anthropic.BetaStopReasonRefusal:
		return "", ErrDeclined
	case anthropic.BetaStopReasonMaxTokens:
		return "", errors.New("the AI's reply was cut off")
	}
	var b strings.Builder
	for _, block := range msg.Content {
		if t, ok := block.AsAny().(anthropic.BetaTextBlock); ok {
			b.WriteString(t.Text)
		}
	}
	return b.String(), nil
}
