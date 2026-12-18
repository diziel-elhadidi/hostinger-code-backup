'use strict';
// test/p492-create-gate.test.js — بند ٤٩٢ (قرار Main ١٨ ديسمبر ٢٠٢٦)
//   البوابة على إنشاء عرض جديد، مش على التعديل بس.
//   ١) حارس القاع نفسه: سعر تحت القاع = مرفوض · عند القاع = مقبول · تجاوز التنفيذي بسبب = مسموح.
//   ٢) التوصيل في server.js: بلوك الإنشاء بينادي manualPriceGuard (فحص نصي على المصدر).
//   node test/p492-create-gate.test.js
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');

let fails = 0;
const ok = (c, label, extra) => { if (!c) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const DIR = fs.mkdtempSync(path.join(os.homedir(), '.p492c-'));
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const settings = {};
stub('../db', {
  DATA_DIR: DIR, now: () => new Date().toISOString(), audit: () => {}, bump: () => {}, getRow: () => null,
  getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; },
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({ changes: 0 }) }) },
});
const LIST = 10741, FLOOR = 9677;
stub('../pricelayer', {
  layer: () => ({ enabled: true, final_price: false, admin_applies_to: 'all' }),
  clientTypeOf: () => ({ type: 'عميل مباشر' }),
  supplierCost: () => ({ cost: 6000 }),
  assertNetAllowed: () => ({ ok: true, code: 'OK' }),
  quotePrice: () => ({ matched: true, list: 'PL-01', type: 'cost', unit: 'trip', floor_price: FLOOR, quoted_price: LIST, currency: 'EGP' }),
  assertPriceAllowed: (price) => ({ ok: price >= FLOOR, code: price >= FLOOR ? 'DISCOUNTED' : 'BELOW_FLOOR', discount: Math.max(0, LIST - price) }),
});
stub('../pricelog', { log: () => {}, recent: () => [] });

let SQ;
try { SQ = require('../salesquotes'); } catch (e) { console.log('✗ تحميل salesquotes فشل: ' + (e && e.message)); process.exit(1); }
try { require('../backupx'); } catch (e) { /* ownerNames اختيارية */ }

const q = (price) => ({ client: 'C-1', calc: 'مقطوع', unit: 'شاحنة', currency: 'EGP', lines: [{ from: 'القاهرة', to: 'الإسكندرية', truck: 'تريلا', price, currency: 'EGP' }] });
const sales = { username: 'sales1', role: 'sales' }, exec = { username: 'exec1', role: 'executive' };

// ١) سعر تحت القاع من مندوب = مرفوض
let g = SQ.manualPriceGuard(q(8000), 8000, sales, '');
ok(g.ok === false, 'مندوب: سعر ٨٠٠٠ تحت القاع ٩٦٧٧ → مرفوض', JSON.stringify(g));
ok(g.code === 'BELOW_FLOOR', 'كود الرفض BELOW_FLOOR', g.code);

// ٢) عند القاع بالظبط = مقبول
g = SQ.manualPriceGuard(q(FLOOR), FLOOR, sales, '');
ok(g.ok === true, 'مندوب: سعر عند القاع بالظبط → مقبول', JSON.stringify(g));

// ٣) فوق القاع = مقبول
g = SQ.manualPriceGuard(q(10000), 10000, sales, '');
ok(g.ok === true, 'مندوب: سعر فوق القاع → مقبول');

// ٤) جنيه تحت القاع = مرفوض
g = SQ.manualPriceGuard(q(FLOOR - 1), FLOOR - 1, sales, '');
ok(g.ok === false, 'مندوب: جنيه واحد تحت القاع → مرفوض');

// ٥) تنفيذي تحت القاع بسبب مكتوب = تجاوز مسموح ومسجل
g = SQ.manualPriceGuard(q(8000), 8000, exec, 'خصم تفاوض مع العميل على خط الإسكندرية');
ok(g.ok === true && g.override === true, 'تنفيذي + سبب مكتوب → تجاوز مسموح', JSON.stringify(g));

// ٦) تنفيذي تحت القاع من غير سبب = مرفوض
g = SQ.manualPriceGuard(q(8000), 8000, exec, '');
ok(g.ok === false && g.code === 'REASON_REQUIRED', 'تنفيذي من غير سبب → مرفوض (REASON_REQUIRED)', g.code);

// ٧) التوصيل في server.js: بلوك الإنشاء (مش التعديل) بينادي الحارس
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const block = /if \(!existing && nz\(out\.price\)\) \{\s*\n\s*const _gc = require\(['"]\.\/salesquotes['"]\)\.manualPriceGuard/.test(src);
ok(block, 'server.js: الإنشاء (!existing && out.price) بينادي manualPriceGuard');
ok(/if \(!_gc\.ok\) throw \(_gc\.code === ['"]REASON_REQUIRED['"] \? bad\(_gc\.message\) : forbid\(_gc\.message\)\)/.test(src), 'server.js: رفض البوابة بيرمي خطأ (مش بيتسجل ويتكمل)');

console.log(fails ? '\nفشل ' + fails + ' فحص' : '\nكل الفحوص نجحت');
process.exit(fails ? 1 : 0);
