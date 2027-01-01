'use strict';
// UJ-PORTAL-35 — readBody كانت بتقرا الجسم مرتين، فكل كتابة في /api/portal غير الخطط كانت بتعلّق.
//   الدليل: الكتابة بترجّع في أقل من ثانية، والجسم بيتقرا مرة واحدة، والجسم المخزّن على الطلب واحد.
//   node test/uj-portal-35-readbody-once.test.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');

let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('ok ' + l); } };

const DIR = require('./_drill').mk('portal35-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Gr!pass1234';

const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};

const D = require('../db');
const { server } = require('../server');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };

// كل نداء بيرجّع كمان: عدد مرات تسجيل مستمع 'data' على الطلب (قراءة الجسم) والزمن بالملي ثانية
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]);
  let dataRegs = 0; const _on = req.on.bind(req);
  req.on = function (ev, fn) { if (ev === 'data') dataRegs++; return _on(ev, fn); };
  req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const t0 = Date.now();
  const chunks = []; let status = 0; let done = false;
  const finish = (r) => { if (done) return; done = true; clearTimeout(tm); resolve(Object.assign({ ms: Date.now() - t0, dataRegs, cached: req._rb !== undefined && typeof req._rb.then === 'function' }, r)); };
  const tm = setTimeout(() => finish({ status: 0, body: 'TIMEOUT — النداء علّق' }), 1500);
  const res = {
    statusCode: 200, setHeader: () => { }, getHeader: () => undefined, removeHeader: () => { },
    writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); finish({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => { }, once: () => { }, emit: () => { },
  };
  try { server.emit('request', req, res); } catch (e) { finish({ status: 0, body: 'THROW ' + e.message }); }
});

(async () => {
  const PA = 'C-P35';
  ins('parties', { client_class: 'فرد', national_id: '29001011234540', code: PA, name: 'عميل البوابة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000051', email: 'p35@x.co', is_test: 0 });
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(PA);
  ins('attachments', { entity: 'parties', ref_code: PA, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const UA = Number(ins('users', { username: 'p35_a', name: 'عميل البوابة', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PA, email: 'p35@x.co', perms: JSON.stringify({ offers: true, accounts: true }) }).lastInsertRowid);
  const T = ses(UA, 'p35');

  // ١) كتابة في البوابة (مسار غير الخطط) — الجسم بيتقرا مرة واحدة والرد بييجي فورًا
  const w1 = await call('POST', '/api/portal/requests', T, { from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'رمل', trucks_needed: 1 });
  ok(w1.status !== 0, '١) الكتابة في /api/portal/requests رجّعت (مش معلّقة)', { status: w1.status, body: String(w1.body).slice(0, 80) });
  ok(w1.ms < 1000, '٢) الرد في أقل من ثانية', w1.ms + 'ms');
  ok(w1.dataRegs === 1, '٣) الجسم اتقرا مرة واحدة (مستمع data واحد)', w1.dataRegs);
  ok(w1.cached === true, '٤) الجسم المخزّن على الطلب موجود (req._rb)', w1.cached);

  // ٢) كتابة تانية على مسار مختلف — نفس الشرط
  const w2 = await call('POST', '/api/portal/plans', T, { name: 'خطة', from_place: 'القاهرة', to_place: 'طنطا', cargo: 'رمل', truck_type: 'تريلا فرش', tons: 20, frequency: 'مرة واحدة', next_date: '2027-01-05' });
  ok(w2.status !== 0 && w2.ms < 1000, '٥) كتابة الخطة رجّعت في أقل من ثانية', { status: w2.status, ms: w2.ms });
  ok(w2.dataRegs === 1, '٦) وقرأت الجسم مرة واحدة', w2.dataRegs);

  // ٣) قراءة (GET) — مفيش جسم يتقرا
  const g = await call('GET', '/api/portal/requests', T, null);
  ok(g.status !== 0 && g.ms < 1000, '٧) القراءة رجّعت في أقل من ثانية', { status: g.status, ms: g.ms });

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log(fails ? 'FAILED ' + fails : 'PASS ' + passes);
  process.exit(fails ? 1 : 0);
})();
