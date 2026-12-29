// End-to-end check of Qono against a running backend and Interlude project.
//
// A new learner signs up with the Interlude SDK (as the phone does), makes a
// deck through the Qono backend, reads its cards back through the SDK, reviews
// one, checks another learner cannot see it, and deletes it.
//
//   EXPO_PUBLIC_INTERLUDE_PROJECT_ID=... \
//   EXPO_PUBLIC_INTERLUDE_PUBLISHABLE_KEY=il_pk_... \
//   EXPO_PUBLIC_API_URL=http://localhost:4000 \
//   node scripts/smoke.mjs
import assert from "node:assert/strict"
import { createClient } from "interlude-sdk"

const env = (name, fallback) => {
  const v = process.env[name] ?? fallback
  if (!v) throw new Error(`set ${name}`)
  return v
}
const projectId = env("EXPO_PUBLIC_INTERLUDE_PROJECT_ID")
const publishableKey = env("EXPO_PUBLIC_INTERLUDE_PUBLISHABLE_KEY")
const api = env("EXPO_PUBLIC_API_URL", "http://localhost:4000")

const notes = `# The Cell

- A cell is the smallest unit of life that can replicate independently.
- Nucleus: the organelle that holds the cell's DNA
- Mitochondria are the organelles that release energy from glucose.
- Ribosomes: the sites where proteins are made
- The cell membrane controls what enters and leaves the cell.
Plant cells also have a rigid cell wall made of cellulose.`

async function learner(label) {
  const client = createClient({ projectId, publishableKey })
  const email = `smoke-${label}-${Date.now()}@example.com`
  await client.auth.signUp({ email, password: "smoke-password-123", displayName: label })
  const token = await client.auth.getAccessToken()
  const call = async (method, path, body) => {
    const res = await fetch(api + path, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    })
    const text = await res.text()
    const data = text ? JSON.parse(text) : null
    if (!res.ok) throw Object.assign(new Error(`${method} ${path}: ${res.status} ${text}`), { status: res.status, data })
    return data
  }
  return { client, call, id: client.auth.user.id }
}

const step = (msg) => console.log(`✓ ${msg}`)

const ada = await learner("ada")
step(`signed up ${ada.id}`)

const before = await ada.call("GET", "/allowance")
assert.equal(before.decks_today, 0)
step(`allowance: ${before.decks_today}/${before.daily_limit}, ai=${before.ai}`)

await assert.rejects(ada.call("POST", "/decks", { notes: "too short" }), (e) => e.status === 400)
step("short notes refused")

const deck = await ada.call("POST", "/decks", { notes, subject: "Biology" })
assert.ok(deck.card_count > 0, "deck has cards")
step(`deck "${deck.title}" by ${deck.generator}: ${deck.card_count} cards, ${deck.question_count} questions`)

const decks = await ada.client.table("decks").list({ filters: [{ column: "status", op: "eq", value: "ready" }] })
assert.deepEqual(decks.map((d) => d.id), [deck.id])
const cards = await ada.client.table("cards").list({
  filters: [{ column: "deck_id", op: "eq", value: deck.id }],
  orderBy: "position",
  order: "ASC",
})
assert.equal(cards.length, deck.card_count)
const questions = await ada.client.table("questions").list({ filters: [{ column: "deck_id", op: "eq", value: deck.id }] })
assert.equal(questions.length, deck.question_count)
step(`read back ${cards.length} cards and ${questions.length} questions through the SDK`)

const reviewed = await ada.call("POST", `/cards/${cards[0].id}/review`, { grade: "good" })
assert.equal(reviewed.interval_days, 1)
const again = await ada.call("POST", `/cards/${cards[0].id}/review`, { grade: "good" })
assert.equal(again.interval_days, 3)
const reviews = await ada.client.table("reviews").list()
assert.equal(reviews.length, 2)
step(`reviewed a card twice: due in ${again.interval_days} days, ${reviews.length} reviews logged`)

const due = await ada.client.table("cards").summarize({
  measure: "count",
  filters: [{ column: "due_at", op: "lte", value: new Date().toISOString() }],
})
assert.equal(Number(due.groups[0].value), cards.length - 1)
step(`${due.groups[0].value} cards due now`)

const eve = await learner("eve")
assert.equal((await eve.client.table("decks").list()).length, 0)
assert.equal((await eve.client.table("cards").list()).length, 0)
await assert.rejects(eve.call("POST", `/cards/${cards[0].id}/review`, { grade: "easy" }), (e) => e.status === 404)
await assert.rejects(eve.call("DELETE", `/decks/${deck.id}`), (e) => e.status === 404)
step("another learner sees nothing and can touch nothing")

if (!before.ai) {
  await assert.rejects(ada.call("POST", `/cards/${cards[0].id}/explain`, {}), (e) => e.status === 400)
  step("explain refused without AI")
} else {
  const { explanation } = await ada.call("POST", `/cards/${cards[0].id}/explain`, {})
  assert.ok(explanation.length > 20)
  step(`explained: ${explanation.slice(0, 60)}…`)
}

// A 1×1 PNG, uploaded by Ada as herself.
const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="), (c) => c.charCodeAt(0))
const photo = await ada.client.storage.upload(new Blob([png], { type: "image/png" }), { fileName: "page.png" })
step(`uploaded a page photo as the learner (${photo.id})`)
if (before.ai) {
  await assert.rejects(eve.call("POST", "/decks", { photo_id: photo.id }), (e) => e.status === 404)
  step("another learner cannot make a deck from it")
} else {
  await assert.rejects(ada.call("POST", "/decks", { photo_id: photo.id }), (e) => e.status === 400 && /photos needs AI/.test(e.message))
  step("photo decks refused without AI, before counting against the allowance")
}
await ada.client.storage.delete(photo.id)

await ada.call("DELETE", `/decks/${deck.id}`)
assert.equal((await ada.client.table("decks").list()).length, 0)
assert.equal((await ada.client.table("cards").list()).length, 0)
assert.equal((await ada.client.table("questions").list()).length, 0)
assert.equal((await ada.client.table("reviews").list()).length, 0)
step("deleted the deck with its cards, questions and reviews")

const after = await ada.call("GET", "/allowance")
assert.equal(after.decks_today, 1, "deleting a deck does not refund the allowance")
// Deleting an account erases that learner's rows and files, then the login.
const mine = async (who) => {
  const tables = ["decks", "cards", "questions", "subjects"]
  return Promise.all(tables.map(async (name) => (await who.client.table(name).list()).length))
}
for (const who of [ada, eve]) {
  const id = who.client.auth.user.id
  await who.client.table("subjects").insert({ owner_id: id, name: "Biology", color: "#5E9C76" })
  await who.client.storage.upload(new Blob([png], { type: "image/png" }), { fileName: "left.png" })
}
const eves = await mine(eve)
await ada.call("DELETE", "/account")
assert.deepEqual(await mine(ada), [0, 0, 0, 0])
assert.equal((await ada.client.storage.list()).length, 0)
assert.deepEqual(await mine(eve), eves)
assert.equal((await eve.client.storage.list()).length, 1)
step("erased the learner's data, and nobody else's")
await ada.client.auth.deleteAccount()
assert.equal(ada.client.auth.user, null)
await assert.rejects(ada.call("GET", "/allowance"), (e) => e.status === 401)
step("deleted the login")
await eve.call("DELETE", "/account")
await eve.client.auth.deleteAccount()

console.log("\nsmoke test passed")
