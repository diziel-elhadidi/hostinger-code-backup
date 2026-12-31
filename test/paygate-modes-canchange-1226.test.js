'use strict';
// PAYGATE-MODES-CANCHANGE (٢٦ ديسمبر ٢٠٢٦ — قرار محمد ٢:٠٨ص):
//   كل مفاتيح البوابات تحت paygateauth.canChange (pay_gate_mode_authorized، seed [٣، ١٥٩]) — أي حد تاني ٤٠٣ + تدقيق.
//   المفاتيح: credit_gate_off · insure_policy_gate · docs_gate_enforce · price_confirm_enforce · custody_client_ack_gate ·
//   owner_gate_enforce · drvgate_enabled · service_stop_mode (collect) · payoutgate.saveMode.
// الحكم: بيفشل على faf21856 (المدير التنفيذي/الأدمن مش في القايمة بياخد ٢٠٠) وبيعدّي على الفرع.
//   node test/paygate-modes-canchange-1226.test.js
const fs = require('node:fs'); const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('pgmode-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = "Gr!pass1234"; process.env.DIZIEL_TEST_FAST_LOGIN = "1"; process.env.LSNODE_ROOT = "/x/test.diziel.app";
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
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
const err = (r) => String((J(r) || {}).error || (J(r) || {}).message || r.body || '').slice(0, 160);

// المستخدمون: ٣ (مسموح بالـseed) · ٤ (أدمن مش في القايمة) · محاسب
const asUser = (id, un, role) => {
  const r = D.db.prepare("UPDATE users SET username=?, role=?, active=1, must_change=0 WHERE id=?").run(un, role, id);
  if (!r.changes) ins('users', { id, username: un, name: un, role, salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, email: un + '@x.co' });
  return id;
};
D.db.prepare("DELETE FROM settings WHERE k='pay_gate_mode_authorized'").run();
// حساب ٣ = المالك (elhadidi) عشان حارس «الأرقام المالية للمالك فقط» يعدّي — والفرق يبان من paygateauth
asUser(3, 'elhadidi', 'admin'); asUser(4, 'pg4', 'admin');
const ACC = Number(ins('users', { username: 'pgacc', name: 'pgacc', role: 'accountant', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, email: 'pgacc@x.co' }).lastInsertRowid);
// قسم «الإعدادات» مقفول افتراضيًا بمنحة IT — بنمنحه للتلاتة عشان الفرق يبان من paygateauth بس (مش من قفل القسم)
require('../itperms');
const grantSettings = (un) => D.db.prepare("INSERT INTO admin_grants(username, section, granted_by, granted_at, expires_at) VALUES(?,?,?,?,?)").run(String(un).toLowerCase(), 'settings', 'test', Date.now(), Date.now() + 30 * 86400e3);
grantSettings('elhadidi'); grantSettings('pg4'); grantSettings('pgacc');
// المالك = صف في owner_accounts (backupx.ownerNames) — من غيره حارس «الأرقام المالية للمالك فقط» يرفض credit_gate_off
ins('owner_accounts', { username: 'elhadidi', created_by: 'test', created_at: new Date().toISOString() });
const T3 = ses(3, 'elhadidi'), T4 = ses(4, 'pg4'), TA = ses(ACC, 'pgacc');
let _ids = []; try { _ids = require('../paygateauth').allowedIds() || []; } catch (e) { _ids = []; }
ok(_ids.includes(3) && !_ids.includes(4), 'صفر) القايمة = [٣، ١٥٩] (٣ مسموح · ٤ لأ)', { ids: _ids });
D.bump();

const putSettings = (body, tok) => call('PUT', '/api/settings', tok, body);
const KEYS = [
  ['credit_gate_off', { credit_gate_off: 'on' }],
  ['insure_policy_gate', { insure_policy_gate: true }],
  ['docs_gate_enforce', { docs_gate_enforce: true }],
  ['price_confirm_enforce', { price_confirm_enforce: true }],
  ['custody_client_ack_gate', { custody_client_ack_gate: true }],
  ['owner_gate_enforce', { owner_gate_enforce: true }],
  ['drvgate_enabled', { drvgate_enabled: true }]
];

(async () => {
  for (const [key, body] of KEYS) {
    let r = await putSettings(body, T3);
    ok(r.status === 200, '٣ ⇒ ٢٠٠ · ' + key, { s: r.status, e: err(r) });
    r = await putSettings(body, T4);
    ok(r.status === 403, '٤ (أدمن مش في القايمة) ⇒ ٤٠٣ · ' + key, { s: r.status, e: err(r) });
    r = await putSettings(body, TA);
    ok(r.status === 403, 'محاسب ⇒ ٤٠٣ · ' + key, { s: r.status, e: err(r) });
  }

  // service_stop_mode — راوت التحصيل
  const putCollect = (tok) => call('POST', '/api/collect/settings', tok, { service_stop_mode: 'block' });
  let r = await putCollect(T3);
  ok(r.status === 200, '٣ ⇒ ٢٠٠ · service_stop_mode', { s: r.status, e: err(r) });
  r = await putCollect(T4);
  ok(r.status === 403, '٤ (أدمن) ⇒ ٤٠٣ · service_stop_mode', { s: r.status, e: err(r) });
  r = await putCollect(TA);
  ok(r.status === 403, 'محاسب ⇒ ٤٠٣ · service_stop_mode', { s: r.status, e: err(r) });

  // payoutgate.saveMode — مفيش راوت بيناديها دلوقتي: من الموديول مباشرة
  const PG = require('../payoutgate');
  let okv = null; try { okv = PG.saveMode({ mode: 'warn' }, { id: 3, username: 'elhadidi' }); } catch (e) { okv = { err: e.message }; }
  ok(okv && okv.ok === true, '٣ ⇒ يقدر يحفظ وضع بوابة الصرف', okv);
  let e4 = null; try { PG.saveMode({ mode: 'off' }, { id: 4, username: 'pg4', role: 'admin' }); } catch (e) { e4 = e; }
  ok(e4 && e4.status === 403, '٤ ⇒ ٤٠٣ على payoutgate.saveMode', e4 && { status: e4.status, msg: e4.message });
  let ea = null; try { PG.saveMode({ mode: 'off' }, { id: ACC, username: 'pgacc', role: 'accountant' }); } catch (e) { ea = e; }
  ok(ea && ea.status === 403, 'محاسب ⇒ ٤٠٣ على payoutgate.saveMode', ea && { status: ea.status, msg: ea.message });

  // التدقيق: كل رفض متسجل
  const denied = D.db.prepare("SELECT count(*) c FROM audit WHERE action='pay_gate_mode_denied'").get().c;
  ok(denied >= 9, 'كل رفض متسجل في التدقيق (pay_gate_mode_denied ≥ ٩)', { denied });

  // الافتراضي الجديد لوضع إيقاف الخدمة
  const COLL = require('../collect');
  D.db.prepare("DELETE FROM settings WHERE k='collect'").run();
  ok(COLL.cfg().service_stop_mode === 'block', 'افتراضي service_stop_mode = block مش warn', { v: COLL.cfg().service_stop_mode });

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  console.log(fails ? '\nFAILED PGMODES — ' + fails + '/' + checks : '\nOK PGMODES — ' + checks + '/' + checks + ' فحص: كل مفاتيح البوابات تحت paygateauth.canChange');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
