import { createHash } from 'node:crypto'
import type { Finding } from '@leaklens/shared'
import { isTruncatedOrTimeout, type SafeResponse } from '@leaklens/security'
import type { CheckRunResult, Detector, DetectorContext } from '../types'
import { discoverBaas, DISCOVERY_LIMITS } from './discovery'

export const storageDetector: Detector = {
  id: 'LL-CHECK-STORAGE',
  version: '2.0.0',
  riskTier: 'high',
  enabled: true,
  title: 'Public storage buckets',
  category: 'Storage',

  async run(context: DetectorContext): Promise<CheckRunResult> {
    const discovery = discoverBaas(context.html, context.assetBodies)
    const storageDiscovery = discovery.storage

    const allBuckets = [
      ...storageDiscovery.s3Buckets,
      ...storageDiscovery.gcsBuckets,
    ].slice(0, DISCOVERY_LIMITS.maxBuckets)

    if (allBuckets.length === 0) {
      return {
        checkId: 'LL-CHECK-STORAGE',
        title: 'Public storage buckets',
        status: 'not_applicable',
        reason: 'No public cloud storage buckets were referenced in application assets.',
        findings: [],
      }
    }

    const findings: Finding[] = []
    let testsRan = 0
    let denials = 0
    let truncationReason: string | undefined

    for (const b of allBuckets) {
      const probeUrl = `${b.bucketUrl}?max-keys=1`
      testsRan += 1
      try {
        let res: SafeResponse
        if (context.fetchDerivedTarget) {
          res = await context.fetchDerivedTarget(probeUrl, undefined, {
            method: 'GET',
            expectedProvider: 'storage',
            auditLogger: context.auditLogger,
          })
        } else {
          res = await context.fetchText(probeUrl)
        }

        // An XML response containing <ListBucketResult> indicates public directory listing
        const isXmlListing =
          res.status === 200 &&
          (res.body.includes('<ListBucketResult') ||
            (res.body.includes('<Contents>') && res.body.includes('<Key>')))

        if (isXmlListing) {
          findings.push({
            id: `finding-${createHash('sha256').update(`LL-CHECK-STORAGE:${b.provider}:${b.bucketName}`).digest('hex').slice(0, 16)}`,
            type: 'LL-STOR-001',
            ruleVersion: '2.0.0',
            severity: 'high',
            confidence: 'high',
            status: 'open',
            location: b.bucketUrl,
            title: `Public ${b.provider.toUpperCase()} storage bucket '${b.bucketName}' permits unauthenticated listing`,
            meaning: `Cloud storage bucket '${b.bucketName}' allows any visitor to request an XML listing of all stored files.`,
            why: `Public enumeration reveals file paths, backups, and user uploads. No files were opened or downloaded.`,
            maskedEvidence: {
              location: b.bucketUrl,
              summary: `Bucket '${b.bucketName}' returned an XML directory listing to unauthenticated requests.`,
              kind: 'bucket',
            },
            technicalSteps: [
              `Log in to the ${b.provider === 's3' ? 'AWS' : 'Google Cloud'} console.`,
              `Navigate to bucket '${b.bucketName}'.`,
              `Enable Block Public Access and remove open listing permissions (s3:ListBucket or allUsers Reader).`,
            ],
            verificationSteps: [
              `Send unauthenticated GET request to ${probeUrl}.`,
              'Verify response status is 403 Forbidden.',
            ],
            references: [
              {
                title: `${b.provider === 's3' ? 'AWS S3' : 'GCS'} Bucket Access Controls`,
                url:
                  b.provider === 's3'
                    ? 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html'
                    : 'https://cloud.google.com/storage/docs/access-control',
              },
            ],
            metadata: {
              provider: b.provider === 's3' ? 'Amazon S3' : 'Google Cloud Storage',
              bucketName: b.bucketName,
            },
          })
        } else if (res.status === 401 || res.status === 403 || res.body.includes('AccessDenied')) {
          denials += 1
        }
      } catch (err: unknown) {
        const check = isTruncatedOrTimeout(err)
        truncationReason = check.reason
      }
    }

    if (findings.length > 0) {
      return {
        checkId: 'LL-CHECK-STORAGE',
        title: 'Public storage buckets',
        status: 'issue_found',
        reason: `Found ${findings.length} publicly readable storage bucket(s) among ${testsRan} identified bucket(s).`,
        findings,
      }
    }

    if (testsRan > 0 && denials === testsRan) {
      return {
        checkId: 'LL-CHECK-STORAGE',
        title: 'Public storage buckets',
        status: 'passed',
        reason: `All identified storage buckets (${testsRan}) rejected unauthenticated listing.`,
        findings: [],
      }
    }

    return {
      checkId: 'LL-CHECK-STORAGE',
      title: 'Public storage buckets',
      status: 'could_not_test',
      reason: truncationReason || `Tested ${testsRan} bucket(s); access was inconclusive.`,
      findings: [],
    }
  },
}

