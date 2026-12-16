# N1 Flow — Visual DAG Workflow Architecture

**Schema Version:** `n1.flow.v1`  
**Route:** `/flow` (`2.07 kB` route chunk, `107 kB` First Load JS; `@xyflow/react@13.1.0` lazy-loaded strictly on `/flow`)

---

## 1. Graph, Port & Validation Schema (`lib/flow/types.ts`, `validator.ts`)
- **Directed Acyclic Graph (`FlowGraphDefinition`):** Versioned container holding `id`, `name`, `failurePolicy` (`'stop-on-error' | 'skip-failed-branches'`), bounded `maxConcurrency` (`1–2`), `FlowNodeDefinition[]`, and `FlowEdgeDefinition[]`.
- **Typed Port Compatibility (`arePortTypesCompatible`):** Validates matching typed ports across `files`, `images`, `pdfs`, `audio`, `video`, `text`, `json`, `archive`, and `any`.
- **Pre-Flight DAG Validation (`validateFlowGraph`):** Checks `schemaVersion`, unique IDs, registered allowlisted `typeId`s, bounded node parameters (e.g. `<= 12s` GIF caps, valid branch predicates), required input port wiring, port compatibility, and **Kahn topological sorting** to detect self-loops or multi-node cycles prior to execution.
- **Portable JSON Import (`parseAndValidateImportedFlow`):** Strips unverified fields, checks schema & node allowlist strictly, and **never executes imported workflows automatically**.

## 2. Verified Headless Operation Nodes (`23` Operations, `lib/flow/node-catalog.ts` & `node-executors.ts`)
All operations call verified headless functions from Phases 08–13 without mounting studio UIs or duplicating algorithms:
- **I/O & Flow Control (`5`):** `flow.input.files`, `flow.input.text`, `flow.control.branch` (safe metadata/size/extension/text predicates), `flow.control.merge`, `flow.output.collect`.
- **Image Studio (`2`):** `flow.image.transform` (convert/resize/watermark/EXIF scrub via `processImageWithRecipe`), `flow.image.compress`.
- **PDF Studio (`5`):** `flow.pdf.from-images` (`buildStudioPdfFromImages`), `flow.pdf.merge` (`pdf-lib`), `flow.pdf.split` (`fflate`), `flow.pdf.render-pages` (`renderPdfPagesToExportImages`), `flow.pdf.extract-text` (`extractEmbeddedPdfText`).
- **Developer Studio (`2`):** `flow.dev.json-format` (`formatJsonText`), `flow.dev.json-to-csv` (`jsonToCsv` with formula-injection protection).
- **File Studio (`4`):** `flow.file.rename` (`planBatchRename`), `flow.file.checksum` (`computeIntegrityChecksums`), `flow.file.duplicates` (`findExactDuplicates`), `flow.file.zip` (`fflate` sanitized archive).
- **OCR Studio (`1`):** `flow.ocr.recognize` (`recognizeImageBlobWithOcr` / `recognizePdfPagesSequentially` `eng`/`hin`/`tel`).
- **Media Studio (`4`):** `flow.media.audio-convert` (`decodeAudioBufferFromBlob` + `encodeProcessedAudioChannels`), `flow.media.extract-audio`, `flow.media.extract-frame`, `flow.media.video-transcode` (`GIF89a`/`WebM`/`MP4`).

## 3. Execution, Concurrency & Security Boundaries (`lib/flow/executor.ts`)
- **N1ProcessingEngine Integration:** Registers `studio.flow.execute`, surfacing live run progress, abort cancellation, and retry in **N1 Activity**.
- **Bounded Topological Scheduler:** Executes ready zero-in-degree nodes concurrently up to `min(2, graph.maxConcurrency)` (`1` in low-memory mode). Unmatched conditional branch descendants short-circuit to `'skipped'`.
- **Failure Policies:** `'stop-on-error'` halts siblings and cancels downstream nodes; `'skip-failed-branches'` skips descendants of the failing node while allowing independent sibling branches to complete cleanly (`status: 'partial'`).
- **Security & Asset Ownership:** Zero `eval`, arbitrary JS, shell commands, or remote fetch nodes. All binary artifacts use temporary `SharedAssetStore` refs released cleanly on unmount.
