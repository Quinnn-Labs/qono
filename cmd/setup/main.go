// Command setup prepares an Interlude project for Qono: it creates the
// tables, sets who may read and write their rows, and lets learners upload
// page photos, lecture recordings, PDFs and slides. It is safe to run again; it adds what
// is missing.
//
//	go run ./cmd/setup
//
// Creating tables needs the project's API key. Access rules and storage
// rules need the project owner's account, which is why both are asked for.
//
// The project ID and API key come from INTERLUDE_PROJECT_ID and
// INTERLUDE_API_KEY, or else from the backend's .secrets.local.cue
// (InterludeProjectID, InterludeAPIKey). The owner's email and password come
// from INTERLUDE_OWNER_EMAIL and INTERLUDE_OWNER_PASSWORD, or are asked for;
// the password prompt does not echo, so it stays out of shell history.
package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"

	interlude "github.com/quinnn-labs/interlude-go"
	"golang.org/x/term"

	"encore.app/study/store"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "setup:", err)
		os.Exit(1)
	}
}

func run() error {
	env, err := settings()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	opts := []interlude.Option{interlude.WithProjectID(env["INTERLUDE_PROJECT_ID"])}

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
		MaxFileBytes:   max(store.MaxAudioBytes, store.MaxDocumentBytes),
		MaxUserBytes:   1 << 30,
		ContentTypes:   slices.Concat(store.PhotoTypes, store.AudioTypes, store.DocumentTypes),
	}); err != nil {
		return fmt.Errorf("allowing uploads: %w", err)
	}
	fmt.Println("storage: learners may upload page photos, lecture recordings, PDFs and slides")
	return nil
}

// settings gathers what setup needs: from the environment, then the
// backend's local secrets file, then by asking.
func settings() (map[string]string, error) {
	secrets := localSecrets(".secrets.local.cue")
	values := map[string]string{}
	for env, secret := range map[string]string{
		"INTERLUDE_PROJECT_ID": "InterludeProjectID",
		"INTERLUDE_API_KEY":    "InterludeAPIKey",
	} {
		v := strings.TrimSpace(os.Getenv(env))
		if v == "" {
			v = secrets[secret]
		}
		if v == "" {
			return nil, fmt.Errorf("set %s, or %s in .secrets.local.cue", env, secret)
		}
		values[env] = v
	}

	in := bufio.NewReader(os.Stdin)
	email := strings.TrimSpace(os.Getenv("INTERLUDE_OWNER_EMAIL"))
	if email == "" {
		fmt.Print("Project owner's email: ")
		line, err := in.ReadString('\n')
		if err != nil && line == "" {
			return nil, errors.New("set INTERLUDE_OWNER_EMAIL")
		}
		email = strings.TrimSpace(line)
	}
	password := os.Getenv("INTERLUDE_OWNER_PASSWORD")
	if password == "" {
		if !term.IsTerminal(int(os.Stdin.Fd())) {
			return nil, errors.New("set INTERLUDE_OWNER_PASSWORD")
		}
		fmt.Print("Password: ")
		b, err := term.ReadPassword(int(os.Stdin.Fd()))
		fmt.Println()
		if err != nil {
			return nil, fmt.Errorf("reading the password: %w", err)
		}
		password = string(b)
	}
	if email == "" || password == "" {
		return nil, errors.New("the owner's email and password are both needed")
	}
	values["INTERLUDE_OWNER_EMAIL"] = email
	values["INTERLUDE_OWNER_PASSWORD"] = password
	return values, nil
}

// localSecrets reads the simple `Name: "value"` lines of the backend's
// .secrets.local.cue. Missing file, or anything else, gives no values.
func localSecrets(path string) map[string]string {
	out := map[string]string{}
	data, err := os.ReadFile(path)
	if err != nil {
		return out
	}
	for _, line := range strings.Split(string(data), "\n") {
		name, value, ok := strings.Cut(strings.TrimSpace(line), ":")
		if !ok || strings.HasPrefix(name, "//") {
			continue
		}
		if v, err := strconv.Unquote(strings.TrimSpace(value)); err == nil {
			out[strings.TrimSpace(name)] = v
		}
	}
	return out
}
