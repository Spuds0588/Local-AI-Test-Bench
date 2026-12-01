#!/usr/bin/env node
/**
 * Offline replay for the document-extraction grounding layer.
 *
 * Captures Tesseract OCR once per corpus document, then evaluates the real
 * `EXTRACT_BLOCK` helpers from index.html against those captures. No browser,
 * no VLM and no model download, so deterministic tuning takes seconds.
 *
 *   node tools/extraction-replay.mjs                 # current helpers
 *   node tools/extraction-replay.mjs --baseline      # HEAD helpers + current
 *   node tools/extraction-replay.mjs --refresh       # recapture OCR first
 *   node tools/extraction-replay.mjs --split dev     # one split only
 *   node tools/extraction-replay.mjs --out replay.json
 *
 * Captures live in fixtures/corpus/captures.json. They are committed so the
 * replay is reproducible without a browser; `--refresh` regenerates them with
 * the installed tesseract.js version.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const has = name => args.includes(`--${name}`);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

// `--corpus real` switches to the public-document set. Both corpora share the
// manifest shape; only the directory and the per-document schemas differ.
const corpusName = opt('corpus', 'synthetic');
const corpus = path.join(root, 'fixtures', corpusName === 'real' ? 'real' : 'corpus');
const capturesPath = path.join(corpus, 'captures.json');

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(corpus, 'manifest.json'), 'utf8'));

function blockFrom(source) {
  const start = source.indexOf('/* EXTRACT_BLOCK_START */');
  const end = source.indexOf('/* EXTRACT_BLOCK_END */');
  if (start === -1 || end === -1 || end < start) throw new Error('EXTRACT_BLOCK markers not found');
  return source.slice(start + '/* EXTRACT_BLOCK_START */'.length, end);
}

const WANTED = [
  'EXTRACT_DEFAULT_SCHEMA', 'extractOcrCandidates', 'extractGroundDraft', 'extractCandidateText',
  'extractEvidenceVerdict', 'extractValidate', 'extractMathRule', 'extractScore',
  'extractQualityGate', 'extractRequiredCoverage',
  'extractFieldReport', 'extractGrounding', 'extractLocaleHint', 'extractMoneyValue',
  'extractIsoDate', 'extractLabelValue', 'extractLabelLike', 'extractCoerce',
];

function evaluateBlock(source, label) {
  const src = blockFrom(source);
  const names = WANTED.filter(n => new RegExp(`(?:function|const)\\s+${n}\\b`).test(src));
  try {
    return new Function(`${src}\nreturn { ${names.join(', ')} };`)();
  } catch (e) {
    throw new Error(`${label} EXTRACT_BLOCK failed to evaluate: ${e.message}`);
  }
}

const current = evaluateBlock(html, 'current');
let previous = null;
if (has('baseline')) {
  const head = execFileSync('git', ['show', 'HEAD:index.html'], { cwd: root, encoding: 'utf8' });
  previous = evaluateBlock(head, 'HEAD');
}

function loadCaptures() {
  if (!fs.existsSync(capturesPath) || has('refresh')) return null;
  try { return JSON.parse(fs.readFileSync(capturesPath, 'utf8')); } catch (e) { return null; }
}

async function capture() {
  const { createWorker } = await import('tesseract.js');
  // `--only id1,id2` captures a subset and merges it into the existing file, so
  // adding a document does not re-OCR the whole corpus.
  const only = opt('only');
  const wanted = only ? new Set(only.split(',').map(s => s.trim()).filter(Boolean)) : null;
  const docs = wanted ? manifest.documents.filter(d => wanted.has(d.id)) : manifest.documents;
  if (wanted && !docs.length) throw new Error(`--only matched no documents: ${only}`);
  // Keep the language download out of the repository; only captures.json is
  // committed. tesseract.js otherwise writes eng.traineddata into the cwd.
  const worker = await createWorker('eng', 1, {
    cachePath: path.join(os.tmpdir(), 'extraction-replay-tess'),
  });
  const documents = {};
  try {
    for (const doc of docs) {
      const { data } = await worker.recognize(path.join(corpus, doc.file));
      documents[doc.id] = {
        text: String(data.text || '').trim(),
        confidence: typeof data.confidence === 'number' ? data.confidence : null,
        words: String(data.text || '').trim().split(/\s+/).filter(Boolean).length,
      };
      process.stderr.write(`  captured ${doc.id} · ${documents[doc.id].confidence?.toFixed(0) ?? '—'}%\n`);
    }
  } finally {
    await worker.terminate();
  }
  let existing = {};
  if (wanted && fs.existsSync(capturesPath)) {
    try { existing = JSON.parse(fs.readFileSync(capturesPath, 'utf8')).documents || {}; } catch (e) { existing = {}; }
  }
  const payload = {
    engine: 'tesseract.js@5.1.1', capturedAt: new Date().toISOString(),
    documents: { ...existing, ...documents },
  };
  fs.writeFileSync(capturesPath, JSON.stringify(payload, null, 2) + '\n');
  return payload;
}

