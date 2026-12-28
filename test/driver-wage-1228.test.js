'use strict';
// ============================================================================
// driver-wage-1228 — أجرة السواق (قرار محمد ٢٤ ديسمبر ٢٠٢٦: «أجرة السواق ١٥٪ من النولون»)
//   • النسبة إعداد للمالك (settings.driver_pct) والافتراضي ٠٫١٥، وظاهرة في ratesFor.
//   • رقم تكلفة مسجّل على النقلة: مابيزوّدش سعر العميل ومابيقللش نصيب المالك ومابيدخلش التقسيم.
//   node test/driver-wage-1228.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-drv-'));
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const PL = require(path.join(ROOT, 'pricelayer'));
const K = require(path.join(ROOT, 'compute'));

const r = PL.ratesFor('single');
ok(r.driver_pct === 0.15, '١) ratesFor(single).driver_pct = ٠٫١٥ افتراضي', r.driver_pct);
ok(PL.driverPct() === 0.15, '١) driverPct() = ٠٫١٥ من غير أي إعداد', PL.driverPct());
ok(PL.ratesFor('consolidated').driver_pct === 0.15 && PL.ratesFor('contract').driver_pct === 0.15, '١) النسبة موجودة في كل حالات التسعير', null);

const code = 'DRV-OP-1';
D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)')
  .run(code, 'جاري التنفيذ', '2026-12-28', 60000, 48000, 30, 'جنيه', 'جنيه', 'بالنقلة (مبلغ مقطوع)', 1, 1000, 500, 0, 'لا', 'مقاول');
D.bump();
const o1 = K.computeAll().maps.ops.get(code);
ok(!!o1, '٢) النقلة اتحسبت');
ok(r2(o1.driver_wage_eff) === 7200, '٢) أجرة السواق = ١٥٪ × نولون المالك ٤٨٬٠٠٠ = ٧٬٢٠٠', o1.driver_wage_eff);
ok(o1.driver_wage_source === 'pct', '٢) المصدر: نسبة (المالك مكتبش رقم)', o1.driver_wage_source);
ok(r2(o1.client_price) === 61500, '٢) سعر العميل ٦١٬٥٠٠ — الأجرة مازوّدتش عليه', o1.client_price);
ok(r2(o1.truck_take) === 48000, '٢) نصيب المالك ٤٨٬٠٠٠ — الأجرة ماقلتش منه', o1.truck_take);

// تغيير النسبة من الإعدادات: الرقم بيتغيّر، والأرقام التانية لأ
D.setSetting('driver_pct', 0.20); D.bump();
const o2 = K.computeAll().maps.ops.get(code);
ok(r2(o2.driver_wage_eff) === 9600, '٣) بنسبة ٢٠٪: الأجرة ٩٬٦٠٠ (٢٠٪ × ٤٨٬٠٠٠)', o2.driver_wage_eff);
ok(r2(o2.client_price) === r2(o1.client_price) && r2(o2.truck_take) === r2(o1.truck_take) && r2(o2.dizel_take) === r2(o1.dizel_take), '٣) سعر العميل ونصيب المالك ونصيب ديزل ما اتغيّروش', { c: o2.client_price, t: o2.truck_take, d: o2.dizel_take });
D.db.prepare("DELETE FROM settings WHERE k='driver_pct'").run();
// ٤) المالك كتب الأجرة بنفسه: رقمه هو اللي يمشي، والـ١٥٪ ما بتظهرش كأنها محسوبة، ومفيش إجمالي بيتغيّر
D.db.prepare("UPDATE operations SET driver_wage=8000 WHERE code=?").run(code); D.bump();
const o3 = K.computeAll().maps.ops.get(code);
ok(r2(o3.driver_wage_eff) === 8000 && o3.driver_wage_source === 'manual', '٤) المالك كتب ٨٬٠٠٠ ⇒ الأجرة ٨٬٠٠٠ (المصدر manual)', { w: o3.driver_wage_eff, s: o3.driver_wage_source });
ok(r2(o3.client_price) === r2(o1.client_price) && r2(o3.truck_take) === r2(o1.truck_take) && r2(o3.dizel_take) === r2(o1.dizel_take), '٤) سعر العميل ونصيب المالك ونصيب ديزل ما اتغيّروش برقم المالك', { c: o3.client_price, t: o3.truck_take, d: o3.dizel_take });

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
