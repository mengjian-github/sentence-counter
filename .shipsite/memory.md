# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-29 · 只按指定版本原文件做小范围修复：保留品牌、路径、SEO、无障碍、登录、定价、支付、数据、API、安全头及既有功能，不改部署后台，用现有组件局部样式。 — owner's words: "仅按指定版本原文件做下述小范围修复。保留原品牌、语言、页面路径、内链、SEO、无障碍、登录、定价、支付、权益、数据、统计、API、安全头及既有功能。不要改部署及后台配置。" — examples, not rules: 上传、样例、计数、清空旧结果和导出 — why: 操作者要求这次只做首页输入与结果布局的小修复，不动其他任何东西。 (from owner)
- 2026-12-29 · 首页只应用已验的 app/globals.css 样式，把文本输入与统计结果分开标签和字数提示，输入阶段铺满、统计成功后并列、编辑后恢复，小屏单列。 — owner's words: "只应用已验的 app/globals.css 首页样式。桌面输入阶段铺满操作区，统计成功后才和结果并列，编辑后恢复。小屏单列。优化首页文本输入与统计结果的布局，分开输入标签和字数提示。" — examples, not rules: 上传、样例、计数、清空旧结果和导出 — why: 操作者明确指出首页布局问题及期望的桌面/小屏行为。 (from owner)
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
