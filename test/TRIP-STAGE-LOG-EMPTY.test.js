'use strict';
// ============================================================================
// TRIP-STAGE-LOG-EMPTY — إثبات على المسار الحقيقي إن سجل المراحل بقى من الأحداث
// ----------------------------------------------------------------------------
// البند: «سجل مراحل النقلة فاضي: الشاشة بتعرض المرحلة من حالة النقلة (STATUS_STAGE)
// مش من الأحداث — التايم لاين بيقول ١٣ من غير أي حدث ورا الـ١٢ اللي قبلها».
//
// الإصلاح موجود في الفرع (`stages.js:89 stageNoOf` بقى من الأحداث بس، و
// `:92 stageIndicatorOf` اتفصل كمؤشر، و`syncFromStatus` بيكتب حدث على كل تغيير
// حالة حقيقي). التيست ده إثبات مش إصلاح:
//  ١) نقلة «تم التسليم» من غير أي حدث ⇒ التايم لاين فاضي و`current` = ١ (مش ١٣ مخترعة).
//  ٢) تغيير الحالة من مسار السيرفر ⇒ حدث مرحلة حقيقي بيتكتب (السجل بيتعبّى من الواقع).
//  ٣) تسجيل مرحلة من مسارها ⇒ `current` بيمشي ورا الحدث، والحالة تفضل مؤشر بس.
//
// تعديل التيست (٢ يناير ٢٠٢٧) — سبب مكتوب: النسخة الأولى كانت بتطلب حاجتين مش موجودين في التصميم،
// والاتنين غلط في التيست مش في الكود:
//   أ) كانت بتحرّك الحالة لـ«في الطريق» بحساب عمليات — والسيرفر بيرفضها بالتصميم
//      (server.js:1149: «بدء الرحلة وتحريكها للسائق من تطبيقه أو لمدير النظام فقط»)، فكانت بترجع ٤٠٣.
//   ب) كانت بتسجّل المرحلة ١٣ من غير بوابات التسليم الحقيقية (delivergate · إثبات التسليم · POD من مصدرين
//      · وزن) — والرفض ٤٠٠ كان صح. تسجيل ١٣ محتاج سياق تسليم كامل، ومش ده اللي البند بيثبته.
// البند بيثبت إن السجل بقى مصدر المرحلة؛ فالتيست بقى يستخدم تغيير حالة مسموح (٣) + تسجيل مرحلة من مسارها (٤).
//   node test/TRIP-STAGE-LOG-EMPTY.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-stglog-'));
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
const today = new Date().toISOString().slice(0, 10);

(async () => {
  const U = Number(ins('users', { username: 'ops_stglog', name: 'موظف تشغيل', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'opslog@x.co', phone_verified: 1 }).lastInsertRowid);
  const tok = 'tok-log-' + Math.random().toString(36).slice(2);
  ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });
  ins('parties', { code: 'P-LG', name: 'عميل السجل', type: 'عميل مباشر', client_class: '', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: 'OP-LG', client: 'P-LG', status: 'تم التسليم', approval: 'معتمد', client_ok: 'موافق', start_date: today, delivery_date: today, created_at: new Date().toISOString(), client_price: 10000, is_test: 0 });
  // النقلة التانية بتبدأ من غير حالة (بداية) عشان موظف التشغيل يقدر يحرّكها لـ«جاري التنفيذ» —
  // السيرفر بيمنع «جاري التنفيذ» على نقلة ليها حالة أصلًا إلا لمدير النظام (server.js:1180).
  ins('operations', { code: 'OP-LG2', client: 'P-LG', status: '', approval: 'معتمد', client_ok: 'موافق', start_date: today, created_at: new Date().toISOString(), client_price: 10000, is_test: 0 });
  const evs = () => D.db.prepare('SELECT stage FROM op_stage_events WHERE op=? AND COALESCE(void,0)=0 ORDER BY stage').all('OP-LG2').map((r) => +r.stage);

  // ١) نقلة مسلّمة من غير أي حدث
  let r = await call('GET', '/api/op-stages/OP-LG', tok);
  let j = J(r) || {};
  ok(r.status === 200, '١) GET /api/op-stages ⇒ ٢٠٠', r.status);
  ok(Array.isArray(j.stages) && j.stages.length === 0, '١-ب) التايم لاين فاضي فعلًا (مفيش أحداث)', j.stages && j.stages.length);
  ok(j.current === 1, '١-ج) current = ١ (أول مرحلة) — مش ١٣ مخترعة من الحالة', j.current);
  const S = require('../stages');
  const ind = S.stageIndicatorOf({ code: 'OP-LG', status: 'تم التسليم' });
  ok(ind === 13 && S.stageNoOf({ code: 'OP-LG', status: 'تم التسليم' }) === 1, '١-د) المؤشر (١٣) اتقسم عن السجل (١) — الحالة مؤشر مش مصدر', { ind, no: S.stageNoOf({ code: 'OP-LG', status: 'تم التسليم' }) });

  // ٢) تغيير الحالة من مسار السيرفر ⇒ حدث حقيقي (حالة مسموحة لموظف التشغيل: «جاري التنفيذ» ⇒ ٣)
  const up = await call('PUT', '/api/operations/OP-LG2', tok, { status: 'جاري التنفيذ' });
  try { D.bump(); } catch (e) {}
  const afterStatus = evs();
  ok(up.status === 200, '٢) تغيير حالة النقلة من مسار السيرفر ⇒ ٢٠٠', { status: up.status, body: up.body.slice(0, 160) });
  ok(afterStatus.includes(3), '٢-ب) حدث المرحلة ٣ (قبول) اتكتب من تغيير الحالة', afterStatus);
  const j2 = J(await call('GET', '/api/op-stages/OP-LG2', tok)) || {};
  ok(j2.current === 3, '٢-ج) current بقى ٣ من الحدث — مش ١٣ من الحالة المخزّنة', j2.current);

  // ٣) تسجيل المرحلة ٤ من مسارها الحقيقي (POST /api/op-stages) — والحالة تفضل «جاري التنفيذ» (٣)
  const rec4 = await call('POST', '/api/op-stages', tok, { code: 'OP-LG2', stage: 4, reason: 'إسناد العربية والسواق' });
  try { D.bump(); } catch (e) {}
  const j3 = J(await call('GET', '/api/op-stages/OP-LG2', tok)) || {};
  ok(rec4.status === 200 && evs().includes(4), '٣) المرحلة ٤ اتسجلت وحدثها موجود', { status: rec4.status, body: String(rec4.body).slice(0, 160), evs: evs() });
  ok(j3.current === 4, '٣-ب) current بقى ٤ من الحدث الحقيقي (والحالة لسه ٣)', j3.current);
  ok((j3.stages || []).every((x) => x && x.name), '٣-ج) كل مرحلة في التايم لاين ليها اسم من NAMES (مفيش صف بلا اسم)', (j3.stages || []).length);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  setTimeout(() => process.exit(fail ? 1 : 0), 50);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
