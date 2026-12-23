# N1 · Phases 23–30

**Antigravity implementation brief** · Local project only · Based on the 17 December 2026 review

Implement all eight phases in numerical order. Finish each phase with focused verification, save a checkpoint, then move directly to the next phase. A plan or a list of suggestions alone does not complete this task. No routine approval is needed between phases.

## Before making changes

1. Read this brief once. Check the applicable project instructions, package scripts and existing tests. Confirm the project is N1. Inspect the active branch, current commit and working tree with read-only Git commands. Record which changes predate this run.
2. Work on the user's existing local feature branch containing Phase 22 or newer. The Phase 22 release commit is `e821e6b`. An equivalent checkout with the sample workflow and studio improvements is fine. Do not revert a newer checkout to this commit. If on `main`, in detached HEAD, or unsure which project is open, leave files untouched, explain the problem and provide a proposed patch or a safe next step. Do not switch branches yourself.
3. Keep all changes local. Do not stage, commit, push, fetch, pull, merge, open PRs, deploy or modify GitHub, Vercel or Render. Never reset, clean, stash, delete branches or overwrite unrelated work. Do not reveal credentials or alter production data. If a file overlaps existing edits, inspect the diff and preserve the user's changes.
4. Use the repository's current stack and package manager. Prefer existing code and free, open-source dependencies. Keep local processing on the device. Use synthetic fixtures, a clean test profile and local or mocked services. No personal screen captures, real Drops, live rooms or uploads.
5. Preserve existing routes, bookmarks, local data, both themes, lightweight graphics, keyboard shortcuts, the N1 prism and the working Phase 22 sample workflow. Aim for smooth use on an 8 GB Windows laptop.

## How to run and resume

- Work on one phase at a time. Reproduce the symptom or inspect the relevant code before choosing a fix. If current behavior already passes, record evidence under “Already verified” and move on. Do not rewrite correct functionality.
- For each phase, make the smallest coherent changes that meet the requirements. Test affected behavior and run only the relevant scripts. Repair regressions you introduced. Avoid running every build or every browser suite eight times.
- In the **Run log** at the end of this file, mark each phase “In progress” when it starts. Update it after each phase, after meaningful milestones during long phases and before a planned interruption. Only change the log in this brief. Record affected paths, meaningful before/after results, actual checks and the next task. Provide a short progress update and continue automatically.
- If an environment or hardware limitation prevents verification, mark that item “Unverified” with the exact follow-up test. If a task is genuinely blocked, record the reason and the attempted fixes. Continue with independent work in order, keeping dependencies explicit. Revisit unresolved items before the final report. Pause for the owner only when permission, a real decision or a risk of losing work prevents further safe progress.
- On resume, read the run log, compare it with the current working tree and continue at the earliest unfinished actionable step. Preserve previous work. Recheck completed work only when something affecting it has changed.
- Reasoning levels are suggestions for the operator. If a single level is set, keep running with it. Do not wait for a setting change.

## Phase guide

| Phase | Deliverable | Suggested reasoning |
|---|---|---|
| 23 | Repair MP4 export and retry handling | Extra High |
| 24 | Preserve JSON values exactly | High |
| 25 | Correct calculator results and validation | Medium |
| 26 | Fix timestamps and multilingual text tools | Medium |
| 27 | Keep controls visible and restore sessions safely | High |
| 28 | Make Drop rules and privacy wording consistent | High |
| 29 | Rewrite N1 in plain English | Medium |
| 30 | Refine the visual design across N1 | Extra High |

## Evidence to start from

The release review reconfirmed JSON rounding, zero-interest EMI, clipped mobile search filters and contradictory Drop settings on the Phase 22 frontend. The MP4 failure comes from a screenshot. Treat the other examples as earlier observations to recheck on the local build. Design and wording are requested improvements. These observations do not establish a root cause.

The working baseline included the homepage sample photo changing from 1920×1280 to 1200×800 with a downloadable ZIP, switching to Text Drop, selecting Java in Duel, and finding the JSON formatter through Tools search. Keep these paths working. The review did not test a complete live transfer or multiplayer match.

## Phase 23 · Repair MP4 export and retry handling

### Reported failure

