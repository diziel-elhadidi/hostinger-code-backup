'use strict';
// ============================================================================
// test/_reviewharness.js — بيشغّل reviewNodes الحقيقية من public/app.js في vm
// بستابات بسيطة (h مزيّف بيسجّل النص)، وبيرجّع صفوف المراجعة [ليبل, قيمة].
// مش قراءة نص: الكود نفسه بيتنفّذ.
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

function src() { return fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'); }

function flat(x, out) {
  if (x == null || x === false) return out;
  if (Array.isArray(x)) { for (const y of x) flat(y, out); return out; }
  if (typeof x === 'object' && x.__node) { for (const k of x.kids) flat(k, out); return out; }
  out.push(String(x)); return out;
}
function fakeH(tag, attrs) {
  const kids = Array.prototype.slice.call(arguments, 2);
  return { __node: true, tag: tag, attrs: attrs || {}, kids: kids };
}
function textOf(node) { return flat(node, []).join('').replace(/\s+/g, ' ').trim(); }

function el(v) { return { value: v == null ? '' : String(v) }; }

// الدالة الحقيقية calcBasisLabel من app.js (بتتقص بنفس أقواسها)
function calcBasisSrc() {
  const S = src();
  const i = S.indexOf('function calcBasisLabel(calc, unit) {');
  if (i < 0) throw new Error('calcBasisLabel not found');
  let d = 0, j = i;
  for (; j < S.length; j++) { const ch = S[j]; if (ch === '{') d++; else if (ch === '}') { d--; if (!d) { j++; break; } } }
  return S.slice(i, j);
}

// ctx: قيم الموديل/الشاشة
function run(ctx) {
  const S = src();
  const i = S.indexOf('const reviewNodes = () => {');
  const j = S.indexOf('const syncDates = ', i);
  if (i < 0 || j < 0) throw new Error('reviewNodes not found');
  const fnSrc = S.slice(i, j);
  const c = Object.assign({
    country: '', customs_port: '', customs_bearer: '', temp_req: '',
    truck_type: 'تريلا', from_place: 'القاهرة', to_place: 'الإسكندرية', truck_desc2: 'فرش',
    cargo: 'حديد', notes: '', permit_req: '', pay_method: 'كاش', pay_terms: 'مقدم + الباقي عند التسليم',
    unit: 'بالوزن (طن)', tons: '30', weightIn: '', ins_type: 'مؤمن', unit_price: '', basis: 'شامل',
    mode: 'حجز الآن', pdate: '', ptime: '', deliver_by: '', insured: 'مؤمن', cargo_value: '250000',
    receipt_name: '', receipt_phone: '', unload_papers: '', from_lat: 30.04, from_lng: 31.23, to_lat: 31.2, to_lng: 29.9
  }, ctx || {});
  const sandbox = {
    console: console,
    isFinite: isFinite,
    ensureTerms: () => {},
    h: fakeH,
    tr: (s) => String(s),
    trf: (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] != null ? String(o[k]) : m)),
    valEn: (s) => String(s),
    fmtNum: (n) => String(n),
    curLabel: () => 'EGP',
    w: {
      truck_type: el(c.truck_type), from_place: el(c.from_place), to_place: el(c.to_place),
      truck_desc2: el(c.truck_desc2), cargo: el(c.cargo), notes: el(c.notes), permit_req: el(c.permit_req),
      pay_method: el(c.pay_method), pay_terms: el(c.pay_terms), ins_type: el(c.ins_type),
      country: el(c.country), customs_port: el(c.customs_port), customs_bearer: el(c.customs_bearer)
    },
    domV: (nm, e) => (e && e.value ? String(e.value) : ''),
    domVal: (nm, e) => (e && e.value ? String(e.value) : ''),
    // الموديل: بيقرا من نفس القيم (نفس عقد mv الحقيقي: الموديل الأول والـDOM احتياطي)
    mv: (nm, e) => { const v = c[nm]; if (v != null && String(v).trim() !== '') return String(v); return (e && e.value ? String(e.value) : ''); },
    tfIn: { temp_req: el(c.temp_req) },
    pts: { from: { lat: c.from_lat, lng: c.from_lng }, to: { lat: c.to_lat, lng: c.to_lng } },
    mode: el(c.mode), pdate: el(c.pdate), ptime: el(c.ptime), dlv: el(c.deliver_by),
    unitSel: el(c.unit), tons: el(c.tons), weightIn: el(c.weightIn),
    unitPriceIn: el(c.unit_price), basisSel: el(c.basis),
    insPicked: c.insured, cvIn: el(c.cargo_value),
    rcvName: el(c.receipt_name), rcvPhone: el(c.receipt_phone), unloadPapersSel: el(c.unload_papers),
    _confirmedPayText: () => 'كاش · مقدم',
    road: { km: 220, kind: 'road' }, distKm: () => 200,
    termsAckNode: () => fakeH('span', {}, ''), termsNode: () => fakeH('div', {}, ''),
    unitFromCalc: () => (/طن|ton|tonne/i.test(String(c.unit)) ? 'طن' : (/كيلو|كجم|kg|kilo/i.test(String(c.unit)) ? 'كيلو' : '')),
    // الدالة الحقيقية من app.js (مش نسخة) — بتتحقن في نفس الـvm
    calcBasisLabel: vm.runInNewContext(calcBasisSrc() + '\ncalcBasisLabel', {})
  };
  const nodes = vm.runInNewContext(fnSrc + '\nreviewNodes()', sandbox);
  const rows = [];
  for (const n of nodes) {
    if (!n || !n.__node) continue;
    if (n.attrs && /(^| )det-line( |$)/.test(String(n.attrs.class || ''))) {
      const lbl = textOf(n.kids[0]).replace(/:\s*$/, '');
      const val = textOf(n.kids[1]);
      rows.push([lbl, val]);
    }
  }
  return { rows: rows, nodes: nodes };
}
module.exports = { run: run, textOf: textOf, src: src, calcBasisSrc: calcBasisSrc };
