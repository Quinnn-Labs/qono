package study

import (
	"context"
	"errors"
	"net/http"

	"encore.dev/beta/auth"
	"encore.dev/beta/errs"
	"encore.dev/rlog"
	interlude "github.com/quinnn-labs/interlude-go"

	"encore.app/study/store"
)

// AuthData is who is calling, for every endpoint marked auth.
type AuthData struct {
	Email string
	// Token is the learner's Interlude access token. Requests made for them
	// carry it, so Interlude applies the tables' access rules as them.
	Token string `encore:"sensitive"`
}

// AuthHandler asks Interlude whose access token the app sent. Tokens are
// never decoded here: Interlude is the one that issued them, and the one that
// knows whether the learner has since been disabled.
//
//encore:authhandler
func (s *Service) AuthHandler(ctx context.Context, token string) (auth.UID, *AuthData, error) {
	user, err := s.interlude.Auth.GetUser(ctx, token)
	if err != nil {
		var ie *interlude.Error
		if errors.As(err, &ie) && (ie.StatusCode == http.StatusUnauthorized || ie.StatusCode == http.StatusForbidden) {
			return "", nil, &errs.Error{Code: errs.Unauthenticated, Message: "sign in again"}
		}
		rlog.Error("checking a token with Interlude", "err", err)
		return "", nil, &errs.Error{Code: errs.Unavailable, Message: "could not check who you are; try again"}
	}
	data := &AuthData{Token: token}
	if user.Email != nil {
		data.Email = *user.Email
	}
	return auth.UID(user.ID), data, nil
}

// learner is the signed-in learner, acting through Interlude as themselves.
func (s *Service) learner() *store.Learner {
	uid, _ := auth.UserID()
	data := auth.Data().(*AuthData)
	return s.store.As(string(uid), data.Token)
}
