'use strict';
// TERMS-S2-COMMISSION-AGENT — كل نصوص الشروط المتاحة للناس ماتقولش «وكيل بالعمولة»: ديزل وسيط.
// المقاس: النصوص المخزّنة فعلًا في contract_docs (آخر إصدار لكل كود) — نفس اللي بتتطبع من شاشة المستندات.
// البند بيدوّر على الكلمة في كل نصوص الشروط، مش في ملف واحد.
const H = require('./_evharness').boot('termss2');
const CD = require('../contractdocs');
const D = require('../db');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 400) : '')); } };

CD.ensure(); CD.seed();
const rows = D.db.prepare('SELECT code, version, body FROM contract_docs WHERE version=(SELECT MAX(version) FROM contract_docs c2 WHERE UPPER(c2.code)=UPPER(contract_docs.code)) ORDER BY code').all();
ok(rows.length > 0, 'في نصوص شروط مخزّنة نفحصها', rows.length);

const hits = rows.filter((r) => /وكيل بالعمولة/.test(String(r.body || ''))).map((r) => r.code + ' v' + r.version);
ok(hits.length === 0, 'مفيش نص شروط بيقول «وكيل بالعمولة»', hits.join(' · '));

// صيغة الشروط في البوليصة نفسها
try {
  const T = require('../bol').BOL_TERMS;
  const txt = JSON.stringify(T || '');
  ok(!/وكيل بالعمولة/.test(txt), 'شروط البوليصة المطبوعة (BOL_TERMS) مافيهاش «وكيل بالعمولة»');
} catch (e) { ok(false, 'قراءة BOL_TERMS', e.message); }

console.log('\nTERMS-S2-COMMISSION-AGENT: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
