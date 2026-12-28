'use strict';
// ============================================================================
// test/ops-fields-meta.test.js — ٢٨ ديسمبر ٢٠٢٦
// قرار محمد (282143390) + توجيه main: الحقول الثمانية على **فورم النقلة** بس.
//   node test/ops-fields-meta.test.js
// ٢٨ ديسمبر (قرار 282180975): الأسماء على نسخة الدالة الواحدة clientprice —
//   loading_fee · unloading_fee · loading_detention · unloading_detention + متحمّليها.
// بيثبت:
//   ١) الثمانية موجودة في `meta.entities.operations.fields` (المصدر الوحيد للفورم العام)
//   ٢) المبالغ نوعها money ومربوطة بعملة العميل (c_cur) · والمتحمّلين قايمة من الإعدادات
//   ٣) الفورم العام بيعرضهم: الحقل مش computed ولا auto، والدور «operations» داخل في editDefault
//   ٤) النقلة بتحفظ وترجع الثمانية من المحرك، والمتحمّل بينزل على المكوّنات
//   ٥) الفورم مش متكوّد في الواجهة — الحقول من الـmeta، وapp.js فيه بس شاشة إعدادات العمولة
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const M = require('../meta');
const KEYS = ['loading_fee', 'unloading_fee', 'loading_detention', 'unloading_detention'];
const BEARERS = KEYS.map((k) => k + '_bearer');
const ALL = KEYS.concat(BEARERS);
const fld = (k) => (M.entities.operations.fields || []).find((f) => f.k === k) || null;

console.log('— ١) الثمانية في حقول النقلة —');
for (const k of ALL) ok(!!fld(k), 'موجود في operations: ' + k);

console.log('— ٢) الأنواع والقوايم —');
const REF = fld('c_overnight');   // الحقل المرجعي القديم لنفس النوع
for (const k of KEYS) {
  const f = fld(k);
  eq(f && f.t, 'money', 'مبلغ: ' + k);
  eq(f && f.cur, REF && REF.cur, 'نفس اتفاق العملة بتاع c_overnight: ' + k);
}
for (const k of BEARERS) {
  const f = fld(k);
  eq(f && f.t, 'select', 'قايمة: ' + k);
  eq(f && f.opts, 'component_bearers', 'اختيارات المتحمّل من قايمة الإعدادات: ' + k);
}

console.log('— ٣) الفورم العام بيعرضهم —');
const def = M.entities.operations;
const editOf = (k) => { const f = fld(k); return (f.edit || def.editDefault || def.update || []).join(','); };
for (const k of ALL) { const f = fld(k); ok(!f.computed && !f.auto, 'حقل قابل للكتابة (مش محسوب): ' + k); }
for (const k of KEYS) eq(editOf(k), editOf('c_overnight'), 'نفس صلاحية c_overnight: ' + k);
for (const k of BEARERS) ok(editOf(k).indexOf('operations') >= 0, 'الأوبريشن يقدر يحدد المتحمّل: ' + k);

console.log('— ٤) النقلة بتحفظ وترجع الثمانية —');
{
  const DIR = '/tmp/dz-ops-fields-meta';
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
  try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
  try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
  const D = require('../db'); const K = require('../compute');
  const ins = (t, o) => { const k = Object.keys(o); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])).lastInsertRowid; };
  ins('parties', { code: 'CL1', name: 'عميل تجربة', type: 'عميل' });
  ins('offers', { code: 'OF1', client: 'CL1', calc: 'بالطن', unit_price: 1500, qty_plan: 30, tons: 30, date: '2026-12-28' });
  const vals = { loading_fee: 300, unloading_fee: 450, loading_detention: 500, unloading_detention: 700, loading_fee_bearer: 'العميل', unloading_fee_bearer: 'الشركة', loading_detention_bearer: 'العميل', unloading_detention_bearer: 'المورد' };
  ins('operations', Object.assign({ code: 'OP1', offer: 'OF1', calc: 'بالطن', c_rate: 1500, s_rate: 1000, tons: 30, qty_plan: 30, status: 'جارية' }, vals));
  D.bump();
  const o = (K.computeAll().R.operations || []).find((x) => x.code === 'OP1') || {};
  for (const k of ALL) eq(o[k], vals[k], 'رجعت من المحرك: ' + k);
  const four = (o.cp_components || []).filter((c) => KEYS.includes(c.key));
  eq(four.length, 4, 'الأربعة ظهروا كمكوّنات');
  eq(four.filter((c) => c.bearer === 'client').length, 2, 'بندين على العميل بس');
  eq(four.filter((c) => c.bearer === 'client').reduce((t, c) => t + c.value, 0), 800, 'الداخل في سعر العميل ٣٠٠ + ٥٠٠ = ٨٠٠');
}

console.log('— ٥) الطلب والعرض وحقول الواجهة —');
for (const k of ALL) ok(!(M.entities.offers.fields || []).some((f) => f.k === k), 'مش في حقول العرض: ' + k);
{
  // الفورم العام بيرندر من الـmeta — الحقول مش مكتوبة بإيد جوه فورم النقل.
  // الظهور الوحيد المسموح في app.js هو شاشة إعدادات العمولة (component_bearers / qBear / set-h).
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const bad = [];
  app.split('\n').forEach((line, i) => {
    if (!ALL.some((k) => line.indexOf(k) >= 0)) return;
    const settingsScreen = /component_bearers|qBear|set-h|price_component_bearers/.test(line);
    if (!settingsScreen) bad.push((i + 1) + ': ' + line.trim().slice(0, 80));
  });
  ok(bad.length === 0, 'الحقول مش متكوّدة في فورم النقل (بس شاشة الإعدادات)', bad.slice(0, 3));
}

console.log(fails ? ('\nFAILED ' + fails) : '\nALL OK');
process.exit(fails ? 1 : 0);
