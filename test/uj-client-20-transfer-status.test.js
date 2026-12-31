'use strict';
// test/uj-client-20-transfer-status.test.js — 2026-12-22 · UJ-CLIENT-20 (وحالة الإيصال في بند UJ-CLIENT-13)
// العميل يشوف حالة دفعته: مستني تأكيد التحويل / مرفوض مع السبب / مدفوع — من client_transfers بتاعته هو بس.
// الفلاج pay_transfer_enabled بيقفل فتح القناة، لكن حالة التحويلات القديمة بتفضل ظاهرة للعميل.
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

(async () => {
  const PT = require('../paytransfer');
  try { PT.ensure(); } catch (e) {}
  ok(cols('client_transfers').size > 0, 'جدول client_transfers موجود', [...cols('client_transfers')].length);

  const PA = 'C-TA', PB = 'C-TB';
  ins('parties', { code: PA, name: 'عميل أ', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000011', email: 'ta@x.co', is_test: 0 });
  ins('parties', { code: PB, name: 'عميل ب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000012', email: 'tb@x.co', is_test: 0 });
  const UA = Number(ins('users', { username: 'tr_a', name: 'عميل أ', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PA, email: 'ta@x.co', perms: JSON.stringify({ accounts: true }) }).lastInsertRowid);
  const UB = Number(ins('users', { username: 'tr_b', name: 'عميل ب', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PB, email: 'tb@x.co', perms: JSON.stringify({ accounts: true }) }).lastInsertRowid);
  const US = Number(ins('users', { username: 'tr_s', name: 'موظف', role: 'admin', active: 1, email_verified: 1, email: 'ts@x.co', password: D.hashPw('pw') }).lastInsertRowid);
  const TA = ses(UA, 'ta'), TB = ses(UB, 'tb'), TS = ses(US, 'ts');

  // ثلاثة تحويلات للعميل أ (مستني / مرفوض بسبب / مدفوع) وواحد للعميل ب
  ins('client_transfers', { operation: 'OP-A1', party: PA, amount: 5000, cur: 'EGP', channel: 'تحويل بنكي', ref_no: 'REF-1', transfer_ref: 'TR-1', status: 'مستني تأكيد التحويل', created_by: 'tr_a', created_at: '2026-12-20T09:00:00Z' });
  ins('client_transfers', { operation: 'OP-A2', party: PA, amount: 800, cur: 'EGP', channel: 'إنستاباي', ref_no: 'REF-2', transfer_ref: 'TR-2', status: 'مرفوض', decision_note: 'المبلغ مش مطابق للمستحق', decided_by: 'acc', decided_at: '2026-12-20T10:00:00Z', created_by: 'tr_a', created_at: '2026-12-20T09:30:00Z' });
  ins('client_transfers', { operation: 'OP-A3', party: PA, amount: 1200, cur: 'EGP', channel: 'فودافون كاش', ref_no: 'REF-3', transfer_ref: 'TR-3', status: 'مدفوع', decided_by: 'acc', decided_at: '2026-12-20T11:00:00Z', ledger_code: 'LED-9', created_by: 'tr_a', created_at: '2026-12-20T10:30:00Z' });
  ins('client_transfers', { operation: 'OP-B1', party: PB, amount: 999, cur: 'EGP', channel: 'تحويل بنكي', ref_no: 'REF-B', transfer_ref: 'TR-B', status: 'مستني تأكيد التحويل', created_by: 'tr_b', created_at: '2026-12-20T12:00:00Z' });

  // ١) العميل يشوف حالات تحويلاته
  let r = await call('GET', '/api/portal/transfer/list', TA);
  let j = J(r);
  ok(r.status === 200, 'قايمة تحويلات العميل = 200', r.status + ' ' + String(r.body).slice(0, 120));
  const rows = (j && j.rows) || [];
  ok(rows.length === 3, 'ثلاثة تحويلات للعميل أ بس', rows.length);
  const st = rows.map((x) => x.status);
  ok(st.includes('مستني تأكيد التحويل'), 'حالة «قيد المراجعة» ظاهرة', st);
  ok(st.includes('مرفوض'), 'حالة «مرفوضة» ظاهرة', st);
  ok(st.includes('مدفوع'), 'حالة «مقبولة/مدفوع» ظاهرة', st);
  const rej = rows.find((x) => x.status === 'مرفوض');
  ok(!!(rej && rej.decision_note), 'سبب الرفض مكتوب مع الحالة', rej && rej.decision_note);
  const paid = rows.find((x) => x.status === 'مدفوع');
  ok(!!(paid && paid.decided_at), 'تاريخ القرار مع الحالة المقبولة', paid && paid.decided_at);
  ok(!rows.some((x) => x.operation === 'OP-B1'), 'تحويل عميل تاني مش ظاهر', rows.map((x) => x.operation));
  ok(j && j.enabled === false, 'الفلاج مقفول افتراضيًا والقايمة لسه بتشتغل', j && j.enabled);

  // ٢) العميل التاني بيشوف تحويله هو بس
  r = await call('GET', '/api/portal/transfer/list', TB); j = J(r);
  ok(r.status === 200 && (j.rows || []).length === 1 && j.rows[0].operation === 'OP-B1', 'عميل ب يشوف تحويله بس', j && (j.rows || []).map((x) => x.operation));

  // ٣) الموظف على مسار العميل = 403
  r = await call('GET', '/api/portal/transfer/list', TS);
  ok(r.status === 403, 'موظف على مسار تحويلات العميل = 403', r.status);

  // ٤) عميل من غير صلاحية الحسابات = 403
  D.db.prepare("UPDATE users SET perms=? WHERE id=?").run(JSON.stringify({ accounts: false }), UB);
  r = await call('GET', '/api/portal/transfer/list', TB);
  ok(r.status === 403, 'عميل بلا صلاحية حسابات = 403', r.status + ' ' + String(r.body).slice(0, 80));

  // ٥) الكود: القيد بيتكتب عند تأكيد الحسابات (ربط بند ١٣: الإيصال مش قيد لَحد ما الحسابات تأكّد)
  const src = fs.readFileSync(path.join(__dirname, '..', 'paytransfer.js'), 'utf8');
  ok(/SET status=\?,decided_by=\?,decided_at=\?,decision_note=\?,ledger_code=\?/.test(src), 'التأكيد بيكتب ledger_code على التحويل');
  ok(/status !== PENDING\) throw bad/.test(src), 'مفيش قرار مكرر على نفس التحويل');
  ok(/decision_note/.test(src) && /function mine/.test(src), 'الرفض بيحفظ السبب والقايمة بترجّعه');

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
