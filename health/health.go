// Package health exposes a liveness endpoint for monitors and the mobile app.
package health

import (
	"context"
	"time"
)

// Response is returned by Check.
type Response struct {
	Status string    `json:"status"`
	Time   time.Time `json:"time"`
}

// Check reports that the backend is up.
//
//encore:api public method=GET path=/health
func Check(ctx context.Context) (*Response, error) {
	return &Response{Status: "ok", Time: time.Now().UTC()}, nil
}