Fix the MP4 export failure on `/studio/media`. The user’s screenshot shows a 17-second screen recording, a 1920×1080 PNG frame at 0.00 s, MP4, Original width, 24 fps, 0° rotation, 1200 kbps and Keep Audio on. The player is at the end. Two alerts say “Failed to execute 'encode' on 'VideoEncoder': Cannot call 'encode' on a closed codec.” The screenshot establishes the symptom. Find the first failure before choosing a fix.

### Reproduce locally

Reproduce locally with an equivalent synthetic recording in Chrome. Use a generated test scene, never a personal screen recording. Try MP4 directly and after Export Frame at 0 s, including with the preview at the end. Compare a silent clip with one that has audio. Check whether frame extraction changes the preview position, closes a shared resource or interferes with an active export.

### Find the first error

Trace the export button through the job runner, worker, encoder callbacks, frame loop, muxer and cleanup. In development, record the first exception, job ID, frame index, encoder state, queue size and close reason without recording user content. Check the actual video configuration with VideoEncoder.isConfigSupported, including codec/profile and level, encoded dimensions, frame rate and bitrate. Verify 1200 kbps becomes 1200000 bits/s. Check the audio path separately. A generic MP4 badge cannot guarantee success for every setting. Check timestamps, frame orientation, concurrent exports, cleanup races, audio decode failures and cancellation. Keep diagnostics local and avoid logging media or filenames.

### Repair the export lifecycle

Give each attempt its own encoder and output writer. Stop feeding frames on the first error, cancellation or replacement. Ignore callbacks from stale jobs. Bound the queue, release every frame, and submit only while configured. On success, finish producing frames, await pending encoding and output writes, finalize once and release resources. On failure, discard partial output and keep the first error. Never skip frames silently or reuse a closed encoder. Retry from the source with a fresh job and a keyframe. Keep the UI responsive. Avoid retaining the full recording as decoded frames. Preserve GIF, audio, subtitles, recording, trimming and frame extraction.

### Keep the recording available

Show one message per failed job. “MP4 export failed. Your recording is still here.” Offer Retry and, when supported, Export WebM. Preserve the original recording and label older results “Previous export · PNG”. Keep technical details expandable. No remote uploads, fake file extensions, automatic quality reduction or paid services.

### Verify real output

Verify playback, seeking, expected duration, resolution and audio when present. Test two consecutive exports, cancel then retry, and a forced encoder failure. A successful frame extraction alone does not pass the MP4 test. If native encoding is unavailable in the test environment, state that explicitly. Add a focused automated regression test for cancellation or an encoder failing mid-export. Verify that one failed job creates one notification and a retry can succeed.

## Phase 24 · Preserve JSON values exactly

### Reproduce the corruption

Fix JSON formatting and minification so that they preserve data exactly. The test input was `{"id":9007199254740993,"item":"N1"}`. Both the standalone preview and Developer Studio → Data Studio → Beautify JSON changed the last digit to 2. Minify JSON in the standalone tool overwrote the input with that rounded value. The standalone preview also turned 1e400 into null and discarded the first x in `{"a":1e400,"x":1,"x":2}`.

### Implement lossless formatting

Trace both paths and check whether Workspace or Flow reuse them. For JSON-to-JSON formatting, validate syntax separately and change only whitespace outside strings using a token-preserving formatter. Keep numeric literals, quoted text, escape sequences, duplicate members and original key order intact. Avoid rebuilding output from JavaScript Number values. Do not turn numbers into strings. Warn about duplicate keys. If an operation cannot preserve values, block that operation with a clear explanation and preserve the source. No silent repair or destructive overwrite. Make preview, copy, shelf, minify and download agree wherever supported.

### Regression cases

Test both examples, `-0`, `1.2300`, long decimals, numeric-looking keys out of order, escaped quotes and spaces inside strings, and malformed JSON. Compare non-whitespace tokens exactly before and after formatting and minifying. Verify ordinary indentation still works and errors never leave a stale copyable result. Include 123456789012345678901234567890, deeply nested arrays and objects, and multilingual strings. Use token comparison that preserves spaces inside strings. Add a regression test against each independently implemented formatter.

## Phase 25 · Correct calculator results and validation

### Shared input rules

Fix these existing calculators. Keep one small set of shared input checks. Distinguish blank, invalid and zero values before calculating. Associate every field with a visible label and a specific error. Keep existing currency formatting. Avoid showing stale results or fabricated zeroes. Handle non-finite values, fractional rates and large valid amounts. Check leap years, month boundaries and the birthday-today case using a fixed clock.

