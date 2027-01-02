'use strict';
// ============================================================================
// DOCS-GATE-WARNING-ONLY (٣٩٦٢) — لافتة «مش هتقدر تبدأ أول نقلة» كانت تحذير بس
// ----------------------------------------------------------------------------
// العيب: شاشة السواق بتقول «ناقص N مستند مطلوب — مش هتقدر تبدأ أول نقلة قبل رفعهم
// واعتمادهم»، والواقع إن بوابة المستندات كانت موجودة على **مسار الإسناد بس**
// (server.js ⇒ licgate.assert). مسار «تحرك للتحميل» (مرحلة ٥ = بداية النقلة للسواق)
// كان بيعدي من movegate.readiness اللي مفيهوش أي شرط مستندات — فالسواق بيتحرك عادي.
//
// اللي التيست بيثبته (على السيرفر الحقيقي، مش على شكل الكود):
//  ١) المفتاح مقفول (الافتراضي على برود) ⇒ مفيش شرط مستندات ومفيش منع — صفر تغيير في السلوك الحالي.
//  ٢) المفتاح مفتوح + مستندات ناقصة ⇒ شرط «docs» ظاهر بالناقص بالاسم، و can_move = false.
//  ٣) المفتاح مفتوح + مستندات ناقصة ⇒ POST /api/driver/stage (٥) بيترفض ٤٠٠ والمرحلة ما بتتسجلش.
//  ٤) بعد رفع واعتماد المستندات ⇒ نفس الشرط ok = true والمنع بيرتفع.
//
// ملاحظة عن التهيئة: مفتاح docs_gate_enforce بيتكتب هنا بـD.setSetting مباشرة (مش من مسار
// الإعدادات) لأن مسار الإعدادات محصور على paygateauth.canChange؛ التيست بيقيس بوابة التحرك،
// مش صلاحية تغيير الإعداد.
//   node test/DOCS-GATE-3962.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-docs3962-'));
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
const sess = (username, role, party) => {
  const U = Number(ins('users', { username, name: username, role, party, salt: 's', hash: 'h', active: 1, must_change: 0, email: username + '@x.co', phone_verified: 1 }).lastInsertRowid);
  const tok = 'tok-' + username + '-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  return tok;
};
const today = new Date().toISOString().slice(0, 10);

