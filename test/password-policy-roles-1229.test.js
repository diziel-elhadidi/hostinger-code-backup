'use strict';
// test/password-policy-roles-1229.test.js — سياسة كلمة المرور حسب الدور (٢٩ ديسمبر ٢٠٢٦، أمر main + قرار محمد)
// فريق ديزل (staff/owner/agent) ١٢ حرفًا · عميل/سواق/شريك ٦ · الرسالة تقول حد الدور · /api/me/password ⇒ 404
const fs = require('node:fs');
const path = require('node:path');
const DIR = require('./_drill').mk('pwpol-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const { server } = require('../server');
const D = require('../db');
const PW = require('../password');
const { Readable } = require('node:stream');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const call = (method, url, body, cookie) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', accept: 'application/json', 'x-requested-with': 'app', 'content-type': 'application/json', 'content-length': String(payload.length) };
  if (cookie) req.headers.cookie = cookie;
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0; const setc = [];
  const res = { statusCode: 200, setHeader: (k, v) => { if (String(k).toLowerCase() === 'set-cookie') setc.push(v); }, getHeader: () => undefined, removeHeader: () => {},
    writeHead: (s, h) => { status = s; if (h) for (const k of Object.keys(h)) if (k.toLowerCase() === 'set-cookie') setc.push(h[k]); },
    write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, setc, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, setc: [], body: 'THROW ' + e.message }); }
});
const mkUser = (username, role, pw) => { const h = D.hashPw(pw); D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change,is_test,created_at) VALUES(?,?,?,?,?,1,0,0,?)").run(username, username, role, h.salt, h.hash, new Date().toISOString()); };
const login = async (username, pw) => { const r = await call('POST', '/api/login', { username, password: pw }); const m = /sid=[^;]+/.exec((r.setc || []).map((c) => String(c).split(';')[0]).join('; ') || ''); return { status: r.status, cookie: m ? m[0] : '' }; };

(async () => {
  // ٠) وحدة السياسة نفسها
  ok(PW.STAFF_MIN === 12 && PW.USER_MIN === 6, 'الحدود: ستاف ١٢ · غير ستاف ٦', PW.STAFF_MIN + '/' + PW.USER_MIN);
  ok(PW.isStaffRole('operations') && PW.isStaffRole('admin') && PW.isStaffRole('agent'), 'ستاف: operations · admin · agent', '');
  ok(!PW.isStaffRole('portal') && !PW.isStaffRole('driver') && !PW.isStaffRole('applicant'), 'غير ستاف: portal · driver · applicant', '');
  ok(!!PW.weakReason('Zx7Qm2Lp9V', { staff: true }), 'ستاف بـ١٠ ⇒ مرفوض في الوحدة', '');
  ok(!PW.weakReason('Kx9Tq2', { staff: false }), 'شريك بـ٦ ⇒ مقبول في الوحدة', PW.weakReason('Kx9Tq2', { staff: false }));

  const S0 = 'OldStaffPass-2026x', P0 = 'OldPartPass-2026x', A0 = 'OldAgentPass-2026x';
  mkUser('pw.staff', 'operations', S0);
  mkUser('pw.partner', 'portal', P0);
  mkUser('pw.agent', 'agent', A0);
  const s = await login('pw.staff', S0); ok(s.status === 200 && !!s.cookie, 'دخول ستاف', s.status);
  const pt = await login('pw.partner', P0); ok(pt.status === 200 && !!pt.cookie, 'دخول شريك', pt.status);
  const ag = await login('pw.agent', A0); ok(ag.status === 200 && !!ag.cookie, 'دخول وكيل', ag.status);

  // ١) ستاف بـ١٠ ⇒ 400 برسالة ١٢
  let r = await call('POST', '/api/password', { old: S0, new: 'Zx7Qm2Lp9V' }, s.cookie);
  ok(r.status === 400, 'ستاف بـ١٠ حروف ⇒ 400', r.status);
  ok(/12/.test(r.body), 'رسالة الرفض تقول ١٢ للستاف', r.body.slice(0, 90));

  // ٢) شريك بـ١٠ ⇒ 200
  r = await call('POST', '/api/password', { old: P0, new: 'Zx7Qm2Lp9V' }, pt.cookie);
  ok(r.status === 200, 'شريك بـ١٠ حروف ⇒ 200', r.status + ' ' + r.body.slice(0, 50));

  // ٣) ستاف بـ١٢ ⇒ 200
  r = await call('POST', '/api/password', { old: S0, new: 'Zx7Qm2Lp9Vr4' }, s.cookie);
  ok(r.status === 200, 'ستاف بـ١٢ حرفًا ⇒ 200', r.status + ' ' + r.body.slice(0, 50));

  // ٤) شريك بـ٦ ⇒ 200 · وبـ٥ ⇒ 400 برسالة ٦
  r = await call('POST', '/api/password', { old: P0, new: 'Kx9Tq2' }, pt.cookie);
  ok(r.status === 200, 'شريك بـ٦ حروف ⇒ 200', r.status + ' ' + r.body.slice(0, 50));
  r = await call('POST', '/api/password', { old: P0, new: 'Kx9Tq' }, pt.cookie);
  ok(r.status === 400 && /6/.test(r.body), 'شريك بـ٥ حروف ⇒ 400 برسالة ٦', r.status + ' ' + r.body.slice(0, 70));

  // ٥) وكيل = فريق ⇒ ١٢ (١٠ مرفوض)
  r = await call('POST', '/api/password', { old: A0, new: 'Zx7Qm2Lp9V' }, ag.cookie);
  ok(r.status === 400 && /12/.test(r.body), 'وكيل بـ١٠ حروف ⇒ 400 برسالة ١٢', r.status + ' ' + r.body.slice(0, 70));

  // ٦) /api/me/password ⇒ 404 مش 403
  r = await call('GET', '/api/me/password', null, s.cookie);
  ok(r.status === 404, 'GET /api/me/password ⇒ 404', r.status);
  r = await call('POST', '/api/me/password', { old: 'x', new: 'y' }, s.cookie);
  ok(r.status === 404, 'POST /api/me/password ⇒ 404', r.status);

  // ٧) الشاشة بتاخد نفس الرقم من السيرفر
  const meta = await call('GET', '/api/meta', null, s.cookie);
  ok(/"pw_min":\s*12/.test(meta.body), 'الميتا بترجّع pw_min=12 للستاف', meta.body.length);

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
