package generate

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"time"
)

// OpenAICompatible is a Model on any server that speaks the OpenAI chat
// completions API, which is how open-weight models are served: Ollama
// (http://localhost:11434/v1), vLLM, llama.cpp's server, LM Studio, Groq,
// Together, OpenRouter, Fireworks and others.
type OpenAICompatible struct {
	baseURL string
	apiKey  string
	model   string
	// vision is a model that reads images, if the server has one. It may be
	// the same as model.
	vision string
	// completionTokens sends max_completion_tokens instead of max_tokens,
	// which OpenAI's newer models require.
	completionTokens bool
	http             *http.Client
}

// OpenAIConfig configures OpenAICompatible.
type OpenAIConfig struct {
	// BaseURL ends in /v1, such as http://localhost:11434/v1.
	BaseURL string
	// APIKey is sent as a bearer token. Local servers ignore it.
	APIKey string
	// Model writes text, such as qwen3:8b or llama-3.3-70b-versatile.
	Model string
	// VisionModel reads photos and handwriting, such as qwen2.5vl:7b. Empty
	// means the server has none, and photos and handwriting are refused.
	VisionModel string
}

// NewOpenAICompatible returns a Model for the server cfg names.
func NewOpenAICompatible(cfg OpenAIConfig) *OpenAICompatible {
	return &OpenAICompatible{
		baseURL: strings.TrimRight(cfg.BaseURL, "/"),
		apiKey:  cfg.APIKey,
		model:   cfg.Model,
		vision:  cfg.VisionModel,
		// Local models on a laptop can take minutes for a long deck.
		http: &http.Client{Timeout: 10 * time.Minute},
	}
}

// Name implements Model.
func (o *OpenAICompatible) Name() string { return o.model }

// CanSee implements Model.
func (o *OpenAICompatible) CanSee() bool { return o.vision != "" }

type chatMessage struct {
	Role    string `json:"role"`
	Content any    `json:"content"` // a string, or parts for images
}

type chatPart struct {
	Type       string      `json:"type"`
	Text       string      `json:"text,omitempty"`
	ImageURL   *imageURL   `json:"image_url,omitempty"`
	InputAudio *inputAudio `json:"input_audio,omitempty"`
}

type inputAudio struct {
	Data   string `json:"data"`
	Format string `json:"format"`
}

type imageURL struct {
	URL string `json:"url"`
}

type chatRequest struct {
	Model               string         `json:"model"`
	Messages            []chatMessage  `json:"messages"`
	MaxTokens           int            `json:"max_tokens,omitempty"`
	MaxCompletionTokens int            `json:"max_completion_tokens,omitempty"`
	ResponseFormat      map[string]any `json:"response_format,omitempty"`
}

type chatResponse struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
			Refusal string `json:"refusal"`
		} `json:"message"`
		FinishReason string `json:"finish_reason"`
	} `json:"choices"`
}

// errUnsupportedFormat means the server refused the response_format.
var errUnsupportedFormat = errors.New("response format not supported")

// Complete implements Model. A schema is sent as a json_schema response
// format; servers that refuse it are asked again with plain JSON mode, and
// the schema is in the prompt either way.
func (o *OpenAICompatible) Complete(ctx context.Context, r Request) (string, error) {
	model := o.model
	var content any = r.Text
	if len(r.Images) > 0 {
		if o.vision == "" {
			return "", ErrUnavailable
		}
		model = o.vision
		parts := []chatPart{}
		for _, img := range r.Images {
			url := "data:" + img.MediaType + ";base64," + base64.StdEncoding.EncodeToString(img.Bytes)
			parts = append(parts, chatPart{Type: "image_url", ImageURL: &imageURL{URL: url}})
		}
		content = append(parts, chatPart{Type: "text", Text: r.Text})
	}
	system := r.System
	req := chatRequest{Model: model}
	if o.completionTokens {
		req.MaxCompletionTokens = r.MaxTokens
	} else {
		req.MaxTokens = r.MaxTokens
	}
	if r.Schema != nil {
		schema, _ := json.Marshal(r.Schema)
		system += "\n\nReply with one JSON object that matches this JSON Schema:\n" + string(schema)
		req.ResponseFormat = map[string]any{
			"type":        "json_schema",
			"json_schema": map[string]any{"name": "reply", "schema": r.Schema, "strict": true},
		}
	}
	req.Messages = []chatMessage{{Role: "system", Content: system}, {Role: "user", Content: content}}

	text, err := o.chat(ctx, req)
	if errors.Is(err, errUnsupportedFormat) {
		req.ResponseFormat = map[string]any{"type": "json_object"}
		text, err = o.chat(ctx, req)
	}
	return text, err
}

