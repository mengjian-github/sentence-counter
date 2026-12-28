# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-26 · Clicking a long-sentence bar in the Sentence Counter scrolls to and selects that sentence at its current character offset, and must work for repeated sentences, CRLF line endings, emoji and after clearing the input; the  — owner's words: "CSV四列中第四列表头应为 Text，输入既有逻辑和转义不能丢。点击长句条形按当前字符偏移定位并选中可见（重复句、CRLF、emoji及清空）。" — examples, not rules: CSV四列中第四列表头应为 Text — why: These are the specific behaviors of this tool the operator wants preserved and made correct during the current fix. (from owner)

## Never do
_(none yet)_

## Product decisions
- 2026-12-23 · Maker chose build_backend: Replace the starter worker.mjs with the site's own Worker implementing the approved backend contract in backend-contract.md in full: serve the built pages AND e — why: The build check's only finding is the sandbox backend floor: the engineer's session ended on the runner after command 187 with worker.mjs never replaced, so the tree still ships the starter Worker while the plan declares WORKER_REQUIRED. Th (from run_2ea4ae78-161)

## Open issues
- 2026-12-28 · QA keeps finding: semantic:backend:visitor-link:/api/pay/portal:the link "Manage or cancel your Pro subscription" to /api/pay/portal on /pricing/ answers HTTP 401 application/json {"error":"sign_in_required"}: the visito — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_c466955c-c9c-infra-qa)
- 2026-12-26 · QA keeps finding: real-use-run:sentence-counter-core: no tool surface [data-capability="sentence-counter-core"] on /, in Chromium — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_9cac36ef-072-infra-qa)

## Lessons
- 2026-12-23 · Never write a file by re-sending a "[read earlier in this turn and set aside…]" placeholder as write_file content: turn 9 clobbered SiteChrome.tsx, SentenceCounterCore.tsx, HomePage.tsx, CompareDocumentsPage.tsx, CustomR — why: Compaction redacts previously written content; writing it back verbatim stores the redaction note as the file. (from run_2ea4ae78-161)
