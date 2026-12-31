'use strict';
// ============================================================================
// COMPUTE-SCOPE-400 — عمود مش موجود في where = ٤٠٠ «عمود غير معروف» مش ٥٠٠
//   node test/compute-scope-400.test.js
//
// البند: طلب النطاق (?scope) بعمود مش موجود كان بيوصل كـno such column (٥٠٠)،
// واللي بيدوّر على عيب في السيرفر بيضيع وقته. التيست بينادي compute.computeAll
// الحقيقية بنطاق فيه عمود غلط ويتأكد إنها بترمي ٤٠٠، وإن النطاق السليم شغال.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-cscope');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const K = require('../compute');

const grab = (fn) => { try { return { ok: true, v: fn() }; } catch (e) { return { ok: false, e }; } };

t('نطاق سليم (عمود موجود) بيرجع بيانات من غير رمي', () => {
  const r = grab(() => K.computeAll({ scope: { entity: 'operations', where: { status: 'جاري التنفيذ' }, limit: 5 } }));
  ok(r.ok, 'النطاق السليم رمى: ' + (r.e && r.e.message));
  ok(r.v && r.v.R && Array.isArray(r.v.R.operations), 'مفيش عمليات في النتيجة');
});

t('عمود مش موجود بيرمي ٤٠٠ «عمود غير معروف»', () => {
  const r = grab(() => K.computeAll({ scope: { entity: 'operations', where: { foo_bar: 'x' }, limit: 5 } }));
  ok(!r.ok, 'العمود الغلط عدّى من غير رمي');
  ok(r.e.status === 400, 'الحالة ' + r.e.status + ' مش ٤٠٠');
  ok(/عمود غير معروف/.test(String(r.e.message)), 'الرسالة مش «عمود غير معروف»: ' + r.e.message);
});

t('اسم عمود فيه رموز غريبة بيرمي ٤٠٠ من غير ما يلمس SQL', () => {
  const r = grab(() => K.computeAll({ scope: { entity: 'operations', where: { 'x; DROP TABLE operations': 1 }, limit: 5 } }));
  ok(!r.ok, 'الاسم الغريب عدّى');
  ok(r.e.status === 400, 'الحالة ' + r.e.status + ' مش ٤٠٠');
  const still = D.db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name='operations'").get();
  ok(still.c === 1, 'جدول العمليات اتأثر');
});

t('كيان مش معروف بيرمي رسالة واضحة', () => {
  const r = grab(() => K.computeAll({ scope: { entity: 'no_such_entity', limit: 5 } }));
  ok(!r.ok, 'الكيان الغلط عدّى');
  ok(/كيان غير معروف/.test(String(r.e.message)), 'الرسالة مش واضحة: ' + r.e.message);
});

t('الحد الأقصى للصفوف بيتقصّ (مفيش limit مفتوح)', () => {
  const r = grab(() => K.computeAll({ scope: { entity: 'operations', limit: 100000 } }));
  ok(r.ok, 'النطاق رمى: ' + (r.e && r.e.message));
  ok((r.v.R.operations || []).length <= 2000, 'الحد الأقصى مش متطبّق: ' + (r.v.R.operations || []).length);
});

t('النداء من غير نطاق لسه شغال زي الأول (مفيش كسر)', () => {
  const r = grab(() => K.computeAll());
  ok(r.ok, 'النداء الكامل رمى: ' + (r.e && r.e.message));
  ok(r.v && r.v.maps && r.v.maps.ops, 'الخرايط ناقصة');
});

console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
  console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
process.exit(fail ? 1 : 0);
