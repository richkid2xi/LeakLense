import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { SECRET_RULES } from '../packages/detectors/src/secrets/index.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const assetsDir = path.resolve(__dirname, '../apps/web/dist/assets')

if (!fs.existsSync(assetsDir)) {
  console.log('No assets directory found at:', assetsDir)
  process.exit(0)
}

const files = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'))
console.log(`Auditing ${files.length} production JavaScript bundles for exposed secrets...`)

let detected = 0
for (const file of files) {
  const code = fs.readFileSync(path.join(assetsDir, file), 'utf8')
  for (const rule of SECRET_RULES) {
    rule.pattern.lastIndex = 0
    const matches = code.match(rule.pattern)
    if (matches) {
      for (const m of matches) {
        if (rule.ignored && rule.ignored(m, code, 0)) continue
        if (rule.contextCheck && !rule.contextCheck(m, code, 0).match) continue
        console.warn(`[WARNING] Candidate secret matching ${rule.id} found in ${file}`)
        detected++
      }
    }
  }
}

if (detected === 0) {
  console.log('PASS: Zero unmasked secrets detected in production client bundles.')
} else {
  console.warn(`FAIL: ${detected} candidate secrets detected in client bundle!`)
}
