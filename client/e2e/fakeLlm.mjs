// A stand-in for the AI editor's model in the end-to-end tests: an
// OpenAI-compatible POST /v1/chat/completions that answers with an intent
// (server/services/assistant/intent.ts) picked from the user's words, using the
// room ids of the home summary in the prompt. Nothing real is called.
//   "sofa"     add a sofa to the living room
//   "armchair" add an armchair to the living room
//   "piano"    what: other (the server refuses it: not in the library)
//   "ideas"    suggest for the bedroom
//   "busy"     503, as Google's "high demand"
//
//   node e2e/fakeLlm.mjs <port>
import http from 'node:http'
import process from 'node:process'
import { Buffer } from 'node:buffer'

const port = Number(process.argv[2])

// The short id of the first room of a type in the summary ("r1 unnamed (living, 18 m²)").
const roomOf = (summary, type) => new RegExp(`(r\\d+) [^\\n]*\\(${type},`).exec(summary)?.[1]

function intentFor(prompt) {
  const words = /The user says: ([\s\S]*)$/.exec(prompt)?.[1].toLowerCase() ?? ''
  const living = roomOf(prompt, 'living')
  if (words.includes('sofa')) {
    return {
      action: 'add',
      what: 'sofa',
      room: living,
      reply: 'I added a sofa to the living room.',
    }
  }
  if (words.includes('armchair')) {
    return { action: 'add', what: 'armchair', room: living, reply: 'I added an armchair.' }
  }
  if (words.includes('piano')) {
    return { action: 'add', what: 'other', otherWhat: 'a piano', reply: 'I added a piano.' }
  }
  if (words.includes('ideas')) {
    return {
      action: 'suggest',
      room: roomOf(prompt, 'bedroom'),
      reply: 'Here are ideas for the bedroom.',
    }
  }
  return { action: 'none', reply: 'I can only change the furniture and rooms of your plan.' }
}

http
  .createServer((req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (req.method === 'GET' && req.url === '/status') return send(200, { status: 'ok' })
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      return send(404, { error: 'not found' })
    }
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      const prompt = body.messages.find((m) => m.role === 'user')?.content ?? ''
      if (prompt.toLowerCase().includes('the user says: busy')) {
        return send(503, { error: { message: 'The model is overloaded.' } })
      }
      const intent = intentFor(prompt)
      send(200, { choices: [{ message: { role: 'assistant', content: JSON.stringify(intent) } }] })
    })
  })
  .listen(port, '127.0.0.1')
