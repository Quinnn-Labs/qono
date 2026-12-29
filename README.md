# Qono

An open-source study app: take notes by typing, writing with Apple Pencil, recording a lecture or importing slides, and Qono turns them into study guides, flashcards, quizzes and answers to your questions.

- **A study desk.** Today's goal and streak, your subjects as notebooks, and your latest notes, in a warm paper look with a dark mode.
- **Notes, four ways.** Typed notes with headings, checklists and lists. Handwritten notes on lined, grid or dotted pages, with pressure-sensitive ink and Pencil-only drawing on iPad. Lecture recordings, transcribed. PDFs and PowerPoint slides, imported as notes with their speaker notes.
- **Subjects.** File notes and decks under a subject for each course, and review one subject's cards at a time.
- **A daily goal and streaks.** Pick how many cards to review a day, watch the week fill up, and get a daily reminder if you want one.
- **Search everything.** Typed notes, handwriting Qono has read, lecture transcripts, decks and flashcards, from one search.
- **Study tools on every note.** A study guide, flashcards with spaced repetition, a multiple-choice quiz, and a chat about the note.
- **Ask across all your notes.** Answers cite the notes they came from.
- **Bring your own AI key.** OpenAI, Groq, Gemini or Claude. The key stays on your device.
- **Sign in with Apple or Google.** The app never offers email. The web build in development does, for trying it in a browser without either.

It is an Expo (React Native) app with an [Encore](https://encore.dev) Go backend, built on [Interlude](https://useinterlude.com) for accounts, data and file storage.

```
.
├── encore.app
├── cmd/setup/            # prepares an Interlude project: tables, access rules, uploads
├── health/               # GET /health
├── study/                # the backend: the AI behind notes, decks and reviews
│   ├── service.go        #   setup and the server's own AI settings
│   ├── auth.go           #   who is calling, and their own AI keys
│   ├── notes.go          #   handwriting, lectures, study guides, questions, deleting
│   ├── imports.go        #   PDFs and slides into notes
│   ├── decks.go cards.go #   flashcards, quizzes and reviews
│   ├── keys.go           #   checking a learner's key and listing its models
│   ├── limits.go bins.go #   daily limits on the server's AI; emptying the bin
│   ├── document/         #   reading text out of PDFs and PowerPoint files
│   ├── generate/         #   AI: providers, prompts, the offline fallback, retrieval
│   ├── store/            #   Qono's tables on Interlude, read and written as the learner
│   └── srs/              #   the spaced-repetition schedule
└── mobile/               # the Expo app
    ├── app.json app.config.ts
    ├── assets/illustrations/
    ├── scripts/          # end-to-end tests and a fake AI server
    └── src/
        ├── app/          # screens (Expo Router)
        ├── notes/        # the three note editors, study tools, chat
        ├── lib/          # Interlude client, notes, subjects, goal, search, ink, keys, sign-in
        ├── api/          # the backend's typed client (generated)
        └── ui/           # theme, the desk's cards and notebooks, buttons, text, screens
```

## How it fits together

The app talks to Interlude directly, through its SDK, for everything a learner owns: notes, ink pages, subjects, decks, cards, chats, their daily goal and files. Search runs on the device over the learner's rows, so it needs no server either. Every table's access rules let a learner read and write only their own rows, so the app needs no server for that.

The backend does what needs a server: calling AI models, reading files a learner uploaded (page photos, recordings, and PDFs and slides to import), and deleting many rows at once. It checks each request's Interlude token with Interlude, then reads and writes as that learner (`AsUser`), so the same access rules apply to it. It uses the project's API key only where the rules cannot express the operation, and always filters those calls to the learner as owner.

A note's words live in `notes.text`: typed by the learner, or transcribed by the AI from handwriting or a recording. The app reads a handwritten note when the learner closes it. Where the backend has a webhook set up (see step 1), Interlude also sends it every change to a note's pages, and a job reads any note whose pages have been still for two minutes since its last read. That job draws the pages itself (`study/ink`), uses the server's AI key, and counts against the daily handwriting limit. Everything the AI does with a note starts from that text. Each subject has a shelf of textbooks: PDFs and slides imported into it become a `sources` row. The file is kept for the learner to read (a PDF's real pages, or the text of either), with the cover it came with: page 1 of a PDF, drawn on the server with PDFium compiled to WebAssembly, or the thumbnail a .pptx carries; without one the app draws a cover. Its text, cut into page-sized `source_passages`, is what the AI reads. While reading, the learner's notes in the subject open in a floating window. Questions across all notes pick the best-matching notes and passages by keyword (BM25) and send those to the model, with citations back to each note or document. A question about one note, or its study guide, also reads the passages of its subject's textbooks that match.

## AI: bring your own key

Learners add a key in **Settings → AI keys**. Qono checks it with the provider and lists the models it can use, so the list is never out of date. Then the learner picks:

- a model that **writes text**: notes, study guides, flashcards, answers, and reading handwriting and photos (if the model can see images); and
- a model that **transcribes lectures**: Whisper on OpenAI or Groq, or a Gemini model. Claude can't transcribe, so a Claude user adds a second key for lectures.

The key is saved in the device's keychain (localStorage on the web). Each request to the backend carries it in the `X-Qono-AI` header; the backend uses it for that request only, never stores it, and Encore redacts it from traces. Requests on a learner's own key have no daily limit.

### The server's own AI (optional)

Whoever runs the backend can also give it a key, used for learners who haven't added their own, with daily limits per learner (`study/limits.go`):

