'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «المالية» (إيصالات الدفع والإشعارات)
//
// ٦ لزقات اتحوّلت لقالب واحد: سبب إلغاء الإيصال · عدّاد الإيصالات · «ملغى» ·
// سبب إلغاء الإشعار · تأكيد اعتماد الإيصال (رقم/اسم/مبلغ) · «مستني اعتماد: ».
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-money-sentences.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));

const byAr = new Map();
for (const v of Object.values(CAT.entries)) if (v && v.ar) byAr.set(v.ar, v);
const EN = {};
for (const [ar, v] of byAr) EN[ar] = v.en || ar;

const m = APP.match(/function trf\(tpl, vars\) \{[\s\S]*?\n\}/);
const make = (dict) => (m ? new Function('tr', m[0] + '\nreturn trf;')((s) => (dict[s] === undefined ? s : dict[s])) : null);
const trfEn = make(EN), trfAr = make((s) => s);
ok(!!trfEn && !!trfAr, 'trf الحقيقية اتحمّلت');

const TPL = [
  ['سبب إلغاء الإيصال {code} (إلزامي — الإيصال مابيتحذفش):', { code: 'RC-12' }, 'Reason for voiding receipt RC-12 (required — the receipt is never deleted):'],
  [' · {n} إيصال', { n: 4 }, ' · 4 receipts'],
  [' · ملغى {v}', { v: 1 }, ' · voided 1'],
  ['سبب إلغاء الإشعار {code} (مطلوب):', { code: 'CN-3' }, 'Reason for voiding note CN-3 (required):'],
  ['اعتماد الإيصال {no} — {who} — {amt}؟', { no: 'RC-9', who: 'شركة النيل', amt: '12,000 ج.م' }, 'Approve receipt RC-9 — شركة النيل — 12,000 ج.م?'],
  ['مستني اعتماد: {n}', { n: 2 }, 'Awaiting approval: 2'],
];

for (const [tpl, vars, want] of TPL) {
  const e = byAr.get(tpl);
  ok(!!e && !!e.en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}

for (const o of ["'سبب إلغاء الإيصال ' + r.code", "' · ' + tt.count + ' إيصال'", "'سبب إلغاء الإشعار ' + r.code", "'اعتماد الإيصال ' + (r.receipt_no", "'مستني اعتماد: ' + pending"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
