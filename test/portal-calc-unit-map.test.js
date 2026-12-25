'use strict';
// ============================================================================
// CALC-UNIT-MAP — عيب لايف: عميل مش قادر يبعت طلب نقل من بوابة الويب.
//   الفورم بيبعت `calc` بقيم الوحدة (شحنه · طن · جامبو صغير · حاوية 40 …)
//   والسيرفر كان بيقبل خمس قيم بس، فكل طلب بيترفض.
//   الإصلاح: خريطة واحدة في calcunits.js، والقيمة المتخزّنة تفضل بالمفردات القديمة.
//   node test/portal-calc-unit-map.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('calcmap-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r, ...a) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.call(this, r, ...a); };
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
const M = require('../meta'); const CU = require('../calcunits');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid; };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString() }); return tok; };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status, body: Buffer.concat(chunks).toString('utf8') }); } };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const P = 'C-CM';
  ins('parties', { client_class: 'فرد', code: P, name: 'عميل الوحدات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000190', email: 'cm@x.co', is_test: 0, created_at: D.now() });
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: D.now() });
  const U = Number(ins('users', { username: 'cm_u', name: 'عميل الوحدات', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'cm@x.co', perms: JSON.stringify({ request: true, accounts: true }) }));
  const T = ses(U, 'cm'); D.bump();

  // ١) كل وحدات الفورم بتتحول لقيمة سيرفر مقبولة
  const unmapped = CU.UNITS.filter((u) => !CU.toCalc(u) || !M.CALCS.includes(CU.toCalc(u)));
  ok(unmapped.length === 0, 'كل وحدة في فورم العميل ليها طريقة حساب على السيرفر', unmapped);
  ok(CU.toCalc('طن') === M.CALCS[0], 'طن = بالوزن', CU.toCalc('طن'));
  ok(CU.toCalc('شحنه') === M.CALCS[4], 'شحنه = مبلغ مقطوع', CU.toCalc('شحنه'));
  ok(CU.toCalc('حاوية 40') === M.CALCS[1], 'حاوية 40 = بالعدد', CU.toCalc('حاوية 40'));
  ok(CU.toCalc('إيجار شهري') === M.CALCS[3], 'إيجار شهري = إيجار شهري', CU.toCalc('إيجار شهري'));

  // ٢) الطلب الحقيقي من البوابة بقيمة الوحدة — كان بيرفض قبل الإصلاح
  const base = () => ({
    from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 3, trucks_needed: 1, qty_plan: 1, deliver_by: '2026-12-30',
    unit: 'طن', ins_type: 'insured', cargo_value: 900000, pay_terms: 'فوري', pay_method: 'تحويل بنكي',
    customs_bearer: 'العميل', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18,
    unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو'
  });
  const send = async (calc) => { const b = base(); if (calc !== undefined) b.calc = calc; const r = await call('POST', '/api/portal/requests', T, b); return { r, j: J(r) }; };
  const stored = (code) => (code ? (D.db.prepare('SELECT calc, unit FROM offers WHERE code=?').get(code) || {}) : {});

  let { r, j } = await send('طن');
  ok(r.status === 200 && j && j.code, 'الطلب بقيمة calc=«طن» بيعدي (كان بيترفض)', { s: r.status, e: j && j.error });
  ok(stored(j && j.code).calc === M.CALCS[0], 'والتخزين بالمفردات القديمة: بالوزن (طن)', stored(j && j.code));

  ({ r, j } = await send('شحنه'));
  ok(r.status === 200 && stored(j.code).calc === M.CALCS[4], 'calc=«شحنه» → مبلغ مقطوع', { s: r.status, e: j && j.error });

  ({ r, j } = await send('حاوية 40'));
  ok(r.status === 200 && stored(j.code).calc === M.CALCS[1], 'calc=«حاوية 40» → بالعدد', { s: r.status, e: j && j.error });

  ({ r, j } = await send('إيجار يومي'));
  ok(r.status === 200 && stored(j.code).calc === M.CALCS[2], 'calc=«إيجار يومي» → إيجار يومي', { s: r.status, e: j && j.error });

  // ٣) من غير calc خالص — بنشتق من الوحدة
  ({ r, j } = await send(undefined));
  ok(r.status === 200 && stored(j.code).calc === M.CALCS[0], 'من غير calc: بنشتق «بالوزن» من unit=طن', { s: r.status, e: j && j.error });

  // ٤) قيمة مخترعة مرفوضة، والرسالة بتوري القيم المقبولة
  ({ r, j } = await send('وحدة مخترعة'));
  ok(r.status === 400 && /وحدة الحساب/.test(String(j && j.error)), 'قيمة مش معروفة مرفوضة برسالة واضحة', { s: r.status, e: j && j.error });

  // ٥) القيمة القديمة بتعدي زي ما هي (مفيش كسر للتوافق)
  ({ r, j } = await send('بالعدد'));
  ok(r.status === 200 && stored(j.code).calc === M.CALCS[1], 'القيمة القديمة «بالعدد» بتعدي زي ما هي', { s: r.status, e: j && j.error });

  console.log(fails ? `\nFAIL ${fails}` : '\nOK calcmap — خريطة وحدة الحساب: كل وحدات الفورم بتعدي والقيمة المتخزّنة زي ما هي');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
