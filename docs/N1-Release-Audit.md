# N1 release audit

**Hold the release sign-off** · 24 December 2026 · [Production site](https://n1-pi-eight.vercel.app/)

Four defects should block project closure. SQL Formatter changes query content. Mobile studio controls move outside the screen. Four Presets menus hide content. Small phones lose most of the Join Duel button. Fix those first, then repeat the relevant checks on a real phone.

## How to read the evidence

This was a live, black-box UI audit using Chrome, the four supplied iPhone screenshots and synthetic data. All 32 utility routes and all six studios were opened. The tables distinguish a verified result from a control that only loaded or generated a preview. No percentage score or claim of exhaustive coverage is warranted.

- Tested selected states at 320 × 640, 360 × 780, 390 × 844, 768 × 1024, 844 × 390, 1024 × 768 and 1536 px desktop width. Measurements use CSS pixels. The desktop scrollbar reduced available page width by 8 px in most phone emulations. Each utility had one narrow-width check, listed below.
- Chrome viewport changes model available space. They do not replicate iOS Safari, the iPhone keyboard, touch gestures, browser chrome or an installed PWA. The iPhone images corroborate some of the failures.
- UI observations and rendered dimensions are evidence. Engineering explanations and priorities are recommendations. No source changes, deployment, privileged access, load testing or security testing were performed.
- Only synthetic text, blank pages and a drawing were used for transfers. No personal screenshot or certificate was submitted. Both temporary Drops later showed Destroyed. The test Board was set to one hour. A private Duel, rematch and two-tab Pair session were exercised. Pair was disconnected. Dark mode was restored. N1 may show test history or recovery tabs, and test downloads may remain in Chrome. The recovery banner changed from one saved tab to a later three-tab layout. The prior snapshot was not opened or discarded manually. No existing storage was cleared.

## Fix before sign-off

### N1-01 · SQL Formatter changes literal values and comments

**High · Reproduced twice · [SQL Formatter](https://n1-pi-eight.vercel.app/tools/sql-formatter)**

Paste this query without executing it.

```sql
select 'bread and butter' as title -- from a comment
from items;
```

The output preview showed the following result.

```sql
SELECT  'bread
AND  butter' as title --
FROM  a comment
FROM  items;
```

The value changed and a comment became active SQL text. A second string containing 'select from where and or' was split and capitalized inside the quotes. This can change a query's meaning when the user copies it.

**Fix and verify.** Use a dialect-aware formatter or tokenizer that protects strings, quoted identifiers and comments. Preserve the line break that terminates a line comment. Add tests for doubled quotes, block comments, multiline strings and quoted keywords. Check preview, copied text and repeat formatting. Disable formatting of unsupported syntax until it can be preserved safely.

### N1-02 · Studio toolbars and drawers move with the document

**High · Reproduced · [PDF Studio](https://n1-pi-eight.vercel.app/studio/pdf?mode=merge) · [Image Studio](https://n1-pi-eight.vercel.app/studio/image) · [File Studio](https://n1-pi-eight.vercel.app/studio/file)**

1. Set the window to 390 × 844. Open Home and select **Merge PDFs**. Compare with opening the same address directly in a fresh tab.
2. Scroll, then open **Organize**. Add A4 and Letter pages if needed. Repeat after coming back from Lens.
3. Observe the toolbar, drawer and Done position. Check keyboard focus as well.

| State | Observed top edge |
| --- | ---: |
| PDF loaded directly, 68 px toolbar | 775 px |
| Home → Merge PDFs, settled at top | 962 px |
| After opening Organize via in-app navigation | Toolbar 347 px, drawer −205 px, Done −193 px |
| Reopened two-page document, before and after scrolling 480 px | 1164 px → 684 px |
| Image Studio with two files, then Resize open | 1337 px, later 578 px |
| File Studio with a CSV staged | 1046 px for a 54 px toolbar |

The control strip can land over the page or below the visible screen. The iPhone's broad blur band makes the obstruction worse. A root-width check alone missed this. In the failing PDF state, a fixed toolbar and drawer had an ancestor with computed transform `matrix(1, 0, 0, 1, 0, 0)`. In the working direct-load state, the ancestor had no transform. Image and File showed a similar ancestor. This is a strong lead for the layout bug.

**Fix and verify.** Mount fixed toolbars and drawers outside transformed route wrappers, or remove transforms on the containing ancestor when transitions end. Reserve space for the dock and bottom safe area. Confine blur to the actual dock. Keep Done accessible at all times. Exercise direct entry, in-app entry, Back, Lens handoff, rotation, scrolling and keyboard open/close. Check with and without the recovery banner. Ensure every part of the document can be moved clear of the dock.

### N1-03 · Presets popovers open off-screen

**High · Reproduced · Open Presets after entering each studio**

| Studio | Viewport width | Dialog left edge | Result |
| --- | ---: | ---: | --- |
| PDF | 320 | −175 | Over half of a 288 px panel hidden |
| PDF | 360 and 390 | −53 | Title and action text clipped |
| OCR | 390 | −28 | Left edge clipped |
| File | 390 | −32 | Left edge clipped |
| Media | 390 | −171 | Most of the panel hidden |
| Image | 390 | 50 | Fits in this state |
| Flow library | 390 | 0 | Fits horizontally |
| PDF | 768 and 1024 | 228 and 304 | Fits horizontally |
| PDF landscape | 844 × 390 | 228 | Top 280, height 204, bottom 484 before scrolling |

**Fix and verify.** Use one collision-aware menu or a phone sheet. Constrain the panel to the visible viewport with safe gutters, reposition it on resize and scroll, and allow internal vertical scrolling. Test a fixture with long preset names. The first letter, main action and Close must be visible or reachable without horizontal scrolling.

### N1-04 · Join Duel is cut off on small phones

**High · Reproduced · [Duel](https://n1-pi-eight.vercel.app/duel)**

The join row measured 338 px inside 246 px at 320. Its 76 px button started at x = 295 and ended at 371. Only about 17 px of the button lay inside the 312 px content area. At 360 it also ended at 371, clipping the label. At 390 it fits the screen but extends beyond the inner card. The tablet and desktop row also exceeded its inner width in some states. This affects joining by code. A direct challenge link worked.

**Fix and verify.** Give the input a shrinkable column and stack the button below it when space runs out. Check a six-character value, long nicknames, text enlargement, Enter, touch and a visible keyboard. The whole code, label and tap target must fit the card.

## Other reproducible findings

| ID | Priority | Evidence and impact | Acceptance test |
| --- | --- | --- | --- |
| N1-05 | Medium | The mobile PDF controls declare a modal but focus stayed on Organize. Escape left the dialog open and Tab went to Img→PDF outside it. | Focus a visible control on open. Keep Tab inside, support Escape and return focus to the opener. Check keyboard and VoiceOver. |
| N1-06 | Medium | A 1600 × 1200 Board PNG became an 842 × 595 pt PDF. Rotate +90° showed 595 × 842. After Export & Verify → Lens → PDF Studio it said 842 × 595, landscape, 0°. The portrait 833 × 1179 preview sat in a 541 × 382 landscape box. PDF → Images produced the correct portrait raster at 1240 × 1754. A rotated blank Letter page also reopened with misleading orientation. | Account for intrinsic page rotation and pending edits exactly once. Verify displayed dimensions, thumbnail, fit, page numbering and annotation coordinates at all four rotations. Check a second PDF reader. The evidence supports a display mismatch, not a claim that export erased the rotation. |
| N1-07 | Medium | In Flow, run JSON to CSV with a long unbroken filename and press Drop. The confirmation text needed 593 px inside 325 px. The iPhone Drop screenshot separately shows a long PDF name crossing the notice border. CSV staging was blocked after confirmation. CSV is absent from the accepted Drop types. | Wrap names anywhere, keep a full accessible name and prevent wide children from expanding the dialog. For unsupported output, disable Drop before confirmation and show why. Repeat with an accepted long PDF and an unsupported CSV. |
| N1-08 | Medium | [Text Diff](https://n1-pi-eight.vercel.app/tools/text-diff) compared A, B, C on separate lines against X, A, B, C. It reported three removals and four additions. | Align unchanged runs with a sequence diff. Show one insertion. Test middle deletions, repeats and blank lines. If line positions are intentional, label that mode explicitly. |
| N1-09 | Medium | [SQLite](https://n1-pi-eight.vercel.app/studio/developer) showed rowsModified = 5 after the sample seed and again after a read-only SELECT returning 42. | Reset per-run mutation statistics. A read-only query should show zero or omit this field. Verify after a write followed by two reads. |
| N1-10 | Medium | [Text Cleaner](https://n1-pi-eight.vercel.app/tools/text-cleaner) turned `<p>One</p><p>Two</p>` into `OneTwo`. | Preserve a text or line boundary for block tags and line breaks while keeping inline fragments intact. |
| N1-11 | Medium | [Regex Tester](https://n1-pi-eight.vercel.app/tools/regex-tester) promises capture breakdown and highlighting. With `([a-z]+)@([a-z.]+)` and `foo@bar.com`, the visible result showed only the full match at index 0 and Copy. | Render numbered and named captures, including unmatched optional groups, or narrow the description. Verify group 1 = foo and group 2 = bar.com. |
| N1-12 | Medium | [HTTP Status](https://n1-pi-eight.vercel.app/tools/http-status) advertises 1xx–5xx and the catalog promises all standard codes. Searching 404 worked. 100 and 206 returned no rows or explanation. No 1xx filter was present. | Supply the missing entries, 1xx filter and an empty state, or label the collection as selected common codes. |
| N1-13 | Medium | [Lens](https://n1-pi-eight.vercel.app/inspect) listed working PDF Studio and OCR handoffs while also saying no direct handoff was registered. At 390 px a related suggestion group measured 365 px inside 317 px. | Hide the empty message when any studio route is available. Distinguish studio and quick-tool recommendations. Keep the layout within the card. |
| N1-14 | Medium | [Help](https://n1-pi-eight.vercel.app/help) says tokens are never persisted under Session Recovery. Its Recent Drops answer and [Privacy](https://n1-pi-eight.vercel.app/privacy) describe locally stored owner deletion tokens. The recovery banner makes a broad claim. | Scope the promise to workspace snapshots and explain the separate device history. Verify the actual storage policy separately. This is a wording issue, not evidence of a leak. |
| N1-15 | Low | Help lists React, CSS & HTML, DevOps and other categories missing from the actual Duel picker. Java, Aptitude, Debugging and Brain Puzzles are live. Board Help directs users to Host while controls were under People. | Generate labels from the same live registry and use the correct menu path. |
| N1-16 | Low | Word Counter promises speaking duration but only reading time appeared. JSON Formatter promises repair yet trailing-comma input showed diagnostics without a repair action. | Add the advertised behavior or revise the copy. Keep any repair optional and show the proposed change. |
| N1-17 | Low | At 390 px the workspace Resizer width/height row needed 318 px inside 267 px. At 320 the QR color section overflowed its own box by 28 px. Both are layout risks, with no proof the whole action is inaccessible. | Stack numeric fields or swatches at narrow widths. Test 200% text size, long translations and focus outlines. |
| N1-18 | Low | The PDF tool row is horizontally scrollable, with 559 px of buttons in 366 px. The rightmost button looks cut off. The iPhone Drop file/text selector wraps vertically. Both controls remain functional in the cases exercised. | Add a visible scroll cue or More menu, keep the active tool visible and let the Drop selector occupy a full row. |

## All 32 tools

The width column records the narrow layout pass, in CSS pixels. Functional tests also used desktop and Workspace. **Pass** means the listed behavior was observed. **Issue** references a finding above. **Partial** means a meaningful step remains unverified.

| # | Tool | Width | Result | Evidence |
| ---: | --- | ---: | --- | --- |
| 1 | JSON Formatter | 390 | Issue 16 | Minify preserved 9007199254740993123, 1e400, −0 and both duplicate keys. Warned on duplicate and located a trailing comma at column 8. |
| 2 | Base64 | 390 | Pass | Hi 👋 encoded to `SGkg8J+Riw==` and manually feeding the decoder returned the exact string. Invalid input was rejected, though it exposed a raw browser error. |
| 3 | URL Encoder | 320 | Pass | For `?q=A+B&k=1&k=2&x=%26#part`, parsed q as A B, both k rows and x as &. |
| 4 | UUID v4 | 390 | Pass | Requested 25 and got 25 distinct strings with correct version and variant positions. Randomness quality was outside this check. |
| 5 | JWT Decoder | 390 | Pass | Decoded the sample, displayed the unverified warning and rejected a malformed token. |
| 6 | Regex | 320 | Issue 11 | Full match and index correct, capture details absent in tested result. |
| 7 | Hash Generator | 390 | Pass | For abc, the SHA-256, SHA-512, SHA-1 and MD5 results matched known test values. |
| 8 | Timestamp | 390 | Pass | Epoch 0 gave 1970-01-01T00:00:00.000Z and 05:30 in India. |
| 9 | SQL Formatter | 320 | Issue 01 | Quoted values and line comments changed. |
| 10 | Cron | 390 | Pass | `0 0 29 2 *` produced leap years 2028 to 2044. Minute 70 triggered the expected range error. |
| 11 | HTTP Status | 390 | Issue 12 | 404 worked, 100 and 206 did not appear. |
| 12 | Word Counter | 320 | Issue 16 | Hello world! followed by a blank line and This is N1. gave 5 words, 25 characters, 2 sentences and 2 paragraphs. |
| 13 | Character Counter | 390 | Pass | Aé 3!👋 gave 6 graphemes, 7 UTF-16 units, 10 UTF-8 bytes, 2 letters, 1 digit and 1 space. |
| 14 | Case Converter | 390 | Pass | Hello World 42 gave helloWorld42, hello_world_42, HELLO_WORLD_42 and the other expected variants. |
| 15 | Duplicate Lines | 320 | Pass | A, a, padded A, blank, b, b reduced to A and b under defaults. The blank line was also counted as a duplicate. |
| 16 | Text Cleaner | 390 | Issue 10 | Normalized curly quotes and spaces, but merged adjacent paragraphs. |
| 17 | Text Diff | 390 | Issue 08 | Leading insertion caused a cascade of false differences. |
| 18 | Markdown | 320 | Pass | Heading, emphasis, two list items and inline code containing a less-than sign rendered. |
| 19 | Slug Generator | 390 | Pass | Café Déjà Vu – Hi! 2026 became `café-déjà-vu-hi-2026` in Unicode mode. |
| 20 | GST | 390 | Pass | ₹1,000 + 18% yielded ₹1,180. Inclusive ₹1,180 recovered ₹1,000 plus ₹90 each of CGST and SGST. |
| 21 | Loan EMI | 320 | Pass | ₹120,000 at 0% for 1 year gave ₹10,000 monthly, zero interest and ₹120,000 total. |
| 22 | Percentage | 390 | Pass | 25% of 200 gave 50. Zero denominator and zero starting value both produced visible validation. |
| 23 | Discount | 390 | Pass | ₹1,000 with 50% then 50% gave ₹250 payable, ₹750 savings and 75% overall discount. |
| 24 | Age | 320 | Partial | 29 Feb 2024 showed 1,029 days lived as of 24 Dec 2026. The next birthday used a March 1 convention in 2027. Check and document that convention. |
| 25 | Image Converter | 390 | Pass | Reopened a real JPEG via Lens. Selected PNG and 90°. The batch finished with one success, zero failures. Compare showed original 1600 × 1200 and output 1200 × 1600. |
| 26 | JPG to PDF | 390 | Partial | Received one actual 1600 × 1200 JPG, displayed page controls and enabled Generate. Standalone download bytes were not checked. The separate Studio PDF path was validated. |
| 27 | Image Compressor | 320 | Pass | A 1.5 KB WebP at default 75% yielded 3.9 KB. The tool accurately warned that size increased rather than reporting fictitious savings. |
| 28 | Image Resizer | 390 | Partial · 17 | Half-size changed 620 × 877 to 310 × 439 with ratio lock. Downloaded pixels unverified here. Studio resize was independently verified through Lens. |
| 29 | JPG to PNG | 390 | Pass | Generated a PNG preview at the source dimensions of 1600 × 1200 with download enabled. |
| 30 | QR Generator | 320 | Partial · 17 | Changing 320/M to 512/H produced a real 512 px preview. Independent phone scan and downloaded PNG/SVG not verified. |
| 31 | WebP Converter | 390 | Partial | Accepted actual WebP. Switching to PNG removed lossy quality controls and offered download. Output file not independently opened. |
| 32 | Metadata & EXIF | 390 | Partial | Read WebP, 1,520 bytes and 620 × 877 correctly, matching Lens. No known camera EXIF or GPS fixture used. |

## Studios and end-to-end paths

| Area | Confirmed on production | Remaining checks |
| --- | --- | --- |
| PDF Studio | Added A4 and Letter, rotated, undid, redid, exported a 670 B two-page PDF and inspected it in Lens. Rendered both pages as PNGs. A separate text note survived export, Lens, reopen and Extract Whole PDF with all 22 characters of **Approved · Review Note**. Converted a Board PNG to a one-page PDF. | Merge independent source PDFs, ordering and splitting ZIP contents, compression fidelity, signed and protected files, metadata removal, watermark coordinates and annotation placement on rotated pages. |
| Image Studio | Two PNGs received. Both finished. At 50%, image one went from 1240 × 1754 to WebP 620 × 877 and 1,520 bytes. Lens confirmed dimensions and type after a real Drop. Board PNG converted into a 1600 × 1200 JPEG of 45,967 bytes verified in Lens. | HEIC and paired AAE, color accuracy, grid/collage, crop, watermark, metadata and GPS removal, ZIP manifest, many files, low-memory cancellation and retry. |
| OCR Studio | A drawing without text returned no words and disabled empty output actions. A new Board image with **HELLO WORLD 123** exported into a PDF returned exactly that English text, including in Dev Studio. Requested Searchable PDF. | Independently search the saved PDF, verify Hindi and Telugu, multi-page crop, error recovery and offline packs. The UI explicitly limits some searchable PDF glyphs. |
| Developer Studio | Lossless JSON minification preserved the difficult sample. Local SQLite returned 42 and A,B. Sample sandbox log appeared, Mermaid rendered export controls, API Client GET to N1's own public Help page returned 200. Network-dependent mode was labeled. | SQLite statistics fix, CSV/YAML/XML/TOML round trips, large inputs, more code and diagram formats, API cancellation and error behavior. |
| File Studio | CSV arrived, rename prefix appeared in proposed new path, one file and 20 B were correctly counted. Archive module recognized one file. Duplicate scan was disabled with one item. | Reopen a real ZIP, check nested folders, duplicate pairs, checksums against a second reader, and an ordinary encryption/decryption round trip with disposable files. |
| Media Studio | Parsed two valid WebVTT cues. A reversed SRT cue produced the correct timestamp error. Export buttons still appeared enabled, so check the final save guard. Video panel loaded. | Real MP4/WebM, trim, GIF, audio extraction, normalized export, A/V sync, playback after download, retry and supported browser combinations. Microphone, screen recording and personal media were not used. |
| Drop | Correct passphrase revealed the exact Unicode text once. Reload then showed Destroyed. A one-opening file warned before preview, was consumed via Lens and then showed Destroyed on a second client. Whitespace was blocked, 10,000 characters allowed and 10,001 flagged. | Failed unlock handling, real expiry, owner deletion, interrupted downloads, multi-file ZIP, limits and simultaneous access. Visible destroyed state does not establish physical server deletion. |
| Board | One-hour room, draw, undo, redo, host editing switch, raise/lower hand sync, Fit board, second-tab drawing and PNG transfer to PDF/Image all worked. Invite URL excluded the private host parameter. | Same-profile tabs both appeared as protected hosts. Test a genuinely separate guest before signing off on view-only, promotion, removal, reconnect, follow view, chat and expiry. Do not use a host URL for this. |
| Quiz Duel | Private Java Medium three-question match completed with consistent 390–252 scores, 3/3 and 2/3. Answer explanations opened. A rematch created a new room. Keyboard 1 scored, timeout recorded two skips and three skips. | Random matchmaking was avoided to keep real users out of the audit. Verify reconnection, simultaneous finish, ties, missing player and other categories. |
| Pair | Generated a code, joined from another tab, confirmed on both sides. Sent the exact 15-byte test note **N1 QA sample 42**. Receiver reported integrity verified and displayed the same content. Revocation closed direct transfer. | Separate phones, QR camera, separate networks, file chunks and server fallback. The same-machine result does not establish cross-network reliability. |
| Flow | JSON-to-CSV produced 20 B. Lens displayed header id,name and correctly quoted the comma in A,B. The homepage example produced actual 1200 × 800 pixels from 1920 × 1280 and offered a 33.1 KB ZIP. | Check ZIP contents, failed branches, cancellation, import/export, saved presets and unsupported targets. Validate each of the 23 available step types before advertising comprehensive coverage. |
| Navigation and Workspace | Home search for merge pdf and Enter routed to PDF merge. Command palette searched percentage and Enter opened the calculator. Ctrl+K and Escape worked on desktop. Calculators filter returned five. Mobile menu opened and closed. Split and Single changed pane states. A fourth heavy tool was blocked with an explicit three-tab limit. Theme toggled to light and back. | Recovery across reloads and multiple windows with isolated test data, Favorites persistence, keyboard traversal, screen reader behavior, reduced motion and offline restart. |
| Support and settings | Reviewed dashboard sections, Help, Terms, Privacy, design system, graphics menu and the public admin login boundary. Service worker reported active. Some console warnings reference the deprecated THREE.Clock. | No privileged admin actions. No independent verification of server configuration, offline cache policies, retention, security, deployment health, accessibility conformance, sustained load or speed claims. |

## Final regression run

1. **Protect output integrity.** Add the SQL tests first. Reopen rotated and annotated PDFs in an independent reader. Compare extracted text, order, orientation and pixel dimensions. Inspect actual ZIP contents and downloaded files before marking each complete.
2. **Fix shared mobile containers.** Start with N1-02, N1-03 and N1-05, then fix the Duel row and filename wrapping. Retest both direct links and Home, Lens, Flow and Back navigation. Test while scrolled to the top, middle and bottom.
3. **Use two real devices.** Repeat on iPhone 14 Safari and Android Chrome, portrait and landscape, with keyboard and browser chrome visible. Test a genuine Board guest and device-to-device Pair. Include 320, 360, 390, 430, 768, 1024 and wide desktop layouts in automated regression.
4. **Check every promise that remains public.** Prioritize media exports, OCR language support, ZIPs, file privacy controls, offline operation and interrupted sessions. Resolve help discrepancies. Clearly label any remaining unsupported capability.
5. **Record the release decision.** For each open row, retain build identifier, device, steps, actual result and evidence. Close the project only after the four blockers pass on the deployed build and each remaining gap is either verified or explicitly accepted. No fixes are implied by this audit.

