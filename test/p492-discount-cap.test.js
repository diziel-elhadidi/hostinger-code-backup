'use strict';
// ============================================================================
// test/p492-discount-cap.test.js — بند ٤٩٢: سقف الخصم في priceGate
//   السعر الأدنى (floor_price) كان شغال من قبل — ده بيثبت إن سقف الخصم بقى شغال كمان.
//   node test/p492-discount-cap.test.js
// بيشتغل من غير قاعدة ومن غير سيرفر: db وpricelayer وpricelog بدائل.
// ============================================================================
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const DIR = fs.mkdtempSync(path.join(os.homedir(), '.p492-'));
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const settings = {};
stub('../db', {
  DATA_DIR: DIR, now: () => new Date().toISOString(), audit: () => {}, bump: () => {}, getRow: () => null,
  getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; },
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({ changes: 0 }) }) },
});
const LIST_PRICE = 10000;
stub('../pricelayer', {
  layer: () => ({ enabled: true, final_price: true, admin_applies_to: 'all' }),
  clientTypeOf: () => ({ type: 'عميل مباشر' }),
  supplierCost: () => ({ cost: 6000 }),
  assertNetAllowed: () => ({ ok: true, code: 'OK' }),
  quotePrice: () => ({ matched: true, list: 'PL-01', type: 'final', unit: 'trip', min: null, floor_price: 7000, quoted_price: LIST_PRICE, currency: 'EGP', official: LIST_PRICE }),
  assertPriceAllowed: (price) => ({ ok: true, code: 'OK', discount: Math.max(0, LIST_PRICE - price) }),
});
stub('../pricelog', { log: () => {}, recent: () => [] });

let SQ;
try { SQ = require('../salesquotes'); }
catch (e) { console.log('✗ تحميل salesquotes فشل: ' + (e && e.message)); process.exit(1); }

const quoteWith = (price) => ({ client: 'C-1', client_name: 'عميل', info: {}, lines: [{ from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', price, currency: 'EGP' }] });
const run = (price) => SQ.gateCheck(quoteWith(price));
const hasCap = (g) => g.blocks.some(x => x.code === 'DISCOUNT_CAP');
const capWarn = (g) => g.warnings.some(x => x.code === 'DISCOUNT_CAP');

// ---------- ١) السقف مقفول (مفيش رقم من محمد) ----------
settings.discount_cap = { on: true, pct: 0, egp: 0, mode: 'block' };
let g = run(5000);
ok(!hasCap(g), 'مفيش سقف متحدد (pct=0 · egp=0): مفيش بلوك حتى لو الخصم ٥٠٪');

// ---------- ٢) سقف نسبة ١٠٪ ----------
settings.discount_cap = { on: true, pct: 0.1, egp: 0, mode: 'block' };
ok(!hasCap(run(9500)), 'خصم ٥٪ أقل من السقف ١٠٪: بيعدي');
ok(hasCap(run(8000)), 'خصم ٢٠٪ أكبر من السقف ١٠٪: بلوك');
ok(!hasCap(run(9000)), 'خصم ١٠٪ بالظبط = السقف: بيعدي (السقف حد أقصى مش أقل من)');

// ---------- ٣) سقف مبلغ ٥٠٠ جنيه ----------
settings.discount_cap = { on: true, pct: 0, egp: 500, mode: 'block' };
ok(!hasCap(run(9600)), 'خصم ٤٠٠ جنيه أقل من سقف ٥٠٠: بيعدي');
ok(hasCap(run(9000)), 'خصم ١٠٠٠ جنيه أكبر من سقف ٥٠٠: بلوك');

// ---------- ٤) النسبة والمبلغ مع بعض ----------
settings.discount_cap = { on: true, pct: 0.1, egp: 500, mode: 'block' };
ok(hasCap(run(8000)), 'سقفين مع بعض: ٢٠٪ و٢٠٠٠ جنيه — الاتنين اتعدوا: بلوك');
ok(!hasCap(run(9700)), 'سقفين مع بعض: ٣٪ و٣٠٠ جنيه — الاتنين تحت السقف: بيعدي');

// ---------- ٥) وضع التحذير ----------
settings.discount_cap = { on: true, pct: 0.1, egp: 0, mode: 'warn' };
const gw = run(8000);
ok(capWarn(gw) && !hasCap(gw), 'mode=warn: بيطلع تحذير مش بلوك');

// ---------- ٦) مقفول صريحًا ----------
settings.discount_cap = { on: false, pct: 0.1, egp: 0, mode: 'block' };
ok(!hasCap(run(5000)), 'on=false: السقف متعطّل بالكامل');

// ---------- ٧) رسالة البلوك فيها الأرقام ----------
settings.discount_cap = { on: true, pct: 0.1, egp: 0, mode: 'block' };
const gb = run(8000); const blk = gb.blocks.find(x => x.code === 'DISCOUNT_CAP');
ok(!!blk && blk.discount === 2000 && blk.discount_pct === 20, 'البلوك بيقول الخصم بالجنيه والنسبة', blk ? JSON.stringify({ d: blk.discount, p: blk.discount_pct }) : 'لا يوجد');
ok(!!blk && /سقف الخصم/.test(blk.message), 'رسالة البلوك بالعربي وبتذكر سقف الخصم');

// ---------- ٨) السعر الأدنى لسه شغال (مش اتكسر) ----------
stub('../pricelayer', Object.assign({}, require.cache[require.resolve('../pricelayer')].exports, {
  assertPriceAllowed: () => ({ ok: false, code: 'BELOW_FLOOR', message: 'السعر أقل من القاع 7000' }),
}));
delete require.cache[require.resolve('../salesquotes')];
const SQ2 = require('../salesquotes');
const g2 = SQ2.gateCheck(quoteWith(6000));
ok(g2.blocks.some(x => x.code === 'BELOW_FLOOR'), 'السعر تحت القاع لسه بيتبلوك (BELOW_FLOOR)');

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
