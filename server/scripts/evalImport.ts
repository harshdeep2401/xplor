// Runs detections through the floor-plan import, for the AI service's
// evaluation (Ai-service/eval/evaluate.py calls it; see evalImportFacts.ts).
//
//   (from server/) npx tsx scripts/evalImport.ts <input.json>
//
// Input:  { "detections": { "<key>": detection-v1, ... }, "roomNames": [...] }
// Output (stdout): { "plans": { "<key>": ImportFacts | null }, "roomNameTypes": { ... } }
import fs from 'fs'
import { evalImport, type EvalImportInput } from './evalImportFacts'

const file = process.argv[2]
if (!file) {
  console.error('Usage: npx tsx scripts/evalImport.ts <input.json>')
  process.exit(1)
}
const input = JSON.parse(fs.readFileSync(file, 'utf8')) as EvalImportInput
process.stdout.write(JSON.stringify(evalImport(input)))