### Calculator cases

- /tools/emi-calculator — ₹12,000 at 0% for 1 year showed ₹0 for every result. Use principal divided by month count for zero interest. Expect ₹1,000 monthly, ₹0 interest, ₹12,000 total. Keep positive-rate calculations and round only for display. Reject zero tenure. Recheck ₹10,00,000 at 8.5% over 5 years, about ₹20,517 per month.

- /tools/percentage-calculator — “50 is what % of 0?” displayed 0%. Change from 0 to 120 displayed 0. Both are undefined. Explain which denominator must be nonzero. Keep 0 out of 50 valid at 0%, and 80 to 120 valid at +50%.

- /tools/discount-calculator — ₹2,499 at 150% plus 10% produced ₹3,623.55 saved and 145% off. Reject percentages outside 0–100 and negative prices. Recheck 30% then 10% on ₹2,499. Expect ₹1,574.37 payable, ₹924.63 saved, 37% off. Remove the unsupported sales-tax promise unless a working control already exists.

- /tools/age-calculator — a future birthday such as 2030-01-01 on 2026-12-17 made the result disappear silently. Use the local calendar date as the maximum and show “Choose today or an earlier date.” Recheck today and a leap-day birthday. Match the description to the units actually displayed.

- /tools/gst-calculator — review inclusive and exclusive modes, zero rates, invalid amounts, tax breakdowns and rounding. For example, ₹1,000 before 18% GST and ₹1,180 including 18% GST should agree on ₹180 total tax. Leave correct behavior unchanged.

### Verification

Add small table-driven regression tests for these cases.

## Phase 26 · Fix timestamps and multilingual text tools

### Scope

Repair these edge cases without changing unrelated tools.

### Reproduction and expected behavior

1. /tools/timestamp-converter accepts -1 and 1 but rejects 0. Treat 0 as 1970-01-01T00:00:00.000Z. Separate blank or malformed input from zero. Preserve supported seconds and milliseconds. Check 946684800 and 1704067200000.

2. With Asia/Kolkata selected by the browser, a fresh page showed 18:57 local and 13:27 UTC. The reverse field started at 13:27 and converted it as local time. Initialize both directions from the same instant using local date parts for a local input. Label the timezone. Round-trip a fixed 2026-12-17T13:27:00Z instant through 18:57 IST and UTC, allowing only the field's displayed precision. Also check a local date boundary.

3. /tools/character-counter counted “అఆ” as 2 characters, 6 UTF-8 bytes and 0 letters. Expect 2 letters. “అఆ a1!” must yield 3 letters, 1 digit, 1 space, 1 punctuation mark and 10 bytes. Use Unicode character properties for letters and decimal digits. Test Hindi, Telugu, accented Latin and emoji. Keep byte length separate and label the character-counting convention.

4. /tools/word-counter showed ~1m with zero words for both empty and whitespace-only input. Show 0 min when word count is zero. Check one word and a multi-paragraph sample.

### Related checks

Use Intl.Segmenter when a user-visible count needs grapheme boundaries and provide a practical fallback. Test a daylight-saving timezone as well as UTC and IST. Review related reusable text functions used by case conversion, cleaning and duplicate removal for the same assumptions. Preserve legitimate multilingual characters. Add focused regression tests for confirmed defects.

## Phase 27 · Keep controls visible and restore sessions safely

### Test setup

Fix these overlapping controls in the shared N1 shell. Test on a clean local profile with only synthetic tabs.

### Reproduce the mobile failures

At 390×844, open URL Encoder in /workspace, duplicate it, then close both tabs. The test showed Tabs (0) and a recoverable 1-tab session. On / the recovery panel spanned y=639–768. It covered the bottom of the code field and all of Open Drop at y=667–711. It also appeared on top of global search. The search category tabs were 34 px high inside a strip with only 11 px of usable height.

### Repair session recovery and search

Trace autosave, cross-tab events and intentional close versus crash recovery. Do not resurrect deliberately closed tabs. Preserve legitimate, opted-in recovery and open sessions in other windows. Move recovery into normal page flow or a dismissible non-blocking prompt. “Later” must preserve the snapshot. Never discard drafts to dismiss a reminder. While search is open, keep focus inside it and the recovery controls outside its interactive layer. Make the filter strip tall enough for the controls and scroll only results vertically.

