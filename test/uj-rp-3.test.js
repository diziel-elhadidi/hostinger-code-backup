'use strict';
// ============================================================================
// UJ-RP-3 — تقرير نسبة التحصيل لكل عميل
//   node test/uj-rp-3.test.js
//
// العيب اللي بيتقفل: المحاسب ومدير الحسابات (collect.js:243 READ_ROLES + fullRole)
// مسموح لهم على السيرفر، بس الشاشة كانت مختفية من القايمة ومن هب التقارير في الواجهة.
// التيست بيثبت كمان إن قايمة الأدوار في الواجهة مطابقة للسيرفر (مصدر الحقيقة) — لو حد
// عدّل واحدة بس، التيست بيفشل.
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
const collectSrc = fs.readFileSync(path.join(ROOT, 'collect.js'), 'utf8');

const listOf = (src, name) => {
  const m = src.match(new RegExp('const ' + name + " = \\[([^\\]]*)\\]"));
  ok(m, 'قايمة ' + name + ' مش موجودة');
  return m[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean);
};

t('المحاسب بيشوف تقرير التحصيل', () => ok(g.allowed({ role: 'accountant' })('collect')));
t('مدير الحسابات (acc_mgr) ومدير المالية (fin_mgr) بيشوفوه', () => {
  ok(g.allowed({ role: 'accountant', role_full: 'acc_mgr' })('collect'), 'acc_mgr');
  ok(g.allowed({ role: 'accountant', role_full: 'fin_mgr' })('collect'), 'fin_mgr');
});
t('المبيعات بتشوفه (collect.js:243)', () => ok(g.allowed({ role: 'sales' })('collect')));
t('السواق والعميل مش بيشوفوه', () => {
  ok(!g.allowed({ role: 'driver' })('collect'), 'driver');
  ok(!g.allowed({ role: 'client' })('collect'), 'client');
});
t('قايمة أدوار الواجهة مطابقة لـ READ_ROLES في collect.js', () => {
  const srv = listOf(collectSrc, 'READ_ROLES');
  const ui = listOf(app, 'RPT_READ_ROLES');
  ok(srv.join(',') === ui.join(','), 'السيرفر: ' + srv.join(',') + ' · الواجهة: ' + ui.join(','));
});
t('أدوار fullRole في الواجهة مطابقة للسيرفر', () => {
  const srvLine = collectSrc.split('\n').find((l) => l.includes("'partner_owner'") && l.includes('fullRole'));
  ok(srvLine, 'سطر fullRole مش موجود في collect.js');
  const srv = (srvLine.match(/\[([^\]]*)\]/) || [])[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean);
  const uiM = app.match(/RPT_FULL = \{ collect: \[([^\]]*)\]/);
  ok(uiM, 'RPT_FULL.collect مش موجود في الواجهة');
  const ui = uiM[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean);
  ok(srv.sort().join(',') === ui.sort().join(','), 'السيرفر: ' + srv.join(',') + ' · الواجهة: ' + ui.join(','));
});
t('بطاقة «التحصيل» في هب التقارير للمحاسب', () => {
  const tiles = tilesFor(app, g.allowed({ role: 'accountant' })).map((x) => x[0]);
  ok(tiles.includes('collect'), 'البطاقة مش ظاهرة: ' + tiles.join(','));
});
t('المسار GET /api/collect/rate موجود ومتوصّل', () => {
  ok(collectSrc.includes("p[1] === 'rate'"), 'مسارات collect.js');
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(server.includes("p[0] === 'collect' ? EXT_COLLECT"), 'collect مش متوصل في server.js');
});

console.log('\nuj-rp-3: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
