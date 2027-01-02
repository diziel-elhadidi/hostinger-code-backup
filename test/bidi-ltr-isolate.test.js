'use strict';
// ============================================================================
// test/bidi-ltr-isolate.test.js — PROD-HR-PERIOD-BIDI
// العيب: سطر «الفترة: 31/12/2026 — 01/01/2027» بيظهر مقروء 01/01/2027 الأول،
// لأن تاريخين لاتينيين بينهم شرطة محايدة جوه سطر عربي بيتقلب ترتيبهم (UBA).
// الإصلاح: كل قيمة لاتينية جوه نص عربي تتلف بـLRI/PDI، والقيمتين اللي جنب بعض
// لازم يكونوا في **عزل واحد** (مش عزلين) وإلا الشرطة بينهم تاخد اتجاه السطر وتقلبهم.
//   node test/bidi-ltr-isolate.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const LRI = '\u2066', PDI = '\u2069';

// ---- ١) الدوال موجودة ومربوطة صح ----
const start = SRC.indexOf("const LRI = ");
const end = SRC.indexOf("const fmtDT = (v) => {");
ok(start > 0 && end > start, 'دوال العزل موجودة قبل fmtDT');
const chunk = SRC.slice(start, end);
const fmtDateStub = (v) => { if (!v) return ''; const t = String(v).slice(0, 10); return t.split('-').reverse().join('/'); };
const helpers = new Function('fmtDate', chunk + '; return { isoLtr, fmtDatePair };')(fmtDateStub);
ok(typeof helpers.isoLtr === 'function' && typeof helpers.fmtDatePair === 'function', 'isoLtr و fmtDatePair اتصدّروا');

// ---- ٢) السلوك ----
const pair = helpers.fmtDatePair('2026-12-31', '2027-01-01');
ok(pair === LRI + '31/12/2026 — 01/01/2027' + PDI, 'التاريخين في عزل واحد وبترتيبهم المنطقي', pair);
ok((pair.match(/\u2066/g) || []).length === 1 && (pair.match(/\u2069/g) || []).length === 1, 'عزل واحد بس (مش اتنين)');
ok(pair.indexOf('31/12/2026') < pair.indexOf('01/01/2027'), 'البداية قبل النهاية جوه العزل');
const one = helpers.fmtDatePair('2027-01-01', null);
ok(one === LRI + '01/01/2027' + PDI, 'تاريخ لوحده بيتلف برضه', one);
ok(helpers.fmtDatePair(null, null) === '', 'مفيش قيم ⇒ نص فاضي');
ok(helpers.isoLtr('') === '' && helpers.isoLtr(null) === '', 'isoLtr بيتجاهل الفاضي');
ok(helpers.isoLtr('123') === LRI + '123' + PDI, 'أي قيمة لاتينية بتتلف');

// ---- ٣) حارس على المصدر: مفيش تاريخين خام جنب بعض ----
const rawPair = /fmtDate\([^)]*\)\s*\+\s*['"]\s*\u2014\s*['"]\s*\+\s*fmtDate\(/;
ok(!rawPair.test(SRC), 'مفيش `fmtDate(x) + " — " + fmtDate(y)` خام في app.js');
ok(/isoLtr\(fmtDate\(v\)/.test(SRC), 'fmtDT بيلف التاريخ والوقت في عزل واحد');
ok(/const fmtDatePair =/.test(SRC), 'fmtDatePair موجودة كدالة تنسيق واحدة');

console.log(fails ? '\n✗ ' + fails + ' فشل من ' + checks : '\n✓ كل الـ' + checks + ' فحص عدّوا');
process.exit(fails ? 1 : 0);
