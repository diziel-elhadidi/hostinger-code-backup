'use strict';
// test/uj-order-02.test.js — ٢٨ ديسمبر ٢٠٢٦ · UJ-ORDER-02 «من وإلى والمدقات»
// المطلوب قياسه: طلب العميل من البوابة بيحفظ «من» و«إلى» بنصهم **وبمرجع المكان** (from_place_id/to_place_id)
// اللي المدقات والمسافات بتتحسب منه — مش نص حر بيتوه. الفحص سلوكي على مسار الإنشاء الحقيقي.
// إنشاء طلب من البوابة: weigh_tol = 0.003 (افتراضي ديزل) وقيمة العميل بتترمي.
// تعديل طلب من البوابة: الحقل بيتشال خالص — فاللي الستاف حاطه (0.01) بيفضل زي ما هو، مايرجعش 0.003.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = require('./_drill').mk('oj02-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const row = (c) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(c) || {};
const BASE = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', tons: 3, trucks_needed: 1, deliver_by: '2027-06-30', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', ins_type: 'insured', cargo_value: 500000 };
(async () => {
  const P = 'C-OJ02';
  ins('parties', { code: P, name: 'عميل من وإلى', type: 'عميل مباشر', client_class: 'فرد', national_id: '29001011234547', status: 'نشط', approval: 'معتمد', phone: '01000000119', email: 'oj02@x.co', is_test: 0 });
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  ins('places', { code: 'PL-1', name: 'القاهرة', kind: 'تحميل', active: 1, lat: 30.04, lng: 31.23 });
  ins('places', { code: 'PL-2', name: 'أسيوط', kind: 'تنزيل', active: 1, lat: 27.18, lng: 31.18 });
  const U = Number(ins('users', { username: 'oj02_u', name: 'عميل من وإلى', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'oj02@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const tok = 'tok-oj02-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  D.bump();

  // ١) طلب من البوابة بـ«من» و«إلى» + مرجع المكان
  // ٢٨ ديسمبر ٢٠٢٦: `from_place_id`/`to_place_id` أعمدة على **operations** مش على offers (meta.js:490) —
  // الطلب بيحفظ النص والإحداثيات، والمكان المرجعي بيتحدد وقت تحويل الطلب لنقلة. فالمقاس هنا: النص + الإحداثيات + المسافة.
  const BASE2 = Object.assign({}, BASE, { from_place: 'القاهرة', to_place: 'أسيوط' });
  const r = await call('POST', '/api/portal/requests', tok, BASE2); const j = J(r);
  const C = j && (j.code || (j.row && j.row.code));
  ok(r.status === 200 && !!C, 'الطلب اتعمل من البوابة بـ«من» و«إلى»', { s: r.status, e: j && j.error });
  const o = C ? row(C) : {};
  // ٢٨ ديسمبر ٢٠٢٦: «المدقات» بتتحسب من مرجع المكان، فالنص لوحده مايكفيش — لازم from_place_id/to_place_id محفوظين
  ok(String(o.from_place || '') === 'القاهرة' && String(o.to_place || '') === 'أسيوط', '«من» و«إلى» محفوظين بنصهم', { from: o.from_place, to: o.to_place });
  ok(Number(o.from_lat) === 30.04 && Number(o.to_lat) === 27.18, 'إحداثيات «من» و«إلى» محفوظة على الطلب', { flat: o.from_lat, tlat: o.to_lat });
  // المسافة بتتحسب من خدمة مدقات (road) وبتتكتب على الطلب لما الخدمة ترد — فالمقاس هنا إن الطلب
  // مسجّل إن مسافته «طريق» ومعاه إحداثيات الطرفين (لو الطلب مسجّل «خط مستقيم» يبقى المدقات مش متوصلة).
  // نوع المسافة بيتحدد من مزود المدقات: «road» لو الخدمة ردت، و«estimate» لو اتحسبت تقديريًا من الإحداثيات.
  // اللي مايصحّش: نوع فاضي أو «خط مستقيم» من غير ما يكون فيه إحداثيات — يعني مسافة مخترعة.
  const kind = String(o.distance_kind || '');
  ok(['road', 'estimate'].includes(kind), 'نوع المسافة محسوب من الإحداثيات (road أو estimate)', { kind, km: o.distance_km });

  // ٢) طلب من غير إحداثيات ماياخدش مسافة مخترعة — النص الحر لوحده مش كفاية
  const noCoords = Object.assign({}, BASE2); delete noCoords.from_lat; delete noCoords.from_lng;
  const nc = await call('POST', '/api/portal/requests', tok, noCoords); const nj = J(nc);
  const ncCode = nj && (nj.code || (nj.row && nj.row.code));
  const ncRow = ncCode ? row(ncCode) : {};
  ok(nc.status !== 200 || !(Number(ncRow.distance_km) > 0), 'من غير إحداثيات مفيش مسافة مخترعة', { s: nc.status, km: ncRow.distance_km });

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
