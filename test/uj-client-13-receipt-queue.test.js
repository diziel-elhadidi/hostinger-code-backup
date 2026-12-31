'use strict';
// test/uj-client-13-receipt-queue.test.js — 2026-12-22 · UJ-CLIENT-13
// الإيصال اللي العميل يرفعه يدخل طابور مراجعة الحسابات كصف تحويل «مستني تأكيد التحويل»،
// والقيد (ledger_code) بيتكتب عند تأكيد الحسابات بس — مش من كلام العميل.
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
  const PT = require('../paytransfer'); try { PT.ensure(); } catch (e) {}
  const PA = 'C-PA', PB = 'C-PB';
  ins('parties', { code: PA, name: 'عميل دفع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000031', email: 'pa@x.co', is_test: 0, balance: 0 });
  ins('parties', { code: PB, name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000032', email: 'pb@x.co', is_test: 0, balance: 0 });
  const UA = Number(ins('users', { username: 'pay_a', name: 'عميل دفع', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: PA, email: 'pa@x.co', perms: JSON.stringify({ accounts: true }) }).lastInsertRowid);
  const TA = ses(UA, 'paya');
  ins('offers', { code: 'OF-PA1', client: PA, status: 'تم الاتفاق', is_test: 0 });
  ins('operations', { code: 'OP-PA1', offer: 'OF-PA1', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: 'OF-PB1', client: PB, status: 'تم الاتفاق', is_test: 0 });
  ins('operations', { code: 'OP-PB1', offer: 'OF-PB1', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0 });

  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000100ffff03000006000557bfabd40000000049454e44ae426082', 'hex').toString('base64');
  const cnt = () => Number(D.db.prepare('SELECT COUNT(*) c FROM client_transfers').get().c);

  // ١) إيصال مربوط بنقلة → صف في طابور الحسابات
  const before = cnt();
  let r = await call('POST', '/api/portal/payments', TA, { amount: 5000, method: 'تحويل بنكي', ref: 'OP-PA1', note: 'تحويل بنك القاهرة', name: 'receipt.png', data: png });
  let j = J(r);
  ok(r.status === 200 && j && j.ok && j.id, 'رفع الإيصال مربوط بنقلة = 200', r.status + ' ' + String(r.body).slice(0, 120));
  ok(cnt() === before + 1, 'اتكتب صف تحويل واحد في client_transfers', cnt() - before);
  const row = D.db.prepare("SELECT * FROM client_transfers WHERE party=? ORDER BY id DESC LIMIT 1").get(PA) || {};
  ok(row.status === 'مستني تأكيد التحويل', 'حالة الصف = مستني تأكيد التحويل', row.status);
  ok(row.operation === 'OP-PA1', 'الصف مربوط بالنقلة', row.operation);
  ok(Number(row.amount) === 5000, 'المبلغ على الصف', row.amount);
  ok(!!row.receipt_stored, 'الإيصال متخزن على الصف', row.receipt_stored);
  ok(!row.ledger_code, 'مفيش قيد قبل تأكيد الحسابات', row.ledger_code);

  // ٢) الحسابات بيشوفوه في الطابور
  const q = PT.queue('مستني تأكيد التحويل').filter((x) => x.party === PA);
  ok(q.length === 1, 'الصف ظاهر في طابور الحسابات', q.length);
  ok(q[0] && q[0].party_name === 'عميل دفع' && q[0].receipt === true, 'الطابور فيه اسم العميل والإيصال', q[0] && { n: q[0].party_name, r: q[0].receipt });

  // ٣) العميل بيشوفه في تحويلاته
  r = await call('GET', '/api/portal/transfer/list', TA); j = J(r);
  ok(r.status === 200 && (j.rows || []).some((x) => x.operation === 'OP-PA1' && x.status === 'مستني تأكيد التحويل'), 'العميل يشوف الإيصال كتحويل قيد المراجعة', (j.rows || []).map((x) => x.operation));

  // ٤) إيصال مش مربوط بنقلة → مفيش صف (ومفيش كسر للمسار)
  const before2 = cnt();
  r = await call('POST', '/api/portal/payments', TA, { amount: 700, method: 'نقدي', note: 'دفع في المكتب', name: 'cash.png', data: png });
  ok(r.status === 200, 'إيصال غير مربوط لسه بيترفع = 200', r.status + ' ' + String(r.body).slice(0, 100));
  ok(cnt() === before2, 'مفيش صف تحويل من غير نقلة', cnt() - before2);
  let aud = 0; try { aud = Number(D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='client_transfer_unlinked'").get().c); } catch (e) { aud = -1; }
  ok(aud >= 1, 'الإيصال غير المربوط بيتسجل في التدقيق', aud);

  // ٥) نقدي مربوط بنقلة → برضه صف (طريقة الدفع زي ما هي)
  const before3 = cnt();
  r = await call('POST', '/api/portal/payments', TA, { amount: 300, method: 'نقدي', ref: 'OF-PA1', name: 'cash2.png', data: png });
  ok(r.status === 200 && cnt() === before3 + 1, 'كود العرض بيتحوّل لنقلته ويتكتب صف', cnt() - before3);
  const row3 = D.db.prepare("SELECT * FROM client_transfers WHERE party=? ORDER BY id DESC LIMIT 1").get(PA) || {};
  ok(row3.operation === 'OP-PA1' && row3.channel === 'نقدي', 'الصف على النقلة الصح بالطريقة الصح', { op: row3.operation, ch: row3.channel });

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