function evaluate(X, doc, capture) {
  const text = capture.text || '';
  // Real-world documents carry their own schema; synthetic ones share the
  // corpus schema. `doc.math === null` disables the arithmetic gate.
  const schema = doc.schema || manifest.schema;
  const mathSpec = doc.math !== undefined ? doc.math : manifest.math;
  const math = mathSpec ? X.extractMathRule(mathSpec) : null;
  const candidates = X.extractOcrCandidates(text, schema);
  const seeded = X.extractGroundDraft({}, candidates, schema);
  const draft = seeded.draft;
  const checks = X.extractValidate(draft, schema, math);
  const locale = X.extractLocaleHint ? X.extractLocaleHint(text) : null;
  const grounding = X.extractGrounding
    ? X.extractGrounding(draft, text, schema, { locale, candidates })
    : [];
  const evidence = X.extractEvidenceVerdict({
    draft, schema, checks, candidates, grounding,
    ocrConfidence: capture.confidence,
  });
  const coverage = X.extractRequiredCoverage ? X.extractRequiredCoverage(draft, candidates, schema) : null;
  const gate = X.extractQualityGate ? X.extractQualityGate({ ocrConfidence: capture.confidence, draft, candidates, schema, ocrPasses: 1 }) : null;
  const score = X.extractScore(draft, doc.expected);
  const lineScore = doc.line_items_expected
    ? X.extractScore({ line_items: draft.line_items }, { line_items: doc.line_items_expected })
    : null;
  const fields = X.extractFieldReport
    ? X.extractFieldReport(draft, doc.expected)
    : (score ? score.detail : []);
  return {
    id: doc.id,
    split: doc.split || 'regression',
    class: doc.class || 'labelled',
    ocrConfidence: capture.confidence,
    gate, coverage,
    candidates: candidates.length,
    anchored: seeded.applied.length,
    score: score ? score.score : null,
    lineScore: lineScore ? lineScore.score : null,
    tier: score ? score.tier : null,
    verdict: evidence.ok ? 'verified' : 'review',
    reason: evidence.reason,
    missing: Array.isArray(fields) ? fields.filter(f => !f.ok).map(f => f.path) : [],
    draft,
    fields,
    candidatesList: candidates,
  };
}

function pct(v) { return v == null ? '  —  ' : `${(v * 100).toFixed(1)}%`.padStart(6); }

function table(rows) {
  console.log('  #  document                    split     OCR   gate                 coverage  score   items   verdict   missed');
  rows.forEach((r, i) => {
    const g = r.gate ? `${r.gate.action === 'stop' ? 'STOP' : r.gate.code}` : '—';
    const cov = r.coverage ? `${Math.round(r.coverage.ratio * 100)}%` : '—';
    console.log(`  ${String(i + 1).padStart(2)}  ${r.id.padEnd(26)}  ${r.split.padEnd(8)}  ` +
      `${r.ocrConfidence == null ? '—' : Math.round(r.ocrConfidence) + '%'}  ${g.padEnd(20)}  ${cov.padStart(8)}  ` +
      `${pct(r.score)}  ${pct(r.lineScore)}  ${r.verdict.padEnd(8)}  ` +
      `${r.missing.length ? r.missing.join(',') : '—'}`);
  });
}

