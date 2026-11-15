// A stand-in for the AI service in the end-to-end tests: answers
// POST /process-floor-plan with a fixed detection-v1 (a 4 × 3 m room) and
// refuses requests without the shared secret, like the real one. The image's file
// name steers it: "slow" takes 2.5 s, "blank" reports that no walls were found.
//
//   node e2e/fakeAiService.mjs <port> <secret>
import http from 'node:http'
import process from 'node:process'
import { Buffer } from 'node:buffer'
import { setTimeout } from 'node:timers'

const [port, secret] = [Number(process.argv[2]), process.argv[3]]

// Pixel coordinates: a 400 × 300 rectangle with a door in the south wall.
const detection = {
  walls: [
    { id: 'w1', startX: 0, startY: 0, endX: 400, endY: 0, thickness: 10 },
    { id: 'w2', startX: 400, startY: 0, endX: 400, endY: 300, thickness: 10 },
    { id: 'w3', startX: 400, startY: 300, endX: 0, endY: 300, thickness: 10 },
    { id: 'w4', startX: 0, startY: 300, endX: 0, endY: 0, thickness: 10 },
  ],
  rooms: [],
  doors: [{ id: 'd1', x: 200, y: 300, width: 40 }],
  windows: [],
}

http
  .createServer((req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (req.method === 'GET' && req.url === '/status') return send(200, { status: 'ok' })
    if (req.method === 'POST' && req.url === '/process-floor-plan') {
      if (req.headers.authorization !== `Bearer ${secret}`) {
        req.resume()
        return send(401, { detail: 'bad secret' })
      }
      const chunks = []
      req.on('data', (chunk) => chunks.push(chunk))
      req.on('end', () => {
        const filename =
          /filename="([^"]*)"/.exec(Buffer.concat(chunks).toString('latin1'))?.[1] ?? ''
        const answer = filename.includes('blank')
          ? { status: 'failed', error: 'No walls found in this image' }
          : {
              status: 'completed',
              detection,
              metadata: { imageWidth: 400, imageHeight: 300, processingTimeMs: 1, method: 'fake' },
            }
        setTimeout(() => send(200, answer), filename.includes('slow') ? 2500 : 0)
      })
      return
    }
    send(404, { detail: 'not found' })
  })
  .listen(port, '127.0.0.1')
