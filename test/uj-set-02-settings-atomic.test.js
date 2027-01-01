'use strict';
// test/uj-set-02-settings-atomic.test.js — 2026-12-22 · UJ-SET-02 (أمر-036 ب)
// العيب: بلوكات PUT /api/settings كانت بتتفحص بالترتيب، وكل بلوك بيكتب قبل اللي بعده ما يرمي 403.
// فطلب فيه مفتاح مسموح + مفتاح للمالك كان بيحفظ الأول ويرمي بعدين = حفظ نصفي.
// الإصلاح: كل فحوص الصلاحيات بتتنفذ فور قراءة الجسم وقبل أول D.setSetting.
//
// التيست بيثبت تلات حاجات على المصدر:
//   ١) التنفيذي مسموح له يدخل الهاندلر (مش مرفوض من أوله).
//   ٢) مفيش D.setSetting قبل بلوك الفحوص المسبقة.
//   ٣) كل مفتاح بيتفحص صلاحيته جوه الهاندلر موجود في بلوك الفحوص المسبقة.
// بيفشل على الكود القديم (مفيش بلوك مسبق) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const srcPath = process.env.SERVER_JS || path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(srcPath, 'utf8');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// ---- اقتطاع هاندلر PUT /api/settings ----
const start = src.indexOf("p[0] === 'settings' && method === 'PUT'");
ok(start > 0, 'لقيت هاندلر PUT /api/settings');
const after = src.slice(start + 10);
const endRel = after.search(/\n  if \(p\[0\] === '/);
const body = endRel > 0 ? after.slice(0, endRel) : after.slice(0, 40000);
ok(body.length > 500, 'طول الهاندلر معقول', String(body.length));

// ---- ١) التنفيذي مسموح ----
const roleLine = body.match(/if \(!\[([^\]]*)\]\.includes\(u\.role\)\) throw forbid\(\);/);
ok(!!roleLine, 'فيه سطر فحص الدور في أول الهاندلر');
ok(roleLine && /'executive'/.test(roleLine[1]), 'التنفيذي مسموح يدخل الهاندلر', roleLine ? roleLine[1] : '—');

// ---- ٢) الفحوص المسبقة قبل أي كتابة ----
const preIdx = body.indexOf('UJ-SET-02');
ok(preIdx > 0, 'فيه بلوك فحوص مسبقة معلّم UJ-SET-02');
const firstSet = body.search(/D\.setSetting\(|D\.tx\(/);
ok(firstSet > 0, 'لقيت أول كتابة في الهاندلر');
ok(preIdx > 0 && firstSet > 0 && preIdx < firstSet, 'بلوك الفحوص المسبقة قبل أول كتابة', `pre=${preIdx} write=${firstSet}`);

// ---- ٣) تغطية المفاتيح المحمية ----
const preBlock = (() => {
  if (preIdx < 0) return '';
  const open = body.lastIndexOf('{', preIdx);
  const close = body.indexOf('\n    }', preIdx);
  return open >= 0 && close > open ? body.slice(open, close) : body.slice(preIdx, preIdx + 2000);
})();
ok(preBlock.length > 200, 'بلوك الفحوص المسبقة مقروء', String(preBlock.length));

// كل مفتاح جوه الهاندلر بيتفحص بـ isOwner أو role==='admin' وبيترمي بعده forbid
const guarded = new Set();
const reKey = /if \('([a-z0-9_]+)' in b\)/g;
let mm;
while ((mm = reKey.exec(body))) {
  const k = mm[1];
  // نافذة البلوك نفسه: لحد أول فحص مفتاح تاني، وبحد أقصى ٦٠٠ حرف
  const nextIf = body.indexOf("if ('", mm.index + 10);
  const limit = Math.min(mm.index + 600, nextIf > 0 ? nextIf : mm.index + 600);
  const win = body.slice(mm.index, limit);
  if (/forbid\(/.test(win) && /(isOwner\(u\)|u\.role === 'admin'|u\.role !== 'admin')/.test(win)) guarded.add(k);
}
ok(guarded.size >= 6, 'عدد المفاتيح المحمية اللي اتلقت معقول', String(guarded.size));
const missing = [...guarded].filter((k) => !preBlock.includes("'" + k + "'"));
ok(missing.length === 0, 'كل مفتاح محمي موجود في الفحوص المسبقة', missing.join(' · '));

// مفاتيح المال لازم تكون في بلوك المال تحديدًا
const money = ['vat_rate', 'wht_client_rate', 'wht_supplier_rate', 'dzl_comm_pct', 'admin_fee_pct', 'det_hourly'];
const moneyMissing = money.filter((k) => !preBlock.includes("'" + k + "'"));
ok(moneyMissing.length === 0, 'مفاتيح المال الستة في الفحوص المسبقة', moneyMissing.join(' · '));

console.log(fail ? `\n${fail} فشل` : '\nكله نجح');
process.exit(fail ? 1 : 0);
