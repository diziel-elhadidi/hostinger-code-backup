'use strict';
// DOC-UPLOAD-MISSING-15 (BLOCKER) — رفع المستند من شاشة العميل لازم يقفل بوابة أوراق العميل
//   العيب: الشاشة بتحفظ المستند بنوع «بطاقة الرقم القومي للمسؤول» (النوع الرسمي في docreqs.TYPES)،
//   والبوابة كانت بتقبل «بطاقة الرقم القومي» بس ⇒ العميل يرفع، والمستند يتخزن، والبوابة تفضل تقول ناقص
//   ⇒ مفيش أول طلب حقيقي بيعدي.
//   node test/DOC-UPLOAD-MISSING-15.test.js
const fs = require('node:fs'), path = require('node:path');
const { Readable } = require('node:stream');
let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('ok ' + l); } };

const DIR = require('./_drill').mk('docup15-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const M = require('node:module'); const _o = M._load;
M._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };

const D = require('../db');
const { server } = require('../server');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const h = cols(t); const k = Object.keys(o).filter((x) => h.has(x)); try { return Number(D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid); } catch (e) { return 0; } };
const ses = (uid, w) => { const tk = 't-' + w + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tk, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tk; };
const call = (m, u, tk, body) => new Promise((res) => {
  const p = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  const rq = Readable.from([p]); rq.method = m; rq.url = u;
  rq.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tk, 'content-type': 'application/json', 'content-length': String(p.length) };
  rq.socket = { remoteAddress: '127.0.0.1' };
  const ch = []; let st = 0, dn = false; const fin = (r) => { if (!dn) { dn = true; res(r); } };
  const rs = { statusCode: 200, setHeader() { }, getHeader() { }, removeHeader() { }, writeHead(s) { st = s; }, write(c) { if (c) ch.push(Buffer.from(c)); return true; }, end(c) { if (c) ch.push(Buffer.from(c)); fin({ status: st || rs.statusCode, body: Buffer.concat(ch).toString() }); }, on() { }, once() { }, emit() { } };
  try { server.emit('request', rq, rs); } catch (e) { fin({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const P = 'CL-DOCUP15';
  ins('parties', { client_class: 'فرد', national_id: '29001011234577', code: P, name: 'عميل الرفع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000093', email: 'd15@x.co', is_test: 0 });
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(P); D.bump();
  ins('users', { username: 'docup15', name: 'عميل', role: 'portal', salt: 's', hash: 'h', password: D.hashPw('pw'), active: 1, must_change: 0, party: P, email: 'd15@x.co', perms: JSON.stringify({ offers: true, accounts: true, request: true }) });
  const uid = ((D.db.prepare('SELECT id FROM users WHERE username=?').get('docup15')) || {}).id;
  const T = ses(uid, 'd15');
  const REQ = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 3, trucks_needed: 1, deliver_by: '2027-06-30', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'uninsured', cargo_value: 50000, from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18 };

  // ١) قبل الرفع: الطلب بيقف على بوابة الأوراق
  const r0 = await call('POST', '/api/portal/requests', T, REQ);
  ok(r0.status === 400 && /مستندات ناقصة/.test(String(r0.body)), '١) قبل الرفع: الطلب مرفوض بسبب المستندات الناقصة', { status: r0.status, body: String(r0.body).slice(0, 120) });

  // ٢) الشاشة بتقرا الأنواع من السيرفر وبترفع أول نوع مطلوب (نفس اللي public/app.js بيعمله)
  const g = await call('GET', '/api/portal/docs', T, null);
  const jd = J(g) || {};
  const types = Array.isArray(jd.types) ? jd.types : [];
  const reqd = new Set(jd.required || []);
  const kind = (types.find((t) => reqd.has(t.ar || t)) || types[0] || {});
  const kindAr = kind.ar || kind;
  ok(g.status === 200 && !!kindAr, '٢) الشاشة بتاخد نوع المستند من السيرفر', { status: g.status, kind: kindAr, required: [...reqd] });

  const up = await call('POST', '/api/portal/docs', T, { name: 'id.png', data: 'data:image/png;base64,iVBORw0KGgo=', kind: kindAr });
  ok(up.status === 200, '٣) الرفع من شاشة العميل عدّى (٢٠٠)', { status: up.status, body: String(up.body).slice(0, 140) });
  const att = D.db.prepare("SELECT id, kind FROM attachments WHERE entity='parties' AND ref_code=?").all(P);
  ok(att.length === 1 && String(att[0].kind) === String(kindAr), '٤) المستند اتخزن بنوعه الصح', att);

  // ٥) بعد الرفع: نفس الطلب بيعدي (ده اللي البند بيطلبه)
  const r1 = await call('POST', '/api/portal/requests', T, REQ);
  const j1 = J(r1) || {};
  ok((r1.status === 200 || r1.status === 201) && !!j1.code, '٥) بعد الرفع: الطلب عدّى ورجع كود', { status: r1.status, code: j1.code, body: String(r1.body).slice(0, 140) });

  // ٦) حارس الاسمين: البوابة بتقبل الاسم الرسمي واسم التسجيل لنفس النوع
  const RQ = require('../reqquote');
  const d1 = RQ.clientDocs(P);
  ok(d1.ok === true && (d1.missing || []).length === 0, '٦) بوابة الأوراق مفتوحة بالنوع الرسمي «' + kindAr + '»', d1.missing);

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log(fails ? 'FAILED ' + fails : 'PASS ' + passes);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('EXC ' + (e && e.stack || e)); process.exit(1); });
