/**
 * Tests for the document-extraction harness.
 *
 * Like test-scoring.mjs, this harness extracts the real helper block out of
 * `index.html` between its markers and evaluates it, so the tests always run
 * against the shipped code rather than a copy. The block is deliberately
 * dependency-free (no DOM, no models), which is what makes this possible.
 *
 * Covered here are the guardrails that matter most:
 *   - schema/type/pattern validation and the subtotal + tax = total check
 *   - value coercion ("$1,234.50" → 1234.5) before validation
 *   - targeted patch application, stale-patch rejection and the patch cap
 *   - the approval gate (audit evidence + zero deterministic errors)
 *   - cycle detection by draft hash and the hard pass cap
 *   - golden-field scoring and the immutable-OCR prompt anchors
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const start = html.indexOf('/* EXTRACT_BLOCK_START */');
const end = html.indexOf('/* EXTRACT_BLOCK_END */');
if (start === -1 || end === -1 || end < start) {
  throw new Error('Could not find the EXTRACT_BLOCK markers in index.html');
}
const block = html.slice(start + '/* EXTRACT_BLOCK_START */'.length, end);

const names = [
  'EXTRACT_MIN_AUDIT', 'EXTRACT_MAX_PATCHES', 'EXTRACT_MATH_TOLERANCE', 'EXTRACT_DEFAULT_MATH',
  'EXTRACT_AUDIT_ITEMS', 'EXTRACT_DEFAULT_SCHEMA',
  'extractParseJsonObject', 'extractPathParts', 'extractGet', 'extractSet', 'extractNumber',
  'extractCoerce', 'extractValidate', 'extractMathRule', 'extractGrounding', 'extractApplyPatches',
  'extractOcrCandidates', 'extractGroundDraft', 'extractCandidateText',
  'extractMoneyValue', 'extractMoneyTokens', 'extractLastMoney', 'extractIsoDate',
  'extractAmountTriple', 'extractIdFromLine', 'extractIdValue', 'extractPercent',
  'extractCurrency', 'extractHeaderLine', 'extractPersonLine', 'EXTRACT_FIELD_ALIASES',
  'extractTableItems',
  'extractLabelValue', 'extractLabelLike', 'extractLocaleHint',
  'extractEvidenceVerdict', 'extractOutputTemplate', 'extractCoerce',
  'EXTRACT_QUALITY_GATE', 'extractRequiredCoverage', 'extractQualityGate',
  'extractCanonical', 'extractHash', 'extractNextStep', 'extractParseVerdict', 'extractScore',
  'extractLeafEntries', 'extractLeafMatches', 'extractFieldReport',
  'extractInitialPrompt', 'extractRepairPrompt', 'extractVerifyPrompt', 'extractLooksDegenerate',
];
let X;
try {
  X = new Function(`${block}\nreturn { ${names.join(', ')} };`)();
} catch (e) {
  throw new Error(`Could not evaluate the EXTRACT_BLOCK: ${e.message}`);
}

