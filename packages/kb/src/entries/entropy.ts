import { KbEntry } from '../schema'

export const LL_GENERIC_ENTROPY: KbEntry = {
  id: 'LL-GENERIC-ENTROPY',
  title: 'Review this: high-entropy string assigned to sensitive variable',
  category: 'Secrets',
  defaultSeverity: 'medium',
  plainEnglishExplanation:
    'A high-entropy string was found assigned to a variable name typically used for credentials (such as apiKey, secret, token, or password) in public frontend JavaScript.',
  realisticConsequence:
    'If this string is a real private API credential, unauthenticated visitors can extract it and perform operations under your account. If it is an intentionally public client identifier, it may generate unnecessary security concerns.',
  howItHappensInAiApps:
    'AI code assistants frequently scaffold API integrations by placing API credentials directly in config files or component files without separating public keys from private secrets.',
  severityLogic:
    'MEDIUM. High entropy combined with sensitive naming patterns indicates a probable credential exposure, but requires human verification to confirm whether the key is private or public by design.',
  fixSteps: [
    'Review the identified variable and string in your codebase.',
    'Determine whether the value is a private secret or an intentionally public identifier (like a client ID or publishable key).',
    'If it is a private credential: rotate it immediately in the provider dashboard, store it in backend environment variables, and route calls through a server endpoint.',
    'If it is intentionally public: consider renaming the variable (e.g. to publicClientId) or documenting its public scope.',
  ],
  preventionChecklist: [
    'Store all private secrets in server-side environment variables.',
    'Name public identifiers clearly with public or client prefixes (e.g. clientId, publishableKey).',
    'Audit third-party SDK documentation to verify which keys are safe for browser use.',
  ],
  fixPromptTemplates: {
    lovable:
      'Review the high-entropy variable assignment at {{location}} (masked: {{maskedKey}}). Instructions: (1) Determine whether this value is private or public. (2) If private, move it to a backend function with server environment variables. (3) If intentionally public, rename the variable to make its public nature clear (e.g. publicId). (4) Show the diff and explain.',
    bolt: 'Inspect the suspicious variable assignment at {{location}} (masked: {{maskedKey}}). If this is a private API key, remove it from frontend code and move it to a server API route. If public, rename the variable to avoid confusion. Show the diff.',
    cursor:
      'Analyze the potential credential at {{location}} (masked: {{maskedKey}}). (1) Confirm whether the key is private or public. (2) If private, rotate it at the provider and move backend calls to an API route. (3) Display the diff and explain changes.',
    v0: 'In this v0 app, review the credential assignment at {{location}} (masked: {{maskedKey}}). If the key is secret, migrate it to a server Route Handler or Action. Show the diff and summarize.',
    any_agent:
      'Review the variable assignment at {{location}} (masked: {{maskedKey}}): (1) Verify if this is a private secret or public identifier. (2) If private, rotate it and move the integration to a backend endpoint. (3) If public, rename appropriately. (4) Show the git diff.',
  },
}

