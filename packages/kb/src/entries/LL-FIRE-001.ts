import { KbEntry } from "../schema";

export const LL_FIRE_001: KbEntry = {
  id: "LL-FIRE-001",
  title: "Open Firebase Realtime Database rules allow unauthenticated public reading",
  category: "Database",
  defaultSeverity: "high",
  plainEnglishExplanation:
    "Your Firebase Realtime Database security rules permit anyone on the internet to read database nodes without signing in.",
  realisticConsequence:
    "Anyone with your Firebase project URL can query `/.json?shallow=true` or read nested database branches directly, dumping customer records, message logs, or administrative data.",
  howItHappensInAiApps:
    "AI coding generators often initialize Firebase security rules with `{\".read\": true, \".write\": true}` (or `\".read\": true`) during development so prototypes function immediately without authentication setup.",
  severityLogic:
    "Critical if top-level database keys represent sensitive collections (users, orders, payments); High otherwise due to unauthenticated database readability.",
  fixSteps: [
    "Open the Firebase Console and select your project.",
    "Navigate to Realtime Database > Rules.",
    "Replace open `.read: true` rules with authenticated checks (e.g., `\".read\": \"auth != null\"` or user-scoped rules).",
    "Publish the updated rules and verify with an unauthenticated curl command that requests return 401 Permission Denied.",
  ],
  preventionChecklist: [
    "Never deploy Firebase Realtime Database rules with blanket `\".read\": true` to production.",
    "Use Firebase Emulator Suite locally to test rule denials before deployment.",
    "Set up Firebase Security Alerts in the Google Cloud Console.",
  ],
  fixPromptTemplates: {
    lovable:
      "In this Lovable project, update the Firebase Realtime Database security rules. Replace open read access with strict authentication controls: `{\n  \"rules\": {\n    \".read\": \"auth != null\",\n    \"users\": {\n      \"$uid\": {\n        \".read\": \"$uid === auth.uid\",\n        \".write\": \"$uid === auth.uid\"\n      }\n    }\n  }\n}`. Show the updated database.rules.json file.",
    bolt: "Update Firebase Realtime Database security rules in this Bolt project. Disallow unauthenticated public reads across all database paths. Ensure users can only read their own records, and provide the updated rules file.",
    cursor:
      "In this Cursor workspace, inspect and secure the Firebase Realtime Database rules. Replace blanket read rules with authenticated user restrictions. Confirm that unauthenticated queries to `/.json` receive permission denied, and display the diff.",
    v0: "Configure secure Firebase Realtime Database rules for this v0 application. Prevent unauthenticated data dumping by locking down `.read` to authenticated user contexts. Show the rules definition.",
    any_agent:
      "Remediate open Firebase Realtime Database rules: (1) Replace `\".read\": true` with scoped authentication conditions. (2) Restrict user data branches to matching `auth.uid`. (3) Verify unauthenticated requests return 401. Provide the updated JSON rules.",
  },
};