function summary(rows, label) {
  const scored = rows.filter(r => r.score != null);
  const mean = scored.length ? scored.reduce((a, r) => a + r.score, 0) / scored.length : null;
  const pass = rows.filter(r => r.score != null && r.score >= 0.9).length;
  const verified = rows.filter(r => r.verdict === 'verified').length;
  const bySplit = {};
  for (const r of rows) {
    (bySplit[r.split] ||= []).push(r);
  }
  console.log(`\n${label}: ${rows.length} document(s) · ${manifest.name} · mean ${mean == null ? '—' : (mean * 100).toFixed(1) + '%'} · ` +
    `≥90% ${pass}/${scored.length} · verified ${verified}/${rows.length}`);
  for (const [split, list] of Object.entries(bySplit)) {
    const s = list.filter(r => r.score != null);
    const m = s.length ? s.reduce((a, r) => a + r.score, 0) / s.length : null;
    console.log(`  ${split.padEnd(10)} ${list.length} doc(s) · mean ${m == null ? '—' : (m * 100).toFixed(1) + '%'}`);
  }
  const resolvable = rows.filter(r => !r.gate || r.gate.action !== 'stop');
  const resolvableScored = resolvable.filter(r => r.score != null);
  const resolvableMean = resolvableScored.length
    ? resolvableScored.reduce((a, r) => a + r.score, 0) / resolvableScored.length : null;
  if (resolvable.length !== rows.length) {
    console.log(`  source gate  ${rows.length - resolvable.length} stopped · ${resolvable.length} resolvable · ` +
      `mean ${resolvableMean == null ? '—' : (resolvableMean * 100).toFixed(1) + '%'}`);
  }
  const withItems = rows.filter(r => r.lineScore != null);
  if (withItems.length) {
    const m = withItems.reduce((a, r) => a + r.lineScore, 0) / withItems.length;
    console.log(`  line items ${withItems.length} doc(s) · mean ${(m * 100).toFixed(1)}% · ` +
      `exact ${withItems.filter(r => r.lineScore >= 0.999).length}/${withItems.length}`);
  }
  return mean;
}

let store = loadCaptures();
if (!store) {
  console.error('No captures found — running Tesseract once…');
  store = await capture();
}

let docs = manifest.documents;
const split = opt('split');
if (split) docs = docs.filter(d => (d.split || 'regression') === split);
const only = opt('only');
if (only) {
  const ids = new Set(only.split(',').map(s => s.trim()).filter(Boolean));
  docs = docs.filter(d => ids.has(d.id));
}

const rows = docs.map(doc => evaluate(current, doc, store.documents[doc.id] || { text: '', confidence: null }));
table(rows);
const currentMean = summary(rows, 'current');

if (previous) {
  const oldRows = docs.map(doc => evaluate(previous, doc, store.documents[doc.id] || { text: '', confidence: null }));
  const oldMean = summary(oldRows, 'HEAD');
  console.log(`\ndelta: ${oldMean == null || currentMean == null ? '—' : ((currentMean - oldMean) * 100).toFixed(1)} points`);
}

if (has('json')) {
  const out = opt('out');
  const payload = {
    at: new Date().toISOString(),
    corpus: manifest.name,
    schemaVersion: manifest.version,
    captures: { engine: store.engine, capturedAt: store.capturedAt },
    summary: (() => {
      const gateStopped = rows.filter(r => r.gate && r.gate.action === 'stop');
      const resolvableRows = rows.filter(r => !r.gate || r.gate.action !== 'stop');
      const resolvableScored = resolvableRows.filter(r => r.score != null);
      const resolvableMean = resolvableScored.length
        ? resolvableScored.reduce((a, r) => a + r.score, 0) / resolvableScored.length : null;
      return {
        documents: rows.length,
        scored: rows.filter(r => r.score != null).length,
        mean: currentMean,
        pass90: rows.filter(r => r.score != null && r.score >= 0.9).length,
        verified: rows.filter(r => r.verdict === 'verified').length,
        gated: gateStopped.map(r => ({ id: r.id, code: r.gate.code, coverage: r.coverage })),
        resolvable: resolvableRows.length,
        resolvableMean,
        lineItems: rows.filter(r => r.lineScore != null).map(r => ({ id: r.id, score: r.lineScore })),
      };
    })(),
    rows,
  };
  if (out) {
    fs.writeFileSync(path.resolve(root, out), JSON.stringify(payload, null, 2) + '\n');
    console.log(`wrote ${out}`);
  } else {
    console.log(JSON.stringify(payload, null, 2));
  }
}
