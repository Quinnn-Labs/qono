package study

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"

	"encore.dev/beta/auth"
	"encore.dev/beta/errs"
	"encore.dev/rlog"
	interlude "github.com/quinnn-labs/interlude-go"

	"encore.app/study/generate"
	"encore.app/study/store"
)

// AuthParams is what the app sends with every request.
type AuthParams struct {
	// Authorization is "Bearer <the learner's Interlude access token>".
	Authorization string `header:"Authorization" encore:"sensitive"`
	// AIKeys is the learner's own AI keys, if they brought any: base64 of the
	// JSON {"text": Key, "speech": Key}, either part optional. The keys live
	// on the learner's device; they are used for this request only and never
	// stored or logged.
	AIKeys string `header:"X-Qono-AI" encore:"sensitive"`
}

// AuthData is who is calling, for every endpoint marked auth.
type AuthData struct {
	Email string
	// Token is the learner's Interlude access token. Requests made for them
	// carry it, so Interlude applies the tables' access rules as them.
	Token string `encore:"sensitive"`
	// Text and Speech are the learner's own keys for writing text and for
	// transcribing recordings, or nil to use the server's.
	Text   *generate.Key `encore:"sensitive"`
	Speech *generate.Key `encore:"sensitive"`
}

type aiKeys struct {
	Text   *generate.Key `json:"text"`
	Speech *generate.Key `json:"speech"`
}

// AuthHandler asks Interlude whose access token the app sent, and reads the
// learner's AI keys. Tokens are never decoded here: Interlude issued them,
// and it knows whether the learner has since been disabled, or has deleted
// their account.
//
//encore:authhandler
func (s *Service) AuthHandler(ctx context.Context, p *AuthParams) (auth.UID, *AuthData, error) {
	token := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(p.Authorization), "Bearer"))
	if token == "" {
		return "", nil, &errs.Error{Code: errs.Unauthenticated, Message: "sign in first"}
	}
	keys, err := parseKeys(p.AIKeys)
	if err != nil {
		return "", nil, &errs.Error{Code: errs.InvalidArgument, Message: "your AI key settings could not be read; add your key again"}
	}
	user, err := s.interlude.Auth.GetUser(ctx, token)
	if err != nil {
		var ie *interlude.Error
		if errors.As(err, &ie) && (ie.StatusCode == http.StatusUnauthorized || ie.StatusCode == http.StatusForbidden || ie.Code == "user_not_found") {
			return "", nil, &errs.Error{Code: errs.Unauthenticated, Message: "sign in again"}
		}
		rlog.Error("checking a token with Interlude", "err", err)
		return "", nil, &errs.Error{Code: errs.Unavailable, Message: "could not check who you are; try again"}
	}
	data := &AuthData{Token: token, Text: keys.Text, Speech: keys.Speech}
	if user.Email != nil {
		data.Email = *user.Email
	}
	return auth.UID(user.ID), data, nil
}

// parseKeys reads the X-Qono-AI header. Empty means no keys.
func parseKeys(header string) (aiKeys, error) {
	var keys aiKeys
	if strings.TrimSpace(header) == "" {
		return keys, nil
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(header))
	if err != nil {
		return keys, err
	}
	if err := json.Unmarshal(raw, &keys); err != nil {
		return keys, err
	}
	for _, k := range []*generate.Key{keys.Text, keys.Speech} {
		if k != nil && (!slices.Contains(generate.Providers, k.Provider) || k.Key == "" || k.Model == "") {
			return keys, errors.New("incomplete key")
		}
	}
	return keys, nil
}

// learner is the signed-in learner, acting through Interlude as themselves.
func (s *Service) learner() *store.Learner {
	uid, _ := auth.UserID()
	data := auth.Data().(*AuthData)
	return s.store.As(string(uid), data.Token)
}

// brain is the AI for one request: the learner's own keys where they brought
// them, the server's otherwise.
type brain struct {
	gen    generate.Generator
	speech generate.Transcriber // nil when transcription is unavailable
	// own is true when the learner's key writes text: their bill, so no
	// daily limit.
	own bool
}

// ai returns the AI for the current request.
func (s *Service) ai() (brain, error) {
	b := brain{gen: s.gen, speech: s.transcriber}
	data, _ := auth.Data().(*AuthData)
	if data == nil {
		return b, nil
	}
	if data.Text != nil {
		m, err := generate.NewModel(*data.Text)
		if err != nil {
			return b, invalid("your AI key settings are incomplete; add your key again")
		}
		b.gen, b.own = generate.NewAI(m), true
	}
	if data.Speech != nil {
		t, err := generate.NewTranscriber(*data.Speech)
		if err != nil {
			return b, invalid(err.Error())
		}
		b.speech = t
	}
	return b, nil
}

// offline reports whether this brain has no language model.
func (b brain) offline() bool {
	_, off := b.gen.(generate.Offline)
	return off
}
