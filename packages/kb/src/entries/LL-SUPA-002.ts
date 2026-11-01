import { KbEntry } from "../schema";

export const LL_SUPA_002: KbEntry = {
  id: "LL-SUPA-002",
  title: "Supabase storage bucket unauthenticated public listing",
  category: "Storage",
  defaultSeverity: "high",
  plainEnglishExplanation:
    "A Supabase storage bucket allows unauthenticated visitors to list all stored objects and files without logging in.",
  realisticConsequence:
    "An attacker can enumerate every file stored in this bucket (such as user uploads, invoices, receipts, or confidential attachments) even if individual download links were not explicitly published.",
  howItHappensInAiApps:
    "When creating storage buckets in Supabase, AI builders frequently check 'Public bucket' or configure blanket RLS policies (`FOR SELECT USING (true)`) on `storage.objects` so images display easily during prototyping.",
  severityLogic:
    "High. Public bucket listing exposes directory structures and filenames of all user and application assets to any visitor.",
  fixSteps: [
    "Open the Supabase dashboard and go to Storage > Configuration.",
    "Select the affected bucket and turn off 'Public bucket' if the contents should be restricted.",
    "Navigate to Storage > Policies and configure granular SELECT policies on `storage.objects` requiring authentication or owner verification.",
    "Verify with an unauthenticated probe that object listing requests return 401 or 403 Forbidden.",
  ],
  preventionChecklist: [
    "Only make storage buckets public if every file inside is genuinely intended for public distribution (e.g., website logos).",
    "Separate public assets (avatars, logos) into distinct buckets from private user documents.",
    "Review RLS policies on `storage.objects` regularly.",
  ],
  fixPromptTemplates: {
    lovable:
      "In this Lovable project, secure the Supabase storage bucket '{{bucketName}}'. Ensure unauthenticated users cannot list all bucket objects. Configure storage RLS policies in SQL: `CREATE POLICY \"Restrict listing\" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = '{{bucketName}}' AND ...);`. Show the migration diff and explain how authenticated users access their files.",
    bolt: "Secure the Supabase storage bucket '{{bucketName}}' in this Bolt project. Update storage policies so unauthenticated visitors cannot query the object list endpoint. Ensure uploads and downloads remain functional for authorized users, and display the policy migration SQL.",
    cursor:
      "In this Cursor workspace, restrict public listing on the Supabase bucket '{{bucketName}}'. Verify whether the bucket should remain public or private. Apply row-level security policies to `storage.objects` preventing unauthenticated directory traversal, and provide the SQL migration.",
    v0: "Update the storage configuration for Supabase bucket '{{bucketName}}' in this v0 app. Prevent public enumeration of bucket files while allowing authorized users to retrieve their own assets. Show the SQL policy changes and client usage.",
    any_agent:
      "Remediate public object listing on Supabase bucket '{{bucketName}}': (1) Disable public bucket status if containing sensitive assets. (2) Apply restrictive RLS policies on `storage.objects` for SELECT queries. (3) Confirm public listing returns 401/403. Provide the migration script.",
  },
};