### Repair the Tools layout

At 1024×768 expand the /tools sidebar. The List button ran from x=1037 to 1082 and Grid was clipped. Even when collapsed the heading had just 173 px. Make the toolbar wrap or stack based on its available container width. Do not hide overflow to mask the problem. Give the title a readable line length.

### Responsive checks

Check 360, 390, 768, 1024 and 1366 px. Verify Open Drop with a synthetic invalid code, keyboard search, dismissal, successful recovery, and reachable Grid/List controls in both sidebar states. Check hit targets at their centers, including with fixed navigation visible.

### Shared components

Inspect the shared layout on Home, Workspace, Dashboard, Drop, Board, Duel, Tools, the six Studios and Flow. Check the Clipboard shelf, Activity drawer, notifications and dialogs. Fix common causes in shared components. Exercise Escape, keyboard focus restoration, background scrolling, the mobile keyboard and bottom safe areas. Aim for 44 px touch targets. Capture local before/after views of the affected layouts. Do not run a full route-by-width matrix.

## Phase 28 · Make Drop rules and privacy wording consistent

### Scope

Compare the current N1 checkout against these older public screens before editing. Phase 21 is live. Keep its corrected wording and change only remaining inconsistencies. The 10-view and burn conflict was confirmed again on e821e6b. Review /, /drop, the recipient view, /help, /privacy, and the shared footer. Verify claims against actual client and API behavior. Use local fixtures. Never create a production Drop.

### One clear access rule

On /drop, choose Text Drop, type “N1 test”, choose a custom limit of 10 and enable Burn After Reading. The reviewed form still allowed editing the 10-view limit while promising destruction on first access. When enabled, show the effective one-view rule, disable conflicting inputs and submit a consistent request. When disabled, restore the previous valid limit. Verify what counts as a view on the backend before wording the promise. Confirm Files and Text match. A custom value of 2.5 was invalid in HTML yet Create stayed enabled. Apply integer validation to the actual supported range (the live form showed 1–100), give inline guidance and keep client/API validation consistent. Keep the established one-opening semantics for downloads within an opened session. Verify failed passwords and metadata requests do not consume a view.

### Accurate privacy and expiry information

Before the release, the Privacy page said 5 minutes to 7 days while the sender and Help began at 15 minutes. Distinguish API limits from visible presets if they differ. Prefer shared constants. The earlier homepage promised zero residual storage while Privacy lists caches, preferences, history and recoverable layouts. Explain local browser data separately from temporary server storage. Confirm how passwords control access, what expires, and when. Avoid unsupported encryption, guaranteed erasure and anonymity promises. Remove suggestions to paste private keys or account credentials. Use a harmless example such as meeting notes. Show a brief summary derived from the actual choices. For example, “Your link expires in 1 hour. It can be opened once and requires a password.” Only show this when all three statements apply.

### Verification

Verify the summary, outgoing local test payload and recipient explanation agree for unlimited, custom, single-view, and toggling back. Check 0, 1, 2.5, 100 and 101. Report any server-side uncertainty separately. Include the actual recipient behavior using local fixtures if possible. Keep existing access protections intact.

## Phase 29 · Rewrite N1 in plain English

### Writing rules

Edit the real N1 screens and messages. Preserve the newly shipped sample workflow and existing accurate Phase 21 corrections. Keep the exact terms people search for, including JSON, SQL, OCR, EXIF, MP4 and WebM. Use short verbs in buttons and explain the consequence next to any setting. Put implementation details such as OPFS, WASM, bcrypt, DAGs, codecs and WebSockets in optional details when useful. Keep technical labels in developer tools where they aid a decision.

### Suggested wording

Use this copy as a starting point. Check it against actual behavior.

