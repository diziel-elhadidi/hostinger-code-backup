'use strict';
// test/uj-poldeliv-vocab.test.js — 2026-12-22 · UJ-POLDELIV-VOCAB
// قايمة أوراق التفريغ كانت بالمفردات القديمة وpoldeliv بيحوّل للجديدة → الفاليديتور بيرفض القيمة اللي الكود كتبها.
// المطلوب: القايمة من poldeliv نفسه، والقديم/الجديد/نعم/لا كلهم يعدّوا.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const DIR = require('./_drill').mk('claimtruck-');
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
try { require('../claimstore').ensure(); } catch (e) {}
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };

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
const BASE = { from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 3, trucks_needed: 1, deliver_by: '2026-12-26', pay_terms: 'فوري', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 500000 };

(async () => {
  const PD = require('../poldeliv');
  const P = 'C-PDV';
  ins('parties', { code: P, name: 'عميل مفردات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000081', email: 'pdv@x.co', is_test: 0 });
  const U = Number(ins('users', { username: 'pdv_u', name: 'عميل مفردات', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'pdv@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const T = ses(U, 'pdv');

  // ١) القايمة في meta = القايمة القانونية من poldeliv
  const M = require('../meta');
  const field = (M.entities && M.entities.offers ? M.entities.offers.fields : []).find((f) => f.k === 'unload_papers') || {};
  const opts = Array.isArray(field.opts) ? field.opts : [];
  ok(opts.length === PD.VALUES.length && PD.VALUES.every((v) => opts.includes(v)), 'قايمة أوراق التفريغ = PD.VALUES', opts);
  ok(!opts.includes('أوراق ورقية'), 'مفيش مفردات قديمة في القايمة', opts);

  // ٢) التحويل في الاتجاهين
  ok(PD.canon('أوراق ورقية') === PD.PAPER, 'القديم «أوراق ورقية» → ' + PD.PAPER, PD.canon('أوراق ورقية'));
  ok(PD.canon('واتساب + توقيع إلكتروني') === PD.WHATSAPP, 'القديم «واتساب» → ' + PD.WHATSAPP, PD.canon('واتساب + توقيع إلكتروني'));
  ok(PD.canon(PD.PAPER) === PD.PAPER && PD.canon(PD.ESIGN) === PD.ESIGN, 'الجديد بيفضل زي ما هو', PD.canon(PD.PAPER));

  // ٣) كل قيمة بتعدّي من الراوت
  const cases = [['قديم ورق', 'أوراق ورقية'], ['قديم واتساب', 'واتساب + توقيع إلكتروني'], ['جديد ورق', PD.PAPER], ['جديد واتساب', PD.WHATSAPP], ['جديد توقيع', PD.ESIGN], ['نعم', 'نعم'], ['لا', 'لا']];
  for (const [label, val] of cases) {
    const b = Object.assign({}, BASE, { unload_papers: val });
    const r = await call('POST', '/api/portal/requests', T, b);
    const j = J(r);
    ok(r.status === 200 && !!(j && j.code), 'قيمة «' + label + '» = 200', r.status + ' ' + String(r.body).slice(0, 110));
    if (r.status === 200 && j && j.code) {
      const row = D.db.prepare('SELECT unload_papers FROM offers WHERE code=?').get(j.code) || {};
      ok(PD.VALUES.includes(String(row.unload_papers)), 'اتخزنت بالقيمة القانونية (' + label + ')', row.unload_papers);
    }
  }

  // ٤) الويب بيبعت المفردات الحالية (والتحويل في السيرفر شبكة أمان)
  const APP = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(PD.VALUES.every((v) => APP.includes(v)), 'قايمة الويب فيها المفردات الحالية', PD.VALUES.filter((v) => !APP.includes(v)));
  ok(!/sel\(\[.أوراق ورقية., .واتساب \+ توقيع إلكتروني.\]/.test(APP), 'الويب مبقاش بيبعت المفردات القديمة');

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