(async () => {
  // عميل بلا نوع مسجّل (client_class فاضي) ⇒ بوابة مستندات العميل مش شغلة التيست ده
  ins('parties', { code: 'P-DG', name: 'عميل البوابة', type: 'عميل مباشر', client_class: '', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: 'DR-DG', name: 'سواق البوابة', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: 'TK-DG', head_plate: 'TK-DG', status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: 'OP-DG', client: 'P-DG', driver: 'DR-DG', truck: 'TK-DG', status: 'جاري التنفيذ', approval: 'معتمد', client_ok: 'نعم', owner_ok: 'نعم', driver_ok: 'نعم', start_date: today, created_at: new Date().toISOString(), is_test: 0 });
  const tokOffice = sess('op_dg', 'operations', '');
  const tokDriver = sess('dr_dg', 'driver', 'DR-DG');
  const stageRows = () => D.db.prepare('SELECT stage FROM op_stage_events WHERE op=?').all('OP-DG').map((r) => +r.stage);
  const ready = async () => J(await call('GET', '/api/op-stages/OP-DG/move-ready', tokOffice));
  const docsCond = (r) => (r && Array.isArray(r.conditions) ? r.conditions.find((c) => c && c.key === 'docs') : null);

  // ١) الافتراضي: المفتاح مقفول ⇒ مفيش شرط مستندات ومفيش منع (صفر تغيير)
  let r = await ready();
  ok(r && r.docs_gate && r.docs_gate.enforce === false, '١) المفتاح مقفول افتراضيًا (docs_gate.enforce = false)', r && r.docs_gate);
  ok(!docsCond(r), '١-ب) مفيش شرط «docs» لما المفتاح مقفول — مفيش منع جديد على برود');
  ok(!((r && r.blockers) || []).some((b) => b.key === 'docs'), '١-ج) «docs» مش في الموانع');

  // ٢) المفتاح مفتوح + مستندات ناقصة ⇒ شرط ظاهر بالناقص بالاسم، والتحرك مقفول
  D.setSetting('docs_gate_enforce', true);
  r = await ready();
  const c2 = docsCond(r);
  ok(!!c2, '٢) شرط «docs» ظهر على مسار التحرك لما المفتاح اتفتح');
  ok(c2 && c2.ok === false, '٢-ب) الشرط فاشل (المستندات ناقصة)');
  ok(c2 && /رخصة|تأمين|صورة وجه|سجل/.test(String(c2.why || '')), '٢-ج) السبب بيسمّي المستند الناقص', c2 && c2.why);
  ok(((r && r.blockers) || []).some((b) => b.key === 'docs'), '٢-د) الشرط داخل في الموانع');
  ok(r && r.can_move === false, '٢-هـ) can_move = false');

  // ٣) المسار الحقيقي: تسجيل «تحرك للتحميل» (٥) — ده اللي بيفتح أول نقلة فعليًا.
  //    السواق نفسه مالوش المرحلة ٥ (DRIVER_STAGES = [7,8,9,10,12,13])؛ المكتب هو اللي بيسجلها،
  //    واللافتة في شاشة السواق بتوعد بمنع «أول نقلة» — فالمنع لازم يكون على المسار اللي بيسجلها.
  //    تهيئة: المراحل ١..٤ مسجلة (مفيش مسار منتج بيسجلها من غير نقلة كاملة، فبتتكتب هنا صريح).
  for (const st of [1, 2, 3, 4]) ins('op_stage_events', { op: 'OP-DG', stage: st, event_at: new Date().toISOString(), recorded_at: new Date().toISOString(), by_user: 'system', by_role: 'system', approx: 0 });
  const before = stageRows();
  const mv = await call('POST', '/api/op-stages', tokOffice, { code: 'OP-DG', stage: 5, event_at: new Date().toISOString() });
  const mvJ = J(mv);
  ok(mv.status === 400, '٣) تسجيل «تحرك للتحميل» (٥) اترفض ٤٠٠', { status: mv.status, body: mv.body.slice(0, 200) });
  ok(mvJ && /شروط التحرك/.test(String(mvJ.error || mvJ.message || '')), '٣-ب) الرسالة بتقول إن التحرك مقفول بشروطه', mvJ && (mvJ.error || mvJ.message));
  ok(!stageRows().includes(5) && stageRows().length === before.length, '٣-ج) المرحلة ٥ ما اتسجلتش — المنع فعلي مش كلام', stageRows());

  // ٤) بعد رفع واعتماد المستندات المطلوبة ⇒ الشرط بيدّي ok والمنع بيرتفع
  const LG = require('../licgate');
  const kinds = [['trucks', 'TK-DG', LG.TRUCK_LIC_KINDS], ['trucks', 'TK-DG', LG.TRUCK_INS_KINDS], ['drivers', 'DR-DG', LG.DRV_FACE_KINDS], ['drivers', 'DR-DG', LG.DRV_REG_KINDS], ['drivers', 'DR-DG', LG.DRV_INS_KINDS]];
  for (const [entity, code, ks] of kinds) for (const k of ks) ins('attachments', { entity, ref_code: code, kind: k, name: k + '.pdf', review: 'معتمد', stored: 'x', mime: 'application/pdf', is_test: 0 });
  r = await ready();
  const c4 = docsCond(r);
  ok(!!c4 && c4.ok === true, '٤) بعد الاعتماد الشرط عدّى (ok = true)', c4 && c4.why);
  ok(!((r && r.blockers) || []).some((b) => b.key === 'docs'), '٤-ب) «docs» خرج من الموانع');

  // ٥) والمفتاح لما يتقفل تاني، الشرط بيروح خالص (السلوك القديم بالظبط)
  D.setSetting('docs_gate_enforce', false);
  r = await ready();
  ok(!docsCond(r), '٥) إقفال المفتاح بيرجّع السلوك القديم (مفيش شرط مستندات)');

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  setTimeout(() => process.exit(fail ? 1 : 0), 50);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
