'use strict';
// ============================================================================
// UJ-PLN-11 — تقرير المهام والإنتاجية لكل موظف
//   node test/uj-pln-11.test.js
//
// العيب اللي بيتقفل: kpi.js:307 taskProductivity + public/kpiview.js بينادوا kpi/tasks،
// بس 'kpi' مش في _allowedBase فبيرجع !!E.kpi = false — الشاشة مختفية من القايمة ومن هب
// التقارير لكل الأدوار المسموح لها في kpi.js:370.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { loadAllowed, tilesFor } = require('./_navgate');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const g = loadAllowed(ROOT);
const app = g.src;
const kpiSrc = fs.readFileSync(path.join(ROOT, 'kpi.js'), 'utf8');

const listOf = (src, name) => {
  const m = src.match(new RegExp('const ' + name + " = \\[([^\\]]*)\\]"));
  ok(m, 'قايمة ' + name + ' مش موجودة');
  return m[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean);
};

t('الأدمن والتشغيل والمحاسب والمبيعات بيشوفوا المؤشرات', () => {
  for (const role of ['admin', 'executive', 'operations', 'accountant', 'sales', 'data']) ok(g.allowed({ role })('kpi'), role);
});
t('مدير التشغيل (ops_mgr) بيشوفها', () => ok(g.allowed({ role: 'operations', role_full: 'ops_mgr' })('kpi')));
t('السواق والعميل مش بيشوفوها', () => {
  ok(!g.allowed({ role: 'driver' })('kpi'), 'driver');
  ok(!g.allowed({ role: 'client' })('kpi'), 'client');
});
t('قايمة أدوار الواجهة مطابقة لـ READ_ROLES في kpi.js', () => {
  const srv = listOf(kpiSrc, 'READ_ROLES');
  const ui = listOf(app, 'RPT_READ_ROLES');
  ok(srv.join(',') === ui.join(','), 'السيرفر: ' + srv.join(',') + ' · الواجهة: ' + ui.join(','));
});
t('أدوار fullRole للمؤشرات مطابقة للسيرفر', () => {
  const srvLine = kpiSrc.split('\n').find((l) => l.includes("'partner_owner'") && l.includes('fullRole'));
  ok(srvLine, 'سطر fullRole مش موجود في kpi.js');
  const srv = (srvLine.match(/\[([^\]]*)\]/) || [])[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean);
  const uiM = app.match(/RPT_FULL = \{ collect: \[[^\]]*\], kpi: \[([^\]]*)\]/);
  ok(uiM, 'RPT_FULL.kpi مش موجود في الواجهة');
  const ui = uiM[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean);
  ok(srv.sort().join(',') === ui.sort().join(','), 'السيرفر: ' + srv.join(',') + ' · الواجهة: ' + ui.join(','));
});
t('بطاقة «المؤشرات والتقارير» في هب التقارير للتشغيل', () => {
  const tiles = tilesFor(app, g.allowed({ role: 'operations' })).map((x) => x[0]);
  ok(tiles.includes('kpi'), 'البطاقة مش ظاهرة: ' + tiles.join(','));
});
t('تقرير إنتاجية الموظفين موجود على السيرفر ومتوصل', () => {
  ok(kpiSrc.includes('taskProductivity'), 'kpi.js: taskProductivity مش موجود');
  ok(kpiSrc.includes("p[1] === 'tasks'"), 'مسار kpi/tasks مش موجود');
  const view = fs.readFileSync(path.join(ROOT, 'public', 'kpiview.js'), 'utf8');
  ok(view.includes('kpi/tasks'), 'kpiview.js مش بينادي kpi/tasks');
});

console.log('\nuj-pln-11: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
