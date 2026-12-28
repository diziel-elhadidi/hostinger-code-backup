'use strict';
// ============================================================================
// test/ops-fields-meta.test.js — ٢٨ ديسمبر ٢٠٢٦
// قرار محمد (282143390) + توجيه main: الحقول الثمانية على **فورم النقلة** بس.
//   node test/ops-fields-meta.test.js
// بيثبت:
//   ١) الثمانية موجودة في `meta.entities.operations.fields` (المصدر الوحيد للفورم العام)
//   ٢) المبالغ نوعها money ومربوطة بعملة العميل (c_cur) · والمتحمّلين قايمة (العميل · الشركة · المورد)
//   ٣) الفورم العام بيعرضهم: الحقل مش computed ولا auto، والدور «operations» داخل في editDefault
//   ٤) النقلة بتحفظ وترجع الثمانية من المحرك
//   ٥) الطلب والعرض مفيهمش ولا واحد منهم · و`public/app.js` مالمسوش
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const M = require('../meta');
const KEYS = ['c_overnight_load', 'c_overnight_unload', 'c_load_fee', 'c_unload_fee'];
const BEARERS = ['dwell_load_bearer', 'dwell_unload_bearer', 'load_fee_bearer', 'unload_fee_bearer'];
const ALL = KEYS.concat(BEARERS);
const fld = (k) => (M.entities.operations.fields || []).find((f) => f.k === k) || null;

console.log('— ١) الثمانية في حقول النقلة —');
for (const k of ALL) ok(!!fld(k), 'موجود في operations: ' + k);

console.log('— ٢) الأنواع والقوايم —');
for (const k of KEYS) {
  const f = fld(k);
  eq(f && f.t, 'money', 'مبلغ: ' + k);
  eq(f && f.cur, 'c_cur', 'مربوط بعملة العميل: ' + k);
}
for (const k of BEARERS) {
  const f = fld(k);
  eq(f && f.t, 'select', 'قايمة: ' + k);
  eq(JSON.stringify(f && f.opts), JSON.stringify(['العميل', 'الشركة', 'المورد']), 'اختيارات المتحمّل: ' + k);
}

console.log('— ٣) الفورم العام بيعرضهم —');
const def = M.entities.operations;
const editOf = (k) => { const f = fld(k); return (f.edit || def.editDefault || def.update || []).join(','); };
for (const k of ALL) { const f = fld(k); ok(!f.computed && !f.auto, 'حقل قابل للكتابة (مش محسوب): ' + k); }
// المبالغ بتتبع نفس قاعدة الحقل القديم c_overnight بالحرف (فلوس العميل للإدارة والمالية بس)
for (const k of KEYS) eq(editOf(k), editOf('c_overnight'), 'نفس صلاحية c_overnight: ' + k);
// والمتحمّلين قايمة تشغيل: الأوبريشن يكتبها
for (const k of BEARERS) ok(editOf(k).indexOf('operations') >= 0, 'الأوبريشن يقدر يحدد المتحمّل: ' + k);

console.log('— ٤) النقلة بتحفظ وترجع الثمانية —');
{
  const DIR = '/tmp/dz-ops-fields-meta';
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
  try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
  try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
  const D = require('../db'); const K = require('../compute');
  const ins = (t, o) => { const k = Object.keys(o); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
  ins('parties', { code: 'CL1', name: 'عميل تجربة', type: 'عميل' });
  ins('offers', { code: 'OF1', client: 'CL1', calc: 'بالطن', unit_price: 1500, qty_plan: 30, tons: 30, date: '2026-12-28' });
  const vals = { c_overnight_load: 500, c_overnight_unload: 700, c_load_fee: 300, c_unload_fee: 450, dwell_load_bearer: 'العميل', dwell_unload_bearer: 'الشركة', load_fee_bearer: 'العميل', unload_fee_bearer: 'المورد' };
  ins('operations', Object.assign({ code: 'OP1', offer: 'OF1', calc: 'بالطن', c_rate: 1500, s_rate: 1000, tons: 30, qty_plan: 30, status: 'جارية', start_date: '2026-12-28' }, vals));
  D.bump();
  const o = (K.computeAll().R.operations || []).find((x) => x.code === 'OP1') || {};
  for (const k of ALL) eq(o[k], vals[k], 'رجعت من المحرك: ' + k);
  eq(o.ops_fees.rows.filter((r) => r.on_client).length, 2, 'بندين على العميل بس (تحميل بياتات + مصاريف تحميل)');
  eq(o.ops_fees.client_extra, 800, 'الداخل في سعر العميل ٥٠٠ + ٣٠٠ = ٨٠٠');
}

console.log('— ٥) الطلب والعرض وحقول الواجهة —');
for (const k of ALL) ok(!(M.entities.offers.fields || []).some((f) => f.k === k), 'مش في حقول العرض: ' + k);
{
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  for (const k of ALL) ok(app.indexOf(k) === -1, 'public/app.js مالمسوش: ' + k);
}

console.log(fails ? ('\nFAILED ' + fails) : '\nALL OK');
process.exit(fails ? 1 : 0);
