'use strict';
// scripts/wallet-verify.js — فحص المحفظة على أي قاعدة (قراءة فقط، من غير أي إنشاء)
//   node scripts/wallet-verify.js
//   DATA_DIR=/path node scripts/wallet-verify.js
// بيرجّع exit 1 لو فيه أي فحص فاشل — مناسب لبوابة الإطلاق.
const W = require('../wallet');
const r = W.verify({ ensure: false });
if (r.installed === false) {
  console.log('المحفظة مش متثبتة على القاعدة دي — مفيش جداول wallet_accounts/wallet_movements.');
  console.log('شغّل wallet.ensure() الأول (بيتنادى من schemafix عند الإقلاع).');
  process.exit(2);
}
for (const c of r.checks) {
  console.log((c.ok ? 'OK   ' : 'FAIL ') + c.name + (c.ok ? '' : ' — ' + c.count + ' حالة'));
  for (const s of (c.sample || [])) console.log('       ' + JSON.stringify(s));
}
console.log('\n' + (r.ok ? 'OK ' + r.checks.length + '/' + r.checks.length : 'FAILED ' + r.failed + ' / ' + r.checks.length));
process.exit(r.ok ? 0 : 1);
