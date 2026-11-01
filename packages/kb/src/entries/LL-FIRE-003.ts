import { KbEntry } from "../schema";

export const LL_FIRE_003: KbEntry = {
  id: "LL-FIRE-003",
  title: "Open Firebase Storage rules permit public file enumeration",
  category: "Storage",
  defaultSeverity: "high",
  plainEnglishExplanation:
    "Your Firebase Storage security rules permit anyone on the internet to list all files and folders stored in your cloud bucket.",
  realisticConsequence:
    "An attacker can list every uploaded document, photo, backup, or attachment stored in your Firebase bucket, exposing private file names and metadata.",
  howItHappensInAiApps:
    "Default storage rules generated during development often specify `match /{allPaths=**} { allow read, write: if true; }`, allowing global read and listing access across the whole bucket.",
  severityLogic:
    "High. Unauthenticated file listing allows systematic enumeration of all user and system files in storage.",
  fixSteps: [
    "Open the Firebase Console and navigate to Storage > Rules.",
    "Inspect `storage.rules` and replace open read rules with authenticated conditions (`allow read: if request.auth != null;`).",
    "Scope user upload paths to `match /users/{userId}/{allPaths=**} { allow read: if request.auth != null && request.auth.uid == userId; }`.",
    "Publish the rules and verify that querying the storage REST listing endpoint returns 401 or 403.",
  ],
  preventionChecklist: [
    "Never deploy blanket `allow read: if true;` rules in Firebase Storage.",
    "Store public website assets in a dedicated CDN or static host rather than opening your entire application storage bucket.",
    "Audit storage access logs using Google Cloud Logging.",
  ],
  fixPromptTemplates: {
    lovable:
      "In this Lovable project, update `storage.rules` to prevent unauthenticated file listing. Restrict read operations to authenticated users or specific asset paths: `rules_version = '2';\nservice firebase.storage {\n  match /b/{bucket}/o {\n    match /{allPaths=**} {\n      allow read: if request.auth != null;\n    }\n  }\n}`. Show the updated storage.rules file.",
    bolt: "Secure Firebase Storage rules in this Bolt application. Block anonymous file listing while preserving access for signed-in users. Display the updated rules.",
    cursor:
      "In this Cursor workspace, update `storage.rules` to disallow public unauthenticated listing of bucket objects. Ensure authenticated downloads continue to work properly, and show the diff.",
    v0: "Update the storage rules in this v0 app to prevent public file listing. Require valid user authentication for bucket read requests. Show the diff.",
    any_agent:
      "Remediate open Firebase Storage rules: (1) Replace global public read rules with authenticated conditions. (2) Restrict user files to their respective user ID folders. (3) Verify unauthenticated listing returns 401/403. Provide the updated rules.",
  },
};

