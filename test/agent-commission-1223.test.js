'use strict';
// ============================================================================
// نسبة عمولة الوكيل إعداد واحد (قرار محمد ٢٣ ديسمبر ٢٠٢٦: الافتراضي ٢٪)
//   node test/agent-commission-1223.test.js
// بيثبت تلات حاجات: النسبة بتتقرا من الإعداد (مش رقم مكتوب)، الصفحتين بيعرضوا
// القيمة من الإعداد، والـoverride بتاع النقلة بيغلب الإعداد.
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-agentcomm-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME = path.join(DIR, 'home'); fs.mkdirSync(HOME, { recursive: true });
process.env.NODE_ENV = 'test'; process.env.DATA_DIR = DIR; process.env.HOME = HOME;
process.env.TMPDIR = BASE; process.env.BOOTFP_STORE = path.join(HOME, '.dz-security', 'bootfp.json');

const D = require('../db');
const PL = require('../pricelayer');
const TS = require('../tripsplit');
const PP = require('../pricepolicy');
const LP = require('../legalpct');

const setLayer = (v) => {
  const st = D.getSettings() || {};
  const pricing = Object.assign({}, st.pricing || {});
  const layer = Object.assign({}, pricing.sales_layer || {});
  if (v == null) delete layer.agent_commission_pct; else layer.agent_commission_pct = v;
  pricing.sales_layer = layer;
  D.setSetting('pricing', pricing);
};

test('الافتراضي ٢٪ — ومفيش نسبة مكتوبة في الحالات', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.agent_pct, 0.02);
  assert.strictEqual(r.agent_source, 'default');
  for (const k of PL.CASE_KEYS) assert.strictEqual(PL.DEFAULT_CASES[k].agent_pct, undefined, 'الحالة ' + k + ' فيها نسبة مكتوبة');
  assert.strictEqual(PL.agentCommission('single').percent, 2);
});

test('تغيير الإعداد لـ٣٪ بيغيّر الحساب فعلاً (والافتراضي مش رقم في الهوا)', () => {
  setLayer(0.02);
  const a = PL.splitPrice(10000, 'single', 8000, 0);
  assert.strictEqual(a.agent, 200);
  assert.strictEqual(a.agent_pct, 0.02);
  setLayer(0.03);
  const b = PL.splitPrice(10000, 'single', 8000, 0);
  assert.strictEqual(b.agent, 300);
  assert.strictEqual(b.agent_pct, 0.03);
  assert.strictEqual(PL.ratesFor('single').agent_source, 'settings');
  // اللي بيتغيّر هو ميزانية العربية: العميل بيدفع نفس السعر، وحصة الوكيل بتتخصم من الوعاء
  // (agent_from = price في الإعدادات الحالية) — مش بتتضاف على العميل.
  assert.strictEqual(a.cost_budget - b.cost_budget, 100, 'ميزانية العربية لازم تقل بقيمة الزيادة في حصة الوكيل');
  setLayer(null);
});

test('الـoverride بتاع النقلة بيغلب الإعداد', () => {
  D.db.prepare("INSERT INTO operations(code,status) VALUES('OP-AC-1','جاري التنفيذ')").run();
  setLayer(0.02);
  TS.setOverride('OP-AC-1', { agent_commission_pct: 5, reason: 'اتفاق خاص مع الوكيل' }, { username: 'tester' });
  const r = TS.resolve('OP-AC-1');
  assert.strictEqual(r.source, 'trip');
  assert.strictEqual(r.pct.agent_commission_pct, 0.05);
  const s = PL.splitPrice(10000, 'single', null, 0, { admin_pct: r.pct.admin_fee_pct, comm_pct: r.pct.diesel_margin_pct, agent_pct: r.pct.agent_commission_pct });
  assert.strictEqual(s.agent, 500);
  assert.strictEqual(TS.cfg().agent_commission_pct, 0.02, 'الإعداد نفسه ما اتغيّرش من override النقلة');
});

