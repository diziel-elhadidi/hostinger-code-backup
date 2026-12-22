'use strict';
// test/uj-order-19-deliver-by-send.test.js — 2026-12-22 · UJ-ORDER-19
// «آخر ميعاد تسليم» (deliver_by) في طلب العميل: الفورم بيمنع الإرسال من غيره وبيبعتة في نفس الطلب،
// والسيرفر بيحفظة على صف الطلب. التست بيثبت المسار كامل: فورم → POST /api/portal/requests → offers.deliver_by.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

// ١) الفورم: الحقل موجود، إجباري، وبيتبعت في جسم الطلب
const APP = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
ok(/const dlv = h\('input'/.test(APP), 'فورم الطلب فيه حقل «آخر ميعاد تسليم» (dlv)');
ok(APP.indexOf("if (!dlv.value) miss.push('آخر ميعاد تسليم')") > 0, 'الحقل إجباري في تحقق الخطوة ١');
ok(APP.indexOf('b.deliver_by = String(dlv.value).trim()') > 0, 'الحقل بيتبعت في جسم POST portal/requests');
ok(/api\('portal\/requests',\s*\{\s*method:\s*'POST',\s*body:\s*b\s*\}\)/.test(APP), 'نفس الجسم b هو اللي بيروح للسيرفر');

// ٢) السيرفر: بيحفظ القيمة زي ما جت
const DIR = require('./_drill').mk('order19dlv-');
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
const { Readable } = require('node:stream');
const ins = (t, o) => {
  const have = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
  const k = Object.keys(o).filter((x) => have.has(x));
  return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x]));
};
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString() }); return tok; };

const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]);
  req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = {
    statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {},
    writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => {}, once: () => {}, emit: () => {},
  };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

const BASE = { from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 3, trucks_needed: 1, pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 500000 };

(async () => {
  const P = 'C-ORD19';
  ins('parties', { code: P, name: 'عميل ميعاد التسليم', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000222', email: 'o19@x.co', is_test: 0 });
  const U = Number(ins('users', { username: 'ord19_u', name: 'عميل ميعاد التسليم', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'o19@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const T = ses(U, 'ord19'); D.bump();

  // ٣) طلب كامل زي ما الفورم بيبعته (فيه deliver_by) = ٢٠٠ والقيمة بتتحفظ
  let r = await call('POST', '/api/portal/requests', T, Object.assign({}, BASE, { deliver_by: '2026-12-28' }));
  let j = J(r);
  ok(r.status === 200 && !!(j && j.code), 'الطلب الكامل بـdeliver_by = ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  const row = j && j.code ? D.db.prepare('SELECT deliver_by FROM offers WHERE code=?').get(j.code) : null;
  ok(!!row && String(row.deliver_by).slice(0, 10) === '2026-12-28', 'deliver_by اتحفظ على الطلب', row && row.deliver_by);

  // ٤) صيغة غلط = ٤٠٠ (السيرفر بيرفض ومابيحفظش)
  r = await call('POST', '/api/portal/requests', T, Object.assign({}, BASE, { deliver_by: '28/12/2026' }));
  j = J(r);
  ok(r.status === 400 && /آخر ميعاد تسليم/.test(String(r.body)), 'صيغة غلط لـdeliver_by = ٤٠٠', r.status + ' ' + String(r.body).slice(0, 140));

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
