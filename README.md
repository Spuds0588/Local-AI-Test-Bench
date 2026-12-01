# Local SLM Test Bench

A single-page, fully **client-side** test bench for running small language models (SLMs) — and small **vision-language models (VLMs)** — side-by-side in the browser. No server, no API keys, no cloud inference. Originally built to exercise Chrome's built-in Gemini Nano, it now also drives **Needle 2**, **SmolLM2**, **Liquid LFM2.5**, **FunctionGemma**, **Qwen 2.5 / Qwen3**, and **Gemma 2 / 3** through three browser inference runtimes, plus a fourth **Vision** runtime for image understanding.

Everything runs locally: model weights download once from Hugging Face (or are vendored into this repo in Needle 2's case) and are cached by your browser.

> ▶️ **Try it now:** the bench is hosted on GitHub Pages at
> **[https://spuds0588.github.io/Local-AI-Test-Bench/](https://spuds0588.github.io/Local-AI-Test-Bench/)**
> (models download on first use — see [Browser requirements](#browser-requirements)).

## Features

- **Side-by-side comparison** — select any number of models and run the same prompt across all of them in parallel; each model gets its own streaming card.
- **Multiple runtimes**
  - **Chrome Built-in AI** — Gemini Nano via the `LanguageModel` / `ai.languageModel` API.
  - **Needle 2 (Cactus Compute)** — the official 45M engine running in WebAssembly, vendored in this repo (14 MB, zero network after load).
  - **Transformers.js (ONNX)** — SmolLM2, LFM2.5, FunctionGemma, Qwen, Gemma 3 via WASM (CPU) or WebGPU.
  - **WebLLM (MLC · WebGPU)** — quantized Qwen, Gemma, and SmolLM2 for fast GPU-accelerated inference.
- **Run shapes** — step 1 asks *what* you're testing first, because that decides the whole flow:
  - **🎯 Single model** — one model, one prompt. The quickest smoke test.
  - **⚖️ Compare models** — the same prompt across several models, side by side.
  - **🔗 Chain of steps** — an ordered pipeline whose steps may each use a **different model**, and each chooses exactly what it receives from earlier steps (see [Chain of steps](#chain-of-steps-a-pipeline)).
  - **📈 Context sweep** — one prompt padded to growing context sizes (2K/4K/8K/16K…), so you can watch **TTFT** and **prefill** rate climb with context (see [Context sweep](#context-sweep-the-prefill-wall)).
  - **📄 Document extraction** — an OCR → VLM draft → checklist-audited patch loop with deterministic validation gates, a hard pass cap and cycle detection (see [Document extraction harness](#document-extraction-harness-ocr--draft--verify--approve)).
- **Task type** — the second axis: 💬 Chat, 🛠️ Tool Calling or 👁️ Vision. It decides how the prompt is graded and which controls appear. Models are organised by task type in both the model picker and Settings.
  - **💬 Chat / Instruction Following** — plain prompt → text output.
  - **🛠️ Tool Calling & Structured Output** — declare a JSON function schema and watch each model map a request to a structured call. Needle 2 and FunctionGemma use their native tool formats; the other models receive the schemas in the system prompt and are asked for strict JSON.
  - **👁️ Vision / Image Understanding** — drop in an image (or click to browse) and pick a task (describe, detailed, objects & colors, OCR, or a custom prompt). Each vision model streams its own description. Images are processed entirely on-device.
- **Evaluation scoring** — paste expected keywords (comma/newline separated) or an expected tool-call JSON object and every run is graded **✅ pass / ⚠️ partial / ❌ fail**, per iteration and aggregated into a leaderboard. Scores are included in the CSV export.
- **Quantitative comparison table** — wall-clock time, output length, estimated tokens, tokens/sec, score, and diff% vs. the previous run per model.
- **Conversational vs. stateless** — toggle per-session context retention.
- **Iterations, file context injection** (drag-and-drop or click-to-browse), **run history** (localStorage), CSV export, and print-to-PDF.

## Model matrix

| Model | Params | Engine in this bench | Strength |
|---|---|---|---|
| **Needle 2** (Cactus Compute) | 45M (CQ2-bit) | Vendored WASM engine | Ultra-low-footprint agentic tool calling |
| **SmolLM2-Instruct** (Hugging Face) | 135M · 360M · 1.7B | Transformers.js + WebLLM (1.7B/360M) | Ultra-low-memory chat, sentence completion |
| **LFM2.5** (Liquid AI) | 350M | Transformers.js (ONNX) | Hybrid architecture, math/logic, fast edge inference |
| **FunctionGemma** (Google) | 270M | Transformers.js (ONNX) | Native structured tool calling / argument extraction |
| **Qwen 2.5 / Qwen3** (Alibaba) | 0.5B · 0.6B | Transformers.js + WebLLM | Multilingual, coding, strict JSON |
| **Gemma 2 / 3** (Google) | 1B · 2B | Transformers.js + WebLLM | Instruction following & reasoning |

### Capabilities & how models are organised

A model declares the capabilities it supports in its `modes` array (`['chat']`, `['tool']`,
`['chat','tool']`, `['vision']`, …). The `CAPABILITIES` registry turns those keys into the test
task types the bench offers:

| Task type | What it tests | Extra controls |
|---|---|---|
| 💬 `chat` | Free-form instruction following | — |
| 🛠️ `tool` | Tool calling / structured JSON (incl. Needle 2 & FunctionGemma native formats) | Tools JSON schema |
| 👁️ `vision` | Image understanding | Image upload + vision task |

How the task type shapes the UI:

- **Step 1** renders the run shapes as cards, then the task types as cards — pick both.
- **Step 2** groups models **by capability** (the one under test first and selectable; the others
  are collapsed, read-only previews with a one-click *Test this instead* switch). Within a
  capability models are still sub-grouped by engine for the colour coding. Checkboxes for models
  outside the active capability are disabled, so a mismatched model can never be run.
- **Settings → Displayed Models / Downloads** group the same way, filed under each model's
  *primary* capability (its first declared mode). Badges on each row show **every** capability a
  model supports, so a `chat`+`tool` model is listed once but marked as both.
- **Run validation and scoring** follow the capability: vision requires an uploaded image, tool
  calling validates the tools JSON and grades the emitted call, chat grades keywords.

Adding a new task type (for example a dedicated agentic/Needle test type) means adding one entry
to `CAPABILITIES` / `CAPABILITY_ORDER` and tagging models with the new key — no picker changes.
A task type that isn't a model modality of its own can instead declare `derivedFrom` to drive an
existing mode. A new *run shape* is one entry in `SHAPES` / `SHAPE_ORDER`. `npm run check` verifies
every model mode maps to a capability, every capability resolves to at least one model, and any
`derivedFrom` points at a real capability.

### Vision models (image understanding)

These are the vision-language entries on the **Transformers.js (Vision)** runtime, which uses
`AutoProcessor` + `AutoModelForImageTextToText`. Sizes are the actual bytes of the quantised ONNX
files that get downloaded, measured against the Hub.

| Model | Params | Quant | Download | Backend | Verified |
|---|---|---|---|---|---|
| **SmolVLM-256M-Instruct** | 256M | q4 | ~265MB | WASM or WebGPU | ✅ runs on CPU |
| **LFM2.5-VL-450M** (Liquid AI) | 450M | q4f16 | ~385MB | WASM or WebGPU | ✅ runs on CPU |
| **SmolVLM-500M-Instruct** | 500M | q4 | ~485MB | WASM or WebGPU | ✅ runs on CPU |
| **SmolVLM-Instruct** | 2B | q4f16 | ~1.4GB | WebGPU | ⬜ not downloaded here |
| **Moondream2** | 1.8B | q4 | ~1.5GB | WebGPU | ❌ unsupported (see below) |
| **Phi-3.5-vision-instruct** (Microsoft) | 4.2B | q4f16 | ~2.5GB | WebGPU | ⬜ not downloaded here |

### Vision runtime notes

- **Repository names.** The vision entries point at the ONNX weights that actually resolve on the
  Hub: SmolVLM comes from the `HuggingFaceTB` repos (which publish ONNX weights directly), and the
  Phi-3.5 entry uses `onnx-community/Phi-3.5-vision-instruct`. Note that
  `Xenova/Phi-3.5-vision-instruct` does not exist on the Hub, so the `onnx-community` repo is used.
  The two SmolVLM *tiny* variants (256M/500M) are included because they are the only vision models
  here that run on CPU.
- **Moondream2 is unsupported by Transformers.js.** Its config declares `model_type: moondream1`, and
  Transformers.js has no matching model class (it ships `Phi3VForCausalLM`,
  `Idefics3ForConditionalGeneration` and `Lfm2VlForConditionalGeneration`, but no `Moondream`). The
  entry is kept, marked *experimental* in the picker, and expected to fail at load. A working browser
  Moondream would need a community ONNX repo with a supported architecture.
- **WebGPU-only models** (2B and above) are hidden from the picker when WebGPU is unavailable, because
  their weights exceed what the WASM heap can hold. The three smallest run on CPU/WASM.

> The "230M" LFM2.5 and "1.5B" Qwen variants are not wired in yet — the 350M LFM2.5 and 0.5B/0.6B Qwen variants cover the same tiers. Adding more entries is a one-line change in the `MODELS` registry inside `index.html`.

## Running locally

The page uses ES-module `import()` and fetches model weights, so it must be served over HTTP(S) — opening `index.html` with `file://` won't work.

```bash
# any static server works
python3 -m http.server 8000
# then open http://127.0.0.1:8000/
```

## Hosting on GitHub Pages

A deploy workflow is included at `.github/workflows/pages.yml`.

1. Push this repo to GitHub.
2. Go to **Settings → Pages → Build and deployment**.
3. Set **Source** to **GitHub Actions**.
4. Push to `main` (or run the workflow manually from the **Actions** tab).

The site is published at `https://<user>.github.io/<repo>/` — for this repo:
**https://spuds0588.github.io/Local-AI-Test-Bench/**.
`index.html` sits at the repo root, so it becomes the landing page.

### Important GitHub Pages note

Model weights are loaded **at runtime from Hugging Face's CDN**, not from this repo (the exception is Needle 2, whose 14 MB engine + weights are vendored under `vendor/needle/`). First load of each Transformers.js / WebLLM model downloads anywhere from ~100 MB to ~1.4 GB and is then cached by the browser's Cache API. Hugging Face serves these files with permissive CORS headers, so cross-origin loading from GitHub Pages works.

## Browser requirements

- **Chrome / Edge** — everything, including Built-in Gemini Nano.
  - *Built-in AI* is behind a flag on some versions: enable `chrome://flags/#prompt-api-for-gemini-nano` (and `#optimization-guide-on-device-model` on older builds) and restart.
- **WebGPU** — needed for WebLLM and for fast Transformers.js inference; falls back to WASM (CPU) automatically where WebGPU is absent.
- **Safari / Firefox** — Transformers.js (WASM) and Needle 2 work; Built-in AI and WebLLM do not. The two smallest vision models (SmolVLM-256M, LFM2.5-VL-450M) also run on WASM, so they work in Firefox/Safari; the larger vision models need WebGPU.

## How the tool-calling mode works

Tool Calling mode presents a JSON array of function schemas (a smart-home set is pre-loaded). The protocol differs by model, by design:

- **Needle 2** — receives the raw schema array through its native grammar-constrained API and returns a calibrated call envelope (`type`, `function_calls`, `reasoning`, `confidence`, `prefill_tps`, `decode_tps`). Unsupported requests are refused with an empty call rather than hallucinated.
- **FunctionGemma** — uses its native `<start_function_call>call:…<end_function_call>` format via the tokenizer's chat template with `tools`.
- **All other models** — receive the schemas in the system prompt plus an instruction to emit a single JSON object `{"function": "...", "arguments": {...}}` (or `{"function": null}` when nothing fits).

This is an honest comparison of each model's *native* strength (Needle and FunctionGemma are function-calling specialists) rather than forcing one protocol on everything. The mode note under the tools editor explains this.

## Chain of steps (a pipeline)

A chain is a pipeline for the multi-step flows real apps use. Each **step** names the model that runs
it and how much earlier work it receives, so you can hand off **from one model to another** or run the
same model repeatedly:

- **Model** — any chat model, chosen per step. Step 1 can be FunctionGemma, step 2 Qwen, step 3
  FunctionGemma again.
- **Context rule** — what the step is fed from earlier steps:
  - `No earlier context` — sees only its own prompt.
  - `Previous step only` — receives the step directly above it.
  - `Every earlier step` — receives all steps above it.
  Under a rule, earlier output is attached as labelled blocks
  (`[Context from step 2 — Qwen3 0.6B] … [End context]`).
- **Placeholders** — `{{prev}}` or `{{step2}}` (also `{{2}}`) drop a prior answer *exactly where you
  want it* in the prompt. Placeholders are independent of the context rule, so a step can keep the
  rule at `No earlier context` and still pull one specific earlier result into position.

The step-1 panel holds the ordered step list (add, remove, move up/down, pick model + context rule;
the definition persists in `localStorage`). Each step shows a line describing what it will receive,
and warns if a placeholder points at a step that does not run before it. Give a step expected keywords
to turn on **per-step** grading; the card, summary table, batch view and CSV all break the run down
step by step. With no per-step keywords, the shared expected-output box grades the final step.

Each iteration replays the whole pipeline from scratch, so running it several times shows how stable
each step is. One card per step streams that step's output, and the exact prompt a step received
(including any attached context) is shown on the card, so injection is visible rather than implicit.


## Document extraction harness (OCR → draft → verify → approve)

The **📄 Document extraction** run shape tests the loop real document pipelines use: an OCR baseline, a VLM
draft, then a bounded self-correction cycle that may only change fields through targeted patches.

1. **OCR baseline.** Tesseract.js runs in a web worker on the dropped image and produces the immutable raw
text plus a confidence figure. If the CDN is unavailable (offline, blocked), the VLM transcribes the page
instead, so an OCR outage degrades the baseline rather than breaking the test.
2. **Initial draft.** The vision model receives the image, the extraction schema, the OCR text and the
   deterministic label candidates below, and must return one JSON object. A non-JSON reply gets exactly
   one repair attempt.
3. **OCR anchoring + value-shape grounding.** Before validation, fields are read straight out of the
   OCR text in two tiers. Printed labels cover English, German and French invoice vocabulary (`Invoice No.`,
   `Rechnungs-Nr.`, `Facture No.`, `Invoice Date`/`Rechnungsdatum`/`Date facture`,
   `Subtotal`/`Zwischensumme`/`Sous-total`, `MwSt`/`TVA`, `Gesamtbetrag`/`Total TTC`, …), including
   label-above-value layouts where the value is on the next line. Where nothing is labelled, value shapes
   take over: money tokens across US/EU/Swiss separators, trailing-minus credits, signs and parentheses;
   dates in ISO, `DD.MM.YYYY`, `MM/DD/YYYY` and abbreviated-month forms, with ambiguous slash dates
   resolved by the document's currency (USD month-first, EUR/GBP/CHF day-first); document ids
   (`INV-2048`, `RE-2026-0042`, `#4471`); currency markers (`$`, `€`, `£`, `CHF`, `USD`/`EUR`/`GBP`); the
   vendor from the page header; and a subtotal/tax/total triple found by solving `a + b = c` over the
   document's amounts. A previous balance or an amount already paid is excluded from the total slot, and
   a total whose sign was lost to OCR is restored when `subtotal + tax = -total` within a cent. A
   high-confidence match overwrites the draft, so a tiny VLM cannot invent a value or lose a decimal point
   Tesseract actually saw; the trace records every override with its source line. The trace also reports
   the model's own draft score **before** anchoring and the **OCR-only** score (candidates with no model),
   so model differences stay visible rather than being hidden by the OCR layer.
4. **Deterministic gate.** Schema/type validation, required fields, patterns/enums/min-max and an optional
money check (`subtotal, tax, total` by default, meaning `subtotal + tax = total`) run *before* the model is
allowed to approve. Their exact error text is injected into the next prompt.
5. **Deterministic verdict.** Approval no longer depends on a 500M model emitting a usable audit. Five
   checklist items are evaluated against the extraction itself: required fields present, deterministic
   checks clean, every required value found in the OCR text, at least 80% of required fields anchored to
   printed evidence, and OCR confidence ≥50%. When all five hold the run completes **✅ verified from OCR
   evidence** and skips the verify passes; the model's draft is still scored separately. A model
   `APPROVED` remains the fallback when that evidence is thin.
6. **Checklist audit + targeted patches.** When the loop runs, the verifier must list findings across
   document type, dates, names/IDs, line-item quantities and totals, then answer `APPROVED` or with patches
   (`{"field", "old", "new", "reason"}`). A patch whose `old` no longer matches the draft is rejected
   rather than applied, so a stale verifier cannot clobber a newer correction. The evidence checklist is
   re-evaluated after each patch pass.
7. **Guardrails.** A model approval is accepted only when the audit has at least 3 items **and** every
   deterministic check passes — a rubber-stamp approval is rejected and the loop continues. The draft is
   hashed each pass: a repeated hash (A→B→A) ends the loop as **needs review**, as does exceeding the hard
   pass cap (1–3 passes, default 2). The raw OCR text is re-anchored in every prompt, so the draft cannot
   drift away from the exact characters.
8. **Outcome.** Each model card shows the full trace — OCR, candidates, anchored draft, per-pass checklist,
   applied/rejected patches, check results and the loop decision — plus the final JSON. Give a golden
   extraction to score the result field by field (pass/partial/fail), which makes OCR/VLM accuracy
   comparable across models.

The schema box accepts a JSON-Schema subset (`type`, `required`, `properties`, `items`, `pattern`, `enum`,
`minimum`, `maximum`); the math box takes three field paths and disables the check when blank. The image,
OCR, inference, validation and patching all stay on-device; only Tesseract's wasm and language data are
fetched once from the CDN and then cached by the browser. Extraction runs sequentially, one vision model at
a time, because the harness is already multi-pass and the checkpoints are large.

#### Source-quality gate

Before any model draft, the harness measures how much of the schema the OCR text can actually evidence.
It stops when **half or fewer of the required fields** have a candidate, caps verify passes when coverage is
partial, and gives low-confidence OCR one preprocessing retry only when coverage is also thin. Confidence
alone never rejects a page: the synthetic degraded scans read at 60–62% OCR confidence but still score 100%,
while a 90%-confidence red-ink judgment stops at 2/4 fields. The loop budget is two OCR passes, one model
draft, one JSON repair and one verify pass for partial evidence. The thresholds and worked examples are in
[`ocr-quality-gate.html`](ocr-quality-gate.html); they live in `EXTRACT_QUALITY_GATE` and are unit-tested.

#### Your own document set

The extraction panel also accepts several **PDFs and images at once**. PDF pages are rasterized locally
with pdf.js, every page is OCR'd up to the page limit, and the vision model reads page one; an optional
`filename → golden JSON` map turns on field scoring. Each row shows OCR confidence, gate code, required-field
coverage, score and extracted JSON, and the run downloads as JSON. **OCR-only set** skips the model entirely.
Nothing is uploaded — the PDFs, OCR and inference stay in the browser.

The committed accuracy numbers below are **OCR-only**, not a VLM measurement. The harness can run the six
registered vision models; the corpus default is **SmolVLM-500M-Instruct**. Selecting several vision models in
step 2 compares their drafts on the same document, and the corpus runner can be pointed at one model at a time.
Before adding another model in this class, benchmark the existing SmolVLM-256M, SmolVLM-500M and
LFM2.5-VL-450M on a fixed subset; the committed numbers say nothing yet about which VLM is best.

### Accuracy corpus (40 rendered documents, v4)

`fixtures/corpus/` holds forty deterministic rendered documents plus a manifest of golden extractions,
generated by `tools/gen-extraction-corpus.py` (Pillow, fixed font, fixed seeds). The first ten are the
original corpus; 11–20 add label-above-value layouts, decoy totals, Swiss/CHF separators, credits,
ambiguous dates, a wrapped table, a no-currency document and French labels; 21–30 add German, UK and
Canadian formats, credit notes, tax-exempt and missing-subtotal arithmetic, stronger degraded scans and a
second table; 31–40 add Spanish, Italian and Dutch labels, an `ITEM/QTY/PRICE/TOTAL` table, a space
thousands separator and further date/id variants. Documents carry a `split` (`regression`, `dev` or
`heldout`) and a `class`, so a tuning change can be checked on documents it was not tuned against.

The current deterministic layer scores **279/279 fields (100.0%), 40/40 verified** versus **95.0%** at
`HEAD`; the two line-item documents score 100%. The newest held-out batch scored 88.6% first-shot before
the gaps it exposed were fixed, so the first-shot figure is the better guide to a genuinely new layout.
The 95% lower bound for 279/279 is 98.7% — see `fixtures/corpus/RESULTS.md` for what that does and does
not establish.

```bash
python3 -m venv .venv && .venv/bin/pip install pillow
.venv/bin/python tools/gen-extraction-corpus.py
```

The corpus has two execution paths in step 1:

- **📊 Run extraction corpus** — the full harness (real Tesseract + the selected VLM + anchoring). The
table reports OCR confidence, **OCR-only** score (deterministic candidates with no model), **model draft**
(before anchoring), **final** (after anchoring), line-item diagnostics where a golden exists, and the
verdict. `⬇️ Run JSON` exports the complete per-document rows, including per-field results.
- **⚡ OCR-only sweep** — Tesseract plus the deterministic grounding layer only. No model download or
  inference, so all forty documents finish in seconds. This is the fast loop for tuning aliases,
  separators and verdict thresholds.

The last run is stored in `window.__lastCorpus`; the code also exposes `window.__extractionLab`
(`run`, `ocrOnly`, `status`, `last`, `download`, `abort`) so a browser session can be driven without
clicking through the wizard. Committed measurements are in `fixtures/corpus/RESULTS.md`.

#### Offline deterministic replay

`tools/extraction-replay.mjs` captures Tesseract OCR once into
`fixtures/corpus/captures.json`, then evaluates the real `EXTRACT_BLOCK` helpers from `index.html`
against those captures. No browser, no VLM, no model download:

```bash
npm run corpus:capture     # recapture OCR (tesseract.js 5.1.1, committed captures)
npm run corpus:replay      # score the current grounding layer
npm run corpus:baseline    # score the current layer and HEAD side by side
npm run corpus:replay -- --split heldout --json
```

This is the tuning loop: deterministic changes can be measured in seconds, then confirmed in the full
browser harness. The captures include OCR text and confidence, so a failed field can be traced to the
characters Tesseract actually saw rather than to the model.

### Real-world corpus (23 public documents)

`fixtures/real/` adds twenty-three documents the project did not generate: CFPB mortgage disclosures,
servicing, a HUD-1 settlement statement and a completed Form 1003, an ALTA title commitment and a grant
deed, two DD-214s, four pay stubs, a W-2, UK/US/Canadian bank statements, an SSA award letter, and
California/federal judgments. Each has its own schema in `fixtures/real/manifest.json` (109 golden
fields, 3 `dev` / 20 `heldout`) and its provenance in `fixtures/real/sources.json`.

Measured 2026-12-01: **62.6% mean first shot** (71/109 fields) → **86.7% mean** (96/109 fields, 15/23
documents ≥90%, 19/23 verified). The second wave of twelve unseen documents went from **37.4%** to
**83.5%**; the synthetic 40-document corpus stayed at **100%** throughout, which is the regression
backtest. The remaining 13 misses are mostly OCR limits: red ink on a court form, a low-quality
redacted DD-214, a `4%` read as `49%`, a name the scan never produced, and one pay date misread by two
days. With the source gate applied, two documents stop and the resolvable 21 score **93.7%** (95/102 fields);
the raw 86.7% stays the headline. The full table, the rule changes, and the limits of the approach — including
why further tuning is in the flat part of the curve — are in `fixtures/real/RESULTS.md` and
[`history.md`](history.md); the gate is explained in [`ocr-quality-gate.html`](ocr-quality-gate.html).

```bash
npm run corpus:real           # score the deterministic layer on the real documents
npm run corpus:real:capture   # recapture OCR into fixtures/real/captures.json
npm run corpus:synthetic      # the 40-document regression backtest
python3 tools/fetch-real-docs.py --check   # verify committed PNGs against the locked sources
```

The corpus selector in step 1 switches the bench between the synthetic 40 and the real 23; the full
harness and the OCR-only sweep both honour it.

## Context sweep (the prefill wall)

The single most misleading number in local-AI benchmarking is decode speed: a model can still rattle off
40 tok/s while the *wait before its first token* runs into minutes at long context. That is because prompt
processing (**prefill**) happens entirely inside **TTFT** and scales with context, whereas decode barely
moves. A one-context benchmark hides this. The **📈 Context sweep** run shape measures it directly:

- Take one prompt and run it once per context size you pick — the presets are **2K / 4K / 8K / 16K / 32K**
  (default 2K–16K), and the output cap per size defaults to a small **32 tokens** so the sweep stays quick
  and the emphasis stays on the wait rather than long answers.
- Each size pads the prompt with neutral filler until the whole prompt is about that many tokens, then keeps
  your actual prompt **last**, so the model still answers it. Padding is a ~4-chars/token estimate; where the
  engine reports a real prompt-token count, that true length is what the report shows (`Prompt ~tok`).
- One card per model **per size** streams on its own, and a dedicated **Context Sweep** table reports, for
  each step: target size, actual prompt ~tokens, **TTFT (s)**, **prefill ~tok/s**, **decode ~tok/s** and
  output ~tok. The printable/PDF report includes it too.

Read down a column: TTFT and prefill cost should climb with context. If decode speed is flat while TTFT
rises, you have found the wall the article describes — and the point at which a chat UI stops feeling
instant. Sweep settings (sizes + output cap) persist in `localStorage`.

### Context-window guard

A target larger than a model can hold is a guaranteed overflow, and on a long prefill that can waste
minutes before it fails, so the sweep does not run it. Each model carries a context window (`ctx` in the
registry — SmolLM2 and Gemma-2 are 8K, Qwen/LFM2.5/FunctionGemma/Gemma-3 are 32K, Gemini Nano 9K), and a
target that would not fit once the output budget and a small template reserve are counted is **skipped and
reported**, not run:

- the sweep panel lists which selected models can't reach the top size;
- each model card shows the sizes its window can't take;
- the run logs a `⏭ skipped` line and the Context Sweep table shows a yellow *skipped — … exceeds this
  model's ~8K context window* row in place of that cell (the summary table marks it `⏭️`).

The estimate is advisory, not a hard engine limit: it uses each model's nominal window, so treat a skipped
row as "probably won't fit" rather than a precise boundary.


## How the vision mode works

Vision mode takes an image from a drag-and-drop / click-to-browse zone, decodes it to a `RawImage` in the browser, and sends it through each
selected vision model with `AutoProcessor` + `AutoModelForImageTextToText`. Two repo differences are
handled automatically:

- **Prompt format** — models with a chat template get `apply_chat_template`; repos without one
  (moondream2) fall back to a hand-built `role\n<image>text\n` prompt.
- **Processor argument order** — the registry records whether the repo takes `(text, image)` or
  `(image, text)`; the adapter tries the declared order first and the other as a fallback.

The task picker (describe / detailed / objects & colors / OCR) supplies the prompt; choosing
*Use the user prompt below* sends your own text instead. For an OCR fixture with no text in it, the
model is asked to reply exactly `no text` so the scorer has a deterministic target.

## Evaluation scoring

The expected-output box on step 1 turns grading on. Its shape selects the grader:

- **Keywords** — comma/newline-separated terms matched case-insensitively against the output. All
  present → pass, some → partial, none → fail.
- **Tool call** — a leading `{` is parsed as an expected call and scored function-first, then
  argument-by-argument. Right function and all arguments → pass; right function, some arguments →
  partial; wrong function → fail. Output JSON is extracted even when wrapped in prose or markdown fences.

Scores appear per-iteration on each model card, per-run in the summary table, and aggregated into the
**Evaluation Scoreboard** (runs, pass/partial/fail counts, mean score) under the results. The CSV
export gains `Score` and `Score Detail` columns. In a prompt chain, turns with their own keywords are
graded individually and combined into one score per run (see above).

### Clearing and starting over

The run controls live in a bar **pinned to the top of the bench**, above the wizard steps, so they are
never hidden behind step 3 — a running, stalled or finished test is always one click from recovery:

- **■ Stop** — aborts the models currently running at their next token.
- **🧪 New Test** — aborts anything still running, drops cached model sessions, clears the live
  results, and returns to step 1 so the next test is defined from scratch. Saved history is kept.
- **🧹 Clear Results** — wipes the live results grid, summary table, scoreboard, and print header,
  but keeps saved run history (click a history row to bring an old batch back into the grid).
- **🧠 Free Memory** — disposes every loaded model (ONNX session / WebGPU engine) and clears the live
  results, reclaiming the tab's memory **without** touching downloaded models or saved history. Use it
  after a heavy session when the page starts to feel sluggish.
- **♻️ Reset Tab** — disposes models, then reloads the tab for a completely fresh JS heap and GPU
  memory. Downloaded models live in the browser's own caches, so they survive the reload; unsaved live
  results do not. This is the recovery hatch if a tab ever wedges.
- **🗑️ Clear All** (next to the history heading) — removes the saved run history from
  `localStorage` as well as clearing the live results and sessions.

### Progress, telemetry and stalls

Every card carries a live footer while it runs: state, elapsed time, ~tok, ~tok/s, streamed chunks,
the browser's reported **logical cores** and **device RAM**, and the **JS heap** in use by the tab.
The **Activity Log** in step 3 mirrors the browser console (newest first), and the browser console gets
a full trace — run start/end, model load time, per-iteration and per-turn timing, scores, resets, and
the reason a model stopped.

If a streaming model produces **no tokens for 20 s**, the bench flags it — the card shows
`⚠️ no tokens Ns — stalled?` and the top control bar turns amber — so a wedged model is obvious instead
of looking like a slow one. Any token clears the warning.

Transformers.js models run through an **ONNX worker** (`env.backends.onnx.wasm.proxy`), so a long
WASM generation no longer blocks the main thread. Without it a single turn freezes the whole tab —
no repaint, no clicks, and the live metrics ticker stalls — while the run keeps progressing underneath,
which reads as "the app is frozen but the logs keep moving". If the worker cannot start, the bench logs
a warning and falls back to on-main-thread inference. Multi-threaded WASM additionally needs
cross-origin isolation (SharedArrayBuffer); this page is not cross-origin isolated, so ORT uses one
thread unless you serve it with `Cross-Origin-Opener-Policy`/`Cross-Origin-Embedder-Policy` headers.

Output never piles up: each iteration gets a freshly cleared output region (labelled
`──── iteration n/N ────` when there is more than one), so repeated runs and multi-iteration runs stay
readable side by side.

### Stage timings: TTFT, prefill and decode

A single "tokens/sec" number hides *where the time goes*. This bench breaks each turn into the stages
that actually decide how a model feels to use, in the spirit of write-ups like
[the Qwen 27B-on-M4-Max benchmark](https://www.reddit.com/r/ollama/s/sHX74Q5xQe):

- **TTFT — time to first token** — the wait before the first output token appears. Prompt/prefill
  processing happens *entirely inside this window*, so as context grows TTFT is the number you feel.
- **Prefill ~tok/s** — prompt-processing rate: prompt tokens served per second of TTFT.
- **Decode ~tok/s** — steady-state output rate *after* the first token, which is what the familiar
  "40 tok/s" usually means.
- **Load (s)** — model download/initialisation time (shown in the printable report).

TTFT is measured from just before generation begins (including tokenisation, prefill and any queue) to
the first streamed token; decode rate is the remaining output rate. Engines that report their own
split win over our estimate — Needle 2 exposes native `prefill_tps`/`decode_tps` — and Transformers.js
and WebLLM supply a real prompt-token count, so prefill rate uses the true prompt length rather than an
estimate. Engines that cannot stream (Chrome Built-in AI) show `–` for TTFT and prefill rather than a
made-up number.

Stage timings appear on the **live card footer**, in the **summary table** (`TTFT (s)`, `Prefill ~tok/s`,
`Decode ~tok/s`), in the **Run History** table (`Avg TTFT (s)`, `Prefill ~tok/s`), in the **CSV export**
(`TTFT (s)`, `Prompt ~tok/s`, `Decode ~tok/s`, `Prompt ~tok`), and in a dedicated **Stage Timings** table in
the printable/PDF report. A **Context sweep** adds its own per-size table (see
[Context sweep](#context-sweep-the-prefill-wall)).

### Max Tokens

The **Max Tokens** control caps how long a single answer may get. It defaults to the bench maximum
(2048) on purpose: generation still stops on its own at the model's end-of-sequence token, so a high
cap never wastes work on a finished answer — it only removes an arbitrary ceiling. Lower it when you
want to *force* a bounded reply: to keep a slow CPU model snappy, to stop a model that rambles or
repeats, or to fit more models in memory at once. Lowering it truncates output mid-answer.

The **Run History** table records more than the prompt: iterations, average time, average ~tok/s,
average **TTFT** and **prefill** rate, total ~tokens, pass/partial/fail counts, and the run's peak JS heap.

## Device requirements and the greyed-out models

Every model card carries a download size, and the bench turns that into a rough memory footprint to
advise you **before** you download and run something your machine may not carry. A sandboxed web page
can see very little of the hardware — only logical cores (`navigator.hardwareConcurrency`), a coarse,
privacy-capped RAM figure (`navigator.deviceMemory`, usually capped at 8) and whether WebGPU exists.
Total RAM and GPU memory are never exposed, so **Settings → This Device** lets you self-report them:

- **CPU logical cores**, **System RAM (GB)** and **GPU memory / VRAM (GB)**. Pre-fill them from what
the browser can detect with *Fill detected values*, or enter your real specs.
- WebGPU presence and the adapter's reported vendor/architecture are shown for reference.

With those numbers entered, each model is checked against its footprint plus headroom for the KV cache
and activations — GPU-backed models (WebLLM, and the larger vision checkpoints) against VRAM,
everything else against system RAM. A model that likely won't fit is **greyed out** in the picker and
Settings with a `⚠️ likely too heavy` note and a count in the step-2 summary/banner. Greying out is
**advisory only**: the model stays selectable, downloadable and runnable, so you can always try it —
and crash your computer if you insist. With nothing reported, nothing is greyed out.

## Metrics & fairness caveats

- **Time** is wall-clock end-to-end per iteration, including model load for the first iteration.
- **~Tokens** and **~tok/s** are estimates (character count / 4) except where the engine reports real counts; Needle 2 shows its engine-reported prefill/decode rates. **Context-sweep padding** targets a size by character count too, so a sweep's *target* is approximate while its engine-reported `Prompt ~tok` is the real length.
- **TTFT**, **prefill ~tok/s** and **decode ~tok/s** are measured per turn. TTFT is `–` for engines that cannot stream, and prefill uses a real prompt-token count where the engine provides one, an estimate otherwise. Decode excludes the first token, so it reads slightly higher than overall `~tok/s`.
- WASM/CPU and WebGPU numbers are not directly comparable across devices — that's the point of running them side-by-side on *your* hardware.
- Small models vary run-to-run; use Iterations > 1 and Retain History to probe consistency, and the Δ% column to measure output drift between runs.
- **Cores** and **device RAM** come from `navigator.hardwareConcurrency` / `navigator.deviceMemory` (browser-reported, not a benchmark); **heap** comes from `performance.memory` where Chrome exposes it. They describe the tab's environment, not the model's own memory footprint. The fit checks in Settings prefer your self-reported specs over these browser figures.
- **Model fit** is a rough size-based estimate, not a guarantee: actual memory use depends on quantisation, context length and runtime overhead, so a greyed-out model may still run and a "fits" model can still struggle.
- **Extraction accuracy** is bounded by the OCR baseline as well as the VLM: high-confidence OCR labels are
  authoritative, so a clean scan extracts cleanly even with a very small model, while a bad scan cannot be
  rescued by a bigger one. The corpus table separates **OCR-only** (no model), **model draft** (before
  anchoring) and **final** (after anchoring), so a high final score is attributable rather than assumed.
  `needs review` is a deliberate outcome, not a crash: it means the loop hit its pass cap, detected a patch
  cycle, or an approval was refused because the audit or a deterministic check did not clear. The OCR
  confidence figure is Tesseract's, not a calibrated probability.
- Each iteration's output region is cleared before it streams, so the card always shows the current iteration rather than a growing transcript.

## Privacy

All inference happens on-device. Prompts and outputs never leave your browser except for the one-time model download from Hugging Face. Run history is stored in `localStorage` on your machine only.

## Project structure

```
index.html                The entire bench (UI + engine adapters)
tools/check-static.mjs    Static validation of index.html (syntax, DOM, registry, Hub repos)
tools/test-scoring.mjs    Unit tests for the evaluation scoring functions
tools/test-extraction.mjs Unit tests for the extraction harness (schema checks, patches, loop guards)
tools/extraction-replay.mjs Offline OCR-grounding replay over committed corpus captures
tools/fetch-real-docs.py  Downloads, renders and locks the real-world corpus sources
tools/test-vision.mjs     Smoke test: downloads + runs real VLMs on a fixture image
tools/lib/vision-request.mjs  Shared vision prompt/processor logic (mirrors adapterVision)
fixtures/corpus/captures.json  Committed Tesseract OCR captures for the offline replay
fixtures/real/            23 public real-world documents, per-document schemas, captures and results
ocr-quality-gate.html    Explainer for the source-quality gate and user-supplied document sets
vendor/needle/            Needle 2 engine (needle.js/needle.wasm) + weights (needle2.cact)
                          Vendored so the bench works without hitting HF for Needle 2.
                          Apache-2.0 © Cactus Compute — see vendor/needle/LICENSE
.github/workflows/pages.yml   GitHub Pages deployment
.github/workflows/checks.yml  CI: static check + scoring tests
LICENSE                   MIT (this project)
THIRD_PARTY_NOTICES.md    Bundled dependency & model license notes
```

## Adding a model

Add one entry to the `MODELS` array in `index.html`:

```js
{ id: 'tf-my-model', engine: 'transformers', repo: 'onnx-community/My-Model-ONNX',
  label: 'My Model', params: '0.5B', size: '~400MB', note: 'Vendor' },
// or for WebLLM:
{ id: 'wl-my-model', engine: 'webllm', wlId: 'My-Model-q4f16_1-MLC', ... },
// or for a vision model:
{ id: 'vl-my-model', engine: 'vision', modes: ['vision'], repo: 'org/My-VLM-ONNX',
  label: 'My VLM', params: '0.5B', size: '~500MB', dtype: 'q4', order: 'text-image' },
```

`modes` is the model's **capability** tag and must be one of the keys in the `CAPABILITIES`
registry (`chat`, `tool`, `vision`); it decides which capability sections the model appears in and
whether it can be selected for the test you picked. `npm run check` enforces this.

The adapter handles download, caching, streaming, and metrics automatically. The `size` label must be
machine-readable (`~400MB` / `1.5GB`) — the device-fit checks parse it to flag models that likely
exceed the reported hardware, and `npm run check` enforces that it parses.

Vision entries need two extra fields, both dictated by the repo:

- **`dtype`** — the ONNX quantisation to fetch (`q4`, `q4f16`, `quantized`, …). Use the smallest one
  that is present in the repo's `onnx/` directory.
- **`order`** — some processors are called `(text, image)` (`text-image`), others `(image, text)`
  (`image-text`). The adapter tries the declared order and falls back to the other, so a wrong guess
  degrades to a warning rather than a failure. Add `needsWebGPU: true` for checkpoints too large for
  the WASM heap.

`npm run check` verifies that a new repo resolves on the Hub and that the registry stays consistent.

## Testing & tooling

The bench itself is a static page, so the tooling targets the parts that can be checked without a
browser or a GPU:

```bash
npm install

npm run check         # static validation (fast, no downloads)
npm test              # scoring + extraction unit tests (fast, no downloads)
npm run corpus:replay # offline OCR-grounding replay (fast, captured OCR)
npm run test:vision   # download + run real VLMs on a generated fixture image
```

- **`npm run check`** ([tools/check-static.mjs](tools/check-static.mjs)) — parses the inline app
  script, checks HTML tag balance, verifies every `$('#id')` reference exists in the markup, validates
  the `MODELS` registry (unique ids, known engines, required per-engine fields), and confirms every
  model repo resolves on the Hugging Face Hub. `--offline` skips the network check.
- **`npm test`** ([tools/test-scoring.mjs](tools/test-scoring.mjs) and
  [tools/test-extraction.mjs](tools/test-extraction.mjs)) — extracts the real scoring and harness
  helpers out of `index.html` and asserts on them, so the tests exercise the shipped code rather than
  a copy. The scoring tests cover keyword and tool-call grading, JSON extraction from prose/markdown,
  the pass/partial/fail boundaries, and `aggregateScores`. The extraction tests cover schema and math
  validation, currency coercion, targeted patch application and stale-patch rejection, the approval
  gate, cycle detection, the pass cap, golden-field scoring and the OCR-anchored prompts.
- **`npm run test:vision`** ([tools/test-vision.mjs](tools/test-vision.mjs)) — generates a fixture
  image (red rectangle, green triangle, blue square) with no binary checked in, then downloads real
  vision models through the shared request builder in [tools/lib/vision-request.mjs](tools/lib/vision-request.mjs)
  and asserts they produce non-empty output naming a fixture colour. Options: `--all` (every vision
  model), `--repo <hf-repo> --dtype q4`, `--offline` (skip downloads).

The shared library exists so the prompt-building and processor-calling conventions the browser uses
can be tested in Node; keep it in sync with `adapterVision` in `index.html`.

## License

MIT — see [LICENSE](LICENSE). Bundled and CDN-loaded dependencies are covered separately in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Individual model weights carry their own licenses (notably Gemma's terms and Liquid AI's LFM license); review them before commercial use.
