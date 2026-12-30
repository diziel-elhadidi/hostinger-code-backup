#!/usr/bin/env node
'use strict';
// ops/hosting-check.js — فحص السيرفر والاستضافة (بند UJ-IT-1).
// الاستخدام على السيرفر:
//   node ops/hosting-check.js --require-host          # فشل لو الكود مش جوه بيئة معروفة
//   node ops/hosting-check.js --json --require-host   # نفس الفحص بصيغة JSON
// كود الخروج: 0 = سليم · 1 = فيه مشكلة · 2 = التخطيط نفسه مش صالح.
const H = require('../hosting');

const args = process.argv.slice(2);
const requireHost = args.includes('--require-host');
const asJson = args.includes('--json');

let r;
try {
  r = H.verify({ requireHost: requireHost });
} catch (e) {
  console.error(e && e.message ? e.message : String(e));
  process.exit(2);
}

if (asJson) {
  console.log(JSON.stringify(r, null, 2));
} else {
  console.log('UJ-IT-1 — السيرفرات والاستضافة');
  console.log('  البيئة: ' + (r.env || 'غير معروفة (مش جوه بيئة معلنة)'));
  for (const c of r.checks) console.log('  ' + (c.ok ? '✓' : '✗') + ' ' + c.name + (c.detail ? ' — ' + c.detail : ''));
  console.log(r.ok ? '\nسليم: السيرفر مطابق للتخطيط.' : '\nفشل: ' + r.problems.length + ' مشكلة.');
}
process.exit(r.ok ? 0 : 1);
