'use strict';
// PROD-STATIC-LEGAL-BYPASS — طلب حقيقي على مسارات القانون من السيرفر، ومفيش HTML خام في الجذر الاستاتيكي.
//   node test/prod-static-legal-bypass-sharp.test.js
const H = require('./_evharness').boot('legal2');
const fs = require('node:fs'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
(async () => {
  const C = H.sess(H.user('qa-legal', 'admin'));   // البوابة بتقفل البيئة على أي طلب من غير جلسة موظف
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  let hits = [];
  try { hits = walk(path.join(ROOT, 'public')).filter((f) => /\.(html|htm)$/i.test(f)).filter((f) => /__ADDR/.test(fs.readFileSync(f, 'utf8'))); } catch (e) { hits = ['WALK_FAIL ' + e.message]; }
  H.ok('public/: مفيش HTML فيه __ADDR__ (الاستاتيكي مالوش حاجة يسربها)', hits.length === 0, hits.map((f) => path.relative(ROOT, f)).join(', '));
  H.ok('templates/legal/privacy.html موجود بره الجذر الاستاتيكي', fs.existsSync(path.join(ROOT, 'templates', 'legal', 'privacy.html')));
  H.ok('templates/legal/terms.html موجود بره الجذر الاستاتيكي', fs.existsSync(path.join(ROOT, 'templates', 'legal', 'terms.html')));

  const r = await H.call('GET', '/privacy.html', { cookie: C });
  H.ok('/privacy.html = 200 من Node', r.status === 200, r.status + ' ' + String(r.body).slice(0, 80));
  H.ok('/privacy.html مفيهوش __ADDR__', String(r.body).indexOf('__ADDR__') < 0, String(r.body).slice(0, 160));
  H.ok('/privacy.html بيرجع برؤوس Node (Cache-Control: no-cache)', String(r.headers['Cache-Control'] || '') === 'no-cache', r.headers['Cache-Control']);

  const t = await H.call('GET', '/terms.html', { cookie: C });
  H.ok('/terms.html = 200 ومفيهوش __ADDR__', t.status === 200 && String(t.body).indexOf('__ADDR__') < 0, t.status);

  const p = await H.call('GET', '/privacy', { cookie: C });
  H.ok('/privacy (المسار النضيف) = 200 ومفيهوش __ADDR__', p.status === 200 && String(p.body).indexOf('__ADDR__') < 0, p.status);
  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
