# qono

A mobile app with a React Native (Expo) frontend and an Encore (Go) backend.

```
.
├── encore.app            # Encore app manifest
├── go.mod
├── health/               # GET /health: liveness check
├── greeting/             # Example service. Copy its layout for new services:
│   ├── service.go        #   service struct, init and shutdown
│   ├── api.go            #   endpoints (//encore:api)
│   ├── types.go          #   request/response types and validation
│   └── greeting_test.go
└── mobile/               # Expo app (TypeScript)
    ├── index.ts          # entry point
    ├── app.json          # Expo config
    └── src/
        ├── App.tsx
        ├── config.ts     # API_URL
        ├── api/
        │   ├── client.ts # generated from the backend, do not edit
        │   └── index.ts  # shared client instance
        └── screens/
            └── HomeScreen.tsx
```

## Backend

Requires [Encore](https://encore.dev/docs/install) and Go.

```sh
encore run           # serves on http://localhost:4000, dev dashboard on :9400
encore test ./...
```

## Mobile

```sh
cd mobile
npm install
npm start            # then press i (iOS) or a (Android)
```

The app calls `http://localhost:4000` by default. On an Android emulator or a
physical device, set the backend address in `mobile/.env.local`:

```sh
EXPO_PUBLIC_API_URL=http://10.0.2.2:4000   # Android emulator
EXPO_PUBLIC_API_URL=http://192.168.x.x:4000 # physical device on your LAN
```

After changing any backend endpoint, regenerate the typed client:

```sh
cd mobile && npm run gen:client
```
