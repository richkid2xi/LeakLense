import { KbEntry } from '../schema'

export const LL_ENV_NAME_001: KbEntry = {
  id: 'LL-ENV-NAME-001',
  title: 'Secret-looking environment variable name exposed in client bundle',
  category: 'Configuration',
  defaultSeverity: 'high',
  plainEnglishExplanation:
    'An environment variable name containing sensitive keywords (such as SECRET, PRIVATE, or SERVICE_ROLE) was found prefixed with VITE_ or NEXT_PUBLIC_ in frontend bundle assets.',
  realisticConsequence:
    'Client-prefixed variables (e.g. VITE_ or NEXT_PUBLIC_) are statically inlined into public JavaScript at build time. When developers give them secret-sounding names, it strongly indicates that a backend private credential was inadvertently published to the public internet.',
  howItHappensInAiApps:
    'AI builders frequently create .env files with variable names like VITE_SUPABASE_SERVICE_ROLE_KEY or NEXT_PUBLIC_ADMIN_SECRET so frontend code can easily access them without setting up a backend server.',
  severityLogic:
    'HIGH. Even if the value is rotated, assigning client-side visibility prefixes to privileged credentials circumvents build-time safeguards and exposes private API access to all visitors.',
  fixSteps: [
    'Remove the client-side prefix (VITE_ or NEXT_PUBLIC_) from the variable name in .env and configuration files.',
    'Move any code referencing this credential to a server-side route, server action, or backend API.',
    'Immediately rotate the underlying credential in the provider dashboard in case the previous build was compromised.',
    'Rebuild the frontend bundle and verify the variable name no longer appears in production assets.',
  ],
  preventionChecklist: [
    'Never use VITE_ or NEXT_PUBLIC_ prefixes for variables containing secrets, tokens, or private keys.',
    'Use linters or pre-commit hooks to forbid sensitive variable names with client-facing prefixes.',
    'Keep privileged database, service_role, and payment credentials exclusively on backend servers.',
  ],
  fixPromptTemplates: {
    lovable:
      'Update this Lovable project to fix the client-prefixed sensitive variable at {{location}}. Instructions: (1) Remove the VITE_ prefix from the secret variable. (2) Move any logic using this secret to a backend route or edge function. (3) Do not pass the credential to frontend components. (4) Show the git diff and explain the changes.',
    bolt: 'In this Bolt app, remediate the exposed sensitive variable name at {{location}}. (1) Remove the client-side prefix from the variable. (2) Ensure the credential is only accessed in backend Node.js code. (3) Never expose server-only credentials to browser bundles. (4) Show the diff and explain what changed.',
    cursor:
      'Inspect the sensitive variable name at {{location}}. (1) Rename the variable to remove any client-side prefix (e.g., VITE_ or NEXT_PUBLIC_). (2) Move the privileged operation to a server route. (3) Advise rotating the underlying secret at the provider. (4) Display the diff and summarize changes.',
    v0: 'In this v0 app, fix the sensitive variable exposed at {{location}}. (1) Remove NEXT_PUBLIC_ from the secret variable name. (2) Access it only within Next.js Route Handlers or Server Actions. (3) Verify client components never receive the credential. (4) Show the diff.',
    any_agent:
      'Fix the exposed sensitive variable at {{location}}: (1) Remove client-facing prefixes like VITE_ or NEXT_PUBLIC_ from the variable. (2) Move all operations that require this secret to a secure backend endpoint. (3) Rotate the underlying credential at the provider dashboard. (4) Show the git diff and list the files changed.',
  },
}

