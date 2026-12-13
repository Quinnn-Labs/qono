// End-to-end check of notes and their AI features, against a running
// backend whose AI is scripts/fake-ai.mjs (see that file).
//
// A learner writes a typed note and a handwritten one through the Interlude
// SDK, then the backend reads the handwriting, writes a study guide, answers
// questions with citations, makes a deck from a note, and transcribes a
// lecture. Notes go to the bin and are deleted for good.
//
//   npm run smoke:notes
import assert from "node:assert/strict"
import { createClient } from "interlude-sdk"

const env = (name, fallback) => {
  const v = process.env[name] ?? fallback
  if (!v) throw new Error(`set ${name}`)
  return v
}
const projectId = env("EXPO_PUBLIC_INTERLUDE_PROJECT_ID")
const publishableKey = env("EXPO_PUBLIC_INTERLUDE_PUBLISHABLE_KEY")
const baseUrl = process.env.EXPO_PUBLIC_INTERLUDE_URL || undefined
const api = env("EXPO_PUBLIC_API_URL", "http://localhost:4000")
const step = (msg) => console.log(`✓ ${msg}`)

const client = createClient({ projectId, publishableKey, baseUrl })
const me = await client.auth.signUp({ email: `notes-${Date.now()}@example.com`, password: "smoke-password-123", displayName: "Noa" })
const token = await client.auth.getAccessToken()
const call = async (method, path, body, headers = {}) => {
  const res = await fetch(api + path, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  if (!res.ok) throw Object.assign(new Error(`${method} ${path}: ${res.status} ${text}`), { status: res.status })
  return text ? JSON.parse(text) : null
}
step(`signed up ${me.id}`)

const allowance = await call("GET", "/allowance")
assert.ok(allowance.ai && allowance.vision && allowance.transcription, "point the backend at fake-ai.mjs")
step(`AI: ${allowance.model}, vision ${allowance.vision}, transcription ${allowance.transcription}`)

const notes = client.table("notes")
const typed = await notes.insert({
  owner_id: me.id,
  kind: "typed",
  title: "Energy in cells",
  blocks: [{ type: "paragraph", text: "Mitochondria release energy from glucose." }],
  text: "Mitochondria release energy from glucose. This happens in respiration, which needs oxygen.",
  text_by: "learner",
})
// Interlude stores no empty-string column default, so new notes always
// send title, text and text_by.
const ink = await notes.insert({ owner_id: me.id, kind: "handwritten", title: "Cell parts", text: "", text_by: "" })
await client.table("note_pages").insert({
  owner_id: me.id,
  note_id: ink.id,
  position: 0,
  width: 800,
  height: 1100,
  strokes: [{ tool: "pen", color: "#111", width: 3, points: [[10, 10, 0.5], [20, 30, 0.6]] }],
})
step("wrote a typed note and a handwritten page through the SDK")

const page = Buffer.from("fake png").toString("base64")
const read = await call("POST", `/notes/${ink.id}/handwriting`, { pages: [{ data: page, media_type: "image/png" }] })
assert.match(read.text, /Nucleus/)
assert.equal((await notes.get(ink.id)).text_by, "fake-model")
step("read the handwriting into the note's text")

await assert.rejects(call("POST", `/notes/${typed.id}/handwriting`, { pages: [{ data: page, media_type: "image/png" }] }), (e) => e.status === 400)
step("a typed note can't be read as handwriting")

const guide = await call("POST", `/notes/${typed.id}/guide`)
assert.match(guide.guide, /## Check yourself/)
assert.match((await notes.get(typed.id)).guide, /Nucleus/)
step("wrote and stored a study guide")

const asked = await call("POST", "/ask", { question: "How do cells get energy from glucose?" })
assert.match(asked.answer, /\[1\]/)
assert.equal(asked.sources[0].id, typed.id, "the energy note should be the best match")
const history = await client.table("messages").list({ orderBy: "created_at", order: "ASC" })
assert.deepEqual(history.map((m) => m.role), ["learner", "qono"])
step(`answered across notes citing "${asked.sources[0].title}", and logged the chat`)

const one = await call("POST", "/ask", { question: "What is this about?", note_id: ink.id })
assert.equal(one.sources[0].id, ink.id)
step("answered about one note")

const deck = await call("POST", "/decks", { note_id: typed.id })
assert.equal(deck.card_count, 3)
assert.equal((await client.table("decks").get(deck.id)).note_id, typed.id)
step(`made a deck of ${deck.card_count} cards from a note`)

// A lecture: a recording uploaded as the learner, then transcribed.
const audio = await client.storage.upload(new Blob([Buffer.from("fake m4a")], { type: "audio/mp4" }), { fileName: "lecture.m4a" })
const lecture = await notes.insert({
  owner_id: me.id, kind: "lecture", title: "Lecture 1", text: "", text_by: "", audio_file_id: audio.id, duration_seconds: 60,
})
const heard = await call("POST", `/notes/${lecture.id}/transcribe`)
assert.match(heard.text, /nucleus holds DNA/)
step("transcribed a lecture recording")

// Bring-your-own-key: a malformed key header is refused before anything runs.
await assert.rejects(call("GET", "/allowance", null, { "x-qono-ai": "not base64 json" }), (e) => e.status === 400)
const own = Buffer.from(JSON.stringify({ text: { provider: "groq", key: "gsk_test", model: "llama-x" } })).toString("base64")
const byok = await call("GET", "/allowance", null, { "x-qono-ai": own })
assert.equal(byok.own_key, true)
assert.equal(byok.daily_limit, 0)
step("a learner's own key is used, with no daily limit")

// The bin: the app moves notes there itself; the backend deletes for good.
await notes.update(lecture.id, { deleted_at: new Date().toISOString() })
const inBin = await notes.list({ filters: [{ column: "deleted_at", op: "is", value: "not_null" }] })
assert.deepEqual(inBin.map((n) => n.id), [lecture.id])
await call("DELETE", `/notes/${lecture.id}`)
await assert.rejects(client.storage.get(audio.id), "the recording goes with the note")
await call("DELETE", `/notes/${ink.id}`)
assert.equal((await client.table("note_pages").list()).length, 0)
await call("DELETE", `/notes/${typed.id}`)
assert.equal((await client.table("messages").list()).length, 2, "a chat across all notes outlives one note")
assert.equal((await client.table("decks").get(deck.id)).note_id, null, "the deck stays, unlinked")
step("deleted notes for good, with their pages and recording; the deck stays")

console.log("\nnotes smoke test passed")
