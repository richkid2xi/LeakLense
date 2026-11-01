import { KbEntry } from '../schema'

function createSecretKbEntry(options: {
  id: string
  title: string
  provider: string
  consequence: string
  howItHappens: string
  revokeLocation: string
  defaultSeverity?: 'critical' | 'high' | 'medium'
  additionalFixStep?: string
}): KbEntry {
  const {
    id,
    title,
    provider,
    consequence,
    howItHappens,
    revokeLocation,
    defaultSeverity = 'critical',
    additionalFixStep,
  } = options

  const fixSteps = [
    `Log into the ${provider} dashboard (${revokeLocation}) immediately, revoke the exposed key, and generate a new secret.`,
    'Store the new secret in server-side environment variables only (never prefix with client prefixes like VITE_ or NEXT_PUBLIC_).',
    'Move all calls to this service into a server-side route, server action, or edge function so the key never reaches the client bundle.',
  ]

  if (additionalFixStep) {
    fixSteps.push(additionalFixStep)
  }

  fixSteps.push('Remove the secret completely from git history and frontend code, then rebuild and redeploy your app.')

  return {
    id,
    title,
    category: 'Secrets',
    defaultSeverity,
    plainEnglishExplanation: `A private ${provider} credential was compiled into the code sent to every visitor's web browser. Anyone inspecting network traffic or bundle files can extract it.`,
    realisticConsequence: consequence,
    howItHappensInAiApps: howItHappens,
    severityLogic: `${defaultSeverity.toUpperCase()}. Privileged credentials grant authenticated access without server-side verification. Once exposed to the public internet, they must be considered compromised immediately.`,
    fixSteps,
    preventionChecklist: [
      'Never prefix private API keys with client-facing prefixes like VITE_ or NEXT_PUBLIC_.',
      'Use backend routes or serverless functions to proxy third-party API calls.',
      'Set spending and usage limits on third-party provider accounts.',
      'Enable automated secret scanning in your git repository.',
    ],
    fixPromptTemplates: {
      lovable: `Update this Lovable project to fix the exposed ${provider} credential at {{location}} (masked key: {{maskedKey}}). Instructions: (1) Instruct me to revoke and rotate this key in ${revokeLocation} first. (2) Move the ${provider} API interaction to a secure server or edge function using server-only environment variables without VITE_ prefix. (3) Remove all references to the secret from client-side components. (4) Do not modify unrelated components. Show the git diff and explain what changed.`,
      bolt: `In this Bolt app, fix the exposed ${provider} credential at {{location}} (masked key: {{maskedKey}}). Instructions: (1) Advise rotating the key at ${revokeLocation} immediately. (2) Move the ${provider} client initialization to a backend endpoint. (3) Never expose the secret to client bundles. (4) Make the smallest scoped changes required, preserve unrelated behavior, show the diff, and explain what changed.`,
      cursor: `Inspect the exposed ${provider} credential at {{location}} (masked key: {{maskedKey}}). Implement this fix: (1) Confirm that the key must first be rotated at ${revokeLocation}. (2) Move the integration to a backend or API route using server-side environment variables. (3) Remove the secret from frontend code. (4) Keep all other application features intact, display the diff, and explain the changes.`,
      v0: `In this v0 project, remediate the exposed ${provider} credential at {{location}} (masked key: {{maskedKey}}). (1) Note that the key must be rotated at ${revokeLocation} before deploying. (2) Move ${provider} requests to Next.js server actions or Route Handlers using private process.env. (3) Do not pass credentials to client components. (4) Show the diff and summarize the files changed.`,
      any_agent: `Apply this security fix to resolve the exposed ${provider} credential at {{location}} (masked key: {{maskedKey}}): (1) Revoke and rotate the compromised key at ${revokeLocation} first. (2) Move the API interaction to a server-side route or function using private environment variables. (3) Ensure the secret is never bundled in frontend JavaScript. (4) Make no unrelated modifications, show the diff, and explain the changes.`,
    },
  }
}

export const LL_SECRET_PAYSTACK: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-PAYSTACK',
  title: 'Paystack secret key exposed in public JavaScript',
  provider: 'Paystack',
  consequence: 'An attacker can initiate unauthorized charges, refunds, view transaction history, or alter customer payment details using your Paystack merchant balance.',
  howItHappens: 'Developers or AI tools frequently confuse Paystack public keys (pk_live_...) with private secret keys (sk_live_...) and pass the secret key to frontend payment checkout scripts.',
  revokeLocation: 'Paystack Dashboard -> Settings -> API Keys & Webhooks',
  additionalFixStep: 'Ensure frontend code uses ONLY the publishable key (pk_live_...) for Paystack Pop checkout.',
})

