'use strict';
// ============================================================================
// OFFICE-CAN-RECORD-8-13 — المكتب يسجّل «تم التحميل» و«التسليم» لما السواق يتعطّل
// قرار محمد ١ يناير ٢٠٢٧ عبر main: مسار بديل بشرط سبب مكتوب ≥٥ حروف + سطر تدقيق + علامة «المكتب».
// بوابة السواق زي ما هي (بتتحقق في فحص منفصل على نفس الملف).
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

const OPC = 'OP-OFF813';
(async () => {
  const P = 'C-OFF813';
  ins('parties', { code: P, name: 'عميل مكتب', type: 'عميل مباشر', client_class: 'فرد', national_id: '29001011234591', status: 'نشط', approval: 'معتمد', phone: '01000000191', credit_limit: 100000, credit_days: 30 });
  ins('attachments', { entity: 'parties', ref_code: P, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: new Date().toISOString() });
  const U = Number(ins('users', { username: 'off_admin', name: 'أدمن مكتب', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'off813@x.co' }).lastInsertRowid);
  const tok = 'tok-off813-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  ins('operations', { code: OPC, status: 'جاري التنفيذ', client: P, from_place: 'القاهرة', to_place: 'أسيوط', client_ok: 'موافق', owner_ok: 'موافق', c_rate: 1000, qty_plan: 3, unit: 'طن', created_at: new Date().toISOString() });
  // دفعة مدفوعة على النقلة (شرط مسبق: بوابة الدفع بتقفل التحميل قبل التحصيل — مش سلوك تحت الاختبار)
  ins('bol_payments', { operation: OPC, amount: 3000, cur: 'EGP', status: 'مدفوعة', paid_at: new Date().toISOString(), created_by: 'test', created_at: new Date().toISOString() });
  // بوليصة سارية + توقيع السواق على إقرار التضامن (شرط مسبق لبوابة التحميل)
  const BOLID = Number(ins('bols', { bol_no: 'BOL-OFF813', op_code: OPC, version: 1, status: 'valid', seal_no: 'S1', verify_code: 'V1', snapshot: '{}', issued_by: 'test', issued_at: new Date().toISOString(), code: 'BOL-OFF813', created_at: new Date().toISOString() }).lastInsertRowid);
  ins('bol_signatures', { bol_id: BOLID, version: 1, role: 'driver', signer_name: 'سواق', method: 'driver_app', signed_at: new Date().toISOString(), signed_by: 'test' });
  require('../depositexempt').activeFor(D.db, P);   // بينشئ الجدول لو مش موجود
  ins('deposit_exemptions', { party: P, reason: 'إعفاء اختبار', granted_by: 'test', granted_at: new Date().toISOString(), active: 1 });
  D.bump();

  const rec = (st, extra) => call('POST', '/api/op-stages', tok, Object.assign({ code: OPC, stage: st }, extra || {}));
  for (const st of [2, 3, 4, 5, 6, 7]) { const r = await rec(st, { reason: 'تسجيل تشغيلي للاختبار', move_gate_override: 'تجاوز تشغيلي للاختبار' }); if (r.status !== 200) console.log('SEED stage ' + st + ' => ' + r.status + ' ' + String(r.body).slice(0, 200)); }

  // (ب) ضابط سالب: ٨ من غير سبب ⇒ ٤٠٠ ومفيش صف
  const rNo = await rec(8, {});
  const has8a = D.db.prepare("SELECT COUNT(*) c FROM op_stage_events WHERE op=? AND stage=8").get(OPC).c;
  ok(rNo.status === 400 && +has8a === 0, 'ب) ٨ من غير سبب ⇒ ٤٠٠ ومفيش صف', { s: rNo.status, rows: +has8a, e: (J(rNo) || {}).error });

  // (أ) المكتب يسجل ٨ بسبب ⇒ ٢٠٠ + الحالة «تم التحميل» + تدقيق
  const r8 = await rec(8, { reason: 'السواق مش قادر يسجل — تأكيد من صورة التحميل' });
  const row8 = D.db.prepare("SELECT by_role, reason FROM op_stage_events WHERE op=? AND stage=8").get(OPC) || {};
  const st8 = (D.db.prepare('SELECT status FROM operations WHERE code=?').get(OPC) || {}).status;
  ok(r8.status === 200, 'أ) المكتب سجّل ٨ بسبب', { s: r8.status, e: (J(r8) || {}).error });
  ok(st8 === 'تم التحميل', 'أ) الحالة اتزامنت لـ«تم التحميل»', st8);
  ok(row8.by_role === 'المكتب' && String(row8.reason || '').length >= 5, 'أ) علامة «المكتب» والسبب على الحدث', row8);

  // (ج) السواق زي ما هو: مسار السواق لسه بيرفض من غير حساب سواق (مش اتغيّر)
  const rDrv = await call('POST', '/api/driver/stage', tok, { stage: 13 });
  ok(rDrv.status === 403, 'ج) مسار السواق زي ما هو (أدمن ⇒ ٤٠٣)', { s: rDrv.status, e: (J(rDrv) || {}).error });

  // (د) المكتب يسجل ١٣ ⇒ الحالة «تم التسليم» (وبوابات التسليم بتشتغل: من غير POD بتفشل)
  const r13no = await rec(13, { reason: 'تسليم مؤكد من المكتب بدون إثبات' });
  const has13 = D.db.prepare("SELECT COUNT(*) c FROM op_stage_events WHERE op=? AND stage=13").get(OPC).c;
  ok(r13no.status === 400 && +has13 === 0, 'د) ١٣ من غير POD ⇒ البوابة لسه بتمنع', { s: r13no.status, e: (J(r13no) || {}).error });

  // سطر تدقيق للمكتب
  const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='stage_recorded_by_office' AND code=?").get(OPC).c;
  ok(+aud >= 1, 'أ) سطر تدقيق لتسجيل المكتب', +aud);

  // (د-٢) المكتب يسجل ١٣ بعد رفع إثبات التسليم وتوقيع المستلم ⇒ ٢٠٠ + «تم التسليم»
  for (const st of [10, 12]) { const r = await rec(st, { reason: 'تسجيل تشغيلي للاختبار' }); if (r.status !== 200) console.log('SEED2 stage ' + st + ' => ' + r.status + ' ' + String(r.body).slice(0, 200)); }
  D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations',?,?,?,?,?,?,?,?,?)").run(OPC, K.POD_KIND, 'pod.jpg', 'image/jpeg', 1, 'test/pod.jpg', '', new Date().toISOString(), 'test');
  ins('bol_signatures', { bol_id: BOLID, version: 1, role: 'receiver', signer_name: 'مستلم', method: 'receiver_link', signed_at: new Date().toISOString(), signed_by: 'test' });
  D.bump();
  const r13 = await rec(13, { reason: 'تسليم مؤكد من المكتب — الإثبات والتوقيع مرفوعين' });
  const st13 = (D.db.prepare('SELECT status FROM operations WHERE code=?').get(OPC) || {}).status;
  ok(r13.status === 200 && st13 === 'تم التسليم', 'د) المكتب سجّل ١٣ بالإثبات ⇒ «تم التسليم»', { s: r13.status, st: st13, e: (J(r13) || {}).error });

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
})();