- Home heading → “Share files with a link that expires.”
- Home supporting line → “Send files or text without an account. Choose when the link stops working.”
- Home actions → “Create a link”, “Open a link” and “Browse tools”.
- “Server-Mediated Ephemeral” → “Stored temporarily on N1” for a server upload.
- “Encrypted Vault Conduit” → remove the badge. In the empty state say “Choose files or paste text to start.”
- “Confidential Text Payload” → “Text to share”.
- “Auto-Destruct Timer” → “Link expires in”.
- “Max View Limit” → “How many times can this be opened?”
- “Require passphrase to unlock & download” → “Require a password to open this link.”
- “1 Payload Queued” → “Text ready” or the selected file count.
- “Collaborate Freely. Vanishes Automatically.” → “Start a shared whiteboard.”
- “Authoritative 60-second server clock” → “You both have 60 seconds to answer.”
- “Valid DAG” → “Steps connected” only when that is true. Distinguish missing files from invalid connections.
- “Compose local DAG workflows” → “Connect steps to process files on this device.”
- “Local OCR Studio” → “Extract text from images and PDFs (OCR)”.
- “Apple AAE sidecar matching” → “Select the original photos too. An AAE file contains edit instructions and needs its matching photo.”
- “Start Fresh” → “Discard saved session” only if it really deletes that session. Provide “Later” separately.
- “Burn After Reading” → “Delete after one opening” if that matches actual behavior.
- “Spin up an anonymous shared whiteboard” → “Create a board and invite others with a link.”
- “Anonymous Multiplayer Quiz Arena” → “Challenge a friend to a quiz.”
- “Execute Workflow” → “Run workflow”.
- “Operation Library” → “Available steps”.
- “On-Device WASM” → “Processing happens on your device.”
- “Transcode Media” → “Convert video”.
- “Target Video Bitrate” → “Video quality and file size”. Keep the bitrate value and units available in advanced controls.

### Final copy review

Review empty, loading, success, failure, offline and retry copy. A busy screen should answer what the user is doing, where the file goes and what happens next. Remove redundant badges, version labels and repeated privacy paragraphs. Verify names in search, menus, labels and mobile layouts. Do not rename routes or break existing bookmarks. Keep “Try a sample workflow” visible. Include placeholders, tooltips, dialogs and notifications in the review. Make errors explain what happened, whether the work is safe and what the user can do next. When the source is preserved, say “MP4 export failed. Your recording is still here. Try again or choose WebM.” Keep raw diagnostics expandable. Provide a short before/after copy summary.

## Phase 30 · Refine the visual design across N1

### Inspect before changing

Refine the existing N1 app in place. Start from Phase 22. Keep “Try a sample workflow” and the working sample photo demo prominent. Skip any layout suggestions already implemented. Keep the N1 mark, recognizable prism, both themes and existing features. Start with Home and Tools, then carry shared changes into Workspace, Drop and Media Studio. Reuse existing local fonts and open-source components. Keep the frontend light for an 8 GB Windows laptop. No new backend, paid services or animation libraries. Inspect rendered views of Home, Drop, Board, Duel, Tools, Dashboard, Workspace, all six Studios, Flow and Privacy Center before editing. Identify the biggest repeated problems and fix shared components first. Preserve correct Phase 27 responsive behavior and Phase 29 language.

### Visual direction

Art direction — use a quiet ink or warm paper background, strong readable type, a single violet action color and thin dividers. Reserve red, amber and green for meaningful states. Let one interactive prism carry the identity. Remove gradients from sentences, fake status chips, repeated “New” and “Popular” stickers, nested outlines, excessive pills and decorative technical labels. Use whitespace and alignment to group controls. Give buttons a clear primary, secondary or text treatment. Reserve monospace for code and values that need it. Define shared type sizes, input heights, predictable spacing, contrast, focus styles, icons and surface treatment. Change the actual hierarchy and composition. A color swap alone is insufficient.

### Home and 3D

Home — make creating a link and entering a six-character code immediately accessible. Put the prism beside this on wide screens, below the actions on narrow screens. Keep one module selector. Check whether the same five choices still repeat below the 3D scene. Replace the repeated feature grid with compact shortcuts for Board, Duel, Tools and Workspace. Preserve keyboard navigation, reduced motion and a lightweight static fallback. Stop rendering offscreen. Keep the prism purposeful with subtle lighting and responsive interaction. Avoid distracting spins or particle effects. Skip visual effects on weak hardware and avoid animating every element.

### Tools and discovery