export const LL_SECRET_FLUTTERWAVE: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-FLUTTERWAVE',
  title: 'Flutterwave secret key exposed in public JavaScript',
  provider: 'Flutterwave',
  consequence: 'Attackers can initiate unauthorized payouts, transfers, access customer payment data, or tamper with settlement accounts.',
  howItHappens: 'Frontend payment forms or AI code generators mistakenly embed the secret key (FLWSECK-...) into client code instead of the public key (FLWPUBK-...).',
  revokeLocation: 'Flutterwave Dashboard -> Settings -> API Keys',
  additionalFixStep: 'Ensure frontend code uses ONLY the public key (FLWPUBK-...) for client-side payment modals.',
})

export const LL_SECRET_ANTHROPIC: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-ANTHROPIC',
  title: 'Anthropic API key exposed in public JavaScript',
  provider: 'Anthropic',
  consequence: 'Attackers can execute expensive Claude 3.5 Sonnet / Opus AI requests against your Anthropic billing account, depleting prepaid credits or driving high charges.',
  howItHappens: 'When integrating Anthropic Claude into a chat interface, developers often instantiate `@anthropic-ai/sdk` in a client React component with a hardcoded or VITE_ prefixed API key.',
  revokeLocation: 'Anthropic Console -> API Keys',
})

export const LL_SECRET_OPENAI: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-OPENAI',
  title: 'OpenAI API key exposed in public JavaScript',
  provider: 'OpenAI',
  consequence: 'Attackers can make unauthorized model inference calls (GPT-4o, o1, embeddings) against your billing quota and access custom GPT assistants or fine-tuned models.',
  howItHappens: 'AI agents and developers building generative UI or AI chat widgets often import OpenAI SDK directly in frontend code and set apiKey to an exposed environment variable.',
  revokeLocation: 'OpenAI Platform -> API Keys (platform.openai.com)',
})

export const LL_SECRET_GEMINI: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-GEMINI',
  title: 'Google Gemini API key exposed in public JavaScript',
  provider: 'Google Gemini',
  consequence: 'Attackers can execute unauthorized Generative Language API calls against your Google AI Studio or Google Cloud project quota.',
  howItHappens: 'Unlike Firebase and Google Maps keys (which are public by design), Gemini Generative Language keys should not be exposed when they have billing enabled for server-side inference.',
  revokeLocation: 'Google AI Studio -> API Keys or Google Cloud Console',
})

export const LL_SECRET_TWILIO: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-TWILIO',
  title: 'Twilio API key or auth token exposed in public JavaScript',
  provider: 'Twilio',
  consequence: 'Attackers can send unauthorized SMS messages, execute automated phone calls, incur toll fraud charges, or read SMS verification codes.',
  howItHappens: 'Developers attempting to send SMS notifications directly from a client form often bundle the Twilio Account SID and Auth Token or API key secret in frontend code.',
  revokeLocation: 'Twilio Console -> API Keys & Tokens',
})

export const LL_SECRET_SENDGRID: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-SENDGRID',
  title: 'SendGrid API key exposed in public JavaScript',
  provider: 'SendGrid',
  consequence: 'Attackers can send phishing and spam emails from your verified domain, blacklisting your domain reputation and exhausting email sending quotas.',
  howItHappens: 'Contact forms or newsletter signup components generated by AI often call email delivery APIs directly from browser client code.',
  revokeLocation: 'SendGrid Dashboard -> Settings -> API Keys',
})

export const LL_SECRET_RESEND: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-RESEND',
  title: 'Resend API key exposed in public JavaScript',
  provider: 'Resend',
  consequence: 'Attackers can send spoofed emails from your verified sending domain, hijack customer communications, and burn your monthly sending allocation.',
  howItHappens: 'Developers building modern Next.js/Vite apps often call `resend.emails.send()` directly from client components rather than server actions or API endpoints.',
  revokeLocation: 'Resend Dashboard -> API Keys (resend.com/api-keys)',
})

export const LL_SECRET_MAILGUN: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-MAILGUN',
  title: 'Mailgun API key exposed in public JavaScript',
  provider: 'Mailgun',
  consequence: 'Attackers can send bulk unauthorized email through your Mailgun account, read message logs, or ruin sending domain IP reputation.',
  howItHappens: 'Mailgun credentials (key-...) are pasted into client form submission scripts or frontend config files.',
  revokeLocation: 'Mailgun Control Panel -> API Security',
})

