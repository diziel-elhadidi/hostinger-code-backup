'use strict';
// ============================================================================
// UJ-OPS-12 — قائمة التحصيلات متاحة من ناحية التشغيل بفترة
//   node test/uj-ops-12.test.js
//
// العيب اللي بيتقفل: `_allowedBase` في public/app.js كانت بتقع على !!E[k] في آخرها،
// ومفيش كيان اسمه collect — فـ«التحصيل» كان مختفي من القايمة ومن هب التقارير لكل الأدوار
// حتى اللي السيرفر بيسمح لهم (collect.js:243 READ_ROLES + fullRole).
// التيست بيثبت: الأوبريشن/مدير التشغيل/الأدمن بيشوفوا الشاشة والبطاقة، والسواق والمتدرب لأ.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { loadAllowed, tilesFor } = require('./_navgate');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const g = loadAllowed(ROOT);

t('الأوبريشن بيشوف شاشة «التحصيل»', () => ok(g.allowed({ role: 'operations' })('collect')));
t('مدير التشغيل (role_full=ops_mgr) بيشوفها', () => ok(g.allowed({ role: 'operations', role_full: 'ops_mgr' })('collect')));
t('الأدمن والتنفيذي بيشوفوها', () => {
  ok(g.allowed({ role: 'admin' })('collect'), 'admin');
  ok(g.allowed({ role: 'executive' })('collect'), 'executive');
});
t('السواق مش بيشوفها', () => ok(!g.allowed({ role: 'driver' })('collect')));
t('المدقق (reviewer) مش بيشوفها', () => ok(!g.allowed({ role: 'reviewer' })('collect')));
t('السكرتارية/الأدوار الغريبة مش بتشوفها', () => ok(!g.allowed({ role: 'applicant' })('collect')));

t('بطاقة «التحصيل» بتظهر في هب التقارير للأوبريشن', () => {
  const allowed = g.allowed({ role: 'operations' });
  const tiles = tilesFor(g.src, allowed).map((x) => x[0]);
  ok(tiles.includes('collect'), 'البطاقة مش ظاهرة: ' + tiles.join(','));
});
t('الشاشة نفسها متحمّلة في index.html', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  ok(html.includes('/collectview.js'), 'collectview.js مش متحمّل');
});
t('الراوتر بيفتح #/collect', () => {
  ok(g.src.includes("k === 'collect'") && g.src.includes('window.pageCollect'), 'راوتر التحصيل مش موجود');
});

console.log('\nuj-ops-12: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
