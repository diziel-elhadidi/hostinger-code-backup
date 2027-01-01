'use strict';
// ============================================================================
// TEST-PAYMENTS-IDEM — دفعة واحدة مش اتنين لما الشبكة تقطع والعميل يعيد.
//   تشغيل: node test/payments-idem.js
//   نفس مفتاح التكرار مرتين → نفس الرد، صف واحد، وملف واحد.
// ============================================================================
const path = require('path'), fs = require('fs'), os = require('os'), { EventEmitter } = require('events');
const DIR = fs.mkdtempSync(path.join(os.homedir(), 'pi-test-'));
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'Pi!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'test';

const D = require('../db');
const T = { pass: 0, fail: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; } else { T.fail.push(name + (extra !== undefined ? ' :: ' + extra : '')); } };

const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, party, opts) {
  const h = D.hashPw('pw-' + name);
  return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@example.com', phone: '0100' + name.length, party: party || null }, opts || {}));
}
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

const { server } = require('../server');

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = {
      status: 0, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; },
      getHeader(k) { return this.headers[k]; },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); },
    };
    server.emit('request', req, res);
    setTimeout(() => {
      if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body)));
      req.emit('end');
    }, 25);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 8000);
  });
}

const CODE = 'CD-PI-01';
ins('parties', { code: CODE, name: 'عميل الدفعة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000009001', is_test: 0 });
const uid = user('u-pay', 'portal', CODE);
const tok = sess(uid);
const cookie = 'csid=' + tok;

// صورة صغيرة زي إيصال تحويل
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const BODY = { amount: 500, method: 'تحويل بنكي', note: 'إيصال تجريبي', name: 'receipt.png', data: PNG };
const KEY = 'pay-test-' + Date.now();

const attachments = () => D.db.prepare("SELECT id, note FROM attachments WHERE entity='parties' AND ref_code=?").all(CODE);

(async () => {
  // ١) أول نداء
  const a = await call('POST', '/api/portal/payments', { cookie, headers: { 'idempotency-key': KEY }, body: BODY });
  ok('النداء الأول ٢٠٠', a.status === 200, a.status + ' ' + a.body.slice(0, 120));
  const id1 = a.json && a.json.id;
  ok('النداء الأول رجّع id', !!id1, a.body.slice(0, 120));

  // ٢) نفس المفتاح تاني — زي عميل أعاد بعد نت مقطوع
  const b = await call('POST', '/api/portal/payments', { cookie, headers: { 'idempotency-key': KEY }, body: BODY });
  ok('الإعادة ٢٠٠ مش ٤٠٩', b.status === 200, b.status + ' ' + b.body.slice(0, 120));
  ok('الإعادة رجّعت نفس الـid', b.json && b.json.id === id1, JSON.stringify(b.json));
  ok('الإعادة معلّمة idempotent_replay', !!(b.json && b.json.idempotent_replay === true), JSON.stringify(b.json));

  // ٣) القاعدة: صف واحد بس
  const rows = attachments();
  ok('صف مرفق واحد في القاعدة', rows.length === 1, rows.length);

  // ٤) ملف واحد على القرص (مش اتنين)
  let files = [];
  try {
    const up = path.join(DIR, 'uploads');
    files = fs.readdirSync(up).filter(f => f.includes('receipt') || f.startsWith('receipt'));
  } catch (e) { files = []; }
  ok('ملف واحد متخزّن', files.length <= 1, files.length + ' ' + JSON.stringify(files));

  // ٥) مفتاح مختلف = دفعة جديدة (مش بنمنع الدفعة الحقيقية اللي بعدها)
  const c = await call('POST', '/api/portal/payments', { cookie, headers: { 'idempotency-key': KEY + '-b' }, body: BODY });
  ok('مفتاح جديد ٢٠٠', c.status === 200, c.status);
  ok('مفتاح جديد عمل صف تاني', attachments().length === 2, attachments().length);

  console.log('PASS', T.pass);
  if (T.fail.length) { console.log('FAIL', T.fail.length); T.fail.forEach(f => console.log(' -', f)); process.exit(1); }
  process.exit(0);
})();
