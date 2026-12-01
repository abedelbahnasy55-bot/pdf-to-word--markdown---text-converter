# AGENTS.md — Engineering Constitution & Mandatory Rules

This file defines the non-negotiable engineering rules for all AI coding agents and contributors working on **PDF Converter (Arabic & Bilingual Document Studio)**.

---

## 1. Mandatory Website ↔ MCP 1:1 Parity Rule (القانون الإلزامي للتزامن بين الموقع و MCP)

**Every feature, fix, API route, extraction rule, prompt change, Smart Numbering rule, Smart Correction mode, Compiler capability, or typography profile added or updated on the Website (`src/`, `server/`, `shared/`) MUST be mirrored in the MCP server and CLI bundle in the SAME change.**

Whenever you modify application capabilities, you MUST verify and update ALL of the following touchpoints before finishing:

1. **Shared Cross-Runtime Core (`shared/*`)**: Put deterministic domain logic (Arabic normalization, typography OOXML, Smart Numbering, semantic search, prompts) in `shared/` so Website, Server, and MCP execute the exact same engine.
2. **CLI Shared Bundle (`package.json` → `"build:cli-shared"` & `scripts/shared/*.js`)**: Any TypeScript module in `shared/` imported by MCP/CLI must be compiled into `scripts/shared/*.js` via `npm run build:cli-shared` AND listed in `BUNDLE_SHARED_SOURCES` inside `server/controllers/infoAndCliRoutes.ts`.
3. **MCP Server (`scripts/mcp-server.js`)**: Mirror every user-facing capability as a typed MCP tool (with offline fallback whenever deterministic logic exists), keep `SERVER_VERSION`, `TOOLS`, `TOOLS_REQUIRING_DEPS`, `check_pipeline_health`, and `processLine` strictly synchronized.
4. **CLI Batch Runners (`scripts/batch-runner.js`, `scripts/batch_runner.py`, `scripts/package.json`)**: Mirror new CLI flags, presets, typography options, auth headers, and version numbers.
5. **Discovery & Hub UI (`server/controllers/infoAndCliRoutes.ts`, `src/api/cliHubApi.ts`, `src/components/AgentCliHubPage.tsx`)**: Keep `/api/health`, `/api/info`, `/api/cli/tools-info`, `/api/cli/download/bundle`, and `AgentCliHubPage.tsx` 100% in sync with the exact tool count, versions, and bundled shared modules.
6. **Documentation & Tests (`API_SPEC.md`, `scripts/README.md`, `tests/bilingual-docx-and-mcp.test.ts`)**: Document every route/tool and add automated stdio JSON-RPC + offline tests verifying the updated MCP server and extracted standalone `bundle.zip`.

> **Never ship a Website-only feature without MCP parity, and never leave `scripts/shared/*` stale.**

---

## 2. Verbatim Fidelity, Quranic, Underline & Word (.docx) Invariants

- **100% Verbatim Fidelity**: Never summarize, paraphrase, skip, or truncate Arabic/English source text during PDF/image OCR, Smart Correction, or Smart Compiler anthology extraction. Preserve numbering, footnotes, tables, and KaTeX math (`$` / `$$`).
- **Uthmani Quranic Script (`﴿...﴾`)**: Keep Quranic verses strictly in Uthmani orthography inside `﴿...﴾` brackets and validated via `quranAuditor.ts` / `quranicVerificationAgent.ts`. Never flatten diacritics or rewrite verses.
- **Grammar Underlines (`<u>...</u>`)**: Preserve underlined exam/grammar phrases (`"أعرب ما تحته خط"`) end-to-end: vector PDF extraction (`server/pdfUnderlineExtractor.ts`) → inline Markdown (`remarkInlineHtmlPlugin.ts`) → OOXML `<w:u>` runs (`shared/typographyDocxCore.js` & `scripts/mcp-server.js`). Never replace with strikethrough (`~`) or strip inside OOXML mutations.
- **Calibrated Bilingual Word Export**: Never save plain Markdown with a `.docx` extension. Every `.docx` export (Website, Server, CLI, MCP) MUST route through `shared/typographyDocxCore.js` (`buildDocxBinary`) or `POST /api/export-docx` with native RTL `<w:bidi/>` and calibrated Arabic/Latin font pairing (`TYPOGRAPHY_PROFILES`).

