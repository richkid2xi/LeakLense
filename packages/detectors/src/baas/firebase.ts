import { createHash } from 'node:crypto'
import type { Finding, FindingSeverity } from '@leaklens/shared'
import { isTruncatedOrTimeout, type SafeResponse } from '@leaklens/security'
import type { CheckRunResult, Detector, DetectorContext } from '../types'
import { discoverBaas, DISCOVERY_LIMITS } from './discovery'

const SENSITIVE_KEY_PATTERN =
  /(?:^|_)(?:user|order|payment|account|customer|token|secret|profile|auth|card|ssn|billing|invoice)(?:$|_|s)/i

export const firebaseDetector: Detector = {
  id: 'LL-CHECK-FIREBASE',
  version: '2.0.0',
  riskTier: 'high',
  enabled: true,
  title: 'Open Firebase database rules (when Firebase is detected)',
  category: 'Database',

  async run(context: DetectorContext): Promise<CheckRunResult> {
    const discovery = discoverBaas(context.html, context.assetBodies)
    const fb = discovery.firebase

    const hasFirebaseSignal =
      fb.detected || context.detectedTechnologies.includes('Firebase')

    if (!hasFirebaseSignal) {
      return {
        checkId: 'LL-CHECK-FIREBASE',
        title: 'Open Firebase database rules (when Firebase is detected)',
        status: 'not_applicable',
        reason: 'Firebase was not detected in this application.',
        findings: [],
      }
    }

    const hasEndpoints =
      fb.databaseUrls.length > 0 ||
      (fb.projectIds.length > 0 && fb.collectionNames.length > 0) ||
      fb.storageBuckets.length > 0

    if (!hasEndpoints) {
      return {
        checkId: 'LL-CHECK-FIREBASE',
        title: 'Open Firebase database rules (when Firebase is detected)',
        status: 'could_not_test',
        reason:
          'Firebase detected, but no database endpoints or collections could be identified in public bundle.',
        findings: [],
      }
    }

    const findings: Finding[] = []
    let testsRan = 0
    let denials = 0
    let truncationReason: string | undefined

    // 1. Probe Realtime Database URLs: GET <databaseURL>/.json?shallow=true
    for (const dbUrl of fb.databaseUrls) {
      const probeUrl = `${dbUrl}/.json?shallow=true`
      testsRan += 1
      try {
        let res: SafeResponse
        if (context.fetchDerivedTarget) {
          res = await context.fetchDerivedTarget(probeUrl, undefined, {
            method: 'GET',
            expectedProvider: 'firebase',
            auditLogger: context.auditLogger,
          })
        } else {
          res = await context.fetchText(probeUrl)
        }

        if (res.status === 200) {
          try {
            const data = JSON.parse(res.body)
            if (data && typeof data === 'object' && !Array.isArray(data)) {
              const keys = Object.keys(data).slice(0, 10)
              if (keys.length > 0) {
                const hasSensitiveKeys = keys.some(k => SENSITIVE_KEY_PATTERN.test(k))
                const severity: FindingSeverity = hasSensitiveKeys ? 'critical' : 'high'

                findings.push({
                  id: `finding-${createHash('sha256').update(`LL-CHECK-FIREBASE:rtdb:${dbUrl}`).digest('hex').slice(0, 16)}`,
                  type: 'LL-FIRE-001',
                  ruleVersion: '2.0.0',
                  severity,
                  confidence: 'high',
                  status: 'open',
                  location: probeUrl,
                  title: 'Open Firebase Realtime Database rules allow unauthenticated public reading',
                  meaning:
                    'Your Firebase Realtime Database security rules permit anyone on the internet to read database nodes without signing in.',
                  why: `Anyone can query ${dbUrl}/.json and dump data. Discarded values immediately and recorded at most 10 top-level key names. Top-level nodes found: ${keys.join(', ')}`,
                  maskedEvidence: {
                    location: probeUrl,
                    summary: `Realtime database returned open keys: ${keys.join(', ')}`,
                    kind: 'table',
                    columnNames: keys,
                  },
                  technicalSteps: [
                    'Open the Firebase Console > Realtime Database > Rules.',
                    'Replace open read rules with authenticated controls: { ".read": "auth != null" }.',
                    'Scope permissions to specific subtrees requiring authorization.',
                  ],
                  verificationSteps: [
                    `Query ${probeUrl} without credentials.`,
                    'Confirm response status is 401 Permission Denied.',
                  ],
                  references: [
                    {
                      title: 'Firebase Realtime Database Security Rules',
                      url: 'https://firebase.google.com/docs/database/security',
                    },
                  ],
                  metadata: {
                    provider: 'Firebase Realtime Database',
                    databaseUrl: dbUrl,
                    topLevelKeys: keys,
                  },
                })
              } else {
                denials += 1
              }
            } else {
              denials += 1
            }
          } catch {
            denials += 1
          }
        } else if (res.status === 401 || res.status === 403) {
          denials += 1
        }
      } catch (err: unknown) {
        const check = isTruncatedOrTimeout(err)
        truncationReason = check.reason
      }
    }

    // 2. Probe Firestore collections: GET https://firestore.googleapis.com/v1/projects/<projectId>/databases/(default)/documents/<collection>?pageSize=1
    for (const projectId of fb.projectIds) {
      for (const col of fb.collectionNames.slice(0, DISCOVERY_LIMITS.maxCollections)) {
        const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${encodeURIComponent(col)}?pageSize=1`
        testsRan += 1
        try {
          let res: SafeResponse
          if (context.fetchDerivedTarget) {
            res = await context.fetchDerivedTarget(firestoreUrl, undefined, {
              method: 'GET',
              expectedProvider: 'firebase',
              auditLogger: context.auditLogger,
            })
          } else {
            res = await context.fetchText(firestoreUrl)
          }

          if (res.status === 200) {
            try {
              const data = JSON.parse(res.body)
              if (data?.documents && Array.isArray(data.documents) && data.documents.length > 0) {
                const firstDoc = data.documents[0]
                const fieldNames = firstDoc?.fields ? Object.keys(firstDoc.fields) : []
                const hasSensitiveFields = fieldNames.some(f => SENSITIVE_KEY_PATTERN.test(f))
                const severity: FindingSeverity = hasSensitiveFields ? 'critical' : 'high'

                findings.push({
                  id: `finding-${createHash('sha256').update(`LL-CHECK-FIREBASE:firestore:${projectId}:${col}`).digest('hex').slice(0, 16)}`,
                  type: 'LL-FIRE-002',
                  ruleVersion: '2.0.0',
                  severity,
                  confidence: 'high',
                  status: 'open',
                  location: firestoreUrl,
                  title: `Open Firestore collection '${col}' readable without authentication`,
                  meaning: `Cloud Firestore collection '${col}' allows unauthenticated users to read documents via the public REST API.`,
                  why: `External visitors can query documents without signing in. Field values were discarded immediately. Fields identified: ${fieldNames.join(', ') || 'none'}`,
                  maskedEvidence: {
                    location: firestoreUrl,
                    summary: `Collection '${col}' returned documents. Field names: ${fieldNames.join(', ') || 'none'}`,
                    kind: 'table',
                    columnNames: fieldNames,
                  },
                  technicalSteps: [
                    'Open the Firebase Console > Firestore Database > Rules.',
                    `Update firestore.rules to require authentication for collection '${col}'.`,
                    `Ensure match /${col}/{doc} { allow read: if request.auth != null; } is enforced.`,
                  ],
                  verificationSteps: [
                    `Send unauthenticated GET request to ${firestoreUrl}.`,
                    'Verify status returns 403 or PERMISSION_DENIED error.',
                  ],
                  references: [
                    {
                      title: 'Firestore Security Rules',
                      url: 'https://firebase.google.com/docs/firestore/security/get-started',
                    },
                  ],
                  metadata: {
                    provider: 'Cloud Firestore',
                    projectId,
                    collection: col,
                    fields: fieldNames,
                  },
                })
              } else {
                denials += 1
              }
            } catch {
              denials += 1
            }
          } else if (res.status === 401 || res.status === 403) {
            denials += 1
          }
        } catch (err: unknown) {
          const check = isTruncatedOrTimeout(err)
          truncationReason = check.reason
        }
      }
    }

    // 3. Probe Firebase Storage: GET https://firebasestorage.googleapis.com/v0/b/<storageBucket>/o?maxResults=1
    for (const sb of fb.storageBuckets.slice(0, DISCOVERY_LIMITS.maxBuckets)) {
      const storageUrl = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(sb)}/o?maxResults=1`
      testsRan += 1
      try {
        let res: SafeResponse
        if (context.fetchDerivedTarget) {
          res = await context.fetchDerivedTarget(storageUrl, undefined, {
            method: 'GET',
            expectedProvider: 'firebase',
            auditLogger: context.auditLogger,
          })
        } else {
          res = await context.fetchText(storageUrl)
        }

        if (res.status === 200) {
          try {
            const data = JSON.parse(res.body)
            if (data?.items && Array.isArray(data.items) && data.items.length > 0) {
              findings.push({
                id: `finding-${createHash('sha256').update(`LL-CHECK-FIREBASE:storage:${sb}`).digest('hex').slice(0, 16)}`,
                type: 'LL-FIRE-003',
                ruleVersion: '2.0.0',
                severity: 'high',
                confidence: 'high',
                status: 'open',
                location: storageUrl,
                title: `Open Firebase Storage rules permit public file enumeration for bucket '${sb}'`,
                meaning: `Unauthenticated visitors can list the contents of your Firebase Storage bucket '${sb}'.`,
                why: `Public enumeration reveals file names, directory layouts, and private user uploads. No files were downloaded.`,
                maskedEvidence: {
                  location: storageUrl,
                  summary: `Firebase storage bucket '${sb}' permitted public object listing.`,
                  kind: 'bucket',
                },
                technicalSteps: [
                  'Open the Firebase Console > Storage > Rules.',
                  'Update storage.rules so read access requires authentication.',
                ],
                verificationSteps: [
                  `Send unauthenticated request to ${storageUrl}.`,
                  'Verify status returns 401 or 403 Forbidden.',
                ],
                references: [
                  {
                    title: 'Firebase Storage Security Rules',
                    url: 'https://firebase.google.com/docs/storage/security',
                  },
                ],
                metadata: {
                  provider: 'Firebase Storage',
                  storageBucket: sb,
                },
              })
            } else {
              denials += 1
            }
          } catch {
            denials += 1
          }
        } else if (res.status === 401 || res.status === 403) {
          denials += 1
        }
      } catch (err: unknown) {
        const check = isTruncatedOrTimeout(err)
        truncationReason = check.reason
      }
    }

    if (findings.length > 0) {
      return {
        checkId: 'LL-CHECK-FIREBASE',
        title: 'Open Firebase database rules (when Firebase is detected)',
        status: 'issue_found',
        reason: `Found ${findings.length} open Firebase database/storage exposures among ${testsRan} identified endpoints.`,
        findings,
      }
    }

    if (testsRan > 0 && denials === testsRan) {
      return {
        checkId: 'LL-CHECK-FIREBASE',
        title: 'Open Firebase database rules (when Firebase is detected)',
        status: 'passed',
        reason: `No open Firebase database or storage rules detected among ${testsRan} identified endpoints.`,
        findings: [],
      }
    }

    return {
      checkId: 'LL-CHECK-FIREBASE',
      title: 'Open Firebase database rules (when Firebase is detected)',
      status: 'could_not_test',
      reason:
        truncationReason ||
        `Tested ${testsRan} endpoints; access was inconclusive.`,
      findings: [],
    }
  },
}

