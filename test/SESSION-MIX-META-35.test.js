'use strict';
// SESSION-MIX-META-35 — جلستان على نفس المتصفح (sid ستاف + csid بوابة):
//   /api/meta و/api/me لازم يرجّعوا نفس المستخدم، والهيدر x-app-area هو اللي بيحدد السطح.
// التيست ده بيقيس المصدر (مفيش سيرفر في بيئة التيست)، وبيقيس حيًّا لو DZ_LIVE=1.
const fs = require('node:fs');
const path = require('node:path');
let ok = 0, bad = 0;
const t = (name, cond) => { if (cond) { ok++; console.log('✓ ' + name); } else { bad++; console.log('✗ ' + name); } };

const ROOT = path.join(__dirname, '..');
const serverSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

// ١) getUser بياخد المنطقة من الهيدر لو مفيش area صريحة (وإلا الكاش بيحسم بالجلسة الغلط)
t('١) getUser بيقرا x-app-area لو مفيش area صريحة',
  /if \(area === undefined && req\) \{ try \{ area = String\(req\.headers\['x-app-area'\]/.test(serverSrc));

// ٢) الكاش لسه موجود (مشالوش) — الإصلاح مش بإلغاء الكاش
t('٢) كاش req._dzUser لسه في مكانه', /if \(req && req\._dzUser !== undefined\) return req\._dzUser;/.test(serverSrc));

// ٣) السطح بيتحدد من المسار أو المنطقة، والجلسة الأضيق بتتقدّم على مسارات الأطراف
t('٣) _pathExt لسه بيغطي me/portal/driver/agent', /const _pathExt = \/\^\\\/\(api\\\/\)\?\(portal\|driver\|agent\|me/.test(serverSrc));
t('٤) القاعدة: (_areaExt || _pathExt) ? (_extSess || _staffSess) : (_staffSess || _extSess)',
  /\(_areaExt \|\| _pathExt\) \? \(_extSess \|\| _staffSess\) : \(_staffSess \|\| _extSess\)/.test(serverSrc));

// ٥) SPA بيبعت المنطقة الحقيقية مش APP الفاضي على الموقع
t('٥) app.js فيه dzArea()', /function dzArea\(\)\{/.test(appSrc));
t('٦) هيدر X-App-Area بيستخدم dzArea()', /'X-App-Area': dzArea\(\)/.test(appSrc));
t('٧) مفيش هيدر فاضي قديم', !/'X-App-Area': \(typeof APP !== 'undefined' \? APP : ''\) \|\| ''/.test(appSrc));
t('٨) البوت بيحدد __dzArea من /api/me قبل أول meta', /window\.__dzArea = _rl === 'portal' \? 'client'/.test(appSrc));

// ٩) مسح الكوكي التانية في الدخول **مش** اتعمل (قرار main: الكوكيتين مقصودين)
t('٩) /api/login لسه مابيمسحش الكوكي التانية', !/login[\s\S]{0,4000}Max-Age=0[\s\S]{0,200}(csid|sid)=;/.test(serverSrc.slice(serverSrc.indexOf("p[0] === 'login'"), serverSrc.indexOf("p[0] === 'login'") + 6000)));

if (process.env.DZ_LIVE === '1') {
  const base = process.env.DZ_BASE || 'https://test.diziel.app';
  (async () => {
    const login = async (u) => {
      const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', Origin: base }, body: JSON.stringify({ username: u, password: 'QaDiziel2027' }) });
      const raw = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
      return raw.map((c) => c.split(';')[0]).join('; ');
    };
    const staff = await login('QA-SCREENS-ADMIN');
    const client = await login('01000000001');
    const both = staff + '; ' + client;
    const g = async (p, h) => { const r = await fetch(base + p, { headers: Object.assign({ 'X-Requested-With': 'app', Cookie: both }, h || {}) }); return { s: r.status, j: await r.json().catch(() => null) }; };
    const me = await g('/api/me');
    const metaNoHdr = await g('/api/meta');
    const metaClient = await g('/api/meta', { 'X-App-Area': 'client' });
    t('١٠) /api/me = portal', me.j && me.j.user && me.j.user.role === 'portal');
    t('١١) /api/meta من غير هيدر = ستاف (الأدمن مااتكسرش)', metaNoHdr.j && metaNoHdr.j.app === 'staff');
    t('١٢) /api/meta + x-app-area=client = client', metaClient.j && metaClient.j.app === 'client' && metaClient.j.portal === true);
  })().catch((e) => { bad++; console.log('✗ live: ' + e.message); }).finally(() => { console.log('\n' + ok + ' ✓ / ' + bad + ' ✗'); process.exit(bad ? 1 : 0); });
} else {
  console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
  process.exit(bad ? 1 : 0);
}
