// Command setup prepares an Interlude project for Qono: it creates the
// tables, sets who may read and write their rows, and lets learners upload
// page photos and lecture recordings. It is safe to run again; it adds what
// is missing.
//
//	INTERLUDE_PROJECT_ID=... \
//	INTERLUDE_API_KEY=il_sk_... \
//	INTERLUDE_OWNER_EMAIL=you@example.com \
//	INTERLUDE_OWNER_PASSWORD=... \
//	go run ./cmd/setup
//
// Creating tables needs the project's API key. Access rules and storage
// rules need the project owner's account, which is why both are asked for.
// Set INTERLUDE_BASE_URL to run against a local Interlude.
package main

import (
	"context"
	"fmt"
	"os"
	"slices"
	"strings"
	"time"

	interlude "github.com/quinnn-labs/interlude-go"

	"encore.app/study/store"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "setup:", err)
		os.Exit(1)
	}
}

func run() error {
	env, err := readEnv("INTERLUDE_PROJECT_ID", "INTERLUDE_API_KEY", "INTERLUDE_OWNER_EMAIL", "INTERLUDE_OWNER_PASSWORD")
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	opts := []interlude.Option{interlude.WithProjectID(env["INTERLUDE_PROJECT_ID"])}
	if base := os.Getenv("INTERLUDE_BASE_URL"); base != "" {
		opts = append(opts, interlude.WithBaseURL(base))
	}

	server := interlude.NewClient(append(opts, interlude.WithAPIKey(env["INTERLUDE_API_KEY"]))...)
	owner := interlude.NewClient(opts...)
	if _, err := owner.Account.SignIn(ctx, env["INTERLUDE_OWNER_EMAIL"], env["INTERLUDE_OWNER_PASSWORD"]); err != nil {
		return fmt.Errorf("signing in as the project owner: %w", err)
	}

	for _, spec := range store.Schema {
		added, err := server.Table(spec.Name).Create(ctx, spec.Columns)
		if err != nil {
			return fmt.Errorf("creating %s: %w", spec.Name, err)
		}
		if err := owner.Table(spec.Name).SetAccess(ctx, spec.Access); err != nil {
			return fmt.Errorf("setting access on %s: %w", spec.Name, err)
		}
		if len(added) > 0 {
			fmt.Printf("%s: added %s\n", spec.Name, strings.Join(added, ", "))
		} else {
			fmt.Printf("%s: up to date\n", spec.Name)
		}
	}

	if _, err := owner.Storage.SetAccess(ctx, interlude.StorageAccess{
		EndUserUploads: true,
		MaxFileBytes:   store.MaxAudioBytes,
		MaxUserBytes:   1 << 30,
		ContentTypes:   append(slices.Clone(store.PhotoTypes), store.AudioTypes...),
	}); err != nil {
		return fmt.Errorf("allowing uploads: %w", err)
	}
	fmt.Println("storage: learners may upload page photos and lecture recordings")
	return nil
}

func readEnv(names ...string) (map[string]string, error) {
	values := make(map[string]string, len(names))
	var missing []string
	for _, name := range names {
		v := strings.TrimSpace(os.Getenv(name))
		if v == "" {
			missing = append(missing, name)
		}
		values[name] = v
	}
	if len(missing) > 0 {
		return nil, fmt.Errorf("set %s", strings.Join(missing, ", "))
	}
	return values, nil
}
