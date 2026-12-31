'use strict';
// ============================================================================
// scripts/split-owner-net-80-diff.js — قراءة فقط: فرق التوزيع قبل/بعد موديل owner-net-80
//   قرار محمد ٣١ ديسمبر ٢٠٢٦: المالك ٨٠٪ من سعر المورد · تأمين ١٣٪ من المورد · وكيل ٢٪ من المورد
//   · إداري ٣٪ فوق سعر العميل · ديزل = الباقي. مفيش pass-through.
//   التشغيل: node scripts/split-owner-net-80-diff.js [--json] [--limit 20]
//   مفيش أي كتابة على القاعدة.
// ============================================================================
const path = require('node:path');
const D = require(path.join(__dirname, '..', 'db'));
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

function rows() {
  try {
    return D.db.prepare("SELECT code, client_price, supplier_price FROM operations WHERE COALESCE(client_price,0) > 0 AND COALESCE(supplier_price,0) > 0").all();
  } catch (e) { return []; }
}

function diff(r) {
  const P = +r.client_price, sup = +r.supplier_price;
  const admin = r2(P * 0.03);
  const agent = r2(sup * 0.02);
  const ins = r2(sup * 0.13);
  // قبل: المالك بياخد سعر المورد كامل
  const oldOwner = r2(sup), oldDizel = r2(r2(P + admin) - oldOwner - ins - agent);
  // بعد: المالك ٨٠٪ من سعر المورد
  const newOwner = r2(sup * 0.80), newDizel = r2(r2(P + admin) - newOwner - ins - agent);
  return { code: r.code, client: P, supplier: sup, oldOwner, newOwner, ownerDelta: r2(newOwner - oldOwner), oldDizel, newDizel, dizelDelta: r2(newDizel - oldDizel), invoice: r2(P + admin) };
}

const list = rows().map(diff).sort((a, b) => Math.abs(b.ownerDelta) - Math.abs(a.ownerDelta));
const lim = (() => { const i = process.argv.indexOf('--limit'); return i > 0 ? +process.argv[i + 1] || 20 : 20; })();
const totals = list.reduce((a, x) => ({ owner: r2(a.owner + x.ownerDelta), dizel: r2(a.dizel + x.dizelDelta) }), { owner: 0, dizel: 0 });
if (process.argv.includes('--json')) { console.log(JSON.stringify({ count: list.length, totals, rows: list.slice(0, lim) }, null, 1)); process.exit(0); }
console.log('نقلات عندها سعر مورد وسعر عميل: ' + list.length);
console.log('إجمالي فرق المالك: ' + totals.owner + ' ج.م · إجمالي فرق ديزل: ' + totals.dizel + ' ج.م');
console.log('أكبر ' + Math.min(lim, list.length) + ' فرق:');
for (const x of list.slice(0, lim)) console.log('  ' + x.code + ' · عميل ' + x.client + ' · مورد ' + x.supplier + ' · مالك ' + x.oldOwner + ' ⇒ ' + x.newOwner + ' (' + x.ownerDelta + ') · ديزل ' + x.oldDizel + ' ⇒ ' + x.newDizel + ' (' + x.dizelDelta + ')');