| Secret | What it is |
|---|---|
| `AIBaseURL`, `AIAPIKey`, `AIModel` | Any OpenAI-compatible server: a provider, or Ollama locally (`http://localhost:11434/v1`) |
| `AIVisionModel` | A model on that server that reads images; empty turns photos and handwriting off |
| `TranscribeModel` (+ `TranscribeBaseURL`, `TranscribeAPIKey`) | A Whisper model; empty turns lecture transcription off |
| `AnthropicAPIKey` | Claude, used when no OpenAI-compatible model is set |

With none of these and no learner key, Qono runs **offline**: flashcards come from definitions in typed notes, study guides reorganise key terms, and questions are answered with the best-matching sentences. Everything still works end to end, more simply.

## Run it locally

You need Go, [Encore](https://encore.dev/docs/install), Node 22, Xcode for iOS, and an Interlude project.

### 1. Interlude

In the Interlude dashboard, create a project, then:

- a **secret key** with the DEVELOPER role (for the backend);
- a **publishable key** (for the app);
- under Authentication, switch on **Apple** and **Google** (see below), and **email** for the web build in development and the smoke scripts.

Create the tables and access rules. Setting access rules needs the project owner's account, which is why both are asked for:

```sh
go run ./cmd/setup        # safe to run again: adds what is missing
```

It takes the project ID and API key from `.secrets.local.cue` (see step 2), or from `INTERLUDE_PROJECT_ID` and `INTERLUDE_API_KEY`, then asks for the owner's email and password. The password isn't shown or kept in your shell history.

Run it again after updating Qono: new versions add tables and columns (this one adds `ink_reads`, `sources` and `source_passages`) and allow new upload types.

To have the backend read handwriting even when the app doesn't, give setup the backend's public `https://` URL. Interlude only sends webhooks to public `https://` addresses, so for local development use a tunnel to port 4000:

```sh
QONO_WEBHOOK_URL=https://your-backend.example go run ./cmd/setup
```

It creates the webhook on `note_pages` and prints its signing secret once: store that as `InterludeWebhookSecret`. Without it, the webhook endpoint answers 404 and only the app reads handwriting.

### 2. The backend

Put the backend's secrets in `.secrets.local.cue` (gitignored):

```cue
InterludeProjectID: "..."
InterludePublishableKey: "il_pk_..."
InterludeAPIKey: "il_sk_..."
InterludeWebhookSecret: ""    // optional; see step 1
AIBaseURL: ""                 // optional; see above
AIAPIKey: ""
AIModel: ""
AIVisionModel: ""
TranscribeModel: ""
TranscribeBaseURL: ""
TranscribeAPIKey: ""
AnthropicAPIKey: ""
```

For a deployed environment, set the same names with `encore secret set --type <env> <Name>`.

```sh
encore run           # http://localhost:4000
encore test ./...
```

### 3. The app

```sh
cd mobile
npm install
```

Create `mobile/.env.local`:

```sh
EXPO_PUBLIC_API_URL=http://localhost:4000         # Android emulator: http://10.0.2.2:4000
EXPO_PUBLIC_INTERLUDE_PROJECT_ID=...
EXPO_PUBLIC_INTERLUDE_PUBLISHABLE_KEY=il_pk_...
EXPO_PUBLIC_SOURCE_URL=                           # optional: linked from Settings
```

Then run a development build. Skia ink, gesture handling, the PDF reader (react-native-pdf) and Google sign-in need native code, so Expo Go is not enough:

```sh
npx expo run:ios --device "iPhone 16"    # a simulator; or an iPad, or a plugged-in device
npx expo run:android
npx expo start --web                     # the web build, for quick checks
```

After changing a backend endpoint, regenerate the app's typed client: `npm run gen:client`.

### Google and Apple sign-in

Both run through Interlude, on its shared Google and Apple apps, so Qono
needs no client IDs. In the Interlude dashboard, on the project's
Authentication screen:

1. switch on **Google** and **Apple**, leaving "Use your own app" off;
2. under **Allowed sites**, add `qono://` (the app's link), and `exp://` to
   try it in Expo Go.

The sign-in opens in the system's sign-in browser and comes back to
`qono://auth`, protected by PKCE (Interlude ADR-0052). It works in Expo Go,
in development builds and on Android.

**Optional, your own apps.** A fork with its own Google or Apple app can use
the platform's native sign-in sheet instead. For Google set
`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and
`EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME` (the iOS client's reversed ID) and
rebuild. For Apple set `EXPO_PUBLIC_APPLE_NATIVE=1` and list the bundle ID
under Mobile app identifiers in Interlude.

## Tests

```sh
go test ./study/generate/ ./study/srs/ ./study/document/ ./study/store/   # AI, retrieval, scheduling, imports, deleting an account: no services needed
cd mobile && npm run typecheck

# End to end, against a running backend and Interlude project:
node scripts/fake-ai.mjs &                   # an instant, free stand-in AI server
npm run smoke                                # decks, reviews, access between learners, deleting an account
npm run smoke:notes                          # notes, handwriting, guides, questions, lectures, the bin
```

`smoke:notes` needs the backend pointed at the fake AI; see the top of `scripts/fake-ai.mjs`.

## Credits

`thoughts.png` and `tangle.png` come from the "Note taking mobile app" Figma community file the design is based on. Check that file's licence before redistributing them.

The other illustrations (`idea`, `books`, `trophy`, `brain`) are composed from [Microsoft's Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT licence), recoloured to Qono's palette.
