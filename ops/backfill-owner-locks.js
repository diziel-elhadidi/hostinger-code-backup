'use strict';
// ops/backfill-owner-locks.js — قفل حق صاحب العربية للنقلات اللي اتحملت قبل ما القفل يتوصل.
//   node ops/backfill-owner-locks.js            (عرض بس — ما بيكتبش)
//   node ops/backfill-owner-locks.js --apply    (يكتب، وبيطبع سطر لكل قفل)
// القاعدة: مفيش تخمين. أي نقلة سعر موردها مش واضح بتتطبع كـSKIP وبتتساب.
const path = require('path');
const R = path.join(__dirname, '..');
process.env.DATA_DIR = process.env.DATA_DIR || path.join(R, '..', 'ops-data');
const D = require(path.join(R, 'db'));
const OL = require(path.join(R, 'ownerlock'));
const APPLY = process.argv.includes('--apply');
const LOADED = ['تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'];
OL.ensure();
const comp = require(path.join(R, 'compute')).computeAll();
const rows = comp.R.operations.filter((o) => LOADED.includes(String(o.status || '')));
let locked = 0, skipped = 0, already = 0;
const out = [];
for (const o of rows) {
  const code = String(o.code || '');
  const cur = OL.current(code);
  if (cur) { already++; out.push(['ALREADY', code, o.status, cur.amount, cur.currency]); continue; }
  const s = OL.snapshot(o);
  if (!(s.supplier_price > 0) || !(s.amount > 0)) { skipped++; out.push(['SKIP', code, o.status, s.supplier_price, s.currency, 'سعر المورد مش واضح']); continue; }
  if (APPLY) {
    try { const r = OL.lock(code, { username: 'backfill-owner-locks' }); locked++; out.push(['LOCKED', code, o.status, r.amount, r.currency, 'sp=' + r.supplier_price, 'ded=' + r.deductions]); }
    catch (e) { skipped++; out.push(['FAIL', code, o.status, e.message]); }
  } else {
    locked++; out.push(['WOULD_LOCK', code, o.status, s.amount, s.currency, 'sp=' + s.supplier_price, 'ded=' + s.deductions]);
  }
}
for (const r of out) console.log(r.join(' | '));
console.log('\nالملخص: نقلات محمّلة ' + rows.length + ' · ' + (APPLY ? 'اتقفلت ' : 'هتتقفل ') + locked + ' · موجودة بالقفل ' + already + ' · متخطاة ' + skipped + (APPLY ? '' : '  (عرض فقط — استخدم --apply)'));
process.exit(0);