export const LL_SECRET_SLACK: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-SLACK',
  title: 'Slack token or webhook URL exposed in public JavaScript',
  provider: 'Slack',
  consequence: 'Attackers can post spam to your internal Slack channels, impersonate bot users, or read workspace message channels.',
  howItHappens: 'Feedback widgets or contact forms generated by AI code tools post directly to incoming webhook URLs hardcoded in client scripts.',
  revokeLocation: 'Slack App Management -> Incoming Webhooks / OAuth & Permissions',
  defaultSeverity: 'high',
})

export const LL_SECRET_DISCORD: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-DISCORD',
  title: 'Discord webhook URL exposed in public JavaScript',
  provider: 'Discord',
  consequence: 'Attackers can spam your Discord server, post malicious links or offensive content, and mention @everyone.',
  howItHappens: 'Lead capture forms or feedback modals send HTTP POST requests directly to Discord webhook URLs embedded in client JavaScript.',
  revokeLocation: 'Discord Server Settings -> Integrations -> Webhooks',
  defaultSeverity: 'medium',
})

export const LL_SECRET_GITHUB: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-GITHUB',
  title: 'GitHub personal access token exposed in public JavaScript',
  provider: 'GitHub',
  consequence: 'Attackers can access private repositories, push malicious commits, open pull requests, or alter repository settings under your GitHub identity.',
  howItHappens: 'Client-side GitHub API integration (e.g. fetching releases, issues, or repo stats) built with a developer personal access token embedded in the frontend bundle.',
  revokeLocation: 'GitHub -> Settings -> Developer Settings -> Personal Access Tokens',
})

export const LL_SECRET_NPM: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-NPM',
  title: 'npm access token exposed in public JavaScript',
  provider: 'npm',
  consequence: 'Attackers can publish malicious versions of your public or private npm packages, leading to catastrophic supply-chain compromise for downstream users.',
  howItHappens: 'CI/CD publish tokens or .npmrc tokens accidentally copied into source code or build config files that are bundled into client assets.',
  revokeLocation: 'npmjs.com -> Access Tokens',
})

export const LL_SECRET_HUGGINGFACE: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-HUGGINGFACE',
  title: 'Hugging Face API token exposed in public JavaScript',
  provider: 'Hugging Face',
  consequence: 'Attackers can run inference calls billed to your account, download private models and datasets, or tamper with repository assets.',
  howItHappens: 'AI demo apps connect to Hugging Face Inference API directly from browser components with an embedded hf_ token.',
  revokeLocation: 'Hugging Face -> Settings -> Access Tokens',
  defaultSeverity: 'high',
})

export const LL_SECRET_REPLICATE: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-REPLICATE',
  title: 'Replicate API token exposed in public JavaScript',
  provider: 'Replicate',
  consequence: 'Attackers can trigger expensive GPU model predictions (Flux, SDXL, Llama) billed directly to your credit card.',
  howItHappens: 'Developers implement image generation or AI features by importing Replicate in frontend React code rather than a server route.',
  revokeLocation: 'Replicate Dashboard -> API Tokens',
})

export const LL_SECRET_MAPBOX: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-MAPBOX',
  title: 'Mapbox secret token exposed in public JavaScript',
  provider: 'Mapbox',
  consequence: 'Attackers can delete custom tilesets, modify styles, alter account settings, or access private geographic data.',
  howItHappens: 'Developers confuse Mapbox public tokens (pk.) with secret tokens (sk.) and configure Mapbox GL JS with the secret token.',
  revokeLocation: 'Mapbox Account -> Access Tokens',
  defaultSeverity: 'high',
  additionalFixStep: 'Ensure map clients use ONLY public access tokens (pk.) with URL restrictions enabled.',
})

export const LL_SECRET_DATABASE: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-DATABASE',
  title: 'Database connection string exposed in public JavaScript',
  provider: 'Database',
  consequence: 'Attackers can connect directly to your PostgreSQL, MySQL, MongoDB, or Redis instance, dump all data, overwrite tables, or drop databases.',
  howItHappens: 'Server connection strings (e.g. DATABASE_URL) were inadvertently referenced in client code or assigned to a VITE_ / NEXT_PUBLIC_ variable.',
  revokeLocation: 'Database hosting provider dashboard (rotate credentials immediately)',
  additionalFixStep: 'Change the database user password immediately and verify firewall / VPC rules prevent direct internet access to database ports.',
})

export const LL_SECRET_GENERIC_LIVE: KbEntry = createSecretKbEntry({
  id: 'LL-SECRET-GENERIC-LIVE',
  title: 'Live API secret key exposed in public JavaScript',
  provider: 'Service Provider',
  consequence: 'Attackers can make authenticated requests against your third-party service account with full administrative or merchant permissions.',
  howItHappens: 'A secret key with prefix sk_live_ was embedded in client bundle assets without being restricted to backend execution.',
  revokeLocation: 'Provider dashboard -> API Credentials',
})