let passed = 0;
let failed = 0;
function check(label, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok   ${label}`); }
  else { failed++; console.log(`  FAIL ${label}${extra ? ' — ' + extra : ''}`); }
}
function eq(label, got, want) { check(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }

const schema = X.EXTRACT_DEFAULT_SCHEMA;
const math = X.extractMathRule('subtotal, tax, total');
const validDraft = {
  vendor: 'Acme Supply',
  invoice_number: 'INV-104',
  invoice_date: '2024-01-05',
  currency: 'USD',
  subtotal: 104.00,
  tax: 8.32,
  total: 112.32,
  line_items: [{ description: 'Widget', quantity: 2, amount: 52.00 }],
};
const errors = d => X.extractValidate(d, schema, math);

console.log('\nextractQualityGate (source sufficiency)');
const gateSchema = { type: 'object', required: ['a', 'b', 'c', 'd'], properties: {
  a: { type: 'string' }, b: { type: 'string' }, c: { type: 'string' }, d: { type: 'string' } } };
const gateCands = n => Array.from({ length: n }, (_, i) => ({ field: ['a', 'b', 'c', 'd'][i], value: 'x' }));
eq('55% OCR with no evidence stops as unreadable', X.extractQualityGate({ ocrConfidence: 55, schema: gateSchema, draft: {}, candidates: [] }).code, 'source_unreadable');
eq('68% with 3/5 fields asks for one preprocessing retry', X.extractQualityGate({ ocrConfidence: 68, draft: {}, candidates: gateCands(3), schema: { type: 'object', required: ['a','b','c','d','e'], properties: {} }, ocrPasses: 1 }).action, 'retry_ocr');
eq('68% still at 3/5 after the retry stops', X.extractQualityGate({ ocrConfidence: 68, draft: {}, candidates: gateCands(3), schema: { type: 'object', required: ['a','b','c','d','e'], properties: {} }, ocrPasses: 2 }).action, 'stop');
eq('74% with every field evidenced proceeds', X.extractQualityGate({ ocrConfidence: 74, schema: gateSchema, draft: {}, candidates: gateCands(4) }).code, 'ok');
eq('60% with every field evidenced still proceeds', X.extractQualityGate({ ocrConfidence: 60, schema: gateSchema, draft: {}, candidates: gateCands(4) }).code, 'low_confidence_complete');
eq('half coverage stops', X.extractQualityGate({ ocrConfidence: 90, schema: gateSchema, draft: {}, candidates: gateCands(2) }).code, 'insufficient_evidence');
const partial = X.extractQualityGate({ ocrConfidence: 90, draft: {}, candidates: gateCands(3), schema: { type: 'object', required: ['a','b','c','d','e'], properties: {} } });
eq('partial coverage caps verify passes', [partial.code, partial.maxPasses], ['partial_evidence', 1]);
eq('coverage counts a draft value as evidence', X.extractRequiredCoverage({ a: 'x', b: null }, [], gateSchema).covered, 1);
eq('a schema with no required fields cannot be gated on coverage', X.extractRequiredCoverage({}, [], { type: 'object' }).ratio, 1);

console.log('\nextractParseJsonObject');
eq('plain object', X.extractParseJsonObject('{"a":1}').a, 1);

console.log('\nextractCoerce (containers keep their shape)');
const arrayField = schema.properties.line_items;
check('a schema fragment is dropped instead of becoming a line-item list',
  X.extractCoerce({ type: ['array'], items: { properties: {} } }, arrayField) === undefined);
const coercedItems = X.extractCoerce([{ description: 'Widget', amount: '$2.00' }], arrayField);
check('a valid line-item array is still coerced',
  Array.isArray(coercedItems) && coercedItems[0].amount === 2, JSON.stringify(coercedItems));
const dropped = X.extractCoerce({ vendor: 'Acme', line_items: { type: ['array'] } }, schema);
eq('a bad optional container does not survive at the root', dropped.line_items, undefined);
eq('valid root fields are kept', dropped.vendor, 'Acme');

console.log('\nextractLooksDegenerate');
const nested = '{"items":[{"items":[{"items":[{"items":[{"items":[{"items":[{"items":[{"items":[{'.repeat(3);
check('a key opening nested JSON 8+ times is degenerate', X.extractLooksDegenerate(nested));
check('a normal extraction is not degenerate', !X.extractLooksDegenerate(JSON.stringify(validDraft)));
const manyItems = JSON.stringify({ line_items: Array.from({ length: 12 }, () => ({ description: 'Widget', quantity: 1, amount: 2 })) });
check('a long legitimate line-item list is not degenerate', !X.extractLooksDegenerate(manyItems));
check('a short repeated blob is not degenerate', !X.extractLooksDegenerate('{"a":1}'.repeat(10)));
eq('prose-wrapped object', X.extractParseJsonObject('Here you go: {"a":1} — done').a, 1);
eq('fenced object', X.extractParseJsonObject('```json\n{"a":1}\n```').a, 1);
eq('nested object parses fully', X.extractParseJsonObject('{"a":{"b":1},"c":2}').a.b, 1);
eq('braces inside strings are ignored', X.extractParseJsonObject('{"a":"}{"}').a, '}{');
eq('malformed JSON -> null', X.extractParseJsonObject('{"a": }'), null);
eq('an array-wrapped object still yields the object', X.extractParseJsonObject('[{"a":1}]').a, 1);
eq('no JSON -> null', X.extractParseJsonObject('I cannot read that.'), null);

console.log('\nextractNumber / extractCoerce');
eq('currency + thousands -> number', X.extractNumber('$1,234.50'), 1234.5);
eq('trailing unit -> number', X.extractNumber('8.32 USD'), 8.32);
eq('plain number stays a number', X.extractNumber(104), 104);
eq('non-numeric -> null', X.extractNumber('not a number'), null);
const coerced = X.extractCoerce({
  vendor: ' Acme Supply ', invoice_number: ' INV-104 ',
  subtotal: '$1,234.50', tax: '8.32', total: '1,242.82', invoice_date: ' 2024-01-05 ',
  line_items: [{ description: '  Widget ', quantity: '2', amount: '52.00' }],
}, schema);
eq('numeric strings coerce to numbers', [coerced.subtotal, coerced.tax, coerced.total], [1234.5, 8.32, 1242.82]);
eq('strings are trimmed', [coerced.invoice_date, coerced.line_items[0].description], ['2024-01-05', 'Widget']);
eq('nested quantities coerce', coerced.line_items[0].quantity, 2);

console.log('\nextractValidate (the deterministic gate)');
eq('valid draft -> no errors', errors(validDraft), []);
const missing = errors({});
check('missing required fields are reported', missing.length === schema.required.length, JSON.stringify(missing));
check('missing-field message names the field',
  missing.some(e => e.path === 'vendor' && e.message === 'missing required field'), JSON.stringify(missing));
check('wrong date format fails the pattern',
  errors({ ...validDraft, invoice_date: '01/05/2024' }).some(e => e.path === 'invoice_date' && /does not match/.test(e.message)));
check('negative amount fails the minimum',
  errors({ ...validDraft, subtotal: -1 }).some(e => e.path === 'subtotal' && /below minimum/.test(e.message)));
check('a string in a number field is a type error',
  errors({ ...validDraft, total: '112.32' }).some(e => e.path === 'total' && /expected a number/.test(e.message)));
check('nested array item validates',
  errors({ ...validDraft, line_items: [{ quantity: 1, amount: 10 }] })
    .some(e => e.path === 'line_items[0].description' && /missing required field/.test(e.message)),
  JSON.stringify(errors({ ...validDraft, line_items: [{ quantity: 1, amount: 10 }] })));
eq('coerced draft validates cleanly', X.extractValidate(coerced, schema, math), []);

console.log('\nmath check (subtotal + tax = total)');
check('104.00 + 8.32 = 112.32 passes', errors(validDraft).length === 0);
const wrongTotal = errors({ ...validDraft, total: 112.82 });
check('112.82 total fails', wrongTotal.some(e => e.path === 'total' && /off by 0\.5/.test(e.message)), JSON.stringify(wrongTotal));
check('rounding inside tolerance passes', errors({ ...validDraft, tax: 8.32, total: 112.33 }).length === 0);
check('a blank math spec disables the check',
  X.extractValidate({ ...validDraft, total: 999 }, schema, null).length === 0);
eq('math spec needs exactly three fields', X.extractMathRule('subtotal, total'), null);
eq('math spec parses fields', X.extractMathRule('subtotal, tax, total'), { sum: ['subtotal', 'tax'], total: 'total', tolerance: X.EXTRACT_MATH_TOLERANCE });

console.log('\nextractApplyPatches (targeted edits only)');
const before = { total: 104.0, invoice_number: 'INV-104', line_items: [{ description: 'Widget', amount: 52 }] };
let r = X.extractApplyPatches(before, [{ field: 'total', old: '104.00', new: 104.8, reason: 'digit 8 misread as 0' }]);
eq('a matching patch applies', X.extractGet(r.draft, 'total'), 104.8);
eq('the reason is preserved', r.applied[0].reason, 'digit 8 misread as 0');
eq('a string patch value is coerced by the schema step',
  X.extractCoerce(X.extractApplyPatches(before, [{ field: 'total', old: 104, new: '104.80' }]).draft, schema).total, 104.8);
eq('the original draft is untouched', before.total, 104);
eq('nested array paths apply', X.extractGet(X.extractApplyPatches(before, [{ field: 'line_items[0].amount', old: 52, new: 52.5 }]).draft, 'line_items[0].amount'), 52.5);
eq('new fields can be added', X.extractGet(X.extractApplyPatches(before, [{ field: 'buyer.name', new: 'Globex' }]).draft, 'buyer.name'), 'Globex');
r = X.extractApplyPatches(before, [{ field: 'total', old: '999.00', new: '1.00' }]);
eq('a stale old value is rejected', r.applied.length, 0);
check('the rejection explains the current value', /current: 104/.test(r.rejected[0].reason), r.rejected[0].reason);
eq('the draft is unchanged after a rejection', r.draft.total, 104);
check('a patch without a new value is rejected',
  X.extractApplyPatches(before, [{ field: 'total', old: 104 }]).rejected[0].reason === 'missing new value');
const many = Array.from({ length: X.EXTRACT_MAX_PATCHES + 1 }, (_, i) => ({ field: `f${i}`, new: i }));
const capped = X.extractApplyPatches({}, many);
eq('the patch cap is enforced', [capped.applied.length, capped.rejected.length], [X.EXTRACT_MAX_PATCHES, 1]);

console.log('\ncycle detection hashing');
eq('canonical form ignores key order',
  X.extractCanonical({ b: 2, a: 1 }), X.extractCanonical({ a: 1, b: 2 }));
eq('canonical form keeps array order',
  X.extractCanonical([1, 2]) === X.extractCanonical([2, 1]), false);
eq('the same draft hashes the same', X.extractHash(X.extractCanonical({ a: 1 })), X.extractHash(X.extractCanonical({ a: 1 })));
eq('a changed draft hashes differently',
  X.extractHash(X.extractCanonical({ a: 1 })) === X.extractHash(X.extractCanonical({ a: 2 })), false);

console.log('\nextractNextStep (approval gate, cap, cycle)');
const base = { verdict: 'PATCH', patchCount: 1, errors: [], audit: 3, hash: 'aaa', seenHashes: ['bbb'], pass: 1, maxPasses: 2 };
eq('a patch at pass 1 continues', X.extractNextStep(base).action, 'continue');
eq('a patch at the pass cap routes to review', X.extractNextStep({ ...base, pass: 2 }).action, 'review');
eq('the cap reason names the cap', X.extractNextStep({ ...base, pass: 2 }).code, 'cap');
eq('a repeated hash is a cycle even at the cap',
  X.extractNextStep({ ...base, pass: 2, hash: 'bbb' }).code, 'cycle');
const approved = { verdict: 'APPROVED', patchCount: 0, errors: [], audit: 3, hash: 'ccc', seenHashes: [], pass: 1, maxPasses: 2 };
eq('approval with a full audit and no errors succeeds', X.extractNextStep(approved).action, 'approve');
eq('approval with a thin audit is rejected', X.extractNextStep({ ...approved, audit: 2 }).code, 'thin-audit');
eq('approval with a failing check is rejected',
  X.extractNextStep({ ...approved, errors: [{ path: 'total', message: 'off by 0.5' }] }).code, 'failed-checks');
eq('approval with patches is not an approval',
  X.extractNextStep({ ...approved, patchCount: 1 }).action, 'continue');
// A zero-patch approval necessarily has the same hash as the previous pass.
// The cycle guard exists for patch loops, and must not block a clean approval.
eq('a zero-patch approval is not mistaken for a cycle',
  X.extractNextStep({ ...approved, hash: 'ddd', seenHashes: ['ddd'] }).action, 'approve');

console.log('\nextractParseVerdict');
let v = X.extractParseVerdict('{"checklist":[{"item":"totals"},{"item":"dates"},{"item":"ids"}],"patches":[],"verdict":"APPROVED"}');
eq('a full verifier reply parses', [v.ok, v.verdict, v.checklist.length], [true, 'APPROVED', 3]);
eq('lowercase verdicts normalise', X.extractParseVerdict('{"verdict":"approve","checklist":[]}').verdict, 'APPROVED');
eq('no verdict but patches defaults to PATCH',
  X.extractParseVerdict('{"patches":[{"field":"total","new":1}]}').verdict, 'PATCH');
eq('a reply with no JSON fails cleanly', X.extractParseVerdict('Looks fine to me.').ok, false);
eq('a reply with no verdict and no patches fails cleanly',
  X.extractParseVerdict('{"checklist":[]}').ok, false);

console.log('\nextractGrounding (advisory OCR anchor)');
const grounded = X.extractGrounding(validDraft, 'Invoice INV-104 from Acme Supply, 2024-01-05, USD 104.00 8.32 112.32, Widget x2 52.00', schema);
eq('values present in the OCR are not flagged', grounded, []);
const hallucinated = X.extractGrounding({ ...validDraft, total: 999.99 }, 'Acme Supply 104.00 8.32 112.32', schema);
check('a value absent from the OCR is flagged', hallucinated.some(g => g.path === 'total'), JSON.stringify(hallucinated));
check('grounding output is capped', X.extractGrounding({ a: 'zzzz', b: 'yyyy', c: 'xxxx' }, '', { properties: { a: {}, b: {}, c: {} } }).length <= 8);

console.log('\nextractOcrCandidates / extractGroundDraft');
const labelOcr = [
  'ACME TOOLS LLC',
  '12 Mill Road',
  'Invoice No.   INV-991',
  'Invoice Date 2026-05-01',
  'Subtotal 100.00',
  'Tax 8.00',
  'Total 108.00',
  'Thank you',
].join('\n');
console.log('\nextractParseJsonObject (reply salvage)');
eq('a plain JSON object parses', X.extractParseJsonObject('{"total": 10}'), { total: 10 });
eq('an empty prefix does not beat the real extraction',
  X.extractParseJsonObject('{}\n{"vendor":"Acme","total":10}'), { vendor: 'Acme', total: 10 });
eq('a fenced reply still parses', X.extractParseJsonObject('```json\n{"total": 10}\n```'), { total: 10 });
eq('prose around the object is tolerated', X.extractParseJsonObject('Here you go: {"total": 10} done'), { total: 10 });

const cands = X.extractOcrCandidates(labelOcr, schema);
const cand = f => cands.find(c => c.field === f) || {};
eq('vendor falls back to the first non-address line', cand('vendor').value, 'ACME TOOLS LLC');
eq('invoice number comes from its label', cand('invoice_number').value, 'INV-991');
eq('date normalizes to ISO', cand('invoice_date').value, '2026-05-01');
eq('subtotal comes from its label', cand('subtotal').value, 100);
eq('tax takes the last number on the line', cand('tax').value, 8);
eq('total comes from its label', cand('total').value, 108);
check('subtotal is never mistaken for the total', /^Total 108/.test(cand('total').source || ''), cand('total').source);
check('candidates keep high confidence and line evidence',
  cand('total').confidence === 'high' && !!cand('total').source);
check('a document with no labels yields no candidates',
  X.extractOcrCandidates('just some words', { type: 'object', properties: { total: { type: 'number' } } }).length === 0);
const misread = { vendor: 'Acme Tools LLC', invoice_number: 'INV-991', invoice_date: '2026-05-01',
  subtotal: 100, tax: 8, total: 100 };
const anchored = X.extractGroundDraft(misread, cands, schema);
eq('a misread total is replaced by the OCR value', anchored.draft.total, 108);
check('grounding records the before/after and its evidence',
  anchored.applied.some(a => a.field === 'total' && a.from === 100 && a.to === 108 && a.source));
eq('case-only vendor differences are left as the model wrote them', anchored.draft.vendor, 'Acme Tools LLC');
eq('an empty draft is seeded from the candidates', X.extractGroundDraft(null, cands, schema).draft.total, 108);
eq('medium-confidence candidates do not override', X.extractGroundDraft({ vendor: 'Some Vendor' },
  [{ field: 'vendor', value: 'ACME TOOLS LLC', confidence: 'medium', source: 'x' }], schema).draft.vendor, 'Some Vendor');

console.log('\nextractMoneyValue / extractMoneyTokens (separators, signs)');
eq('US thousands and cents', X.extractMoneyValue('$1,234.56'), 1234.56);
eq('EU thousands and decimal comma', X.extractMoneyValue('1.234,56 EUR'), 1234.56);
eq('a four-digit EU amount without thousands', X.extractMoneyValue('1234,56'), 1234.56);
eq('EU thousands and decimal comma are tokenized', X.extractMoneyTokens('1.234,56 EUR').map(t => t.value), [1234.56]);
eq('parentheses mean negative', X.extractMoneyValue('($129.60)'), -129.6);
eq('a leading minus with a symbol', X.extractMoneyValue('-$129.60'), -129.6);
eq('a trailing minus is a credit', X.extractMoneyValue('120.00-'), -120);
eq('a trailing minus with currency', X.extractMoneyValue('USD 129.60-'), -129.6);
eq('a Swiss apostrophe separator', X.extractMoneyValue("CHF 1'234.56"), 1234.56);
eq('zero is a real value', X.extractMoneyValue('GBP 0.00'), 0);
eq('a percentage is not an amount', X.extractMoneyTokens('Tax 8.5% 2.95').map(t => t.value), [2.95]);
eq('ids and dates are not amounts', X.extractMoneyTokens('INV-2048 2026-03-14 #4471'), []);

console.log('\nextractIsoDate (formats)');
eq('month abbreviation', X.extractIsoDate('Mar 14, 2026'), '2026-03-14');
eq('day-month-name-year', X.extractIsoDate('14-Mar-2026'), '2026-03-14');
eq('EU dot order is day-first', X.extractIsoDate('14.03.2026'), '2026-03-14');
eq('month-first slash', X.extractIsoDate('03/14/2026'), '2026-03-14');
eq('day-first slash when unambiguous', X.extractIsoDate('14/03/2026'), '2026-03-14');
eq('an ambiguous slash date is not guessed', X.extractIsoDate('03/04/2026'), null);
eq('a USD document resolves an ambiguous date month-first', X.extractIsoDate('03/04/2026', { locale: 'US' }), '2026-03-04');
eq('a EUR document resolves an ambiguous date day-first', X.extractIsoDate('03/04/2026', { locale: 'EU' }), '2026-04-03');
eq('a date without separators', X.extractIsoDate('20260314'), '2026-03-14');

console.log('\nlabel-free candidates (value shapes)');
const bare = ['BLUEBIRD BAKERY', '3 Orchard Lane, Salem OR 97301', '#4471', 'Mar 14, 2026',
  'Sourdough loaf 6.50', 'Morning buns 12.00', '18.50', '1.60', '$20.10'].join('\n');
const bareC = X.extractOcrCandidates(bare, schema);
const bc = f => bareC.find(c => c.field === f) || {};
eq('a bare receipt finds its vendor from the header', bc('vendor').value, 'BLUEBIRD BAKERY');
eq('a bare receipt finds its id', bc('invoice_number').value, '#4471');
eq('a bare receipt finds its date', bc('invoice_date').value, '2026-03-14');
eq('a bare receipt grounds its subtotal', bc('subtotal').value, 18.5);
eq('a bare receipt grounds its tax', bc('tax').value, 1.6);
eq('a bare receipt grounds its total', bc('total').value, 20.1);
const euroBare = ['OSTERBRO CAFE', 'Norrebrogade 44, 2200 Kobenhavn', 'B-88213', '2026-05-02',
  'Kaffe og kage 1.234,56', '1.234,56', '98,76', '1.333,32 EUR'].join('\n');
const eb = f => (X.extractOcrCandidates(euroBare, schema).find(c => c.field === f) || {});
eq('bare EU decimals ground to the same numbers',
  [eb('subtotal').value, eb('tax').value, eb('total').value], [1234.56, 98.76, 1333.32]);
const euLabelled = ['MUELLER & SOEHNE GMBH', 'Rechnungs-Nr. RE-2026-0042', 'Rechnungsdatum 14.03.2026',
  'Zwischensumme 1.234,56', 'MwSt 19% 234,56', 'Gesamtbetrag 1.469,12 EUR'].join('\n');
const euC = X.extractOcrCandidates(euLabelled, schema);
const euc = f => euC.find(c => c.field === f) || {};
eq('EU labels and decimal commas are read', euc('subtotal').value, 1234.56);
eq('a tax label takes the amount, not the rate', euc('tax').value, 234.56);
eq('a German total label is recognized', euc('total').value, 1469.12);
eq('a German date label is recognized', euc('invoice_date').value, '2026-03-14');

console.log('\nlabel-above-value, decoys and localized labels');
const above = ['HARBORLINE FREIGHT', '220 Pier Avenue, Tacoma WA 98402', 'INVOICE',
  'Invoice No.', 'INV-3310', 'Invoice Date', '2026-04-02', 'Subtotal', '1,050.00',
  'Sales Tax', '84.00', 'TOTAL', '$1,134.00'].join('\n');
const aboveC = X.extractOcrCandidates(above, schema);
const ac = f => aboveC.find(c => c.field === f) || {};
eq('a label-above-value id is found on the next line', ac('invoice_number').value, 'INV-3310');
eq('a label-above-value date is found on the next line', ac('invoice_date').value, '2026-04-02');
eq('a label-above-value subtotal is found on the next line', ac('subtotal').value, 1050);
eq('a label-above-value total is found on the next line', ac('total').value, 1134);
eq('the vendor is still the header, not the title', ac('vendor').value, 'HARBORLINE FREIGHT');
check('a bare label is recognized', X.extractLabelLike('TOTAL') && !X.extractLabelLike('$1,134.00'));

console.log('\nheader cleanup, table line items and inferred components');
eq('box artefacts are not part of the vendor name',
  X.extractHeaderLine(['| IRONWOOD ELECTRIC oo |']), 'IRONWOOD ELECTRIC');
eq('a trailing box fragment is dropped',
  X.extractHeaderLine(['RIDGELINE PLUMBING | a |']), 'RIDGELINE PLUMBING');
eq('a business suffix survives', X.extractHeaderLine(['Marigold Paper Co.']), 'Marigold Paper Co.');
const tableLines = ['DESCRIPTION QTY RATE AMOUNT', 'Business cards, 500 2 45.00 90.00',
  'double-sided', 'Letterhead, 250 sheets 1 60.00 60.00', 'Subtotal 186.00'];
const tableItems = X.extractTableItems(tableLines);
eq('a wrapped description continues its row', tableItems[0].description, 'Business cards, 500 double-sided');
eq('quantity and amount come from the row', [tableItems[0].quantity, tableItems[0].amount], [2, 90]);
eq('the totals line ends the table', tableItems.length, 2);
const exemptTax = X.extractOcrCandidates(['WILLOW CREEK', 'Subtotal 480.00', 'TOTAL $480.00'].join('\n'), schema);
eq('unprinted tax is inferred from total - subtotal',
  (exemptTax.find(c => c.field === 'tax') || {}).value, 0);
eq('a slash-heavy invoice id keeps every segment',
  X.extractIdFromLine('Invoice No. AB/2026/0042'), 'AB/2026/0042');
eq('a CAD marker is recognized', X.extractCurrency('TOTAL CAD 226.00'), 'CAD');
eq('CAD resolves an ambiguous date month-first', X.extractLocaleHint('TOTAL CAD 03/04/2026'), 'US');
const tableCandidates = X.extractOcrCandidates(tableLines.join('\n'), schema);
const tableCandidate = tableCandidates.find(c => c.field === 'line_items') || {};
eq('a printed table becomes one line_items candidate',
  (tableCandidate.value || []).length, 2);
eq('a candidate-backed value is grounded by its printed evidence',
  X.extractGrounding({ subtotal: 860 }, 'Tax 68.80 Amount Due $928.80', schema,
    { candidates: [{ field: 'subtotal', value: 860, confidence: 'high' }] }), []);
eq('a space thousands separator is parsed', X.extractMoneyValue('1 234,56'), 1234.56);
eq('a space thousands separator is tokenized',
  X.extractMoneyTokens('Sous-total 1 234,56').map(t => t.value), [1234.56]);
eq('repeated trailing scan debris is dropped',
  X.extractHeaderLine(['SILVER BIRCH STUDIO i oo']), 'SILVER BIRCH STUDIO');
const italian = ['FORNO VECCHIO SRL', 'Fattura No.  FT-2026-077', 'Data  14/03/2026',
  'Imponibile 1.240,00', 'IVA 22% 272,80', 'Totale 1.51280 EUR'].join('\n');
const italianC = X.extractOcrCandidates(italian, schema);
const ic = f => italianC.find(c => c.field === f) || {};
eq('Italian labels ground the subtotal and tax', [ic('subtotal').value, ic('tax').value], [1240, 272.8]);
eq('a lost decimal separator is recovered from the arithmetic', ic('total').value, 1512.8);
const dutch = ['VAANDRAGER TECHNIEK', 'Subtotaal 680,00', 'BTW 21% 142,80',
  'Totaal 822 80 EUR'].join('\n');
const dutchC = X.extractOcrCandidates(dutch, schema);
eq('a comma read as a space is still recovered',
  (dutchC.find(c => c.field === 'total') || {}).value, 822.8);
const itemTable = ['ITEM QTY PRICE TOTAL', 'Oak shelf 2 30.00 60.00',
  'Brass hooks 3 15.00 45.00'].join('\n');
eq('an ITEM/PRICE table header is recognized',
  X.extractTableItems(itemTable.split('\n')).length, 2);
const noSubtotal = X.extractOcrCandidates(['NORTHGATE', 'Tax 8% 68.80', 'Amount Due $928.80'].join('\n'), schema);
eq('an unprinted subtotal is inferred from total - tax',
  (noSubtotal.find(c => c.field === 'subtotal') || {}).value, 860);

const decoy = ['WESTGATE OFFICE SUPPLY', '19 Commerce Drive, Reno NV 89502',
  'Previous balance 2,400.00', 'Amount paid 1,000.00', 'Subtotal 1,248.00',
  'Sales Tax 99.84', 'TOTAL $1,347.84'].join('\n');
const decoyC = X.extractOcrCandidates(decoy, schema);
const dc = f => decoyC.find(c => c.field === f) || {};
eq('a previous balance does not become the total', dc('total').value, 1347.84);
eq('an amount paid does not become the total', dc('total').value !== 1000, true);
eq('the real subtotal survives the decoys', dc('subtotal').value, 1248);

const french = ['ATELIER DU NORD', '12 Rue des Fleurs, 75011 Paris', 'FACTURE',
  'Facture No. FN-2026-031', 'Date facture 14/03/2026', 'Sous-total 1234,56',
  'TVA 20% 246,91', 'Total TTC 1481,47 EUR'].join('\n');
const fr = f => (X.extractOcrCandidates(french, schema).find(c => c.field === f) || {});
eq('French invoice labels ground the id', fr('invoice_number').value, 'FN-2026-031');
eq('French labels ground a four-digit EU subtotal', fr('subtotal').value, 1234.56);
eq('French labels ground the total', fr('total').value, 1481.47);
eq('the EUR marker resolves the French date day-first', fr('invoice_date').value, '2026-03-14');
eq('currency supplies the date locale', X.extractLocaleHint('Total USD 1.00'), 'US');
eq('EU currency supplies the EU locale', X.extractLocaleHint('Total EUR 1.00'), 'EU');

const credit = ['RIVERBEND BOOKS', 'Credit Note No. CN-3100', 'Date 2026-04-15',
  'Subtotal USD 120.00-', 'Sales Tax USD 9.60-', 'TOTAL USD 129.60'].join('\n');
const creditC = X.extractOcrCandidates(credit, schema);
const cc = f => creditC.find(c => c.field === f) || {};
eq('trailing-minus subtotal and tax stay negative', [cc('subtotal').value, cc('tax').value], [-120, -9.6]);
eq('a lost total sign is restored from subtotal + tax', cc('total').value, -129.6);
check('the inferred sign records why it changed', /sign inferred/.test(cc('total').source || ''), cc('total').source);

console.log('\nextractCoerce / extractFieldReport');
const pruned = X.extractCoerce({ total: 108, type: ['array'], vendor: 'Acme' }, schema);
check('unknown schema fragments are pruned', !('type' in pruned), JSON.stringify(pruned));
const reportExpected = { vendor: 'Acme Supply', invoice_date: '2024-01-05', total: 112.32,
  line_items: [{ description: 'Widget', quantity: 2 }] };
const report = X.extractFieldReport({ ...validDraft, total: 999 }, reportExpected);
check('the field report flags only the wrong leaf',
  report.filter(f => !f.ok).map(f => f.path).join(',') === 'total', JSON.stringify(report));
eq('the field report covers every expected leaf', report.length, X.extractLeafEntries(reportExpected).length);
check('numeric leaf matching has half-cent tolerance',
  X.extractLeafMatches(112.3201, 112.32) && !X.extractLeafMatches(112.33, 112.32));

console.log('\nextractEvidenceVerdict (deterministic approval)');
const ev = X.extractEvidenceVerdict({ draft: validDraft, schema, checks: [], candidates: cands,
  grounding: [], ocrConfidence: 93 });
eq('a complete grounded extraction verifies', ev.ok, true);
eq('a verified verdict is recorded with its evidence', ev.code, 'verified');
eq('the checklist covers the five evidence classes', ev.checklist.length, 5);
eq('a missing required field blocks approval', X.extractEvidenceVerdict({ draft: { ...validDraft, total: null },
  schema, checks: [], candidates: cands, grounding: [], ocrConfidence: 93 }).code, 'missing-fields');
eq('a failing math check blocks approval', X.extractEvidenceVerdict({ draft: validDraft,
  schema, checks: [{ path: 'total' }], candidates: cands, grounding: [], ocrConfidence: 93 }).code, 'failed-checks');
eq('a value absent from the OCR blocks approval', X.extractEvidenceVerdict({ draft: validDraft,
  schema, checks: [], candidates: cands, grounding: [{ path: 'total' }], ocrConfidence: 93 }).code, 'insufficient-evidence');
eq('low OCR confidence blocks approval', X.extractEvidenceVerdict({ draft: validDraft,
  schema, checks: [], candidates: cands, grounding: [], ocrConfidence: 20 }).ok, false);
eq('grounding coverage below 80% blocks approval', X.extractEvidenceVerdict({ draft: validDraft,
  schema, checks: [], candidates: [{ field: 'total', confidence: 'high' }], grounding: [], ocrConfidence: 93 }).ok, false);
const allHigh = schema.required.map(f => ({ field: f, confidence: 'high' }));
eq('the OCR confidence gate is configurable', X.extractEvidenceVerdict({ draft: validDraft, schema, checks: [],
  candidates: allHigh, grounding: [], ocrConfidence: 45, minConfidence: 40 }).ok, true);
eq('a higher confidence gate still blocks it', X.extractEvidenceVerdict({ draft: validDraft, schema, checks: [],
  candidates: allHigh, grounding: [], ocrConfidence: 45, minConfidence: 50 }).ok, false);
eq('the coverage gate is configurable', X.extractEvidenceVerdict({ draft: validDraft, schema, checks: [],
  candidates: [{ field: 'total', confidence: 'high' }], grounding: [], ocrConfidence: 93, minCoverage: 0.1 }).ok, true);
eq('an empty draft never verifies', X.extractEvidenceVerdict({ draft: null, schema, checks: [], candidates: [],
  grounding: [], ocrConfidence: 93 }).code, 'no-draft');

console.log('\nextractScore (golden fields)');
const expected = {
  vendor: 'Acme Supply', invoice_date: '2024-01-05', total: 112.32,
  line_items: [{ description: 'Widget', quantity: 2 }],
};
let s = X.extractScore(validDraft, expected);
eq('every expected field matches -> pass', [s.tier, s.score], ['pass', 1]);
eq('string comparison is case-insensitive', X.extractScore({ ...validDraft, vendor: 'acme supply' }, expected).tier, 'pass');
eq('numbers compare within half a cent', X.extractScore({ ...validDraft, total: 112.3201 }, expected).tier, 'pass');
s = X.extractScore({ ...validDraft, invoice_date: '01/05/2024' }, expected);
eq('one wrong field -> partial', s.tier, 'partial');
check('partial detail names the missed field', /invoice_date/.test(s.detail), s.detail);
s = X.extractScore({}, expected);
eq('nothing right -> fail', s.tier, 'fail');
check('nested expected fields are counted',
  /line_items\[0\]\.description/.test(X.extractScore({ ...validDraft, line_items: [] }, expected).detail),
  X.extractScore({ ...validDraft, line_items: [] }, expected).detail);
eq('an empty expectation scores nothing', X.extractScore(validDraft, {}), null);

console.log('\nprompts anchor to the immutable OCR');
const ocrText = 'ACME SUPPLY\nInvoice INV-104\nSubtotal 104.00\nTax 8.32\nTotal 112.82';
const initPrompt = X.extractInitialPrompt(JSON.stringify(schema, null, 2), ocrText, cands);
check('the initial prompt carries the OCR text', initPrompt.includes(ocrText));
check('the initial prompt carries the schema', initPrompt.includes('invoice_number'));
check('the initial prompt forbids prose/fences', /no prose, no markdown fences/i.test(initPrompt));
check('the initial prompt lists the OCR label candidates',
  /OCR label candidates/.test(initPrompt) && initPrompt.includes('108'));
check('the initial prompt carries a fill-in output template',
  initPrompt.includes('"vendor"') && initPrompt.includes('YYYY-MM-DD'));
eq('the output template has one key per required field',
  Object.keys(JSON.parse(X.extractOutputTemplate(schema))), schema.required);
const verifyPrompt = X.extractVerifyPrompt({
  schemaText: JSON.stringify(schema, null, 2), ocrText,
  draft: { ...validDraft, total: 112.82 },
  errors: [{ path: 'total', message: 'subtotal + tax = 112.32 but total = 112.82 (off by 0.5)' }],
  grounding: [{ path: 'total', value: 112.82 }],
  candidates: cands,
  pass: 1, maxPasses: 2,
});
check('the verify prompt re-anchors the OCR text', verifyPrompt.includes(ocrText));
check('the verify prompt injects the exact deterministic error',
  verifyPrompt.includes('total: subtotal + tax = 112.32 but total = 112.82 (off by 0.5)'));
check('the verify prompt lists the advisory grounding warning', /total: 112.82/.test(verifyPrompt));
check('the verify prompt lists the OCR label candidates', /OCR label candidates/.test(verifyPrompt));
check('the verify prompt asks for an audit checklist', /checklist/i.test(verifyPrompt));
check('the verify prompt states the minimum audit size', verifyPrompt.includes(`at least ${X.EXTRACT_MIN_AUDIT}`));
check('the verify prompt asks for targeted patches with old values', /"old"/.test(verifyPrompt) && /Patch rules/.test(verifyPrompt));
check('the repair prompt echoes the bad reply', X.extractRepairPrompt('{}', 'not json').includes('not json'));

console.log('\nreal-world record shapes');
const dossier = props => ({ type: 'object', required: Object.keys(props), properties: props });
const pick = (text, schema, field) => {
  const c = X.extractOcrCandidates(text, schema).find(x => x.field === field);
  return c ? c.value : null;
};

// A numbered form item is a label prefix, and a parenthetical is an instruction.
const ddSchema = dossier({ character_of_service: { type: 'string' } });
eq('a numbered form label still reads the value on the next line',
  pick('24. CHARACTER OF SERVICE (Include upgrades)\nHONORABLE', ddSchema, 'character_of_service'), 'HONORABLE');
const branchSchema = dossier({ branch: { type: 'string' } });
eq('a lettered form item is a label prefix',
  pick('2. DEPARTMENT, COMPONENT AND BRANCH\nARMY/USAR', branchSchema, 'branch'), 'ARMY/USAR');
eq('a three-column military date parses', X.extractIsoDate('2008 02 08'), '2008-02-08');
eq('an ordinal day/month/year date parses', X.extractIsoDate('20th August 2022'), '2022-08-20');

// Rates, masked identifiers and long numeric ids.
eq('a percentage rate is read as a number',
  pick('Interest Rate 3.875%', dossier({ interest_rate: { type: 'number' } }), 'interest_rate'), 3.875);
eq('a masked SSN is kept with its mask',
  pick('SOCIAL SECURITY NO. XXX-XX-6789', dossier({ ssn: { type: 'string' } }), 'ssn'), 'XXX-XX-6789');
eq('a plain account number is read',
  pick('Account Number 1234567 Payment Due Date 4/1/2012', dossier({ account_number: { type: 'string' } }), 'account_number'), '1234567');
eq('a hash-separated loan id loses the decoration',
  pick('LOAN ID # 123456789', dossier({ loan_id: { type: 'string' } }), 'loan_id'), '123456789');
eq('an alphanumeric reference is read',
  pick('BNC#. 25L0861F50630', dossier({ reference_number: { type: 'string' } }), 'reference_number'), '25L0861F50630');

// Captions, letterheads and name blocks that are not labelled.
eq('a court caption becomes the court',
  pick('SUPERIOR COURT OF CALIFORNIA, COUNTY OF LOS ANGELES', dossier({ court: { type: 'string' } }), 'court'),
  'SUPERIOR COURT OF CALIFORNIA, COUNTY OF LOS ANGELES');
eq('an SSA letterhead names the agency',
  pick('Social Security Administration\nDate: January 30, 2025', dossier({ agency: { type: 'string' } }), 'agency'),
  'Social Security Administration');
eq('an unlabelled statement name block is the account holder',
  pick('SAMPLE\nStatement of Account\n12345678\nJAMES C. MORRISON\n1765 SHERIDAN DRIVE',
    dossier({ account_holder: { type: 'string' } }), 'account_holder'), 'JAMES C. MORRISON');
eq('a procedural suffix is trimmed from a party name',
  pick('DEFENDANT: Dale Dallas, et al', dossier({ debtor_name: { type: 'string' } }), 'debtor_name'), 'Dale Dallas');

console.log('\nreal-world corpus manifest');
const realManifest = path.join(root, 'fixtures/real/manifest.json');
check('the real corpus manifest is committed', fs.existsSync(realManifest));
if (fs.existsSync(realManifest)) {
  const real = JSON.parse(fs.readFileSync(realManifest, 'utf8'));
  const bad = real.documents.filter(d => !d.schema || !d.expected ||
    (d.schema.required || []).some(f => !(f in d.expected)));
  eq('every real document declares and scores the same fields', bad.map(d => d.id), []);
  const fields = [...new Set(real.documents.flatMap(d => Object.keys(d.expected)))];
  const missing = fields.filter(f => !X.EXTRACT_FIELD_ALIASES[f]);
  eq('every real-world field has a printed-label alias', missing, []);
  check('the real corpus scores at least 50 fields',
    real.documents.reduce((n, d) => n + Object.keys(d.expected).length, 0) >= 50);
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
