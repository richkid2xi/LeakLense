/**
 * Engineering build notes for developers.
 *
 * Content rules:
 * - Exactly one complete sentence ending with a period.
 * - 140 characters or fewer.
 * - No questions or exclamation marks.
 * - No duplicates.
 * - No forbidden words (secure, safe, protected, certified, guaranteed, hack-proof, 100%).
 * - No claims about LeakLens.
 * - Calm, plain, slightly dry tone.
 */

export const BUILD_NOTES: readonly string[] = [
  // Clean Code & Readability
  "Clean code is code a stranger can understand in one reading.",
  "Readable beats clever, because the code is read far more often than it is written.",
  "Write code for the colleague who has to debug it during an outage.",
  "Code should explain what it does without requiring a decoder ring.",
  "A clever line of code today becomes a maintenance puzzle tomorrow.",
  "Clarity in source code is an act of consideration for the next engineer.",
  "Structure your code so that ordinary paths look obvious and simple.",
  "When logic feels tangled, step back and simplify the data structures.",

  // Small Functions
  "A function should do one thing well and fit comfortably on a single screen.",
  "If you cannot name what a function does without using and, split it.",
  "Short functions make control flow visible and testing straightforward.",
  "Break long routines apart before nested branches hide your intent.",
  "Keep functions small enough that their inputs and outputs are obvious.",
  "A helper function with two callers is often better than a single long block.",
  "Small units of logic are easier to isolate, test, and replace.",

  // Naming
  "Name things for the reader who arrives at midnight.",
  "Choose variable names that reveal intent rather than implementation.",
  "A precise name removes the need for an explanatory comment.",
  "Avoid clever acronyms that require team folklore to understand.",
  "Name booleans as direct questions that return true or false.",
  "Good names make complex business logic read like plain prose.",
  "Rename a variable the moment its meaning shifts in your mind.",

  // Deleting Dead Code
  "Delete the code you no longer need, since every line is a line to maintain.",
  "Version control remembers old implementations so your codebase does not have to.",
  "Commented-out code belongs in commit history, not in the active repository.",
  "Unused abstractions add cognitive load without providing any value.",
  "The best pull request is often the one that removes more lines than it adds.",
  "Prune dead flags and obsolete endpoints as soon as a migration completes.",
  "Every deleted line is one less place for future bugs to hide.",

  // Tests
  "Ship the fix, then write the test that would have caught it.",
  "A good test verifies observable behavior rather than private implementation details.",
  "Test failures should tell you what broke without reading the test code.",
  "Flaky tests erode team confidence faster than having no tests at all.",
  "Write tests that fail for the right reason before making them pass.",
  "Automated tests give you the confidence to refactor with conviction.",
  "Test the edge cases that intuition tempts you to ignore.",

  // Documentation
  "Document the reason behind a decision, not just the code that implements it.",
  "A clear readme saves hours of onboarding frustration for new teammates.",
  "Explain why an unusual workaround exists before someone deletes it.",
  "Keep setup guides brief, verified, and close to the actual code.",
  "When an architectural trade-off is made, record the rationale in a note.",
  "Documentation that drifts from reality is worse than an empty file.",
  "Write changelogs for the user whose workflow depends on your output.",

  // Keeping Secrets on the Server
  "A key that reached the browser has reached everyone.",
  "Rotate a leaked key before you edit the code, because deleting a secret does not take it back.",
  "Assume your build output is public, because it is.",
  "Private credentials belong in server memory, never in client JavaScript.",
  "Client bundles are publicly inspectable by anyone with a web browser.",
  "Do not prefix server credentials with public framework environment variables.",
  "Treat every client network request as untrusted input from an adversary.",

  // Reviewing AI-Generated Code
  "Review generated code as rigorously as you would review an unknown pull request.",
  "Do not ship generated code that you cannot explain line by line.",
  "Generated code looks confident even when its core premise is completely wrong.",
  "Check generated dependencies for packages that do not actually exist.",
  "Verify edge cases that generative models routinely omit from their output.",
  "You are responsible for every line you commit, regardless of who wrote it.",
  "Treat code suggestions as drafts that require human scrutiny and testing.",

  // Public-by-Design versus Private Values
  "Treat client configurations as public announcements to the internet.",
  "If a value must remain confidential, keep it behind an authenticated server route.",
  "Build artifacts strip formatting but leave your string literals exposed.",
  "Distinguish between client identifiers and private signing keys early.",
  "Never pass backend database connection strings into frontend bundlers.",
  "Public keys belong on the client, while private tokens stay behind the gateway.",
  "Audit your bundled assets to see what secrets you inadvertently published.",

  // Small Incremental Releases
  "Deploy small changes frequently rather than large batches infrequently.",
  "Small changes make the root cause obvious when a regression appears.",
  "Break large features into independent pull requests that can merge on their own.",
  "A deployment that changes ten lines is far easier to verify than one changing a thousand.",
  "Decouple feature deployment from feature release using quiet runtime flags.",
  "Continuous small steps reduce tension and make rollback immediate.",
  "Release the database migration before the application code that relies on it.",

  // Dependency Hygiene
  "Audit third-party dependencies before adding them to your lockfile.",
  "Every imported library is an ongoing commitment to maintenance and monitoring.",
  "Prefer thirty lines of straightforward code over an unvetted utility package.",
  "Pin exact versions for production builds to avoid unexpected breakage.",
  "Remove dependencies as soon as their utility no longer justifies their weight.",
  "Review postinstall scripts in new packages before running them locally.",
  "Keep your dependencies few, well-understood, and consistently updated.",

  // Handling Errors
  "Handle errors where they occur or pass them up with meaningful context.",
  "Never swallow an exception without logging why it was acceptable to ignore.",
  "Validate input data at the boundary before passing it into core logic.",
  "Fail early with a clear message rather than continuing in an invalid state.",
  "User-facing error messages should be helpful without revealing stack traces.",
  "Distinguish between transient network hiccups and permanent data errors.",
  "Make the unhappy path as deliberate and readable as the happy path.",

  // Simplicity
  "Simplicity is the result of hard work and deliberate restraint.",
  "Do not solve hypothetical problems that your product does not yet have.",
  "A simple solution implemented today beats an ornate architecture next month.",
  "Avoid premature abstractions before you observe three identical patterns.",
  "Choose standard library features before reaching for an exotic framework.",
  "The most maintainable architecture is usually the one with the fewest moving parts.",
  "Write the simplest code that completely satisfies the current requirement.",

  // Kindness in Code Review
  "Critique the code on screen, never the person who drafted the pull request.",
  "Ask questions rather than making demands when reviewing unfamiliar logic.",
  "Praise thoughtful refactoring and thorough tests when you spot them in review.",
  "Assume good intentions and explain your reasoning rather than issuing decrees.",
  "A helpful code review teaches a pattern instead of merely pointing out a flaw.",
  "Leave the author with actionable feedback and clear steps to move forward.",
  "Review promptly so teammates can maintain momentum on their work.",
  "A respectful review process encourages teammates to share their work early.",
] as const;

/**
 * Returns the UTC day index (number of days since Unix epoch).
 * Deterministic for any timestamp occurring on the same UTC calendar day.
 */
export function getUtcDayIndex(date: Date = new Date()): number {
  const utcMidnightMs = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate()
  );
  return Math.floor(utcMidnightMs / 86400000);
}

/**
 * Returns the deterministic build note index for a given date.
 */
export function getBuildNoteIndex(date: Date = new Date()): number {
  const dayIndex = getUtcDayIndex(date);
  const total = BUILD_NOTES.length;
  return ((dayIndex % total) + total) % total;
}

/**
 * Returns the deterministic daily build note for the specified UTC date.
 * Guaranteed to produce the exact same sentence for all visitors on that UTC calendar day.
 */
export function getBuildNoteForDate(date: Date = new Date()): string {
  const idx = getBuildNoteIndex(date);
  return BUILD_NOTES[idx]!;
}
