/**
 * Static checks for the bench, runnable in CI without a browser or a GPU.
 *
 *  1. the inline app script parses as valid JavaScript
 *  2. HTML tags are balanced
 *  3. every element id referenced by `$('#id')` exists in the markup
 *  4. the MODELS registry is internally consistent (unique ids, valid engines,
 *     required per-engine fields, valid modes)
 *  5. every model repo referenced by the registry resolves on the Hugging Face
 *     Hub (network check; skipped with --offline)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const offline = process.argv.includes('--offline');

let passed = 0, failed = 0;
const check = (label, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ok   ${label}`); }
  else { failed++; console.log(`  FAIL ${label}${extra ? ' — ' + extra : ''}`); }
};

// ---- 1. inline script syntax -------------------------------------------------
console.log('\nscript syntax');
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
check('exactly one inline script block', scripts.length === 1, `found ${scripts.length}`);
let scriptSrc = scripts[0] || '';
try { new Function(scriptSrc); check('inline script parses', true); }
catch (e) { check('inline script parses', false, e.message); }

// ---- 2. tag balance ----------------------------------------------------------
console.log('\nHTML structure');
const voidTags = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
// Only inspect real markup: script/style bodies legitimately contain things
// like the literal `<image>` token used in vision prompts.
const markup = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
const stack = [];
let imbalance = null;
for (const m of markup.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/g)) {
  const [, close, tag, selfClose] = m;
  const t = tag.toLowerCase();
  if (voidTags.has(t) || selfClose === '/') continue;
  if (!close) stack.push(t);
  else {
    const top = stack.pop();
    if (top !== t) { imbalance = `</${t}> closed <${top}>`; break; }
  }
}
check('tags are balanced', !imbalance && stack.length === 0, imbalance || `unclosed: ${stack.join(', ')}`);

// ---- 3. referenced ids exist -------------------------------------------------
console.log('\nDOM wiring');
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
const referenced = new Set([...scriptSrc.matchAll(/\$\('#([a-zA-Z0-9_-]+)'\)/g)].map(m => m[1]));
const missing = [...referenced].filter(id => !ids.has(id));
check(`all ${referenced.size} $('#id') references exist in markup`, missing.length === 0, missing.join(', '));

// ---- 4. MODELS registry ------------------------------------------------------
console.log('\nMODELS registry');
const modStart = html.indexOf('const MODELS = [');
const modEnd = html.indexOf('\n    ];', modStart);
const modelsSrc = html.slice(modStart + 'const MODELS = '.length, modEnd + '\n    ]'.length);
let MODELS;
try { MODELS = new Function(`const MODELS = ${modelsSrc};\nreturn MODELS;`)(); check('registry evaluates', true); }
catch (e) { check('registry evaluates', false, e.message); MODELS = []; }

const ENGINES = ['builtin', 'needle', 'transformers', 'webllm', 'vision'];
check('registry is non-empty', MODELS.length > 0, `${MODELS.length} models`);
check('model ids are unique', new Set(MODELS.map(m => m.id)).size === MODELS.length);
check('every engine is known', MODELS.every(m => ENGINES.includes(m.engine)),
  [...new Set(MODELS.filter(m => !ENGINES.includes(m.engine)).map(m => m.engine))].join(', '));
check('every model has label/params/size', MODELS.every(m => m.label && m.params && m.size));
check('every model has at least one mode', MODELS.every(m => Array.isArray(m.modes) && m.modes.length));
check('modes are from the known set', MODELS.every(m => m.modes.every(x => ['chat', 'tool', 'vision'].includes(x))));
check('transformers/vision models have a repo', MODELS.filter(m => m.engine === 'transformers' || m.engine === 'vision').every(m => m.repo));
check('webllm models have a wlId', MODELS.filter(m => m.engine === 'webllm').every(m => m.wlId));
check('vision models declare dtype and order',
  MODELS.filter(m => m.engine === 'vision').every(m => m.dtype && ['text-image', 'image-text'].includes(m.order)));
const vision = MODELS.filter(m => m.engine === 'vision');
check('vision engine is represented', vision.length > 0, `${vision.length} vision models`);
console.log(`       vision models: ${vision.map(m => `${m.label} (${m.params}, ${m.size})`).join(', ')}`);

// ---- 4b. CAPABILITIES registry -------------------------------------------------
console.log('\nCAPABILITIES registry');
const capStart = html.indexOf('const CAPABILITIES = {');
const capEnd = html.indexOf('\n    };', capStart);
// Keep the leading `const CAPABILITIES =` so the slice is an assignment (a bare
// `{…}` would parse as a block, not an object literal).
const capSrc = html.slice(capStart, capEnd + '\n    }'.length) + ';';
const orderStart = html.indexOf('const CAPABILITY_ORDER =', capStart);
const orderSrc = html.slice(orderStart, html.indexOf(';', orderStart) + 1);
let CAPABILITIES, CAPABILITY_ORDER;
try {
  ({ CAPABILITIES, CAPABILITY_ORDER } = new Function(`${capSrc}\n${orderSrc}\nreturn { CAPABILITIES, CAPABILITY_ORDER };`)());
  check('capability registry evaluates', true);
} catch (e) { check('capability registry evaluates', false, e.message); CAPABILITIES = {}; CAPABILITY_ORDER = []; }
const capKeys = Object.keys(CAPABILITIES);
check('capability order matches the registry', CAPABILITY_ORDER.length === capKeys.length && CAPABILITY_ORDER.every(k => k in CAPABILITIES),
  `order=[${CAPABILITY_ORDER}] keys=[${capKeys}]`);
check('every capability has icon/name/blurb', capKeys.every(k => CAPABILITIES[k].icon && CAPABILITIES[k].name && CAPABILITIES[k].blurb));
check('every model mode maps to a capability', MODELS.every(m => m.modes.every(x => x in CAPABILITIES)),
  [...new Set(MODELS.flatMap(m => m.modes).filter(x => !(x in CAPABILITIES)))].join(', '));
// A capability may be *derived* from another model mode via `derivedFrom`
// (prompt chaining drives chat models rather than being a modality of its own).
// Either way it must resolve to at least one model and point at a real key.
const capMode = k => (CAPABILITIES[k] && CAPABILITIES[k].derivedFrom) || k;
check('every capability resolves to at least one model',
  CAPABILITY_ORDER.every(k => MODELS.some(m => m.modes.includes(capMode(k)))),
  CAPABILITY_ORDER.filter(k => !MODELS.some(m => m.modes.includes(capMode(k)))).join(', '));
check('derived capabilities reference a real capability',
  CAPABILITY_ORDER.every(k => !CAPABILITIES[k].derivedFrom || CAPABILITIES[k].derivedFrom in CAPABILITIES),
  CAPABILITY_ORDER.filter(k => CAPABILITIES[k].derivedFrom && !(CAPABILITIES[k].derivedFrom in CAPABILITIES)).join(', '));
const capPanels = CAPABILITY_ORDER.map(k => CAPABILITIES[k].panel).filter(Boolean);
check('capability panel selectors exist in markup', capPanels.every(sel => ids.has(sel.slice(1))), capPanels.join(', '));
check('primary capability is defined for every model',
  MODELS.every(m => CAPABILITY_ORDER.find(c => m.modes.includes(c))),
  MODELS.filter(m => !CAPABILITY_ORDER.find(c => m.modes.includes(c))).map(m => m.id).join(', '));

// ---- 4c. SHAPES registry -----------------------------------------------------
console.log('\nSHAPES registry');
const shapeStart = html.indexOf('const SHAPES = {');
const shapeEnd = html.indexOf('\n    };', shapeStart);
const shapeSrc = html.slice(shapeStart, shapeEnd + '\n    }'.length) + ';';
const shapeOrderStart = html.indexOf('const SHAPE_ORDER =', shapeStart);
const shapeOrderSrc = html.slice(shapeOrderStart, html.indexOf(';', shapeOrderStart) + 1);
let SHAPES, SHAPE_ORDER;
try {
  ({ SHAPES, SHAPE_ORDER } = new Function(`${shapeSrc}\n${shapeOrderSrc}\nreturn { SHAPES, SHAPE_ORDER };`)());
  check('shape registry evaluates', true);
} catch (e) { check('shape registry evaluates', false, e.message); SHAPES = {}; SHAPE_ORDER = []; }
const shapeKeys = Object.keys(SHAPES);
check('shape order matches the registry', SHAPE_ORDER.length === shapeKeys.length && SHAPE_ORDER.every(k => k in SHAPES),
  `order=[${SHAPE_ORDER}] keys=[${shapeKeys}]`);
check('every shape has icon/name/blurb', shapeKeys.every(k => SHAPES[k].icon && SHAPES[k].name && SHAPES[k].blurb));

// The device-fit checks parse each model's download size, so every size label
// must be machine-readable (e.g. "~1.5GB" / "14MB").
const sizeRe = /([\d.]+)\s*(GB|MB)/i;
const unparsedSizes = MODELS.filter(m => !sizeRe.test(m.size)).map(m => `${m.id}: ${m.size}`);
check('every model size is parseable', unparsedSizes.length === 0, unparsedSizes.join(', '));

// ---- 4d. Context sweep helper -----------------------------------------------
// The sweep is a run shape that pads one prompt to growing context sizes. Its
// helper block is dependency-free on purpose, so the padding logic can be
// evaluated and tested here without a browser.
console.log('\nContext sweep');
const sweepBlockStart = html.indexOf('const SWEEP_FILLER =');
const sweepBlockEnd = html.indexOf('/* SWEEP_BLOCK_END */');
check('sweep helper block is present', sweepBlockStart > -1 && sweepBlockEnd > sweepBlockStart);
let buildSweepPrompt, sizeLabel, SWEEP_PRESETS, sweepTargetFits, maxSweepTarget, partitionSweepSizes, SWEEP_CTX_OVERHEAD;
try {
  const sweepSrc = html.slice(sweepBlockStart, sweepBlockEnd);
  ({ buildSweepPrompt, sizeLabel, SWEEP_PRESETS, sweepTargetFits, maxSweepTarget, partitionSweepSizes, SWEEP_CTX_OVERHEAD } =
    new Function(`${sweepSrc}\nreturn { buildSweepPrompt, sizeLabel, SWEEP_PRESETS, sweepTargetFits, maxSweepTarget, partitionSweepSizes, SWEEP_CTX_OVERHEAD };`)());
  check('sweep helper block evaluates', true);
} catch (e) { check('sweep helper block evaluates', false, e.message); SWEEP_PRESETS = []; }
check('sweep shape is registered', 'sweep' in SHAPES);
check('sweep preset sizes ascend and are non-empty',
  Array.isArray(SWEEP_PRESETS) && SWEEP_PRESETS.length > 0 && SWEEP_PRESETS.every((v, i, a) => v > 0 && (i === 0 || v > a[i - 1])),
  String(SWEEP_PRESETS));