func (o *OpenAICompatible) chat(ctx context.Context, req chatRequest) (string, error) {
	body, err := json.Marshal(req)
	if err != nil {
		return "", err
	}
	res, err := o.post(ctx, "/chat/completions", "application/json", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if res.StatusCode == http.StatusBadRequest && req.ResponseFormat != nil && bytes.Contains(bytes.ToLower(data), []byte("response_format")) {
		return "", errUnsupportedFormat
	}
	if err := statusError(res.StatusCode, data, "the AI server"); err != nil {
		return "", err
	}
	var out chatResponse
	if err := json.Unmarshal(data, &out); err != nil {
		return "", fmt.Errorf("reading the AI server's reply: %w", err)
	}
	if len(out.Choices) == 0 {
		return "", errors.New("the AI server sent no reply")
	}
	c := out.Choices[0]
	switch {
	case c.Message.Refusal != "", c.FinishReason == "content_filter":
		return "", ErrDeclined
	case c.FinishReason == "length":
		return "", errors.New("the AI's reply was cut off")
	}
	return c.Message.Content, nil
}

// transcribeByChat sends audio to a chat model that hears and asks for a
// transcript.
func (o *OpenAICompatible) transcribeByChat(ctx context.Context, audio []byte, format string) (string, error) {
	req := chatRequest{Model: o.model, MaxTokens: 32000, Messages: []chatMessage{
		{Role: "system", Content: "Transcribe the recording word for word, as plain text in paragraphs. Answer with the transcript only."},
		{Role: "user", Content: []chatPart{
			{Type: "input_audio", InputAudio: &inputAudio{Data: base64.StdEncoding.EncodeToString(audio), Format: format}},
			{Type: "text", Text: "Transcribe this lecture."},
		}},
	}}
	text, err := o.chat(ctx, req)
	return clean(text), err
}

// Whisper transcribes speech on any server with the OpenAI audio
// transcriptions API: Groq (whisper-large-v3), a local faster-whisper or
// whisper.cpp server, and others.
type Whisper struct {
	o     *OpenAICompatible
	model string
}

// NewWhisper returns a Transcriber for the server and model given.
func NewWhisper(baseURL, apiKey, model string) *Whisper {
	return &Whisper{o: NewOpenAICompatible(OpenAIConfig{BaseURL: baseURL, APIKey: apiKey}), model: model}
}

// Transcribe implements Transcriber.
func (w *Whisper) Transcribe(ctx context.Context, audio []byte, fileName string) (string, error) {
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	_ = form.WriteField("model", w.model)
	_ = form.WriteField("response_format", "text")
	part, err := form.CreateFormFile("file", fileName)
	if err != nil {
		return "", err
	}
	if _, err := part.Write(audio); err != nil {
		return "", err
	}
	if err := form.Close(); err != nil {
		return "", err
	}
	res, err := w.o.post(ctx, "/audio/transcriptions", form.FormDataContentType(), &body)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if err := statusError(res.StatusCode, data, "the transcription server"); err != nil {
		return "", err
	}
	// response_format=text is plain text; some servers send JSON anyway.
	var asJSON struct {
		Text string `json:"text"`
	}
	if json.Unmarshal(data, &asJSON) == nil && asJSON.Text != "" {
		return strings.TrimSpace(asJSON.Text), nil
	}
	return strings.TrimSpace(string(data)), nil
}

func (o *OpenAICompatible) post(ctx context.Context, path, contentType string, body io.Reader) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, o.baseURL+path, body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", contentType)
	if o.apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+o.apiKey)
	}
	res, err := o.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("reaching the AI server: %w", err)
	}
	return res, nil
}

// statusError turns a provider's failure status into an error the app can
// explain: a refused key, or being out of quota or credit.
func statusError(code int, body []byte, who string) error {
	switch {
	case code == http.StatusOK:
		return nil
	case code == http.StatusUnauthorized || code == http.StatusForbidden:
		return ErrBadKey
	case code == http.StatusTooManyRequests || code == http.StatusPaymentRequired:
		return ErrRateLimited
	}
	return fmt.Errorf("%s answered %d: %s", who, code, snippet(body))
}

func snippet(b []byte) string {
	s := strings.TrimSpace(string(b))
	if len(s) > 300 {
		s = s[:300] + "…"
	}
	return s
}
