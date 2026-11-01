import { KbEntry } from "../schema";

export const LL_STOR_001: KbEntry = {
  id: "LL-STOR-001",
  title: "Public cloud storage bucket listing allowed (Amazon S3 / Google Cloud Storage)",
  category: "Storage",
  defaultSeverity: "high",
  plainEnglishExplanation:
    "An Amazon S3 or Google Cloud Storage bucket referenced in your application assets allows unauthenticated public listing of all stored objects.",
  realisticConsequence:
    "Anyone can request the root XML listing of your storage bucket, revealing the complete inventory of all files, directory hierarchies, backups, logs, and sensitive customer data stored within.",
  howItHappensInAiApps:
    "Developers or automated infrastructure scripts often grant `AllUsers` or `AuthenticatedUsers` (which includes any AWS account) `s3:ListBucket` or `Storage Object Viewer` permissions to make asset hosting convenient.",
  severityLogic:
    "High. Public bucket listing exposes sensitive object names, directory structure, and enables rapid data scraping.",
  fixSteps: [
    "Log in to the AWS or Google Cloud console and navigate to the affected bucket.",
    "For AWS S3: Enable 'Block Public Access' at the bucket level. Review the Bucket Policy and Access Control List (ACL) to remove any `s3:ListBucket` permissions granted to `Everyone` or `Any AWS user`.",
    "For Google Cloud Storage: Remove `allUsers` from the `Storage Object Viewer` or `Storage Legacy Bucket Reader` roles in the bucket Permissions tab. Enable Public Access Prevention.",
    "Verify that sending an unauthenticated GET request to `https://<bucket>.s3.amazonaws.com/?max-keys=1` returns HTTP 403 Forbidden.",
  ],
  preventionChecklist: [
    "Enable S3 Block Public Access on all accounts and buckets by default.",
    "Serve static public media through a CDN (like Cloudflare or CloudFront with Origin Access Control) rather than making bucket listing public.",
    "Use AWS Config or GCP Security Command Center to detect public buckets automatically.",
  ],
  fixPromptTemplates: {
    lovable:
      "In this Lovable project, update cloud storage configuration for bucket '{{bucketName}}'. Ensure public unauthenticated listing is blocked. Provide Terraform or AWS CLI commands to enable S3 Block Public Access and remove open `s3:ListBucket` permissions: `aws s3api put-public-access-block --bucket {{bucketName}} --public-access-block-configuration \"BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true\"`. Explain the steps.",
    bolt: "Provide the configuration steps to block public listing on cloud storage bucket '{{bucketName}}' in this Bolt project. Show how to configure bucket policies so only authorized application services can read objects.",
    cursor:
      "In this Cursor workspace, document the fix for open cloud storage bucket '{{bucketName}}'. Provide the AWS or GCP IAM commands to disable public listing while maintaining application read access via pre-signed URLs or CDN.",
    v0: "Provide instructions and infrastructure configuration to disable public object listing on cloud storage bucket '{{bucketName}}' in this v0 app. Show how to enforce private bucket settings.",
    any_agent:
      "Remediate public cloud bucket listing for '{{bucketName}}': (1) Enable Block Public Access / Public Access Prevention. (2) Remove open listing permissions (`s3:ListBucket` or `allUsers` reader). (3) Verify unauthenticated queries return 403. Provide the command snippet.",
  },
};

