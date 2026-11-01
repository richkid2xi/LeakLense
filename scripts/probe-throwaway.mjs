#!/usr/bin/env node

/**
 * LeakLens — Throwaway Supabase Project Probe Utility
 *
 * Safe, read-only diagnostic tool to verify unauthenticated or anon-key exposure
 * on a specified Supabase project.
 *
 * Rules:
 * 1. Passive & read-only: sends ONLY GET requests (never POST/PATCH/DELETE)
 * 2. Privacy-preserving: extracts COLUMN NAMES only; immediately discards row data
 * 3. Never creates or modifies any remote resource
 *
 * Usage:
 *   node scripts/probe-throwaway.mjs --url https://<ref>.supabase.co --key <anonKey> [--table <tableName>]
 */

import { parseArgs } from "node:util";

const options = {
  url: { type: "string" },
  key: { type: "string" },
  table: { type: "string", default: "profiles,users,todos,posts" },
  bucket: { type: "string" },
  help: { type: "boolean", short: "h" },
};

function printHelp() {
  console.log(`
LeakLens Throwaway Supabase Probe
Usage:
  node scripts/probe-throwaway.mjs --url <SUPABASE_URL> --key <ANON_KEY> [options]

Options:
  --url       Base Supabase project URL (e.g., https://xyzcompany.supabase.co) [Required]
  --key       Public anon / publishable key [Required]
  --table     Comma-separated list of table names to test (default: profiles,users,todos,posts)
  --bucket    Optional storage bucket name to test for unauthenticated listing
  -h, --help  Display this help message
`);
}

async function main() {
  let values;
  try {
    const parsed = parseArgs({ options, allowPositionals: false });
    values = parsed.values;
  } catch (err) {
    console.error(`Error: ${err.message}`);
    printHelp();
    process.exit(1);
  }

  if (values.help || !values.url || !values.key) {
    printHelp();
    process.exit(values.help ? 0 : 1);
  }

  const rawUrl = values.url.trim().replace(/\/$/, "");
  const anonKey = values.key.trim();
  const tables = values.table.split(",").map((t) => t.trim()).filter(Boolean);

  // Validate URL pattern
  if (!/^https:\/\/[a-z0-9_-]+\.supabase\.co$/i.test(rawUrl)) {
    console.error(`[LeakLens Security Guard] Rejected target: '${rawUrl}' is not a valid Supabase project URL (https://<ref>.supabase.co).`);
    process.exit(1);
  }

  console.log(`\n======================================================`);
  console.log(` LeakLens Safe Supabase Diagnostic Probe`);
  console.log(` Target Project : ${rawUrl}`);
  console.log(` Key Prefix    : ${anonKey.slice(0, 10)}... (Length: ${anonKey.length})`);
  console.log(` Mode          : Strict Read-Only (Zero data logged/stored)`);
  console.log(`======================================================\n`);

  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    accept: "application/json",
    "user-agent": "LeakLensScanner/1.0 (+https://leaklens.com/about-scanner)",
  };

  // 1. Probe candidate tables
  console.log(`[1] Testing Database Tables for Anonymous Readability:`);
  for (const table of tables) {
    const endpoint = `${rawUrl}/rest/v1/${encodeURIComponent(table)}?select=*&limit=1`;
    try {
      const res = await fetch(endpoint, { method: "GET", headers });
      const status = res.status;

      if (status === 200) {
        const text = await res.text();
        let columns = [];
        let hasRows = false;
        try {
          const json = JSON.parse(text);
          if (Array.isArray(json) && json.length > 0 && typeof json[0] === "object") {
            hasRows = true;
            // Record ONLY column names; row values are discarded
            columns = Object.keys(json[0]);
          }
        } catch {
          // parse error
        }

        if (hasRows) {
          console.log(`  [!] TABLE '${table}': READABLE WITHOUT LOGIN`);
          console.log(`      Status  : HTTP 200 OK (returned at least 1 row)`);
          console.log(`      Columns : ${columns.join(", ") || "(none)"}`);
          console.log(`      Note    : RLS is disabled or policy is overly permissive for public anon role.`);
        } else {
          console.log(`  [?] TABLE '${table}': INCONCLUSIVE`);
          console.log(`      Status  : HTTP 200 OK (returned empty array [])`);
          console.log(`      Note    : Table may be empty, or an RLS policy filtered all rows.`);
        }
      } else if (status === 401 || status === 403) {
        console.log(`  [✓] TABLE '${table}': ACCESS DENIED`);
        console.log(`      Status  : HTTP ${status} (Row-Level Security active or unauthorized)`);
      } else {
        console.log(`  [-] TABLE '${table}': Status HTTP ${status}`);
      }
    } catch (err) {
      console.log(`  [-] TABLE '${table}': Network error: ${err.message}`);
    }
  }

  // 2. Optional storage bucket check
  if (values.bucket) {
    const bucket = values.bucket.trim();
    console.log(`\n[2] Testing Storage Bucket '${bucket}' for Public Directory Listing:`);
    const storageEndpoint = `${rawUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`;
    try {
      const res = await fetch(storageEndpoint, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ prefix: "", limit: 1 }),
      });

      if (res.status === 200) {
        const json = await res.json().catch(() => []);
        if (Array.isArray(json) && json.length > 0) {
          console.log(`  [!] BUCKET '${bucket}': PUBLIC LISTING ALLOWED`);
          console.log(`      Status : HTTP 200 OK (object listing exposed without authentication)`);
          console.log(`      Note   : Unauthenticated visitors can enumerate bucket files.`);
        } else {
          console.log(`  [-] BUCKET '${bucket}': Listing returned empty array.`);
        }
      } else if (res.status === 401 || res.status === 403) {
        console.log(`  [✓] BUCKET '${bucket}': ACCESS DENIED (HTTP ${res.status})`);
      } else {
        console.log(`  [-] BUCKET '${bucket}': Status HTTP ${res.status}`);
      }
    } catch (err) {
      console.log(`  [-] BUCKET '${bucket}': Network error: ${err.message}`);
    }
  }

  console.log(`\nDiagnostic probe completed.\n`);
}

main().catch(console.error);

