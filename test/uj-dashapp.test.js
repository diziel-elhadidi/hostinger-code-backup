'use strict';
// INFRA-DASHAPP-MISSING — /dash-app.js كان ناقص: private/dash.html بيحمّله ومفيش ملف ولا راوت، فالصفحة هيكل فاضي.
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'private', 'dash.html'), 'utf8');
const appPath = path.join(ROOT, 'public', 'dash-app.js');

t('الصفحة بتحمّل /dash-app.js', () => { ok(/<script src="\/dash-app\.js/.test(html), 'الصفحة مش بتحمّل الملف'); });
t('الملف موجود', () => { ok(fs.existsSync(appPath), 'public/dash-app.js مش موجود'); });
t('بيقرا من راوتات موجودة فعلاً (مش راوت مخترع)', () => {
  const js = fs.readFileSync(appPath, 'utf8');
  for (const r of ['dashboard/summary', 'dashboard/items', 'dashboard/item/']) ok(js.indexOf(r) !== -1, 'مش بينادي ' + r);
  ok(!/api\/dash-app/.test(js), 'بينادي راوت مش موجود');
});
t('بيستهدف عناصر موجودة في الصفحة', () => {
  const js = fs.readFileSync(appPath, 'utf8');
  const ids = new Set([...html.matchAll(/id="([A-Za-z0-9_-]+)"/g)].map(m => m[1]));
  for (const id of ['kpis', 'body', 'q', 'f-section', 'f-status']) ok(ids.has(id), 'الصفحة مفيهاش #' + id);
  ok(js.indexOf("'kpis'") !== -1 && js.indexOf("'body'") !== -1, 'الملف مش بيربط العناصر');
});
t('قراءة بس — مفيش أي كتابة من الشاشة', () => {
  const js = fs.readFileSync(appPath, 'utf8');
  ok(!/method:\s*'(POST|PUT|DELETE)'/.test(js), 'فيه كتابة من الشاشة');
});
console.log('\nuj-dashapp: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
