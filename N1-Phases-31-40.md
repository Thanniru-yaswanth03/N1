# N1 | Phases 31–40

## Study Board, one-tap tools and plain English

**Live review · 23 December 2026**  
[N1 production site](https://n1-pi-eight.vercel.app/) · Implementation prompts for the local N1 project

**Start here.** Fix misleading host actions and protect shared work first. Then let people search by task and go straight into the right tool. This brief continues the earlier Phases 23–30. Check the current build before assuming any earlier fix has shipped.

### What to paste into Antigravity

> Read N1-Phases-31-40.md in the project folder. Follow its working rules and implement Phases 31 through 40 in order. Start with the first unfinished phase. Use the live observations to write focused tests, verify the current checkout, fix reproducible problems and keep working features intact. Update the run log after each phase and continue without waiting for routine approval. Work locally. Give me the evidence, remaining gaps and a concise final report.

### Release priorities

| Priority | Live observation | Required outcome |
|---|---|---|
| P1 · Roles | A second creator session looked like a co-host. Revoke and Kick were offered and had no lasting effect. | Show the right role and only valid actions. Give a clear outcome for every action. |
| P1 · Shared work | A view-only guest could reach the final clear-board confirmation. Changing templates replaced the visible drawing immediately. | Hide unavailable edits, verify enforcement locally and protect work before replacement. |
| P1 · Discovery | “Image compressor” found a tool. “Compress image” found none. | Both searches reach the same working tool with one selection. |
| P1 · Mobile | At 390×844 the first tool title started at y=869. Mind Map opened with its center offscreen. | Show a usable first result and fit newly inserted templates. |
| P1 · Wrong file | A two-page portrait edit sent the previous one-page landscape PDF to Inspector. | Prevent stale downloads and handoffs. See Phase 39D. |
| P1 · Data | JSON preview changed 9007199254740993 to 9007199254740992 and kept only the second x. | Carry forward the token-preserving fix from Phase 24 before release. |

### Where to start

| Phases | Focus | First task |
|---|---|---|
| 31–34 | Study Board | Run the three-client role test, then check the landscape menu and template replacement. |
| 35–37 | Navigation and language | Reuse global search, link directly to each task and shorten user-facing text. |
| 38 | Quiz | Separate attempted, correct and skipped questions. |
| 39 | Editors and transfers | Prevent old exports, empty runs and conflicting sharing rules. |
| 40 | Accuracy and verification | Recheck the confirmed failures from the earlier brief, then complete the coverage checklist. |

### How to use the evidence

- **Observed** means a live browser action, rendered measurement or visible screen. **Passed** covers only the stated case. **Verify** means a proposed check, with no claim that it failed. These observations establish symptoms. Determine the cause from the local code and tests.
- Use the existing N1 checkout and package manager. Keep changes small enough to review by phase. Read project instructions, current branch, status, scripts and affected code. Preserve unrelated work, existing URLs, the prism, dark and light themes, local processing, keyboard support and low-graphics mode. Prefer the existing stack and free, open-source packages.
- Work on local source and tests only. Do not commit, push, merge, deploy, change provider settings, reset work or touch real users. Use local fixtures and a local API for room, transfer and duel tests. Keep room URLs, host credentials and private content out of logs, screenshots and fixtures.
- If the checkout already passes a case, record evidence and leave that part intact. Run focused checks per phase and one final build. Continue independent work when one check is blocked. Record what remains in the log. Never turn an unrun check into a pass.
- Keep the old brief as a reference. If a previous fix is missing, reuse its acceptance cases. Do not repeat the entire redesign. The review covered the deployed UI, without inferring which Git revision is live.

## Phase 31 | Make roles and Kick trustworthy

**Prompt.** Reproduce the two paths below in a local room before editing the room header, participant list or event handlers. Track the role shown on each surface and the result on both clients. Use two isolated browser contexts plus an extra tab in the host context. Assign labels H, H2 and S in the test log.

| Case | Live result | Acceptance test |
|---|---|---|
| H creates a blank one-hour room. Open Share → Direct Room URL in H2 in the same browser profile. | Both avatars said Creator. H2 had a Host badge. The roster listed H2 as Promoted Co-Host. It said no other participants were present while the count was 2. | Resolve the actual role once and use it in the badge, avatar, counters, roster, chat and menus. If this is another session of the owner, label it “Your other tab” or “Host on another device” as appropriate. |
| H selects Revoke for H2. Then Kick → Cancel, followed by Kick → Confirm Kick. | Cancel left the room intact. Revoke left the role unchanged. Confirm showed “Admin: removing participant from room...” and both remained connected with 2 online after the message disappeared. | If the target is protected, omit the actions and explain why. Otherwise complete the action and update both clients. A rejected action must show the reason and a useful next step. |
| S opens the same ordinary invite in a separate browser profile. H uses Make Admin, Revoke, then Kick. | **Passed.** S joined as Participant. The host saw Admin, then Participant. Kick reduced 2 to 1. S saw Access Denied and was still denied after reload. | Retain this path. Test each role change on both clients. Never treat the shared-profile observation as evidence that an unrelated student gets host rights. |

1. Trace the existing role and connection model through room join, reconnect, promotion and removal. Distinguish people from sessions. Decide which the count represents and label it accurately. Replace the empty message with “No students yet” when co-hosts are present.
2. Use one list of allowed actions derived from the authoritative room state. Validate permissions and target state in the service for every change. Never rely on a display name, row position or optimistic label to identify the target. Keep the original host protected.
3. Show the target’s name in the confirmation. Keep Cancel easy to reach and disable repeat submissions while waiting. On acknowledgement, update the count and remove the correct row. On timeout, reconcile against fresh state and offer Retry. Handle a target leaving or changing role while the dialog is open. Never silently dismiss failure.
4. Use “Remove [name] from this board?” and “Remove” in the confirmation. Explain the actual scope and duration of removal. The live warning says “permanently barred” in an expiring anonymous room. Only promise what the implementation enforces. Give a removed user one clear explanation and a way back to the board list.
5. Test H, H2 and S together, two students with the same display name, fast repeated taps, disconnect during removal, revoked co-host, late join and reload. Check that removing one student leaves all other sessions, drawings and chat intact. Save a local regression test for both paths above.

## Phase 32 | Make host controls understandable and consistent

**Prompt.** Consolidate host actions across the room header, crown menu, participant drawer and mobile More menu. Keep the primary actions directly accessible. Use the following behavior as a local test contract.

| Action | Live evidence | Required behavior |
|---|---|---|
| Open host actions | Desktop showed two Host Controls buttons, plus Users. The crown menu had “Classroom Control & Ejection” and “Authoritative Clear Board.” Mobile used an unlabeled crown. | Keep one labeled Host menu and a direct People button with a count. Host → People must open the same list. Keep row actions visible without hover. Put destructive actions last. |
| Lock editing | A separate guest joining a locked room saw View Only, Pan, Select and zoom. The Clear control still opened a final “Clear Entire Board” confirmation. Template was also visible. Clear was cancelled. | Show “Only hosts can edit” and the permitted navigation tools. Omit inaccessible edits and explain read-only status. Verify locked users cannot clear, insert, erase, drag, type, paste, undo or change the template through any normal control or shortcut. Check the service uses the same rules. |
| Follow the host | Start Broadcast showed Live and Focusing on Admin for a late joiner. Explore and Snap to Admin switched modes. Host could stop. | Rename to “Follow my view.” Explain “Everyone sees the area of the board you’re looking at.” Distinguish this from sharing a device screen. Test host pan and zoom, independent exploration, rejoin, stop, host departure and reconnect on differently sized screens. |
| Hands and chat | Raise, Lower All, individual Lower and guest-to-host question delivery worked. A reaction appeared on the sender. | Keep these working. Test unread counts, multiple hands in order, reaction receipt on another client, duplicate delivery after reconnect, keyboard send, empty input and mobile message entry. A chat shortcut must never draw on the board. |

- Locking while someone edits must preserve acknowledged work, close or safely retain any unsubmitted text and show what happened. Unlock must restore controls immediately. Keep each participant’s choice to explore separate from edit permission.
- Separate “Invite people” from “Recover host access.” The live Share dialog places the privileged link next to the ordinary one, and the People panel displays a host key. Show only the regular invite and QR by default. Move recovery under a clearly marked private host action, mask the value until requested, and explain “Anyone with this link can control the board.” Verify guest link, QR, native share and copied code use only the guest destination. Never expose host-only controls to a student.
- Exercise normal share, close, back, Escape, focus return and copy failure. Test host recovery with a local fixture. Keep credentials out of telemetry and errors. Verify that a guest’s Claim Host action allows cancellation and gives a useful error for an invalid entry.

## Phase 33 | Fix the phone and landscape board layout

**Prompt.** Open a local room as host at 844×390. Open the wide Host Controls menu with the drawing toolbar visible. Repeat after rotating from portrait, in a short laptop window and with a long room name.

**Observed.** The menu’s Clear Board row occupied y=334–382, behind the drawing toolbar. The host-link row occupied y=386–436 on a screen only 390 px tall. Both button centers failed hit-testing. Scrolling inside the menu left the rows in the same positions. Reproduce with two sessions present, since the People count can change line wrapping.

1. Fit the host menu inside the usable viewport, including safe areas. Use a scrollable content area on short screens with a visible close control. Layer it above the canvas, floating editor, toolbar and zoom controls. Prevent pointer events from reaching tools through it. Do not fix this by shrinking every label or clipping overflow.
2. On 360×740 the crown measured 28×34, Chat 30×38, Undo and Redo 28×40, and zoom buttons 28×28. At 390×844 the roster lock was about 25 px high. Increase the interactive area toward 44×44 CSS px without overlapping adjacent targets. Reflow secondary tools when necessary. Preserve one-tap access to People, Chat, Undo and drawing.
3. Give pen/highlighter, text/note and select/pan an explicit current state and a visible way to choose either. The live Note tool required cycling through Text. Keep the familiar quick toggle with a discoverable chooser. Label the current tool for screen readers and announce mode changes. Show a clear selection and keyboard focus.
4. Recheck People → Remove → Cancel, chat with the keyboard raised, invite QR, templates, color palette, export menu and text editing on short screens. Keep the focused field, close control, final row and primary button reachable. Restore focus and canvas position on close. A toolbar drag must not leave ink.
5. Verify 360×740, 390×844, 844×390, 768×1024 and a short desktop window. Test normal scrolling, keyboard Tab, hit-testing at the visible center of each action after scrolling, and a real tap on a phone when available. Capture local evidence with synthetic values and masked recovery details.

## Phase 34 | Make joining fast and protect drawings

**Prompt.** Fix the route from an invitation to a usable board and the first edit inside the board. Reuse the current nine templates and canvas implementation.

**Join and create.** On a 390×844 screen the optional title began at y=724, the first template at y=819, Create at y=1910, code input at y=2129 and Enter Room at y=2187. Someone holding a code has to scroll past every template. Place “Join a board” with a labeled six-character input and “Join” near the top, beside or above “Start a blank board.” Offer “Choose a template” as an alternative. Keep title, actual expiry and change-expiry easy to see before creation. Keep Recent boards below the primary actions. Avoid showing duplicate private recovery URLs in recent history. Preserve code validation. The short value 12 correctly produced an error. Support paste, Enter, trim and case handling consistent with the service.

**Template safety.** Start with two views of one board. From More on mobile select Mind Map, then Flowchart. The second choice replaced the map immediately, with no confirmation. Undo restored the map. The desktop view displayed the map while the template menu still checked Blank Board. Check whether the menu represents the creation template or current state. Show an accurate label or remove the stale checkmark. Do not reset another person’s viewport when syncing an edit.

- On a nonempty board show a preview and name the consequence. Use “Replace this board with Flowchart? Everyone will see the change.” Offer Cancel and “Replace board.” If insertion is supported, offer “Add beside drawings” and place the group without overlaps. A blank canvas can accept a first template directly.
- Record a replacement as one undoable operation. Handle edits arriving after the preview. Never silently overwrite another participant’s newer work. Treat Blank Board on a nonempty canvas like Clear. Preserve the separate clear confirmation and Cancel behavior. Verify clear, undo and reconnect with synthetic drawings on a local board.
- At 390×844 Mind Map opened at 100% with the center and right branches offscreen. Fit at 33% showed all branches. Fit a new template once for the initiating user with room for headers and toolbars. Keep zoom independent for others except in follow mode. On rotation preserve the board point being viewed. Offer “Fit board” and a readable way to zoom into any branch. Replace hard-coded technical example notes such as “Salted bcryptjs Passphrases” with editable study prompts.
- Use one coordinate conversion for pointer position, pan, zoom, selection, text editor and object handles. Verify that text stays at the same location when committed at 33%, 100% and 200%. Verify no clipped selection bars at all four edges. Do not redraw or pan when typing in a chat or note field.

**Board regression grid.** Run all rows with two local clients. The second client must see one matching committed result after each edit and reload.

| Group | Required checks |
|---|---|
| Templates | Blank Board, Mind Map, Flowchart, DBMS / CS, Mathematics, Project Planning, Group Study, Brainstorming and Exam Revision. Check initial fit, cancel, replace, undo, redo, reconnect and correct selection. |
| Drawing | Pen, highlighter, arrow, rectangle, circle, triangle and diamond. Test color, width, touch drag, reverse direction, pan and zoom. Verify no accidental mark when switching tools. |
| Objects | Text, sticky note, multiline text, edit, select, move, resize, duplicate, delete, erase, area delete, clear and cancel. Test keyboard shortcuts only when the canvas has focus. |
| Collaboration | H draws A, S draws B, H undoes A. B must survive. Repeat after disconnect and reconnect. Check counts, stale cursors, same-name participants and unsent edits. |
| Exports | Open PNG, SVG and JSON outputs and compare object count or visible bounds, text, colors and arrows. Test an empty board, offscreen objects and multilingual text. Check Image Studio, PDF Studio and Drop handoffs with local fixtures. Never send the test board externally. |

## Phase 35 | Open tools directly from Home

**Prompt.** Give a first-time visitor a visible place to type what they want to do. Preserve the working shortcuts and the current URLs. Treat fewer actions as the success measure.

**Observed.** Home has “32 Local Tools,” a small search icon, an interactive prism, module previews and four recent utilities. The recent links are useful for repeat visitors. On the tested phone the Board preview control was down near y=1041. Tools starts with “Developer Toolbox,” even for someone resizing a photo. At 390×844, Tools search began at y=507. The first favorite began at y=813 behind the bottom navigation, the first tool title began at y=869 and the separate Open Tool link at y=973. These are initial positions, not claims that scrolling is impossible.

1. On Home use “What do you want to do?” with an inline search field. Example placeholder “Try ‘compress photo’ or ‘merge PDF’.” Focus should open results immediately. Keep a clear, labeled file-sharing action, an open-code field or path, Board and Quiz. Keep the existing sample workflow and prism below or alongside these tasks. Do not add another landing page, tutorial, carousel or required sign-in.
2. Show a short set of direct actions such as “Compress photo,” “Photos to PDF,” “Merge PDFs,” “Copy text from a photo,” “Resize photo” and “Make QR code.” Use existing modes and a compact layout. Give favorites and recent items the same direct-open behavior. Suppress duplicate shortcuts. Validate priority with usage feedback later. This is a suggested first-run set.
3. On Tools call the page “All tools.” Put search and result count first. Move the introductory paragraph, Inspector, Dashboard and Workspace promotion out of the way. Replace the four tall rows of filters with a compact category chooser and a visible active filter with Clear. Keep both grid and list preferences. Show utilities and specific Studio actions together, with honest separate counts.
4. One row, one destination. Make the main title and body one actual link. Keep Favorite and overflow as sibling buttons. Keep “Open in workspace” and “Open in split view” under a secondary control. Do not nest buttons inside links. Retain Ctrl+K, keyboard selection and opening in a new tab. Back should restore query, category, scroll position and focus.
5. Add a stable direct link for a specific Studio mode only if no working one exists. A cold visit, refresh and mobile back navigation must preserve that mode. Do not open a Studio overview and require the person to pick the operation again.

| Starting point | Pass condition |
|---|---|
| Home, visible shortcut | One activation opens the ready input for the named operation. |
| Home, Tools or global search | Type a query and press Enter or tap the result once. No intermediate category, dialog or second Open button. Text entry and choosing a file are separate from navigation. |
| Tools at 360×740 and 390×844 | At least one complete result, name and actionable hit area above the fixed navigation before scrolling. Aim for two. |
| Returning user | One tap on a favorite or recent opens that tool. Favoriting alone never launches it. |

## Phase 36 | Make every search understand the same requests

**Prompt.** Reuse the existing global search data and working direct links. Inspect how Tools, Home, global search and Workspace currently build and rank results. Share a small search index of names, task phrases, formats, aliases, supported destinations and categories. Avoid eager-loading editors to build it.

| Search typed into Tools | Observed on the live site | What to open or suggest first |
|---|---|---|
| image compressor / compress image | First succeeded, second returned zero. Global search found compression for both. | Image Compressor at `/tools/image-compressor`. Offer target-size mode for “under 200 KB.” |
| photo to pdf / png to pdf / jpg to pdf | First two returned zero. Last succeeded. Global Enter on “photo to pdf” opened JPG to PDF. | “Photos to PDF” at `/tools/jpg-to-pdf` for JPEG and PNG. Label the actual formats. |
| pdf / merge pdf | “pdf” returned only JPG to PDF. “merge pdf” returned zero. Global search did find PDF Studio. | For “pdf” show actions. For “merge pdf” go straight to the merge and organize mode. |
| resize photo / reduce image size | Both returned zero. | Resize Image for dimensions. Compress Image for smaller file size. Offer the other action as a secondary choice when ambiguous. |
| ocr / extract text | Both returned zero. Global “extract text” ranked embedded PDF text ahead of OCR. | Show “Copy text from a photo or scan” and “Extract selectable text from a PDF.” Explain the difference in one line. |
| make qr code | No result. Global “qr code” found the generator. | `/tools/qr-code-generator`. Keep device pairing a separate action. |
| video | No result. | Open the relevant actions in `/studio/media` such as trimming or converting. |

- Match normalized case, spaces, punctuation and word order. Add photo/image/picture, JPEG/JPG, join/merge/combine, shrink/compress, scan/OCR and quiz/duel aliases. Keep exact developer terms searchable. Rank exact supported tasks above generic Studio homepages and unrelated recent items.
- Keep the selected category visible. If it hides matches, show “Show results in all tools.” For unknown or unsupported requests, show honest alternatives or Clear search. Avoid invented capabilities. “AAE to JPG” should explain why the original photo is needed and open the existing matching flow.
- The tested global search called tools “TOOL” and destinations “NAVIGATION,” offered “+ Tab,” “Split” and “Open” per row and clipped the filter strip on mobile. Keep the keyboard path that worked. Show one primary action and move extra choices into a labeled menu. Retest the filter height and modal focus from Phase 27.
- Add table-driven tests for all queries above, mixed case, leading spaces, empty results, exact JSON, SQL and EMI searches and a filter that would otherwise hide a match. Verify the first destination and selected mode after navigation, not only the text of a suggestion.

## Phase 37 | Use the words people already know

**Prompt.** Rewrite visible UI strings, labels, tooltips, keyboard hints, empty states, errors, Help and invitation copy in the existing components. Keep the N1 brand and recognized names such as PDF, QR, SQL and JSON. Put specialist detail under “How it works” where it helps. The words below refer to observed UI. Confirm the underlying behavior before making a promise.

| Current wording or location | Suggested visible wording |
|---|---|
| Temporary file sharing. Browser-local studios. | Share files, edit photos and work together. |
| Unified zero-account privacy instrument | Remove the badge. Say “No account needed” once. |
| Spatial Core, module previews, Architecture Directory | Keep the prism. Link directly to Share files, Study Board, Quiz and All tools. |
| Drop / Create Drop / Enter Drop Code | Share files or text / Create link / Open with a code |
| Server-Mediated Ephemeral | Stored temporarily on N1 |
| Confidential Text Payload / 1 Payload Queued | Text to share / Text ready |
| Max View Limit / Burn After Reading | How many times can this link open? / Delete after one opening |
| Collaborate Freely. Vanishes Automatically. | Start or join a study board |
| Room Expiration (Auto Self-Destruct) | Board expires in |
| Host Command Center / Classroom Control & Ejection | Host controls / Manage people and editing |
| Users / Manage & Kick Participants | People / Manage people |
| Make Admin / Revoke / Kick | Make co-host / Remove co-host role / Remove from board |
| Supreme Authority / Immune to Kick | Host. Omit the extra ranks. |
| Student Canvas Editing · Unlocked | Let participants draw and edit |
| Authoritative Clear Board / Clear Canvas Wipe | Clear board for everyone |
| Focusing on Admin / Snap to Admin | Following the host / Follow host again |
| Quably Duel / Anonymous Multiplayer Quiz Arena | Quiz a friend / Start a two-player quiz |
| Authoritative validation & token separation | Omit. Show “You both have 60 seconds” in the lobby. |
| Developer Toolbox / N1 Lens (Inspect) | All tools / Check a file |
| Verify true magic-byte signatures | See the file type and details. Keep the warning that this cannot establish a file is safe. |
| Apple AAE sidecars | Choose the original photo too. An AAE file contains editing instructions. |
| Local OCR Studio | Copy text from a photo or scan (OCR) |
| Send Text Directly (WebRTC) / Fallback: Server-Mediated Drop | Send to connected device / Create a temporary link instead |
| + Tab / Split / Shelf / Tasks | Open in workspace / Open side by side / Clipboard / Activity |
| Authoritative ProcessingJobStore telemetry | Show the relevant state, such as “No tasks running.” |
| Valid DAG / Operation Library / Workflow Output | Steps connected / Add a step / Result |
| Physical Disk Expunging / Salted bcryptjs Passphrases | Link to “How files expire” and “How passwords work.” Keep accurate storage detail in Privacy. |

- Give the same task the same name in desktop navigation, the bottom bar, shortcuts, result rows and Help. On phones do not present keyboard-only directions as the main way to proceed. Show the shortcut on desktops.
- Update Help’s board section. The live page lists cylinders and names such as CS Data Structures and ER Diagrams. The observed shape menus offered rectangle, circle, diamond, triangle and arrow. The nine creation templates have different names. Derive these lists from the actual choices. Add a short host walkthrough covering inviting, locking, following, lowering hands, removing a participant, recovering a board and expiry.
- Clarify help text about what stays on the device. The workspace paragraph says tokens are never persisted while Recent Drops describes stored owner deletion tokens. Scope each statement to the feature and confirm it against implementation. Distinguish local editing from sending a Drop, pairing, using the API client and downloading language files.
- For every failure provide the next available action. Example for removal after a timeout, “We couldn’t confirm the removal. Check who’s still connected.” Avoid “Success” until the actual operation has completed.

## Phase 38 | Fix Duel results, setup and rematches

**Prompt.** Keep the functioning private quiz flow. Test a local Java room, Easy, three questions, 60 seconds, one desktop player and one phone player. Run one match to completion and one to timeout. Do not use public matchmaking for automated tests.

**Passed on the live site.** Both clients started together. The same three questions appeared. Deliberately answering three correctly on one screen and two on the other yielded 386 and 250 respectively, with the correct winner on both. Points vary with speed. Reviewing a wrong answer showed the chosen answer, correct answer and explanation. A rematch offer reached the other client. Accepting opened a new room and reset both scores. A desktop keyboard answer registered.

1. **Fix timeout summaries.** In the rematch, one correct response and no others produced “100%” and “1 / 1” versus “0%” and “0 / 0” despite three questions. Show “1 of 3 correct · 2 skipped” and “0 of 3 correct · 3 skipped.” If displaying accuracy among attempts, name it explicitly and show “No answers” when there are none. Preserve the scoring rules and include skipped questions in the review.
2. **Fix missing points.** Correct review rows displayed the literal “Correct (+pts).” Show the awarded points when available, for example “Correct (+136),” or “Correct” alone. Verify each review row against recorded points and totals. Label unanswered items “Skipped.” Keep results limited to concluded games.
3. **Reduce setup friction.** On a 390×844 screen the room code was near y=420 but the challenge nickname started at y=2214 and Create at y=2378. Separate “Join a quiz” from “Start a quiz.” Keep category, difficulty, count and nickname near the button using compact controls. A nickname entered on the first page did not follow Join Duel into the acceptance form. Label any host-only field explicitly or carry the typed display name through the join journey for this session. Let the guest edit it. Do not persist it without a reason.
4. **Check wait states.** The requesting side showed a disabled “Waiting for Rival...” with no visible cancel in that action. Provide a way to cancel or leave and explain what happens if the other person declines, leaves, loses connection or responds late. Do not assume that every rematch can avoid repeats from a small question bank.
5. Verify timer expiry, zero attempts, partial attempts, tie, double-answer prevention, keyboard focus in fields, reconnect, simultaneous finish, rematch decline and stale offers locally. Test “Send Q to Study Board” with a completed question and an explicit destination preview. Keep live answers private.

## Phase 39 | Tell users what actually ran and what will be shared

**Prompt.** Trace output and readiness states in Flow, Drop, Pair, Inspector, Workspace and the six Studios. Reuse correct Phase 23–30 fixes. Check for accidental changes during copy and navigation work.

### A. Flow and file results

- Open `/flow?template=tpl-apple-photo-optimizer` directly without selecting files. Live showed “+ Input Files (0)” and “Valid DAG.” Run marked Photos Input, Convert JPEG & Strip EXIF, Archive Photos and Optimized ZIP completed. Selecting the output showed no visible download in that view. The Activity panel showed completed. This does not establish whether an archive was internally created or automatically downloaded.
- Distinguish “Steps connected” from “Ready to run.” Check declared inputs for each active branch. If photos are required, show “Choose at least one photo to start” at the input and beside Run. Avoid blocking text-only workflows. If using a sample, identify it and show the actual source count. Never allow a zero-input photo run to look like a successful conversion.
- Require a visible result count and a working way to open or download each output. Report “No files processed” when appropriate. Test a real local image fixture, zero files, incompatible files, failure midway through, retry and prior output. Unpack the ZIP and verify filenames, format, dimensions and image count. Keep the working Home demo. The live sample produced a 1200×800 preview from 1920×1280, with ZIP and image controls. Only the preview and controls were confirmed.
- Remove engine terms such as “SharedAssetStore” and “media-intensive” from the default summary. Explain memory limits only when they affect the next step. “Activity” should show a clear result or recovery action.

### B. Sharing

- On mobile Text Drop select 10 views and enable Burn After Reading. Both remained active. Choosing Custom and entering 2.5 gave a browser-invalid field with an enabled Create button. No Drop was submitted. Use Phase 28’s single source of truth for visible controls, summary, validation and the submitted request. Test those exact steps, including toggling back, files and text, repeated downloads and wrong passwords in a local recipient flow.
- Show a short summary before submission derived from the actual state. Distinguish “Send directly to this device” from “Upload temporarily and create a link.” Never silently switch transfer methods. On Pair test code entry, expired code, partner disconnect, permission denial, cancel, retry and a failed direct transfer with local peers.
- Recheck expiry labels in Help and Privacy. Keep “15 minutes to 7 days” where that matches the live Drop presets. Keep the board’s own expiry choices separate.

### C. Studios and workspace

- The JPG to PDF link offering Merge, Split, Compression, Text Extract, Annotate and Sign went to `/studio/pdf?mode=images-to-pdf` and displayed “Images to Multi-Page PDF.” Replace that promise with a precise “More photo-to-PDF settings” or give named tasks their correct deep links. Check all cross-tool links after loading, not only their URL strings.
- Workspace and Dashboard should use the same direct tool search. Avoid duplicate controls in the desktop header and sidebar. Preserve existing saved tabs. Test open, duplicate, split, close, deliberate close versus recovery, pin, reorder and refresh in a clean profile. Do not restore intentionally closed tools. Check empty Clipboard and Activity states, Escape, focus and mobile overflow.
- For phone editors prioritize source, preview and action. Make settings discoverable and keep export reachable after opening a panel. Test unsupported format and empty input before the expensive paths. Keep ordinary editing local. Explain online-only actions before starting them.

### D. Prevent stale files and misleading size claims

| Reproduce locally | Observed | Required change |
|---|---|---|
| Board → Export → Send PNG to PDF Studio → Build & Open PDF. Rotate page 1 by 90°, then press Dup. Select Verify in N1 Lens without re-exporting. | The editor showed 2 pages at 595×842 pt and Export PDF (2p). The ready banner still showed the old 1-page file. Inspector received exactly 1 page at 842×595 pt. | Label the old file “Previous export · 1 page.” Say “You changed this PDF. Export again to include your edits.” Clearly separate previous and current actions. Regenerate or require a fresh export before sending the current document. |
| In Image Studio resize the test board to 10%. Export WebP, open Inspector and use the Image Compressor shortcut at 75%. | A 3.5 KB WebP became 5.1 KB. The result said “0% Smaller” and offered Download Compressed Image. | Compare byte counts before rounding. Say “This version is larger” and show the increase in bytes and percent. Offer the original or a smaller quality setting. Handle equal sizes explicitly. Do not change format silently. |
| Open Media Studio → Video & GIF. Inspect the initial range value, then press Right once. Repeat with the Home sample quality slider. | The video label showed 1200 kbps, the live range value was 1250 and Right moved to 1350. Minimum 350 with steps of 100 excludes 1200 and 5000. Home showed 84%, with actual value 0.85 on a 0.55 minimum and 0.02 step. | Put defaults, endpoints and presets on a representable scale. For example, use 50 kbps steps for 350–5000 and 0.01 for 0.55–0.96. Bind visible labels, keyboard updates, saved values and processor requests to the same validated number. Verify the actual encoder input separately. These mismatches do not establish the cause of the previous MP4 bug. |

Bind every generated result to the input revision and settings that produced it. Check rotation, reorder, duplicate, removal, undo, redo, changing source and a slow export that finishes after another edit. Verify the refreshed PDF in an independent reader, including page count, order and orientation. Apply the same rule to download, clipboard, Inspector, Pair and Drop. Only the stale Inspector handoff was exercised here.

### E. Fix incomplete sessions and confusing states

- **Pair.** A manual code, confirmation on both sides, direct test text and receipt all worked between desktop and narrow tabs. After disconnect one side showed “Ready to Pair.” The other still showed “REVOKED,” both confirmed names, the code, “Expires 0:00,” a Revoke button and a generic connection explanation. Sending was disabled. Show “Disconnected” on both, hide unusable credentials, offer “Pair again” and keep earlier receipts clearly labeled. Use plain progress labels instead of WAITING_GUEST and PENDING_CONFIRMATION.
- **Workspace.** Opening the compressor from Inspector created one workspace tab. Closing that only tab showed “0 / 12 tabs,” “Reopen Closed” and “Recoverable session” with one saved tab simultaneously. Treat an intentional close separately from crash recovery. Preserve valid snapshots in other windows. The persistent Home overlay from the earlier brief was not reproduced in this run.
- **OCR.** The synthetic board PDF had small text and yielded zero English words. The app gave adjustment advice but still showed enabled Copy, Save to Clipboard, TXT and Searchable PDF actions. Provide a clear empty-result state. Explain what an export would contain. Do not overwrite a clipboard with empty text or promise a searchable layer with no recognized words. Re-enable relevant actions after a manual edit. Compare with a clean, high-contrast printed fixture. The “Lens Inspect” button did not visibly navigate in this run. Verify its intended behavior and add feedback if it fails.

## Phase 40 | Fix remaining data errors and verify the release

**Prompt.** Use this table to retest the deployed failures against the local branch. Reuse the earlier implementation where present. Fix only missing or incorrect behavior. Add data-driven regression cases and check public-facing copy after the logic is correct.

| Earlier phase | Input and observed live result | Expected outcome |
|---|---|---|
| 24 · JSON | `{"id":9007199254740993,"x":1,"x":2}` became an ID ending in 992 and only the last x survived. Reproduced in standalone preview and Developer Studio Beautify. | Preserve all original tokens, order and duplicate members. Warn on duplicate keys. Formatting must change whitespace only outside strings. |
| 24 · Stale JSON | After Beautify, replace input with `{` and run again. A syntax error appeared beside the prior output. Copy Output, Clipboard and Download remained available. | Invalidate stale actions on edits and failures. Clearly isolate any previous output. Test the invalid → valid transition and a late response from an older request. |
| 25 · EMI | ₹12,000, 0%, 1 year showed zeros across the board. | ₹1,000 monthly, ₹0 interest, ₹12,000 total. Keep the observed ₹20,517 monthly payment for ₹10,00,000 at 8.5% over five years. |
| 25 · Percentage | 50 as a share of 0 showed 0%. A change from 0 to 120 showed 0. | Explain the zero denominator. Keep 0 out of 50 valid and 80 to 120 at +50%. |
| 25 · Discount | 150% plus the default extra discount showed ₹3,623.55 saved and 145% off. | Accept 0–100% only. Recheck ₹2,499 at 30% then 10% equals ₹1,574.37 payable. |
| 25 · Age | 2030-01-01 on the review date hid the result with no explanation. | Show “Choose today or an earlier date.” Set a local-date maximum. |
| 25 · GST | Both directions worked for ₹1,000 before and ₹1,180 after 18% tax. Entering −10 also displayed a negative bill. | Preserve the successful case. Decide whether credit notes are supported. For an ordinary price calculator reject negative amounts, otherwise clearly label credit calculations. |
| 26 · Time | 0 gave “Invalid timestamp format.” With IST showing 15:40, the reverse field began at 10:10, the UTC clock time. | Accept the Unix epoch. Initialize the local picker using local date parts and label its zone. Round-trip IST, UTC and a daylight-saving boundary. |
| 26 · Text | `అఆ a1!` showed 1 letter and 10 bytes. Three spaces showed zero words and approximately one minute. | Expect 3 letters and 10 bytes, with one digit, one space and one punctuation mark. Zero words means zero reading time. |
| Additional · Slug | `Hello, హైదరాబాద్!` returned only `hello`. A Telugu-only title showed an ellipsis with Copy Slug visible. | Preserve Unicode letters, combining marks and digits by default or offer a clear ASCII-only setting. Explain characters lost in that mode. Never copy a placeholder or silently return an empty value. |
| 27–30 · Shell, Drop and language | See Phases 35–39 for the specific failures still present. | Recheck mobile search, recovery, conflicting settings, technical copy and actual navigation. Avoid duplicating an already-correct local fix. |

**Final verification.** Run focused tests after each change, then the relevant type checks, lint and a production build using the project scripts. Repeat the desktop, phone and board landscape cases. Include keyboard-only use, long names, reduced motion, increased text size and both themes. Report a physical touch/keyboard check separately. Keep the successful sample photo workflow, independent guest removal, ordinary quiz scoring, direct test transfer and Board → Image/PDF handoffs working. Report changed paths, evidence before and after, remaining gaps and risks. Keep the final diff local.

## Live coverage and remaining tests

The audit opened all 32 utility routes and all six Studio pages at both 1536×639 and 390×844 in Chrome. Board checks also used 360×740 and 844×390. The narrow views used responsive desktop Chrome. A separate browser profile acted as the independent student. Visible page state, role changes, geometry and selected outputs were examined. This was a black-box walkthrough of the public product.

### Utility coverage

All 32 pages loaded at both widths. The examples below were exercised on one or more screens. A loaded page does not establish that every option works.

| Group | Live examples beyond opening the page | Remaining checks |
|---|---|---|
| Developer · 11 | JSON precision, Base64 Hello round-trip, URL decoding of Hello%20world%21, five UUIDs, malformed JWT rejection, two regex matches in A12 B345, hash output for abc, epoch 0, SQL keyword formatting, 30-second cron preset and HTTP 4xx filter. | Boundary values, copy and download agreement, empty states, invalid data and safe retry. Keep expected outputs in local fixtures. |
| Text · 8 | Word and character counts, case conversion, trimming and deduplicating four lines into two, HTML cleanup with Telugu and emoji, two-line diff, heading and bold Markdown preview, mixed and Telugu-only slugs. | Multilingual punctuation, combined characters, large text, line breaks and clipboard output. |
| Calculators · 5 | EMI, GST, percentages, discounts and age. Individual cases appear in Phase 40. | Blank and malformed fields, extreme valid amounts, month boundaries and zero denominators. |
| Image and PDF · 8 | Plain-text QR preview appeared. Inspector opened Compressor inside Workspace with an actual WebP. JPG to PDF linked to PDF Studio. Image Converter, Resizer, JPG to PNG, WebP Converter and Metadata pages were inspected. | Run each standalone file operation with small JPEG, PNG, transparent WebP and incompatible fixtures. Decode a generated QR, reopen files, compare size, dimensions, orientation, transparency and actual format. Test AAE with and without the original. |

### Collaboration and editors

| Area | Evidence and limits |
|---|---|
| Board | Created a disposable one-hour board. Tested both host entry points, People, role changes, Cancel and Confirm Kick, lock, broadcast controls, follow/explore, hands, chat, a reaction, QR visibility, Escape, mobile More, template replacement, Fit, pen, text, sticky note, rectangle, duplicate, delete, undo, redo and reload. Cross-screen drawings persisted. Clear confirmation was cancelled. Remaining options and edge cases are in Phase 34. |
| Board exports and Image | Board → Image Studio produced a 4738×3114 PNG. A 10% resize produced a WebP that Inspector measured at 474×311 and 3,606 bytes. PNG/SVG/JSON standalone download contents, native sharing and printing were not verified. |
| PDF, Inspector and OCR | Board → PDF Studio queued the PNG. Built one landscape page, rotated and duplicated it, then Inspector confirmed the stale single page. English OCR on that PDF returned no words. Check a clean printed page and Hindi/Telugu separately, including searchable PDF limitations. |
| Media, Developer and File | Checked video settings, added and edited a subtitle cue, verified the source updated, tested JSON and an invalid follow-up, previewed renamed copies and checked folder counts. Duplicate scan was disabled with one file. Still verify MP4 playback, audio, cancel and retry with the Phase 23 fixture, plus archive contents, duplicate pairs and folder saves. |
| Other areas | Home sample, global search, Dashboard customization controls, Workspace close, Activity, Flow, Pair, Drop form, private Duel and rematch, Help, Privacy, Terms and Design System were visited. No public opponent search, submitted Drop, paid service, personal file, camera, microphone, screen recording or admin console was used. |
| Environment limits | No physical iPhone, real mobile keyboard, true multitouch, cross-network file transfer, full-room load, network-loss simulation, actual room expiry or exhaustive browser compatibility run. The reported server behavior is limited to what test clients saw. No repository or deployment was changed. Test visits may affect Recents, saved layouts and local caches. |

## Run log for the implementing agent

Start with the branch, commit and any pre-existing edits. Mark work **Verified**, **Already verified**, **Unverified** or **Blocked** only with evidence. Record the next actionable step for anything left open.

| Phase | Work | Status | Changed files, check and outcome |
|---|---|---|---|
| 31 | Roles and removal | Verified (code) | Grouped all `isOwner` sessions under Host (never `coHostUsers`) and added `isSameDevice` (scoped to owner sessions) in `board.socket.ts` / `types/board.ts`; labeled H2 `"Your other tab"` / `"Host on another device"` with `"Protected host session"` and no Revoke/Kick; updated empty student copy to `"No students yet"` and kick dialog to `"Remove [name] from this board?"` with accurate scope. Runtime E2E pending final pass. |
| 32 | Host controls and permissions | Verified (code) | Hidden Clear Board and Template controls for view-only guests on desktop and mobile; consolidated plain-English Host menu (`Host controls`, `Let participants draw and edit`, `Follow my view`, `Manage people`, `Lower all hands`, `Clear board for everyone`); separated `Invite people` from masked `Recover host access` in `ShareModal.tsx` and `ParticipantsModal.tsx`; fixed clipboard failure handling (no fake Copied). Runtime E2E pending final pass. |
| 33 | Responsive board controls | Verified (code) | Fixed landscape `844×390` Host & More menus with `fixed` safe-area `max-h-[calc(100dvh-...)] overflow-y-auto z-[60]` and sticky Close controls; increased header/action touch targets toward 40–44px (`BoardHeader.tsx`, `BoardToolbar.tsx`, `ParticipantsModal.tsx`). Runtime E2E pending final pass. |
| 34 | Joining, templates and canvas | Verified (code) | Moved `"Join a board"` (6-char input + `Join`) ahead of templates on mobile (`board/page.tsx`) with `"Board expires in"` above Create; added template replacement confirmation (`"Replace this board with [template]? Everyone will see the change."`, `Cancel`, `"Add beside drawings"`, `"Replace board"`) with auto-fit; replaced Mind Map `"Salted bcryptjs Passphrases"` with editable study prompts (`board-templates.ts`). Runtime E2E pending final pass. |
| 35 | One-tap access | Verified (code) | Added `"What do you want to do?"` inline search + live results + 6 compact direct shortcuts (`Compress photo`, `Photos to PDF`, `Merge PDFs`, `Copy text from photo`, `Resize photo`, `Make QR code`) on Home (`page.tsx`); renamed `/tools` heading to `"All tools"`, compacted header so first result is visible higher on mobile. Runtime E2E pending final pass. |
| 36 | Shared search | Verified (code) | Created unified synonym/word-order-independent task search index (`apps/web/src/lib/search/task-search.ts`), wired into Home and `/tools`, added `"Show results in all tools"` when category filters hide matches, and added `apps/web/tests/phase36-task-search.test.ts` covering all 15+ queries. |
| 37 | Language and Help | Verified (code) | Updated Home hero (`"Share files, edit photos and work together."`, `"No account needed"`), Board/Host/Share/Tools plain English, and Help Study Board section derived directly from `BOARD_TEMPLATES` plus host walkthrough and accurate shape list (`help/page.tsx`). |
| 38 | Quiz setup and results | Verified (code) | Fixed timeout summaries (`"X of Y correct · Z skipped"` and `"No answers"` when 0 answered), replaced literal `"Correct (+pts)"` with `"Correct"` / `"Skipped"` / `"Incorrect"` in `DuelResults.tsx`, added `"Cancel wait"` during pending rematch requests, and carried typed nickname through `Join Duel` via `sessionStorage` (`duel/page.tsx`). |
| 39 | Outputs, sharing and workspace | Verified (partial) | Fixed `MediaStudioWorkbench` video bitrate slider (`step={50}` so `1200`/`5000` kbps are exact), `SampleWorkflowDemo` quality slider (`step={0.01}` for exact integer %), `ImageCompressor` larger-output reporting (`"This version is larger (+X KB, +Y%)"`), `PairWorkbench` disconnected state (`"Disconnected"` + `"Pair again"`, hiding stale credentials), and `OcrStudioWorkbench` empty-text copy/clipboard guards. Remaining live cross-peer Pair/Flow/PDF-Studio stale-revision handoff checks noted as Unverified. |
| 40 | Data correctness and release checks | Verified | Fixed `SlugGeneratorTool` Unicode Telugu/multilingual preservation by default with optional ASCII-only toggle & loss warning (`TextTools.tsx`); confirmed Phase 25 GST negative-amount rejection already present (`calculators.ts`). Passed `pnpm typecheck` (5/5), root/web lint (0 errors), `@n1/web` Vitest (`261/261` incl. `phase36-task-search`), `@n1/api` Vitest (`57/57`), `pnpm build:web` (`60/60` routes), and Playwright E2E (`27/27`). |