Tools — lead with the search field. Collapse the tall intro and put the result count beside search. Use compact filters and rows grouped by purpose, with a short description and favorite action. Preserve the grid/list preference. Put at least one complete tool result in the initial 390×844 viewport. Searching “OCR” currently returns no tool while global search finds /studio/ocr. Add a clearly labeled Studios section using the existing navigation registry, separate from the count of 32 utilities. Test “OCR”, “extract text”, “AAE” and an unknown query. Clear filters and preserve keyboard navigation.

### Navigation and editors

Workspace and Studios — eliminate duplicated Search, Shelf, Activity and theme controls across header and sidebar. Keep one reachable location for each. Give editor content the space. Replace the string of tiny tab icons with a clearly labeled overflow menu while preserving shortcuts. For Media Studio, use a large preview, a compact settings column and one export button. Put previous outputs below with format-specific actions. Move codec diagnostics into Details. Prevent sticky headers and bottom bars from covering controls. On mobile use a single column with accessible settings and export actions. Keep pinning, duplication, closing, reordering, split views, recovery and keyboard commands available. Make navigation clearly indicate the active location. Keep advanced options discoverable without always showing them.

### Task-specific layouts

- Image Studio — make the preview dominant. Keep editing controls contextual and show a clear before/after comparison.
- PDF Studio — prioritize document reading, page thumbnails, selection, drag-and-drop and page operations.
- Developer Studio — prioritize editor space, readable code, useful split views, formatting and precise inline errors.
- File Studio — use a clear file list with selection state, batch actions and a preview of pending changes.
- OCR Studio — pair the document with extracted text. Explain language downloads and format limitations in plain English.
- Media Studio — preserve Phase 23 retry behavior, playback, trim, conversion and output history. Keep the stage usable with the settings panel open.
- N1 Flow — give the canvas the most space. Make inputs, processing, decisions, outputs, errors and completion distinguishable by text or shape as well as color. Simplify the library and inspector while preserving execution and validation.
- On phones, use single-column layouts, contextual toolbars or bottom sheets where useful. Keep actions reachable with the virtual keyboard visible. Never require an oversized desktop layout to use an editor.

### Design checks

Check 390×844, 768×1024, 1024×768 with sidebar expanded, 1366×768 and 1440 px desktop. Test keyboard focus, both themes, text zoom and reduced motion. Aim for 44 px touch targets, readable body text and WCAG AA contrast. Capture local before/after views of Home, Tools, Media Studio and another editor. Report any remaining clipping, inaccessible features or performance regressions.

## Finish the run

1. Review the accumulated diff. Confirm earlier fixes remain intact after the visual work, including MP4 failure handling, JSON precision, calculator results, mobile search, recovery and Drop settings. Do not discard unrelated edits.
2. Run relevant local type, lint and regression checks using the repository's existing scripts. Run one final local build when supported. Recheck the sample photo workflow, Text Drop, Java selection in Duel and JSON search. Keep test artifacts local and use synthetic data.
3. Update only documentation affected by the implemented behavior, including the README when applicable. Describe local changes accurately and do not claim deployment.
4. Give the owner one concise final report by phase. Include root causes for confirmed bugs, affected files, before/after results, tests actually run, local screenshots if available and remaining limitations. Separate passed checks from untested areas. State that all eight are complete only when every phase has supporting evidence. Leave the work local for review.

## References for the MP4 investigation

- [MDN · Using WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Using_the_WebCodecs_API)
- [MDN · VideoEncoder state requirements](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder/encode)
- [MDN · Checking encoder configurations](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder/isConfigSupported_static)

## Run log

Only this section of the brief is editable. Implement the requested changes in the project source and tests. Use “Pending”, “In progress”, “Verified”, “Already verified”, “Unverified” or “Blocked”. Add short notes below the table if needed. Keep test output concise and free of secrets.

**Starting branch and commit** — `n1-v2-refinement` @ `dc4bed6`  
**Pre-existing changes** — In-progress Phase 23 Media Studio reliability edits across `apps/web/src/lib/media-studio/{types,capabilities,video-engine,audio-engine}.ts`, `apps/web/src/lib/activity/activity-manager.ts`, `apps/web/src/components/media-studio/{MediaPreviewStage,MediaStudioWorkbench}.tsx`  
**Next action** — Complete. All Phases 23–30 implemented and verified locally on `n1-v2-refinement` (no commit/push/deploy performed).

