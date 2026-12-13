// A stand-in OpenAI-compatible AI server for end-to-end tests: it answers
// each kind of request Qono makes with a fixed, valid reply, instantly and
// for free. Point the backend at it with
//
//   AIBaseURL: "http://localhost:4100/v1"
//   AIModel: "fake-model"
//   AIVisionModel: "fake-model"
//   TranscribeModel: "fake-whisper"
//
// in .secrets.local.cue, then run `node scripts/fake-ai.mjs`.
import http from "node:http"

const deck = {
  title: "The Cell",
  subject: "Biology",
  summary: "Cells are the unit of life.",
  cards: [
    { front: "What is the nucleus?", back: "The organelle that holds the cell's DNA." },
    { front: "What do mitochondria do?", back: "Release energy from glucose." },
    { front: "What does the cell membrane do?", back: "Controls what enters and leaves the cell." },
  ],
  questions: [
    {
      prompt: "Which organelle releases energy?",
      choices: ["Nucleus", "Mitochondria", "Ribosome", "Cell wall"],
      answer_index: 1,
      explanation: "Mitochondria release energy from glucose.",
    },
  ],
}

function reply(system, messages) {
  if (system.includes("turn them into a deck")) return JSON.stringify(deck)
  if (system.includes("study guide")) return "Cells are the unit of life.\n\n## Parts\n\n- **Nucleus**: holds DNA\n\n## Check yourself\n\n- What does the nucleus hold?"
  if (system.includes("transcribe handwritten")) return "# Cells\n- Nucleus: holds DNA\n- Mitochondria release energy"
  if (system.includes("numbered sources")) return "Mitochondria release energy from glucose [1]."
  if (system.includes("did not understand")) return "Think of mitochondria as the cell's power station."
  return "ok"
}

http
  .createServer((req, res) => {
    let body = ""
    req.on("data", (c) => (body += c))
    req.on("end", () => {
      res.setHeader("content-type", "application/json")
      if (req.url === "/v1/audio/transcriptions") {
        res.setHeader("content-type", "text/plain")
        return res.end("Today we cover the cell. The nucleus holds DNA. Mitochondria release energy.")
      }
      if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: "fake-model" }, { id: "fake-whisper" }] }))
      if (req.url !== "/v1/chat/completions") {
        res.statusCode = 404
        return res.end("{}")
      }
      const { messages } = JSON.parse(body)
      const system = messages.find((m) => m.role === "system")?.content ?? ""
      res.end(JSON.stringify({ choices: [{ message: { content: reply(system, messages) }, finish_reason: "stop" }] }))
    })
  })
  .listen(4100, () => console.log("fake AI on http://localhost:4100/v1"))
