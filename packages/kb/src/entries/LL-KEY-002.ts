import { KbEntry } from "../schema";

export const LL_KEY_002: KbEntry = {
  id: "LL-KEY-002",
  title: "Supabase service_role secret key exposed in public JavaScript",
  category: "Secrets",
  defaultSeverity: "critical",
  plainEnglishExplanation:
    "Your Supabase service_role key was found inside your public frontend code. This secret key is intended exclusively for backend servers because it bypasses all Row Level Security (RLS) policies.",
  realisticConsequence:
    "Anyone visiting your website can copy this key and gain complete, unrestricted administrative access to your entire Supabase database and storage buckets. They can read, modify, or permanently delete all user records.",
  howItHappensInAiApps:
    "AI coding assistants often confuse the public anon key with the service_role key when initializing the Supabase client, or place `SUPABASE_SERVICE_ROLE_KEY` inside `.env` with a `NEXT_PUBLIC_` or `VITE_` prefix so client components can perform admin operations.",
  severityLogic:
    "Critical. The service_role key grants unconditional administrative override of all Row Level Security and storage restrictions.",
  fixSteps: [
    "Rotate the service_role key immediately in the Supabase Dashboard under Project Settings > API.",
    "Remove the service_role key from all frontend code, client components, and public environment files (.env.production, .env.local).",
    "Move any administrative queries or sensitive mutations to a secure backend endpoint or server action.",
    "Verify that the client only initializes Supabase with the public anon/publishable key.",
  ],
  preventionChecklist: [
    "Rotate your exposed key first before writing any code fixes.",
    "Never prefix service_role keys with NEXT_PUBLIC_ or VITE_.",
    "Audit database logs in Supabase to determine if unauthorized access occurred during the exposure window.",
    "Run automated secret scanning in your CI/CD deployment pipeline.",
  ],
  fixPromptTemplates: {
    lovable:
      "CRITICAL: Rotate the exposed Supabase service_role key in the dashboard first. In this Lovable app, remove the service_role key from client-side code and public environment variables. Ensure the client Supabase instance only uses the public anon/publishable key (`VITE_SUPABASE_ANON_KEY`). Move any administrative database queries to server-side functions. Show the diff and confirm no secret keys remain in the client bundle.",
    bolt: "CRITICAL: Rotate your Supabase service_role key in the Supabase dashboard immediately. In this Bolt project, inspect client initialization files and remove the service_role key. Replace it with the public anon key. If administrative privileges are needed, move those operations to backend server handlers. Show the updated configuration diff.",
    cursor:
      "CRITICAL: First, rotate the leaked Supabase service_role key in your project settings. In this Cursor workspace, search for all occurrences of the service_role key or environment variable. Ensure only `anon` or publishable keys are accessible in browser-executed code. Migrate any privileged calls to backend endpoints or route handlers. Verify and show the diff.",
    v0: "CRITICAL: Rotate the exposed service_role key in Supabase immediately. In this v0 project, ensure client components only import the public anon key. Move operations requiring elevated permissions to Server Actions or Route Handlers where `process.env.SUPABASE_SERVICE_ROLE_KEY` remains strictly server-side. Show the code changes.",
    any_agent:
      "CRITICAL: Rotate the exposed Supabase service_role key first in your Supabase dashboard. Remediate this exposure by: (1) Removing the service_role key from all client bundles and public environment configs. (2) Initializing the frontend Supabase client with the public anon key only. (3) Moving administrative queries to server-only routes. Show the diff.",
  },
};

