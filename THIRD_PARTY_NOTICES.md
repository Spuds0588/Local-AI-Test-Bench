# Third-Party Notices

This project bundles or loads the following third-party software and model
weights. Each is subject to its own license.

## Vendored in this repository

### Needle 2 (Cactus Compute)

- **Files:** `vendor/needle/needle.js`, `vendor/needle/needle.wasm`, `vendor/needle/needle2.cact`
- **Source:** https://huggingface.co/Cactus-Compute/needle2 · https://github.com/cactus-compute/needle
- **License:** Apache License 2.0
- **Full text:** `vendor/needle/LICENSE`
- © Cactus Compute, Inc.

These files are vendored unchanged so the test bench can run Needle 2 entirely
offline. The engine is downloaded once from Hugging Face and cached in the
upstream Python package; here the WebAssembly build and weights are committed so
a static GitHub Pages site can serve them directly.

## Sample documents in `fixtures/real/`

Twenty-three publicly published forms and statements are committed as OCR extraction fixtures. They are
not bundled dependencies, and each remains the property of its publisher. `fixtures/real/sources.json`
records the URL, page, retrieval date and license note for every file.

| Document | Publisher | Status |
|---|---|---|
| Loan Estimates, Closing Disclosures, mortgage statement | Consumer Financial Protection Bureau | U.S. Government work — public domain |
| HUD-1 settlement statement | Covenant Real Estate Services (public HUD form) | Published completed sample |
| Uniform Residential Loan Application (Form 1003) | Freddie Mac / Fannie Mae | Sample form distributed for illustration |
| Title commitment (Schedule A sample) | Wayne County Title / ALTA form | Published sample; ALTA form copyright remains with ALTA |
| Grant deed | DeedNetwork / uDeed | Published sample package (fictional parties) |
| DD Form 214 (Virginia sample) | Virginia DHRM | Public sample form; identifiers redacted in the source |
| DD Form 214 (Air Force example) | SUNY Schenectady | Public VA education packet; redacted example |
| California wage statement | California Labor Commissioner's Office | State-published example |
| Pay stub sample | UNC Chapel Hill Finance | Public university sample (fictional data) |
| Pay stub sample | George Mason University OIPS | Public sample (fictional data) |
| Pay stub sample | Newark Unified School District | Public sample (fictional employee) |
| Form W-2 | University of Pittsburgh Payroll | Public sample (fictional data) |
| UK bank statement | University of Exeter | Published example (fictional account) |
| US statement of account | Impact Bank | Published dummy statement (fictional account) |
| Canadian bank statement | CIBC (sample distributed by a lender) | Published sample (fictional account) |
| Business bank statement | Bank of America (customer-published) | Published statement; account number redacted in the source |
| SSA award letter | City of Cranston, RI | Public sample; amounts redacted in the source |
| Writ of execution | LA County / California judicial forms | Published sample-forms packet |
| Federal default judgment | U.S. District Court, N.D.N.Y. (GovInfo) | U.S. Government work — public domain |

All personal data in these files is fictional or redacted. They are included only to measure
extraction accuracy; the source URLs remain the canonical copies.

## Loaded at runtime from a CDN

| Library | Purpose | License |
|---|---|---|
| [diff](https://github.com/kpdecker/jsdiff) | Word-level output diffing | BSD-3-Clause |
| [Transformers.js](https://github.com/huggingface/transformers.js) (`@huggingface/transformers`) | ONNX inference (WASM/WebGPU) | Apache-2.0 |
| [WebLLM](https://github.com/mlc-ai/web-llm) (`@mlc-ai/web-llm`) | MLC WebGPU inference | Apache-2.0 |
| [Tesseract.js](https://github.com/naptha/tesseract.js) | Local OCR baseline for the document-extraction harness (loaded on demand) | Apache-2.0 |
| [pdf.js](https://github.com/mozilla/pdf.js) | Rasterizes user-supplied PDFs locally for OCR (loaded on demand) | Apache-2.0 |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (via Transformers.js) | Inference backend | MIT |

Tesseract.js also downloads its WebAssembly core and the selected language
traineddata (for example `eng`) from a CDN the first time the extraction harness
runs. The browser caches both; neither is redistributed in this repository.

## Model weights (downloaded at runtime from Hugging Face)

| Model | Repository | License |
|---|---|---|
| SmolLM2-135M / 360M / 1.7B-Instruct | `onnx-community/SmolLM2-*-Instruct-ONNX`, `mlc-ai/SmolLM2-*-MLC` | Apache-2.0 |
| LFM2.5-350M | `onnx-community/LFM2.5-350M-ONNX` | Liquid AI LFM license |
| FunctionGemma-270M-it | `onnx-community/functiongemma-270m-it-ONNX` | Gemma terms |
| Qwen3-0.6B / Qwen2.5-0.5B-Instruct | `onnx-community/Qwen*-ONNX`, `mlc-ai/Qwen*-MLC` | Qwen license (Apache-2.0 based) |
| Gemma-3-1B-it / Gemma-2-2B-it | `onnx-community/gemma-3-1b-it-ONNX`, `mlc-ai/gemma-*-MLC` | Gemma terms |
| SmolVLM-256M / 500M / 2B-Instruct | `HuggingFaceTB/SmolVLM-256M-Instruct`, `HuggingFaceTB/SmolVLM-500M-Instruct`, `HuggingFaceTB/SmolVLM-Instruct` | Apache-2.0 |
| LFM2.5-VL-450M (Liquid AI) | `onnx-community/LFM2.5-VL-450M-ONNX` | Liquid AI LFM license |
| Moondream2 | `Xenova/moondream2` | Apache-2.0 |
| Phi-3.5-vision-instruct (Microsoft) | `onnx-community/Phi-3.5-vision-instruct` | MIT |

Model weights are not redistributed in this repository. They are fetched from
the Hugging Face Hub at runtime and cached by the browser. Review each model's
license (especially the Gemma terms and Liquid AI LFM license) before
commercial or production use.