if (typeof buildSweepPrompt === 'function' && typeof sizeLabel === 'function') {
  const base = 'Summarise the passage above in one sentence.';
  const small = buildSweepPrompt(base, 2048);
  const large = buildSweepPrompt(base, 16384);
  check('buildSweepPrompt grows with the target size', large.length > small.length, `${small.length} vs ${large.length}`);
  check('buildSweepPrompt keeps the base prompt last', small.endsWith(base) && large.endsWith(base));
  check('buildSweepPrompt pads to ~4 chars/token',
    Math.abs(large.length - 16384 * 4) < 16384 * 4 * 0.08, `${large.length} vs ~${16384 * 4}`);
  check('buildSweepPrompt is a no-op when the base already exceeds the target',
    buildSweepPrompt(base, 1) === base);
  check('sizeLabel formats token counts',
    sizeLabel(2048) === '2K' && sizeLabel(32768) === '32K' && sizeLabel(512) === '512 tok');
}

// The context-window guard: a sweep target that cannot fit a model's window is
// skipped rather than run. Every chat-capable model must carry a `ctx` so the
// guard has data to work with.
const noCtx = MODELS.filter(m => (m.modes || ['chat', 'tool']).includes('chat') && !(Number(m.ctx) > 0)).map(m => m.id);
check('every chat-capable model declares a context window', noCtx.length === 0, noCtx.join(', '));
if (typeof sweepTargetFits === 'function' && typeof partitionSweepSizes === 'function' && typeof maxSweepTarget === 'function') {
  check('SWEEP_CTX_OVERHEAD is a small positive reserve', SWEEP_CTX_OVERHEAD > 0 && SWEEP_CTX_OVERHEAD < 1024, String(SWEEP_CTX_OVERHEAD));
  check('sweepTargetFits accepts a target that fits the window', sweepTargetFits(8192, 4096, 32));
  check('sweepTargetFits rejects a target past the window plus output', !sweepTargetFits(8192, 8192, 32));
  check('sweepTargetFits counts the output budget', sweepTargetFits(4300, 4096, 32) && !sweepTargetFits(4100, 4096, 256));
  check('sweepTargetFits never blocks an unknown window',
    sweepTargetFits(null, 65536, 32) && sweepTargetFits(0, 65536, 32) && sweepTargetFits(NaN, 65536, 32));
  check('maxSweepTarget leaves room for output and overhead',
    maxSweepTarget(8192, 32) === 8192 - 32 - SWEEP_CTX_OVERHEAD && maxSweepTarget(null, 32) === Infinity);
  const split = partitionSweepSizes(8192, [2048, 4096, 8192, 32768], 32);
  check('partitionSweepSizes separates fitting from oversized targets',
    JSON.stringify(split.fit) === JSON.stringify([2048, 4096]) && JSON.stringify(split.over) === JSON.stringify([8192, 32768]),
    JSON.stringify(split));
}

