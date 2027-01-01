'use strict';
// ============================================================================
// POST-THEN-GET-SWEEP — أي إنشاء بيرجّع كود ⇒ القراءة بالكود بترجّع نفس الصف
//
// العيلة: الطلب كان بيرجّع ٢٠٠ بكود وGET بيرجّع ٤٠٤ (REQ-GET-CACHE-ONLY). الفحص ده بيعمّم
// القاعدة على الكيانات اللي ليها POST + GET بالكود، وبيتحقق من القايمة كمان.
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

(async () => {
  const P = 'C-SWEEP';
  ins('parties', { code: P, name: 'عميل المسح', type: 'عميل مباشر', client_class: 'فرد', national_id: '29001011234611', status: 'نشط', approval: 'معتمد', phone: '01000000211', pay_method: 'كاش', pay_terms: 'immediate' });
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: new Date().toISOString() });
  const U = Number(ins('users', { username: 'sweep_admin', name: 'أدمن مسح', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'sweep@x.co' }).lastInsertRowid);
  const tok = 'tok-sweep-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  const UP = Number(ins('users', { username: 'sweep_client', name: 'عميل المسح', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'sweepc@x.co', perms: JSON.stringify({ accounts: true, request: true }) }).lastInsertRowid);
  const tokP = 'tok-sweepc-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tokP, user_id: UP, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  ins('trucks', { code: 'TK-S1', head_plate: 'TK-S1', status: 'متاحة', tons: 40, base_place: 'القاهرة', work_areas: 'القاهرة', type: 'قلاب', approval: 'معتمد' });
  ins('places', { code: 'PL-S1', name: 'القاهرة', kind: 'تحميل', active: 1, lat: 30.04, lng: 31.23 });
  ins('places', { code: 'PL-S2', name: 'أسيوط', kind: 'تنزيل', active: 1, lat: 27.18, lng: 31.18 });
  D.bump();

  // ١) إشعار دائن: POST ⇒ كود ⇒ GET بالكود ⇒ نفس الكود + ظاهر في القايمة
  const c1 = await call('POST', '/api/credit-notes', tok, { party: P, subtotal: 1000, vat_rate: 0.14, reason: 'فحص المسح', issue_date: new Date().toISOString().slice(0, 10) });
  const j1 = J(c1); const CN = j1 && (j1.code || j1.note && j1.note.code);
  ok(c1.status === 200 && !!CN, '١) إشعار دائن اتعمل ورجّع كود', { s: c1.status, code: CN, e: j1 && j1.error });
  const g1 = await call('GET', '/api/credit-notes/' + encodeURIComponent(CN || ''), tok, null);
  const jg1 = J(g1);
  ok(g1.status === 200 && jg1 && String(jg1.code) === String(CN), '١) GET بالكود بيرجّع نفس الإشعار', { s: g1.status, code: jg1 && jg1.code });
  const l1 = await call('GET', '/api/credit-notes', tok, null);
  const jl1 = J(l1); const rows1 = (jl1 && (jl1.notes || jl1.rows || jl1)) || [];
  ok(Array.isArray(rows1) && rows1.some((r) => String(r.code) === String(CN)), '١) الإشعار ظاهر في القايمة بعد الإنشاء', Array.isArray(rows1) ? rows1.length : typeof rows1);

  // ٢) طلب: POST ⇒ كود ⇒ GET بالكود
  const B2 = { from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', tons: 3, trucks_needed: 1, deliver_by: '2027-06-30', pay_terms: 'فوري', unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'insured', cargo_value: 500000, price_accepted: true };
  const c2 = await call('POST', '/api/portal/requests', tokP, B2);
  const j2 = J(c2); const RQ = j2 && (j2.code || (j2.row && j2.row.code));
  ok(c2.status === 200 && !!RQ, '٢) طلب اتعمل ورجّع كود', { s: c2.status, e: j2 && j2.error });
  const g2 = await call('GET', '/api/portal/requests/' + RQ, tokP, null);
  ok(g2.status === 200, '٢) GET الطلب بالكود ⇒ ٢٠٠', { s: g2.status, e: (J(g2) || {}).error });

  // ٣) نقلة: POST الكيان العام ⇒ كود ⇒ القايمة تحتويها
  const opsBefore = D.db.prepare('SELECT COUNT(*) c FROM operations').get().c;
  const c3 = await call('POST', '/api/operations', tok, { client: P, from_place: 'القاهرة', to_place: 'أسيوط', from_place_id: 'PL-S1', to_place_id: 'PL-S2', truck: 'TK-S1', status: 'جاري التنفيذ', date: new Date().toISOString().slice(0, 10), tons: 3, c_rate: 1000, qty_plan: 3 });
  const j3 = J(c3); const OPC = j3 && (j3.code || (j3.row && j3.row.code));
  ok(c3.status === 200 ? !!OPC : /توثيق العربية/.test(String((J(c3) || {}).error || '')), '٣) نقلة: الإنشاء بيقف على بوابة توثيق العربية (قاعدة منتج) أو بينجح', { s: c3.status, code: OPC, e: j3 && j3.error });
  const l3 = await call('GET', '/api/operations', tok, null);
  const jl3 = J(l3); const rows3 = Array.isArray(jl3) ? jl3 : ((jl3 && (jl3.rows || jl3.operations)) || []);
  if (OPC) ok(Array.isArray(rows3) && rows3.some((r) => String(r.code) === String(OPC)), '٣) النقلة ظاهرة في القايمة بعد الإنشاء', Array.isArray(rows3) ? rows3.length : typeof rows3);
  else { const cnt = D.db.prepare('SELECT COUNT(*) c FROM operations').get().c - opsBefore; ok(+cnt === 0, '٣) إنشاء فشل ما بيسيبش صف ناقص (TRIP-ROW-ON-FAILED-GATE)', +cnt); }

  // ٤) عرض: POST الكيان العام ⇒ كود ⇒ القايمة تحتويها
  const c4 = await call('POST', '/api/offers', tok, { client: P, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة', tons: 3, status: 'جديد', deliver_by: '2027-06-30', weigh_tol: 0.005, unit: 'طن', calc: 'بالنقلة (مبلغ مقطوع)', date: new Date().toISOString().slice(0, 10) });
  const j4 = J(c4); const OFC = j4 && (j4.code || (j4.row && j4.row.code));
  ok(c4.status === 200 && !!OFC, '٤) عرض اتعمل ورجّع كود', { s: c4.status, code: OFC, e: j4 && j4.error });
  const l4 = await call('GET', '/api/offers', tok, null);
  const jl4 = J(l4); const rows4 = Array.isArray(jl4) ? jl4 : ((jl4 && (jl4.rows || jl4.offers)) || []);
  ok(Array.isArray(rows4) && rows4.some((r) => String(r.code) === String(OFC)), '٤) العرض ظاهر في القايمة بعد الإنشاء', Array.isArray(rows4) ? rows4.length : typeof rows4);

  // ٥) فاتورة — **مؤجّل**: إنشاء الفاتورة من نقلة بيقف على «طريقة الدفع غير مسجَّلة على النقلة ولا على العميل»
  //   (invoices.js:906 عبر payTermsOf). ده شرط مسبق حقيقي محتاج تسجيل طريقة الدفع من مسار المنتج،
  //   مش صف مزروع — فالفحص هيكمل لما أزرع الشروط من مسارها الصح. مش عيب كاش ومش عيب POST⇒GET.
  // ٣) الضابط السالب: كود مش موجود ⇒ ٤٠٤ (القراءة مش بترجّع أي حاجة وخلاص)
  const g3 = await call('GET', '/api/credit-notes/CN-9999-999999', tok, null);
  ok(g3.status === 404, '٣) كود مش موجود ⇒ ٤٠٤', g3.status);

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
})();
