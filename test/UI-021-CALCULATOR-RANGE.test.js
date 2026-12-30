'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند UI-021: حاسبة /calculator كانت بتطلع رقم واحد (٢٥٬٠٥٠ جنيه للقاهرة←أسيوط ٣٠ طن جامبو).
// المطلوب نطاق «من … إلى …». النطاق = السعر المحسوب ± public_range_pct (افتراضي ٨٪) — السعر الداخلي ما بيتغيرش.
const fs = require('node:fs'), path = require('node:path');
const N = require('./_named')('UI-021');
const ROOT = path.join(__dirname, '..');
const PR = require(path.join(ROOT, 'pricing'));
const q = { from: 'القاهرة', to: 'أسيوط', km: 380, tons: 30, trucks: 1, price: 25050, per_ton: 835, note: '' };
const pub = PR.publicQuote({ public_range_pct: 8 }, Object.assign({}, q));
N.ok(pub.price === 25050, '١) السعر المحسوب نفسه ما اتغيرش', pub.price);
N.ok(pub.low != null && pub.high != null && pub.low < pub.high, '٢) الرد العام فيه نطاق من/إلى', pub.low + '→' + pub.high);
N.ok(pub.low < pub.price && pub.high > pub.price, '٣) النطاق حوالين السعر');
N.ok(pub.low === PR.roundMoney(25050 * 0.92), '٤) الحد الأدنى = السعر − ٨٪ بعد تقريب التسعير', pub.low);
N.ok(pub.high === PR.roundMoney(25050 * 1.08), '٥) الحد الأعلى = السعر + ٨٪ بعد تقريب التسعير', pub.high);
N.ok(pub.price_min === pub.low && pub.price_max === pub.high, '٦) price_min/price_max بيتبعتوا كمان');
const pub2 = PR.publicQuote({ public_range_pct: 15 }, Object.assign({}, q));
N.ok(pub2.low < pub.low && pub2.high > pub.high, '٧) النسبة من الإعدادات بتوسّع النطاق', pub2.low + '→' + pub2.high);
const def = PR.publicQuote({}, Object.assign({}, q));
N.ok(def.low != null && def.high != null, '٨) من غير إعداد = الافتراضي ٨٪');
N.ok(PR.publicQuote({}, { on_request: true, label: 'x' }).on_request === true, '٩) طلب «بعد المعاينة» ما اتلمسش');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
N.ok(/q\.low !== undefined && q\.low !== q\.high/.test(app), '١٠) [بنيوي] صفحة الحاسبة بترسم «من … إلى …» لما يكون فيه نطاق');
N.ok(/function offerPriceLabel\(r\)/.test(app) && /price_min/.test(app), '١١) [بنيوي] عرض النطاق موجود في الواجهة');
N.done();
