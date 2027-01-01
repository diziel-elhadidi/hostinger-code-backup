'use strict';
// 2026-12-24 (أمر-٣٠٥ + تعليمات محمد): مسار الموافقة على شروط الخدمة كامل —
// تسجيل جديد (terms_need=1) ← /api/me ← موافقة ← إنشاء طلب. البوابة تمنع إنشاء الطلبات بس.
// النداءات بتتادي على هاندلر السيرفر في-العملية (نفس ما بيوصله السوكت) — مفيش سوكت ولا شبكة.
const H = require('./_harness');
H.prepare('termsgate');
process.env.COOKIE_SECURE = '0';
process.env.DZ_STAGING_NO_JOBS = '1';
const D = require('../db');
const crypto = require('node:crypto');
const { Readable, Writable } = require('node:stream');
const { server } = require('../server');
let fails = 0, passes = 0;
const ok = (c, m, got) => { console.log((c ? '✓ ' : '✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (c) passes++; else fails++; };
const handler = server.listeners('request')[0];
let jar = {};
function mkReq(method, p, body) {
  const r = new Readable({ read() {} });
  r.push(body === undefined ? null : Buffer.from(JSON.stringify(body))); r.push(null);
  r.method = method; r.url = p;
  r.headers = { host: 'probe.local', 'content-type': 'application/json', 'x-requested-with': 'app', 'x-app-area': 'client', cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ') };
  r.socket = { remoteAddress: '127.0.0.1', encrypted: false, destroy() {} }; r.connection = r.socket;
  return r;
}
function call(method, p, body) {
  return new Promise((resolve) => {
    const req = mkReq(method, p, body);
    const chunks = [];
    const res = new Writable({ write(c, e, cb) { chunks.push(Buffer.from(c)); cb(); } });
    res.statusCode = 200; res._h = {};
    res.setHeader = (k, v) => { res._h[String(k).toLowerCase()] = v; };
    res.getHeader = (k) => res._h[String(k).toLowerCase()];
    res.removeHeader = (k) => { delete res._h[String(k).toLowerCase()]; };
    res.writeHead = (s, h) => { res.statusCode = s; if (h) for (const k of Object.keys(h)) res.setHeader(k, h[k]); return res; };
    let done = false;
    const fin = () => { if (done) return; done = true;
      const sc = res._h['set-cookie'];
      if (sc) for (const c of [].concat(sc)) { const kv = String(c).split(';')[0]; const i = kv.indexOf('='); if (i > 0) jar[kv.slice(0, i)] = kv.slice(i + 1); }
      const txt = Buffer.concat(chunks).toString('utf8'); let j = null; try { j = JSON.parse(txt); } catch (e) {}
      resolve({ status: res.statusCode, j });
    };
    res.on('finish', fin); res.on('close', fin); setTimeout(fin, 15000);
    try { handler(req, res); } catch (e) { res.statusCode = 599; fin(); }
  });
}
function mkUser(username, role, termsNeed) {
  const pw = 'Qa!' + crypto.randomBytes(9).toString('base64url'); const h = D.hashPw(pw);
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,perms,must_change,active,created_at,terms_need) VALUES(?,?,?,?,?,NULL,0,1,?,?)").run(username, 'مستخدم اختبار', role, h.salt, h.hash, D.now(), termsNeed).lastInsertRowid);
  return { id, pw };
}
(async () => {
  // ---- ١) متقدم جديد: التسجيل من مسار مش بيبعت accept_terms ⇒ terms_need=1
  const a = mkUser('termsgate-app', 'applicant', 1);
  D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,status,created_at) VALUES(?,?,?,?,?,?)").run(a.id, 'client', 'متقدم اختبار', '01000000301', 'قيد المراجعة', D.now());
  jar = {};
  const li = await call('POST', '/api/login', { username: 'termsgate-app', password: a.pw, remember: 1 });
  ok(li.status === 200, 'المتقدم بيدخل بجلسة (login 200)', li);

  const me = await call('GET', '/api/me/onboarding');
  ok(me.status === 200, '/api/me للمتقدم شغال (مش مقفول بالبوابة)', { s: me.status, j: me.j });

  const mq1 = await call('POST', '/api/me/requests', {});
  ok(mq1.status === 403 && mq1.j && mq1.j.need_terms_accept === true, 'طلب المتقدّم /api/me/requests مرفوض 403 قبل الموافقة', { s: mq1.status, j: mq1.j });
  const rq1 = await call('POST', '/api/portal/requests', {});
  ok(rq1.status === 403 && rq1.j && rq1.j.need_terms_accept === true, 'إنشاء طلب مرفوض 403 + need_terms_accept قبل الموافقة', { s: rq1.status, j: rq1.j });

  // 2026-12-24: البوابة القانونية (guards.verifyGate) بتسبق بوابة الشروط في الموزّع، فلو فيه نص قانوني
  // معلّق للحساب لازم يتقبل الأول — ده ترتيب الشاشات الحقيقي، مش استثناء للتيست.
  await call('POST', '/api/legal/accept', { all: true });
  const acc = await call('POST', '/api/terms/accept', { accept: true });
  ok(acc.status === 200 && acc.j && acc.j.ok === true, 'المتقدم يقدر يوافق على الشروط وهو تحت المراجعة', { s: acc.status, j: acc.j });
  const row = D.db.prepare('SELECT COUNT(*) c FROM terms_accept WHERE user_id=?').get(a.id);
  ok(Number(row.c) === 1, 'الموافقة اتسجلت في terms_accept', row);
  const flag = D.db.prepare('SELECT terms_need FROM users WHERE id=?').get(a.id);
  ok(Number(flag.terms_need) === 0, 'terms_need اتصفّر بعد الموافقة', flag);

  const rq2 = await call('POST', '/api/portal/requests', {});
  ok(!(rq2.j && rq2.j.need_terms_accept), 'بعد الموافقة مفيش بوابة شروط على إنشاء الطلب', { s: rq2.status, j: rq2.j });

  // ---- ٢) عميل معتمد (portal) بterms_need=1: نفس البوابة على إنشاء الطلبات بس
  const c = mkUser('termsgate-portal', 'portal', 1);
  jar = {};
  const li2 = await call('POST', '/api/login', { username: 'termsgate-portal', password: c.pw, remember: 1 });
  await call('POST', '/api/legal/accept', { all: true });   // نفس ترتيب الشاشات: القانوني قبل الشروط (حساب البوابة كمان)
  ok(li2.status === 200, 'العميل المعتمد بيدخل', li2);
  const rq3 = await call('POST', '/api/portal/requests', {});
  ok(rq3.status === 403 && rq3.j && rq3.j.need_terms_accept === true, 'العميل المعتمد: إنشاء طلب مرفوض لحد الموافقة', { s: rq3.status, j: rq3.j });
  const of1 = await call('POST', '/api/portal/requests/JR-NONE/offers/1', {});
  ok(of1.status === 403 && of1.j && of1.j.need_terms_accept === true, 'قبول عرض ناقل مرفوض 403 قبل الموافقة', { s: of1.status, j: of1.j });
  const acc2 = await call('POST', '/api/terms/accept', { accept: true });
  ok(acc2.status === 200, 'العميل المعتمد بيوافق من نفس المسار', { s: acc2.status, j: acc2.j });
  const rq4 = await call('POST', '/api/portal/requests', {});
  ok(!(rq4.j && rq4.j.need_terms_accept), 'بعد الموافقة البوابة بترفع والقرار بيرجع لمسار الطلبات نفسه', { s: rq4.status, j: rq4.j && rq4.j.error });

  // ---- ٣) البوابة مش بتقفل باقي النداءات: /api/meta بيفتح لأي جلسة
  const mt = await call('GET', '/api/meta');
  ok(mt.status === 200, '/api/meta مفتوح (البوابة مش على كل نداء)', mt.status);

  console.log('TERMS-GATE-PATH: ' + passes + ' passed, ' + fails + ' failed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ ' + (e && e.stack || e)); console.log('TERMS-GATE-PATH: FAILED'); process.exit(1); });
