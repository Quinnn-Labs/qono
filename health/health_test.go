package health

import (
	"context"
	"testing"
)

func TestCheck(t *testing.T) {
	resp, err := Check(context.Background())
	if err != nil {
		t.Fatalf("Check: %v", err)
	}
	if resp.Status != "ok" {
		t.Errorf("status = %q, want %q", resp.Status, "ok")
	}
}
