import { KbEntry } from "../schema";

export const LL_FIRE_002: KbEntry = {
  id: "LL-FIRE-002",
  title: "Open Firestore collection readable without authentication",
  category: "Database",
  defaultSeverity: "high",
  plainEnglishExplanation:
    "A Cloud Firestore collection in your project allows unauthenticated visitors to read documents directly via the REST API.",
  realisticConsequence:
    "An external user can query your Firestore collections and retrieve all stored documents, including private profiles, activity logs, and business data.",
  howItHappensInAiApps:
    "AI tools generating `firestore.rules` frequently scaffold rules in test mode: `match /{document=**} { allow read, write: if true; }` or `allow read: if true;` so client components can fetch documents without login.",
  severityLogic:
    "Critical if returned fields contain sensitive personal or financial attributes (email, password, phone, token); High otherwise for unrestricted document exposure.",
  fixSteps: [
    "Open the Firebase Console and navigate to Firestore Database > Rules.",
    "Locate the open collection match block in `firestore.rules`.",
    "Replace `allow read: if true;` with `allow read: if request.auth != null;` or resource-specific ownership checks (`request.auth.uid == resource.data.userId`).",
    "Publish the rules and test with unauthenticated HTTP requests to confirm access is rejected with PERMISSION_DENIED.",
  ],
  preventionChecklist: [
    "Avoid running test mode rules in production environments.",
    "Explicitly declare read rules per collection rather than blanket recursive wildcards.",
    "Regularly audit Firestore rule metrics in the Firebase Console.",
  ],
  fixPromptTemplates: {
    lovable:
      "In this Lovable project, secure the Firestore rules for collection '{{collectionName}}'. Replace any `allow read: if true;` rule with authenticated access controls: `match /{{collectionName}}/{docId} { allow read: if request.auth != null && (request.auth.uid == resource.data.userId || !('userId' in resource.data)); }`. Show the updated firestore.rules file.",
    bolt: "Update firestore.rules in this Bolt app. Prevent unauthenticated access to collection '{{collectionName}}' by requiring valid authentication tokens for read operations. Show the modified rules.",
    cursor:
      "In this Cursor workspace, audit and fix the open Firestore collection '{{collectionName}}'. Update `firestore.rules` to enforce authentication and row ownership checks. Show the diff and confirm client queries still work for logged-in users.",
    v0: "Update firestore.rules for this v0 application to protect collection '{{collectionName}}'. Ensure anonymous reads are denied and queries require authenticated sessions. Display the rules diff.",
    any_agent:
      "Remediate open Firestore collection '{{collectionName}}': (1) Update firestore.rules to require authentication for read operations. (2) Restrict document access based on `request.auth.uid`. (3) Verify unauthenticated REST queries return 403. Provide the rules snippet.",
  },
};