| Phase | Status | Changed paths and outcome | Check or remaining action |
|---|---|---|---|
| 23 | Verified | Fixed H.264 L4.0+ codec selection, preflight `isConfigSupported`, async `VideoEncoder`/`AudioEncoder` first-error capture, `encodeQueueSize` backpressure, `VideoFrame.close()` disposal, retry keyframe isolation, foreground duplicate toast suppression, and separate `"Previous export · PNG"` snapshot display (`apps/web/src/lib/media-studio/{types,capabilities,video-engine,audio-engine}.ts`, `apps/web/src/lib/activity/activity-manager.ts`, `apps/web/src/components/media-studio/{MediaPreviewStage,MediaStudioWorkbench}.tsx`, `docs/n1-v2/KNOWN_LIMITATIONS.md`, `apps/web/tests/phase23-media-reliability.test.ts`, `tests/e2e/phase23-media-reliability.spec.ts`). | Unit (`11/11` in `phase23`+`phase13` suites) & Playwright (`2/2` in `phase23-media-reliability.spec.ts`) passed; WebCodecs H.264 runtime verification on headless Chromium limited by host codec availability (tested via WebM native + fault-injected MP4 + mocked WebCodecs). |
| 24 | Verified | Implemented iterative RFC 8259 token-preserving lossless JSON analyzer & formatter (`apps/web/src/lib/developer-studio/lossless-json.ts`); wired across standalone `JsonFormatterTool` (`DeveloperTools.tsx`, making `Minify JSON` non-destructive), `DataStudio` (`data-engine.ts`, `data-worker.ts`, `DataStudioPanel.tsx`, blocking lossy JS Number/Object conversions with clear errors and clearing stale copyable outputs), and Flow `flow.dev.json-format`. Added `apps/web/tests/phase24-lossless-json.test.ts`. | `tsc --noEmit`, Vitest (`243/243` across `@n1/web`), & Playwright `phase28-30-verification.spec.ts` passed. |
| 25 | Verified | Extracted shared input checks and exact calculator math into `apps/web/src/lib/calculators.ts` (`parseCalculatorNumber`, zero-interest EMI `P/n`, non-zero denominator checks in Percentage, `0–100%` & non-negative price validation in Discount, local calendar date validation + future-date blocking + birthday-today/leap-day handling in Age, custom/0% GST parity), updated `CalculatorTools.tsx` (with unique `<label htmlFor>` & inline error suppression of stale outputs) and `tools-data.ts` honest copy. Added `apps/web/tests/phase25-calculators.test.ts`. | Vitest (`243/243` across `@n1/web`) & Playwright `phase28-30-verification.spec.ts` passed. |
| 26 | Verified | Extracted `apps/web/src/lib/text-and-time.ts`; fixed epoch `0`, `-1`, `1`, seconds/ms heuristic, local-timezone `datetime-local` initialization & roundtrip in `TimestampConverterTool` (`DeveloperTools.tsx`), Unicode `\p{L}`/`\p{Nd}` + `Intl.Segmenter` counting, `0 min` empty read time, and Unicode-safe Case/Cleaner/DuplicateLines transforms (`TextTools.tsx`). Added `apps/web/tests/phase26-timestamps-multilingual.test.ts`. | Vitest (`243/243` across `@n1/web`, including `Asia/Kolkata`, `UTC`, & `America/New_York` DST checks) & Playwright `phase28-30-verification.spec.ts` passed. |
| 27 | Verified | Prevented closed/duplicated Workspace tabs from resurrecting as 1-tab recovery snapshots (`studio-draft-bridge.ts`, `workspace-store.ts`, `WorkspaceShell.tsx` mount guard); added synchronous discard watermark `n1_recovery_discarded_before_ms` (`session-recovery.ts`) so immediate reload after `"Discard saved session"` never resurrects snapshots from async IndexedDB delete lag; moved recovery & PWA update banners into normal document flow (`GlobalFlowNotices.tsx`, `MainShell` in `SiteShell.tsx`) with `Later` snooze and `inert` backdrop isolation while search is open (`ShellProvider.tsx`, `CommandPalette.tsx`); fixed `CommandCenterDialog` mobile filter height/scroll & `WorkspaceToolLauncherModal` Escape/focus restore; wrapped `/tools` toolbar at `1024px` (`tools/page.tsx`); added mobile `MobileBottomNav` blur delay & `scroll-padding-bottom` (`globals.css`). Added `tests/e2e/phase27-layout-recovery.spec.ts`. | Playwright `6/6` passed (`phase27-layout-recovery.spec.ts` `3/3` + `phase17-pwa-privacy.spec.ts` `3/3`) in the final 36/36 run against rebuilt `@n1/web`. |
| 28 | Verified | Unified canonical Drop view limits (`MIN_MAX_VIEWS=1`, `MAX_MAX_VIEWS=100`), `EXPIRY_LABELS`, `parseStrictDropViewLimit`, and `resolveEffectiveDropLimits` in `packages/shared/src/constants/index.ts`; enforced strict integer + single-opening burn normalization in `packages/validation/src/drop.schema.ts` and `apps/api/src/services/drop.service.ts`; extracted `apps/web/src/lib/drop-rules.ts` and updated `apps/web/src/app/drop/page.tsx` (disables/restores view limits across `burnAfterReading` toggles, rejects `0`/`2.5`/`101` inline, removes credentials/private-keys placeholder & client-encryption claim, renders derived rule summary); aligned `/d/[code]`, `/privacy`, `/terms`, and footer wording. Added `apps/web/tests/phase28-drop-consistency.test.ts` & API parity assertions in `apps/api/tests/drop-creation.test.ts`. | `@n1/web` Vitest (`243/243`), `@n1/api` Vitest (`39/39`), & Playwright `phase28-30-verification.spec.ts` passed. |
| 29 | Verified | Rewrote core UI, settings, empty/loading/error/retry copy in plain English across Home (`page.tsx`: `"Share files with a link that expires."`, `"Create a link"`, `"Browse tools"`), Drop (`drop/page.tsx`, `DropTransferVisual.tsx`: `"Text to share"`, `"Link expires in"`, `"How many times can this be opened?"`, `"Require a password to open this link."`, `"Choose files or paste text to start."`, `"Text ready"`/`"N files ready"`), Board (`board/page.tsx`: `"Start a shared whiteboard."`), Duel (`duel/page.tsx`: `"Challenge a friend to a quiz."`, `"You both have 60 seconds to answer."`), Flow (`FlowWorkbench.tsx`: `"Steps connected"`, `"Available steps"`), OCR (`OcrStudioWorkbench.tsx`: `"Extract text from images and PDFs (OCR)"`, `"Processing happens on your device"`), Media (`MediaStudioWorkbench.tsx`), Image Converter (`ImageConverterTool.tsx` AAE guidance), Recovery (`GlobalFlowNotices.tsx`, `WorkspaceShell.tsx`: `"Discard saved session"` + `"Later"`), and Help/FirstUseGuide while keeping searchable terms (`JSON`, `SQL`, `OCR`, `EXIF`, `MP4`, `WebM`) and updating E2E selectors cleanly. | Verified via `pnpm typecheck`, `pnpm lint`, `pnpm --filter @n1/web lint`, `pnpm build:web`, Vitest (`243/243`), and Playwright (`36/36`). |
| 30 | Verified | Deduplicated chrome controls (`Navbar.tsx` vs `AppSidebar.tsx`, studio headers in `ImageStudioWorkbench`, `PdfStudioWorkbench`, `OcrStudioWorkbench`, `FlowWorkbench`, `MediaStudioWorkbench`); streamlined Home (`page.tsx`) & `PortalQuickStudioDock.tsx` (removed duplicate module selector & `32 Local Tools →` link); removed repeated `New`/`Popular` badges (`ToolCard.tsx`); search-first `/tools` header with `Showing X / 32 tools` and searchable `DEDICATED_STUDIOS` section (`tools/page.tsx`); collapsed Media Studio codec diagnostics inside `<details>` (`MediaStudioWorkbench.tsx`); consolidated Workspace desktop tab strip icon buttons into labeled overflow menu (`WorkspaceShell.tsx`). Added `tests/e2e/phase28-30-verification.spec.ts` and captured screenshots in `docs/screenshots/n1-v2-phase30/`. | `pnpm typecheck` PASS, root & web lint PASS (0 errors), `pnpm --filter @n1/web` Vitest `33/33` (`243/243`), `@n1/api` Vitest `2/2` (`39/39`), `pnpm build:web` PASS (`60/60` routes), Playwright `36/36` PASS (1.4m). |
