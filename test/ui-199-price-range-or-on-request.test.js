'use strict';
// UI-199: عرض السعر نطاق من–إلى لو فيه حد أدنى وأقصى، ومن غير أي رقم لو مفيش سعر.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
let P; try { P = require(path.join(__dirname, '..', 'pricelabel.js')); } catch (e) { P = null; }
const fmt = (n) => String(n);
t(!!P, 'وحدة عرض السعر (pricelabel.js) موجودة');
const L = (r) => (P ? P.priceLabel(r, fmt) : '—');
const ON = P ? P.ON_REQUEST : 'السعر بيوصلك بعد المراجعة';

console.log('UI-199 — نطاق السعر أو «بيوصلك بعد المراجعة»');
const withRange = L({ price_min: 4000, price_max: 6500 });
t(/من .*4000.* إلى .*6500/.test(withRange), 'صف فيه حد أدنى وأقصى ⇒ «من 4000 إلى 6500» (' + withRange + ')');
const noPrice = L({ from_place: 'القاهرة', to_place: 'أسيوط' });
t(noPrice === ON, 'صف من غير سعر ⇒ «السعر بيوصلك بعد المراجعة» (' + noPrice + ')');
t(!/\d/.test(noPrice), 'النص من غير أي رقم');
const single = L({ price: 5000 });
t(/\d/.test(single), 'الصف القديم اللي فيه رقم واحد لسه بيعرضه (' + single + ')');
const zero = L({ price_min: 0, price_max: 0, price: 0 });
t(zero === ON, 'صفر مش سعر ⇒ بيوصلك بعد المراجعة');

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
t(app.includes('function offerPriceLabel(r)'), 'كارت العروض بيستخدم دالة عرض السعر الموحّدة');
t(!/moneyC\(r\.price, r\.currency\)/.test(app), 'مفيش مكان لسه بيعرض رقم واحد من غير قاعدة النطاق');
const card = app.slice(app.indexOf('function offerPriceLabel(r)'));
t(card.includes('السعر بيوصلك بعد المراجعة'), 'نفس نص القرار جوه كود الشاشة');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
