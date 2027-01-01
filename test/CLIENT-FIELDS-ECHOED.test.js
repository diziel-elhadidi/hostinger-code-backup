'use strict';
// ============================================================================
// CLIENT-FIELDS-ECHOED — حقول العميل بتتخزن وترجع في رد الطلب
//
// العيب (١ يناير ٢٠٢٧): ٣١ حقل من حقول العميل (منها price_basis اللي بيغيّر اللي بيدفعه،
// وunload_papers اللي بيوصف تسليم البوليصة) كان بيتخزن ومابيرجعش في requestView (portal.js:1174).
// يعني العميل بيدخله ومابيشوفهوش تاني.
// ============================================================================
// ============================================================================
// DETENTION-NO-STORED-EXPLICITLY — «قال مفيش عطلة» ≠ «مختارش»
//
// العيب (١ يناير ٢٠٢٧): portal.js:2961 كان بيحوّل «لا» في det_on لـ`delete b.det_on` ⇒ NULL.
// وNULL كانت بتتحفظ كمان لما العميل ميدخلش حاجة خالص. يعني أي تقرير بيسأل «كام نقلة فيها
// عطلة؟» مش بيفرّق بين «العميل قال مفيش» و«محدش سأل».
//
// الحل: عمود det_declared يحفظ **القرار** (نعم/لا)، وdet_on تفضل زي ما هي بالحرف —
// عشان مفيش كود فلوس (compute.js:37 detHas · bol.js:484) يقرا حاجة جديدة.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-detdecl-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};
const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  const req = Readable.from([payload]);
  req.socket = { remoteAddress: '127.0.0.1' }; req.connection = req.socket;
  req.method = method; req.url = url; req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  let status = 200; const chunks = [];
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const row = (code) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(code);
const K = require('../compute');

const BASE = { from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', trucks_needed: 1, deliver_by: '2027-06-30', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 500000, price_accepted: true, tons: 3 };

(async () => {
  const P = 'C-ECHO';
  ins('parties', { code: P, name: 'عميل حقول', type: 'عميل مباشر', client_class: 'فرد', national_id: '29001011234551', status: 'نشط', approval: 'معتمد', phone: '01000000133' });
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: new Date().toISOString() });
  ins('places', { code: 'PL-61', name: 'القاهرة', kind: 'تحميل', active: 1, lat: 30.04, lng: 31.23 });
  ins('places', { code: 'PL-62', name: 'أسيوط', kind: 'تنزيل', active: 1, lat: 27.18, lng: 31.18 });
  const U = Number(ins('users', { username: 'echo_u', name: 'عميل حقول', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'echo@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const tok = 'tok-echo-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  D.bump();

  const r1 = await call('POST', '/api/portal/requests', tok, Object.assign({}, BASE, { price_basis: 'شامل', unload_papers: 'أوراق ورقية', unload_papers_addr: 'مخزن أسيوط' }));
  const j1 = J(r1); const C = j1 && (j1.code || (j1.row && j1.row.code));
  ok(r1.status === 200 && !!C, '١) الطلب اتعمل', { s: r1.status, e: j1 && j1.error });

  const r2 = await call('GET', '/api/portal/requests/' + C, tok, null);
  const j2 = J(r2); const v = (j2 && (j2.row || j2.request || j2)) || {};
  ok(r2.status === 200, '٢) قراءة الطلب', { s: r2.status });
  ok(v.price_basis === 'شامل', '٢) price_basis راجع في الرد', v.price_basis);
  const dbrow = D.db.prepare('SELECT * FROM offers WHERE code=?').get(C) || {};   // السيرفر بيطبّع النص، فالمقارنة مع المخزّن
  ok(!!dbrow.unload_papers && v.unload_papers === dbrow.unload_papers, '٢) unload_papers راجع زي ما اتخزن', { got: v.unload_papers, stored: dbrow.unload_papers });
  ok(!!dbrow.unload_papers_addr && v.unload_papers_addr === dbrow.unload_papers_addr, '٢) unload_papers_addr راجع زي ما اتخزن', { got: v.unload_papers_addr, stored: dbrow.unload_papers_addr });
  // REQ-TERMS-CACHE-ONLY: شروط الطلب على صف أحدث من الكاش كانت ٤٠٤
  const r3 = await call('GET', '/api/portal/requests/' + C + '/terms', tok, null);
  ok(r3.status === 200, '٣) شروط الطلب (terms) على طلب أحدث من الكاش ⇒ ٢٠٠', { s: r3.status, e: J(r3) && J(r3).error });

  ok(v.ins_type === 'insured' && +v.cargo_value === 500000, '٢) التأمين وقيمة البضاعة راجعين', { i: v.ins_type, c: v.cargo_value });

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
})();
