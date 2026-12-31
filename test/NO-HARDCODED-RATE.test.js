'use strict';
// ============================================================================
// test/NO-HARDCODED-RATE.test.js — قرار محمد ٢٨ ديسمبر: «صفر نسبة مكتوبة في الكود، كل نسبة من الإعدادات».
//
// الحارس بيمسح مسارات الفلوس ويلقط أي رقم بيتقرا كنسبة (٠٫٠٣ · ٠٫٠٧ · ٥٠/١٠٠ · pct: 50 …).
//   • `test/_rates-ledger.json` هو قايمة الاستثناءات المكتوبة — كل بند فيه: النوع + السبب + السطر المرجعي.
//   • kind: allow = مش نسبة فلوس (تقريب قرش · سقف تحقق · تهيئة صفر) أو الافتراضيات في مكانها (ratedefaults).
//   • kind: debt  = نسبة مكتوبة فعلاً ومحتاجة تتنقل للإعدادات — مسجّلة بتذكرتها، الحارس بيطبعها في كل تشغيل.
// الفشل في حالتين: (١) نسبة جديدة مش في القايمة — (٢) بند في القايمة من غير سبب أو مرجع.
//
//   node test/NO-HARDCODED-RATE.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const LEDGER = path.join(__dirname, '_rates-ledger.json');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// نفس مسح المولّد: الكومنتات بتتشال عشان رقم في تعليق مش نسبة شغّالة
function stripComments(src) {
  let out = '', i = 0; const n = src.length; let state = null;
  while (i < n) {
    const c = src[i];
    if (state === null) {
      if (c === '/' && src[i + 1] === '/') { const j = src.indexOf('\n', i); i = j < 0 ? n : j; continue; }
      if (c === '/' && src[i + 1] === '*') { const j = src.indexOf('*/', i + 2); i = j < 0 ? n : j + 2; continue; }
      if (c === '"' || c === "'" || c === '`') { state = c; out += c; i++; continue; }
      out += c; i++; continue;
    }
    out += c;
    if (c === '\\') { out += src[i + 1] || ''; i += 2; continue; }
    if (c === state) state = null;
    i++;
  }
  return out;
}
const PATS = [
  /(?<![\w.])0\.\d+(?![\w])/g,          // كسر عشري (٠٫٠٣)
  /(?<![\w.])\d{1,3}\s*\/\s*100(?![\d])/g, // ٣٠/١٠٠
  /\b(\w*_?pct|pct\w*)\s*[:=]\s*(\d{1,3}(?:\.\d+)?)\b/g, // pct: 50
];
function hits(file) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const out = [];
  stripComments(src).split('\n').forEach((line, i) => {
    const lits = new Set();
    for (const pat of PATS) { pat.lastIndex = 0; let m; while ((m = pat.exec(line)) !== null) lits.add(m[0]); }
    if (!lits.size) return;
    const snip = line.replace(/\s+/g, ' ').trim().slice(0, 90);
    for (const lit of lits) out.push({ key: file + '::' + lit + '::' + snip, file, line: i + 1, lit });
  });
  return out;
}

// فحص ذاتي: الكاشف لازم يلقط نسبة جديدة فعلاً (مش بس يستورد القايمة)
function scanText(src) {
  const out = [];
  stripComments(src).split('\n').forEach((line, i) => {
    const lits = new Set();
    for (const pat of PATS) { pat.lastIndex = 0; let m; while ((m = pat.exec(line)) !== null) lits.add(m[0]); }
    for (const lit of lits) out.push({ line: i + 1, lit });
  });
  return out;
}
const demo = scanText('const pct = 0.045; // 0.99 في تعليق مش نسبة\nconst q = 30 / 100;\nconst r = { admin_pct: 7 };\nconst ok = 1 + 2;');
ok(demo.length === 4 && !demo.some((h) => /0\.99/.test(h.lit)) && demo.some((h) => h.lit === '0.045') && demo.some((h) => /30\s*\/\s*100/.test(h.lit)) && demo.some((h) => /admin_pct: 7/.test(h.lit)),
  '(HARDCODED-RATE) الكاشف بيلقط نسبة عشريّة و«س/١٠٠» وpct: رقم — وبيتجاهل الكومنتات', demo);

const L = JSON.parse(fs.readFileSync(LEDGER, 'utf8'));
const files = L.files.filter((f) => fs.existsSync(path.join(ROOT, f)));
ok(files.length === L.files.length, '(HARDCODED-RATE) كل ملفات مسار الفلوس موجودة', L.files.filter((f) => !files.includes(f)));
ok(files.length >= 15, '(HARDCODED-RATE) المسح شامل مسارات الفلوس (' + files.length + ' ملف)', files.length);

const seen = new Set(); const fresh = []; const debtKeys = new Set(); let allow = 0;
for (const f of files) {
  for (const h of hits(f)) {
    seen.add(h.key);
    const e = L.ledger[h.key];
    if (!e) { fresh.push(h); continue; }
    if (e.kind === 'debt') debtKeys.add(h.key); else allow++;
  }
}
ok(fresh.length === 0, '(HARDCODED-RATE) مفيش نسبة جديدة من غير ما تتسجل في القايمة بسبب', fresh.slice(0, 12).map((h) => h.file + ':' + h.line + ' ' + h.lit));
// كل بند في القايمة له سبب ومرجع مكتوبين
const bad = Object.entries(L.ledger).filter(([, e]) => !e.why || !e.ref || !e.kind).map(([k]) => k.slice(0, 80));
ok(bad.length === 0, '(HARDCODED-RATE) كل استثناء في القايمة مكتوب بسببه ومرجعه', bad.slice(0, 8));
// مفيش استثناء «غير مصنّف» — القايمة ممنوع يبقى فيها بند بلا حكم
const unclassified = Object.entries(L.ledger).filter(([, e]) => /غير مصنّف/.test(String(e.why))).map(([k]) => k.slice(0, 80));
ok(unclassified.length === 0, '(HARDCODED-RATE) مفيش بند غير مصنّف في القايمة', unclassified.slice(0, 8));
ok(allow > 0, '(HARDCODED-RATE) الاستثناءات المسموحة كلها بسبب (' + allow + ' بند)', allow);

// الدين المفتوح: نسب مكتوبة فعلاً — مطبوعة في كل تشغيل عشان تتنقل للإعدادات
const debts = Object.entries(L.ledger).filter(([, e]) => e.kind === 'debt');
ok(debts.length === debtKeys.size, '(HARDCODED-RATE) عدد النسب المكتوبة (دين مفتوح) مطابق للقايمة', { ledger: debts.length, scanned: debtKeys.size });
console.log('\n  الدين المفتوح — ' + debts.length + ' نسبة مكتوبة في الكود:');
const byTicket = {};
for (const [k, e] of debts) { (byTicket[e.ticket || '—'] = byTicket[e.ticket || '—'] || []).push(e.ref); }
for (const t of Object.keys(byTicket).sort()) console.log('   • ' + t + ' — ' + byTicket[t].join(' · '));
// بند اتشال من الكود لازم يتشال من القايمة كمان (وإلا القايمة تكبر بالغلط)
const stale = Object.keys(L.ledger).filter((k) => !seen.has(k));
ok(stale.length === 0, '(HARDCODED-RATE) مفيش بنود قديمة في القايمة (اتشالت من الكود)', stale.slice(0, 6).map((s) => s.slice(0, 70)));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