// ---- 4e. Document-extraction harness ----------------------------------------
// The OCR → draft → verify/edit → approve loop keeps its prompt, validation,
// patch and cycle logic in a dependency-free block, so the guardrails can be
// checked here without a browser, a GPU or a model download.
console.log('\nDocument extraction harness');
const exStart = html.indexOf('/* EXTRACT_BLOCK_START */');
const exEnd = html.indexOf('/* EXTRACT_BLOCK_END */');
check('extraction helper block is present', exStart > -1 && exEnd > exStart);
check('extraction shape is registered', 'extract' in SHAPES);
let EX = null;
try {
  const exSrc = html.slice(exStart + '/* EXTRACT_BLOCK_START */'.length, exEnd);
  EX = new Function(`${exSrc}\nreturn { EXTRACT_DEFAULT_SCHEMA, EXTRACT_MIN_AUDIT, EXTRACT_MAX_PATCHES, EXTRACT_DEFAULT_MATH,\n  EXTRACT_FIELD_ALIASES, EXTRACT_QUALITY_GATE, extractQualityGate, extractRequiredCoverage,\n  extractValidate, extractMathRule, extractApplyPatches, extractNextStep, extractCanonical, extractHash,\n  extractOcrCandidates, extractGroundDraft, extractEvidenceVerdict, extractOutputTemplate,\n  extractMoneyValue, extractIsoDate, extractLabelValue, extractLocaleHint, extractFieldReport };`)();
  check('extraction helper block evaluates', true);
} catch (e) { check('extraction helper block evaluates', false, e.message); }
if (EX) {
  const schema = EX.EXTRACT_DEFAULT_SCHEMA;
  check('default extraction schema declares required fields',
    !!schema && schema.type === 'object' && Array.isArray(schema.required) && schema.required.length > 0,
    JSON.stringify(schema && schema.required));
  check('default math spec parses to three fields', !!EX.extractMathRule(EX.EXTRACT_DEFAULT_MATH));
  check('anti-sycophancy audit minimum is at least 3', EX.EXTRACT_MIN_AUDIT >= 3, String(EX.EXTRACT_MIN_AUDIT));
  check('patch cap is bounded', EX.EXTRACT_MAX_PATCHES > 0 && EX.EXTRACT_MAX_PATCHES <= 100, String(EX.EXTRACT_MAX_PATCHES));
  check('the extraction loop starts in a runnable state', /let outcome = 'pending'/.test(html));
  const emptyErrors = EX.extractValidate({}, schema, EX.extractMathRule(EX.EXTRACT_DEFAULT_MATH));
  check('an empty draft fails deterministic validation', emptyErrors.length >= schema.required.length,
    `${emptyErrors.length} error(s)`);
  const patchRes = EX.extractApplyPatches({ total: 104 }, [{ field: 'total', old: '104.00', new: 104.8 }]);
  check('a targeted patch applies to the draft', patchRes.applied.length === 1 && patchRes.draft.total === 104.8,
    JSON.stringify(patchRes));
  const cycle = EX.extractNextStep({ verdict: 'PATCH', patchCount: 1, errors: [], audit: 3, hash: 'abc', seenHashes: ['abc'], pass: 1, maxPasses: 2 });
  check('the loop detects a repeated draft hash as a cycle', cycle.code === 'cycle', JSON.stringify(cycle));
  const approval = EX.extractNextStep({ verdict: 'APPROVED', patchCount: 0, errors: [], audit: EX.EXTRACT_MIN_AUDIT, hash: 'n', seenHashes: [], pass: 1, maxPasses: 2 });
  check('a clean approval is accepted', approval.action === 'approve', JSON.stringify(approval));
  const starved = EX.extractNextStep({ verdict: 'APPROVED', patchCount: 0, errors: [], audit: EX.EXTRACT_MIN_AUDIT - 1, hash: 'n', seenHashes: [], pass: 1, maxPasses: 2 });
  check('an approval with a thin audit is rejected', starved.action === 'continue' && starved.code === 'thin-audit', JSON.stringify(starved));
  const labelText = 'ACME TOOLS\nInvoice No. INV-7\nInvoice Date 2026-05-01\nSubtotal 100.00\nTax 8.00\nTotal 108.00';
  const cands = EX.extractOcrCandidates(labelText, schema);
  check('OCR label candidates find the printed total',
    cands.some(c => c.field === 'total' && c.value === 108), JSON.stringify(cands));
  check('a subtotal is never used as the total',
    cands.some(c => c.field === 'total' && /Total 108/.test(c.source)), JSON.stringify(cands));
  const anchored = EX.extractGroundDraft({ total: 100 }, cands, schema);
  check('grounding replaces a misread total with the OCR value',
    anchored.draft.total === 108 &&
    anchored.applied.some(a => a.field === 'total' && a.from === 100), JSON.stringify(anchored));
  const gateSchema = { type: 'object', required: ['a', 'b', 'c', 'd'], properties: {} };
  const gateCands = n => Array.from({ length: n }, (_, i) => ({ field: ['a', 'b', 'c', 'd'][i], value: 'x' }));
  check('source gate stops at half coverage',
    EX.extractQualityGate({ ocrConfidence: 90, schema: gateSchema, draft: {}, candidates: gateCands(2) }).action === 'stop');
  check('source gate lets low confidence through when every field is evidenced',
    EX.extractQualityGate({ ocrConfidence: 60, schema: gateSchema, draft: {}, candidates: gateCands(4) }).action === 'proceed');
  check('source gate asks for one OCR retry when confidence and coverage are both low',
    EX.extractQualityGate({ ocrConfidence: 68, draft: {}, candidates: gateCands(3),
      schema: { type: 'object', required: ['a','b','c','d','e'], properties: {} }, ocrPasses: 1 }).action === 'retry_ocr');
  check('user document set accepts multiple PDFs and images',
    /id="setInput"[^>]*multiple/.test(html) && /id="setInput"[^>]*\.pdf/.test(html));
  check('source-quality gate explainer is committed and linked',
    fs.existsSync(path.join(root, 'ocr-quality-gate.html')) && html.includes('ocr-quality-gate.html'));
  const bareText = 'BLUEBIRD BAKERY\n3 Orchard Lane, Salem OR 97301\n#4471\nMar 14, 2026\n' +
    'Sourdough loaf 6.50\nMorning buns 12.00\n18.50\n1.60\n$20.10';
  const bareCands = EX.extractOcrCandidates(bareText, schema);
  check('a label-free document grounds every required field',
    schema.required.every(f => bareCands.some(c => c.field === f && c.confidence === 'high')),
    JSON.stringify(bareCands));
  check('EU separators, signs and month names normalize',
    EX.extractMoneyValue('1.234,56 EUR') === 1234.56 &&
    EX.extractMoneyValue("CHF 1'234.56") === 1234.56 &&
    EX.extractMoneyValue('120.00-') === -120 &&
    EX.extractMoneyValue('($129.60)') === -129.6 &&
    EX.extractIsoDate('Mar 14, 2026') === '2026-03-14' &&
    EX.extractIsoDate('14.03.2026') === '2026-03-14', 'separators/dates');
  const aboveText = 'HARBORLINE FREIGHT\nInvoice No.\nINV-3310\nInvoice Date\n2026-04-02\n' +
    'Subtotal\n1,050.00\nSales Tax\n84.00\nTOTAL\n$1,134.00';
  const aboveCands = EX.extractOcrCandidates(aboveText, schema);
  check('label-above-value grounding is wired',
    aboveCands.some(c => c.field === 'total' && c.value === 1134) &&
    aboveCands.some(c => c.field === 'invoice_number' && c.value === 'INV-3310'),
    JSON.stringify(aboveCands));
  const decoyCands = EX.extractOcrCandidates('WESTGATE OFFICE SUPPLY\nPrevious balance 2,400.00\n' +
    'Amount paid 1,000.00\nSubtotal 1,248.00\nSales Tax 99.84\nTOTAL $1,347.84', schema);
  check('a decoy amount paid is never the total',
    decoyCands.some(c => c.field === 'total' && c.value === 1347.84) &&
    !decoyCands.some(c => c.field === 'total' && c.value === 1000), JSON.stringify(decoyCands));
  check('an ambiguous date takes the document locale',
    EX.extractIsoDate('03/04/2026', { locale: 'US' }) === '2026-03-04' &&
    EX.extractIsoDate('03/04/2026', { locale: 'EU' }) === '2026-04-03' &&
    EX.extractIsoDate('03/04/2026') === null);
  check('the field report names every golden leaf',
    EX.extractFieldReport({ vendor: 'ACME', total: 108 }, { vendor: 'ACME', total: 108 }).length === 2);
  const evidenceDraft = { vendor: 'ACME', invoice_number: 'INV-1', invoice_date: '2026-01-01',
    subtotal: 100, tax: 8, total: 108 };
  const evidenceCands = schema.required.map(f => ({ field: f, value: evidenceDraft[f], confidence: 'high', source: 'x' }));
  const evidence = EX.extractEvidenceVerdict({ draft: evidenceDraft, schema, checks: [], candidates: evidenceCands,
    grounding: [], ocrConfidence: 90 });
  check('a complete anchored extraction verifies without the model',
    evidence.ok && evidence.code === 'verified', JSON.stringify(evidence));
  const template = JSON.parse(EX.extractOutputTemplate(schema));
  check('the prompt template names every required field', schema.required.every(k => k in template), JSON.stringify(template));
  const manifestPath = path.join(root, 'fixtures/corpus/manifest.json');
  check('the extraction corpus manifest is committed', fs.existsSync(manifestPath));
  if (fs.existsSync(manifestPath)) {
    const man = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    check('the corpus has at least 40 documents', man.documents.length >= 40, String(man.documents.length));
    check('the corpus has at least 3 label-free documents',
      man.documents.filter(d => d.label_free).length >= 3, String(man.documents.filter(d => d.label_free).length));
    check('the corpus includes a degraded scan', man.documents.some(d => d.degraded));
    check('the corpus has dev and held-out splits',
      man.documents.filter(d => d.split === 'dev').length >= 5 &&
      man.documents.filter(d => d.split === 'heldout').length >= 3,
      `${man.documents.filter(d => d.split === 'dev').length} dev / ${man.documents.filter(d => d.split === 'heldout').length} heldout`);
    check('every corpus document declares a class',
      man.documents.every(d => typeof d.class === 'string' && d.class));
    check('at least one table document carries line-item goldens',
      man.documents.some(d => d.line_items_expected && d.line_items_expected.length));
    check('every corpus image is present',
      man.documents.every(d => fs.existsSync(path.join(root, 'fixtures/corpus', d.file))));
    check('every corpus document has an expected extraction',
      man.documents.every(d => d.expected && typeof d.expected === 'object'));
  }
  check('the corpus generator is committed', fs.existsSync(path.join(root, 'tools/gen-extraction-corpus.py')));

  // ---- 4f. Real-world corpus ------------------------------------------------
  // Public documents carry a schema per document class. Every golden leaf must
  // be declared, every required field must be scored, and every field must have
  // a printed-label alias so the deterministic layer can read it.
  console.log('\nReal-world document corpus');
  const realManifestPath = path.join(root, 'fixtures/real/manifest.json');
  check('the real-world manifest is committed', fs.existsSync(realManifestPath));
  if (fs.existsSync(realManifestPath)) {
    const real = JSON.parse(fs.readFileSync(realManifestPath, 'utf8'));
    check('the real-world corpus has at least 10 documents', real.documents.length >= 10, String(real.documents.length));
    check('every real document has its own schema and golden',
      real.documents.every(d => d.schema && d.schema.type === 'object' && d.expected && typeof d.expected === 'object'));
    check('every real document image is committed',
      real.documents.every(d => fs.existsSync(path.join(root, 'fixtures/real', d.file))));
    const classes = new Set(real.documents.map(d => d.class));
    for (const wanted of ['mortgage_disclosure', 'mortgage_servicing', 'title_commitment', 'military_discharge',
      'payroll', 'bank_statement', 'benefit_letter', 'court_judgment']) {
      check(`the real corpus covers ${wanted}`, classes.has(wanted));
    }
    const leaves = []
    let malformed = 0;
    for (const doc of real.documents) {
      const props = Object.keys(doc.schema.properties || {});
      const required = doc.schema.required || [];
      if (!required.length || required.some(f => !props.includes(f))) malformed++;
      if (Object.keys(doc.expected).some(f => !props.includes(f))) malformed++;
      if (required.some(f => !(f in doc.expected))) malformed++;
      leaves.push(...Object.keys(doc.expected));
    }
    check('every real document schema and golden agree', malformed === 0, `${malformed} problem(s)`);
    check('the real corpus scores at least 50 fields', leaves.length >= 50, String(leaves.length));
    const aliasFields = new Set(Object.keys(EX.EXTRACT_FIELD_ALIASES));
    const missingAlias = [...new Set(leaves)].filter(f => !aliasFields.has(f));
    check('every real-world field has a printed-label alias', missingAlias.length === 0, missingAlias.join(', '));
    check('the real corpus keeps redacted values out of the goldens',
      !JSON.stringify(real.documents).includes('123-45-6789'));
  }
  check('the real-document fetch/render tool is committed', fs.existsSync(path.join(root, 'tools/fetch-real-docs.py')));
  check('the offline corpus replay is committed', fs.existsSync(path.join(root, 'tools/extraction-replay.mjs')));
  check('the corpus runner is wired into the bench',
    /Run extraction corpus/.test(html) && /window\.__lastCorpus/.test(html) &&
    /window\.__extractionLab/.test(html) && /runCorpusOcrOnly/.test(html));
  check('the corpus result download is wired', /corpusDownload/.test(html));
}

// ---- 5. Hub reachability -----------------------------------------------------
console.log('\nHugging Face repo reachability');
if (offline) {
  console.log('  skip (--offline)');
} else {
  const repos = [...new Set(MODELS.filter(m => m.repo).map(m => m.repo))];
  for (const repo of repos) {
    const res = await fetch(`https://huggingface.co/api/models/${repo}`, { method: 'GET' });
    check(`repo resolves: ${repo}`, res.ok, `HTTP ${res.status}`);
  }
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