test('/terms/ بيعرض النسبة من الإعداد مش رقم مكتوب في القالب', () => {
  const tpl = fs.readFileSync(path.join(ROOT, 'templates', 'legal', 'terms.html'), 'utf8');
  assert.ok(tpl.includes('__AGENT_PCT__'), 'القالب لازم فيه علامة للنسبة');
  assert.ok(!/٢٪|2%|٣٪|3%/.test(tpl.slice(tpl.indexOf('عمولة الوكيل'), tpl.indexOf('عمولة الوكيل') + 400)), 'القالب فيه رقم مكتوب جنب الجملة');
  const h2 = LP.fill(tpl, { percent: 2 });
  assert.ok(h2.includes('٢٪'), 'الصفحة لازم تعرض ٢٪');
  assert.ok(!h2.includes('__AGENT_PCT'), 'مفيش علامة بتظهر على صفحة حية');
  // نفس السلسلة اللي السيرفر بيمشي فيها: الإعداد → pricelayer.agentCommission → legalpct.fill
  setLayer(0.03);
  const fromSettings = PL.agentCommission('single');
  assert.strictEqual(fromSettings.percent, 3, 'النسبة جاية من الإعداد');
  const h3 = LP.fill(tpl, fromSettings);
  assert.ok(h3.includes('٣٪') && !h3.includes('٢٪'), 'لو الإعداد ٣٪ الصفحة تعرض ٣٪');
  setLayer(null);
  // السيرفر لازم يربط الاتنين: /terms و/terms/ar بيعدّوا على legalFill
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.ok(srv.includes('const legalFill ='), 'legalFill معرّفة في server.js');
  assert.ok(/return res\.end\(legalFill\(fs\.readFileSync\(ft/.test(srv), 'راوت /terms بيستخدم legalFill');
  assert.ok(/let _h = legalFill\(fs\.readFileSync\(_fp/.test(srv), 'راوت /terms/ar بيستخدم legalFill');
  const h0 = LP.fill(tpl, null);
  assert.ok(!h0.includes('__AGENT_PCT') && h0.includes('ومش بتتضاف على العميل.'), 'من غير نسبة الجملة الأصلية تفضل سليمة');
});

test('/price-policy.html بياخد القيمة من الـAPI', () => {
  const page = fs.readFileSync(path.join(ROOT, 'public', 'price-policy.html'), 'utf8');
  assert.ok(page.includes("api('agent-commission')"), 'الصفحة بتنادي agent-commission');
  assert.ok(!/٢٪|2%/.test(page), 'الصفحة فيها رقم مكتوب');
  setLayer(0.025);
  const info = PP.agentCommissionInfo();
  assert.strictEqual(info.percent, 2.5);
  assert.strictEqual(info.text_ar, '٢٫٥٪');
  assert.strictEqual(info.setting, 'pricing.sales_layer.agent_commission_pct');
  setLayer(null);
});

test('الكتابة من الـAPI بتحفظ النسبة ككسر وبتشيل القيمة القديمة على الحالة', () => {
  // حالة قديمة متخزّنة بـ٣٪ كانت هتغلب الإعداد الجديد بصمت
  const st = D.getSettings() || {};
  const pricing = Object.assign({}, st.pricing || {});
  const layer = Object.assign({}, pricing.sales_layer || {});
  layer.cases = Object.assign({}, layer.cases || {}, { single: { admin_pct: 0.12, comm_pct: 0.05, agent_pct: 0.03 } });
  delete layer.agent_commission_pct;
  pricing.sales_layer = layer;
  D.setSetting('pricing', pricing);
  assert.strictEqual(PL.ratesFor('single').agent_pct, 0.03, 'القيمة القديمة كانت شغالة');
  const out = PP.setAgentCommission({ percent: 2 }, { username: 'tester' });
  assert.strictEqual(out.after.percent, 2);
  assert.ok(out.cleared_cases.includes('single'));
  assert.strictEqual(PL.ratesFor('single').agent_pct, 0.02, 'الإعداد بقى هو الحاكم');
  assert.strictEqual(D.getSettings().pricing.sales_layer.agent_commission_pct, 0.02, 'متخزّن ككسر مش كنص');
  assert.strictEqual(D.getSettings().pricing.sales_layer.cases.single.agent_pct, undefined);
});