---

## 3. Smart Numbering Engine Invariants (Zero Double-Numbering)

- Always strip conflicting native Word `<w:numPr>` auto-lists and stacked legacy prefixes (`extractAllLeadingPrefixes` / `collectNumberedStyleMap`) before injecting a new or PDF-synced prefix so double-numbering (`1- 1-`, `- ١-`) can never occur.
- Always parse `word/numbering.xml` and `word/styles.xml` when flattening Word auto-lists (`flatten_auto_lists`) or reading `.docx` into Markdown so bulleted vs. decimal vs. Arabic-letter lists emit their true printed markers.
- Preserve run-level OOXML formatting (`<w:rPr>`, `<w:u>`, fonts, colors, `<w:br/>` soft breaks) inside surgical OOXML edits (`shared/docxNumberingCore.ts`, `shared/docxNumberingRulesCore.ts`).

---

## 4. Gemini Free-Tier Model Pool & Thinking Rules

- Use ONLY the official `@google/genai` SDK (`GoogleGenAI`, `ThinkingLevel`) and the dynamic `sharedModelPool` (`server/modelPool.ts`).
- NEVER hardcode deprecated models (`gemini-1.5-*`, `gemini-2.0-*`, `gemini-pro`) or paid/specialty models (`carbon`, `argon`, `neon`, `genie`, `image`, `nano-banana`, `omni`, `lyria`, `embedding`, `decision`, `-tts`, `-live`, standalone `-pro`).
- Always apply `buildSafeThinkingConfig(modelId)`:
  - `ThinkingLevel.LOW` for Gemini 4 / Hydrogen / Gemini 3.7 Flash / Gemini 3.8 Flash.
  - `ThinkingLevel.MINIMAL` for remaining Gemini 3.x Flash / Flash-Lite models.
  - Omit `thinkingConfig` entirely on pre-3 models (`gemini-2.5-*`).
- Preserve digital-first hybrid extraction (local PDF text + vector underline extraction via `/api/extract-direct-pdf` before falling back to OCR batches).

---

## 5. Persistence, Auth, Security & Idle Stability

- **Disk-Backed Background Jobs**: Persist background conversion jobs under `.jobs/` (`server/backgroundJobManager.ts`) so conversions survive closed tabs and browser restarts.
- **Team & Admin Auth**: Team access gate uses HMAC-SHA256 cookies + `X-Team-Session` header fallback (`server/teamAuth.ts`). **Never add `TEAM_ACCESS_CODE` or `HOST` to `.env.example`.**
- **Frozen `window.fetch`**: `index.html` freezes `window.fetch`. Never monkey-patch `window.fetch`; route all client API calls through `apiFetch()` in `src/utils/apiClient.ts` (preserving plain-object headers for tests and automatic `502/503/504` wake retries).
- **Idle Resilience**: Maintain server `keepAliveTimeout = 620_000` + `GET /api/ping` wake-sync without `window.location.reload()`.
- **Baseline Security**: Never hardcode secrets, never pass API keys in URL query strings (use `x-goog-api-key` header), validate all file paths/job IDs against traversal, and clean up timers/listeners on component unmount.

---

## 6. Editorial UI Standards & Pre-Finish Verification Gate

- **Clean Editorial UI**: Dual Light (`#FBFBF9`) / Dark (`#0B0D12`) themes, zero AI icons (`Sparkles`, `Bot`, `Wand2`, `Brain`, `Cpu`), zero emojis, zero AI buzzwords, zero native `<select>` elements (always use `<CustomSelect />`), and zero decorative pill chips on static metadata.
- **Mandatory Pre-Finish Verification**: Before concluding ANY task, you MUST run and pass:
  1. `npm run build:cli-shared`
  2. `npx tsc --noEmit`
  3. `npm test` (all Vitest suites, including MCP/DOCX parity tests)
  4. `npm run build` (and live bundle/endpoint verification when routes or MCP scripts changed)
