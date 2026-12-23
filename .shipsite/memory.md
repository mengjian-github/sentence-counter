# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-23 · Maker chose build_backend: Replace the starter worker.mjs with the site's own Worker implementing the approved backend contract in backend-contract.md in full: serve the built pages AND e — why: The build check's only finding is the sandbox backend floor: the engineer's session ended on the runner after command 187 with worker.mjs never replaced, so the tree still ships the starter Worker while the plan declares WORKER_REQUIRED. Th (from run_2ea4ae78-161)

## Open issues
_(none yet)_

## Lessons
- 2026-12-23 · Never write a file by re-sending a "[read earlier in this turn and set aside…]" placeholder as write_file content: turn 9 clobbered SiteChrome.tsx, SentenceCounterCore.tsx, HomePage.tsx, CompareDocumentsPage.tsx, CustomR — why: Compaction redacts previously written content; writing it back verbatim stores the redaction note as the file. (from run_2ea4ae78-161)
