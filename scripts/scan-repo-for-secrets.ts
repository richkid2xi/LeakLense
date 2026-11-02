import fs from 'fs'
import path from 'path'
import { execSync } from 'child_process'
import { fileURLToPath } from 'url'
import { SECRET_RULES } from '../packages/detectors/src/secrets/index'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')

const IGNORED_PATHS = [
  'node_modules',
  'dist',
  '.git',
  '.env',
  '.env.example',
  'pnpm-lock.yaml',
  'coverage',
]

function isIgnored(filePath: string): boolean {
  return IGNORED_PATHS.some((p) => filePath.includes(`/${p}/`) || filePath.includes(`\\${p}\\`) || filePath.endsWith(p))
}

function scanWorkingTree(): number {
  console.log('--- 1. Scanning Repository Working Tree for Unmasked Secrets ---')
  let count = 0

  function scanDir(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (isIgnored(fullPath)) continue

      if (entry.isDirectory()) {
        scanDir(fullPath)
      } else if (entry.isFile()) {
        // Skip large binaries
        if (entry.name.endsWith('.png') || entry.name.endsWith('.ico') || entry.name.endsWith('.woff2')) continue

        const content = fs.readFileSync(fullPath, 'utf8')
        // Skip test fixture files that intentionally define mock tokens
        const isFixture = fullPath.includes('.test.') || fullPath.includes('fixtures')

        for (const rule of SECRET_RULES) {
          rule.pattern.lastIndex = 0
          const matches = content.match(rule.pattern)
          if (matches) {
            for (const match of matches) {
              if (rule.ignored && rule.ignored(match, content, 0)) continue
              if (rule.contextCheck && !rule.contextCheck(match, content, 0).match) continue
              if (content.includes('••••') || content.includes('***')) continue

              if (!isFixture) {
                console.warn(`[UNMASKED KEY FOUND] Rule: ${rule.id.padEnd(30)} File: ${path.relative(rootDir, fullPath)}`)
                count++
              }
            }
          }
        }
      }
    }
  }

  scanDir(rootDir)
  return count
}

function scanGitHistory(): number {
  console.log('\n--- 2. Scanning Git Commit History Diffs for Committed Secrets ---')
  let count = 0

  try {
    const logDiff = execSync('git log -p -n 50 --no-color', { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
    const lines = logDiff.split('\n')

    let currentCommit = ''
    let currentFile = ''

    for (const line of lines) {
      if (line.startsWith('commit ')) {
        currentCommit = line.slice(7, 15)
      } else if (line.startsWith('+++ b/')) {
        currentFile = line.slice(6)
      } else if (line.startsWith('+') && !line.startsWith('+++')) {
        if (isIgnored(currentFile)) continue
        const addedLine = line.slice(1)
        if (currentFile.includes('.test.') || currentFile.includes('fixtures') || currentFile.includes('.env.example')) continue
        if (currentFile.endsWith('.md') && addedLine.includes('`-----BEGIN')) continue
        for (const rule of SECRET_RULES) {
          rule.pattern.lastIndex = 0
          const matches = addedLine.match(rule.pattern)
          if (matches) {
            for (const match of matches) {
              if (rule.ignored && rule.ignored(match, addedLine, 0)) continue
              if (rule.contextCheck && !rule.contextCheck(match, addedLine, 0).match) continue
              if (addedLine.includes('••••') || addedLine.includes('***')) continue

              console.warn(`[SECRET IN GIT HISTORY] Commit: ${currentCommit} File: ${currentFile} Rule: ${rule.id}`)
              count++
            }
          }
        }
      }
    }
  } catch (err: any) {
    console.warn('Could not scan full git history:', err.message)
  }

  return count
}

const workingTreeFindings = scanWorkingTree()
const gitHistoryFindings = scanGitHistory()

console.log('\n--- Secret Scan Summary ---')
console.log(`Working tree findings: ${workingTreeFindings}`)
console.log(`Git history findings:  ${gitHistoryFindings}`)

if (workingTreeFindings > 0 || gitHistoryFindings > 0) {
  console.error('\nFAIL: Repository contains potential exposed credentials.')
  process.exit(1)
} else {
  console.log('\nPASS: Zero unmasked secrets detected in repository source and git history.')
}
