'use strict';
// test/uj-truck-10-driver-accept.test.js — 2026-12-22 · UJ-TRUCK-10
// «قبول السائق — بطاقة النقلة في تطبيقه: قبول أو رفض بسبب».
// تثبيت — الكود كان مبني قبل البند. السطح: ويب (شاشة السواق). التطبيق النايتف مش متحقق هنا.
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const H = require('./_ujops');
const { D } = H.boot('truck10');
const { server } = require('../server');
const OA = require('../opsaccept');
const { Readable } = require('node:stream');

const ins = (t, o) => { const have = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name)); const k = Object.keys(o).filter((x) => have.has(x));
  return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
const s0 = H.seed(D);
OA.ensure();
const drv = (name, code) => {
  const uid = Number(ins('users', { username: name, name, role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone: '0100000' + String(Math.floor(Math.random() * 9000) + 1000) }).lastInsertRowid);
  try { D.db.prepare('UPDATE users SET phone_verified=1 WHERE id=?').run(uid); } catch (e) {}
  D.db.prepare('UPDATE drivers SET user_id=?, approval=? WHERE code=?').run(uid, 'معتمد', code);
  const tok = 'tok-' + name;
  ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString() });
  return tok;
};
// سواق النقلة + سواق تاني (مش بتاعها) + عميل
const tokMine = drv('drv10a', s0.driver);
const otherDriver = H.code(D.insert('drivers', { name: 'سواق تاني', phone: '01000000999', status: 'نشط', approval: 'معتمد' }, 'test'));
const tokOther = drv('drv10b', otherDriver);
const tokClient = (() => { const uid = Number(ins('users', { username: 'cli10', name: 'عميل', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: s0.client }).lastInsertRowid);
  const t = 'tok-cli10'; ins('sessions', { token: t, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString() }); return t; })();
D.db.prepare('UPDATE trucks SET supplier=? WHERE code=?').run(s0.supplier, s0.truck);
D.db.prepare("UPDATE operations SET status='جاري التنفيذ', driver_ok=NULL, owner_ok='نعم', price_mode='سعر مسند' WHERE code=?").run(s0.op);
D.bump();

const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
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
const op = () => D.db.prepare('SELECT driver_ok, driver_ok_note, status, cancel_reason FROM operations WHERE code=?').get(s0.op) || {};
const audits = () => Number((D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='op_driver_accept'").get() || {}).c);

(async () => {
  ok(OA.stateOf(D.db.prepare('SELECT * FROM operations WHERE code=?').get(s0.op)) === 'pending_driver', 'النقلة على «بانتظار قبول السواق» قبل أي إجراء', OA.stateOf(D.db.prepare('SELECT * FROM operations WHERE code=?').get(s0.op)));

  // ١) حساب مش بتاع السواق
  let r = await call('POST', '/api/driver/ops/' + s0.op + '/accept', tokOther, { ok: true });
  ok(r.status === 403 || r.status === 404, 'سواق تاني على نفس النقلة = ٤٠٣/٤٠٤ (مش قبول)', r.status + ' ' + r.body.slice(0, 120));
  r = await call('POST', '/api/driver/ops/' + s0.op + '/accept', tokClient, { ok: true });
  ok(r.status === 403, 'حساب عميل = ٤٠٣ (الشاشة للسواقين بس)', r.status + ' ' + r.body.slice(0, 120));
  ok(String(op().driver_ok || '') === '', 'ولا محاولة منهم غيّرت حالة النقلة', op().driver_ok);

  // ٢) رفض من غير سبب
  r = await call('POST', '/api/driver/ops/' + s0.op + '/accept', tokMine, { ok: false });
  ok(r.status === 400 && /سبب/.test(r.body), 'رفض من غير سبب = ٤٠٠', r.status + ' ' + r.body.slice(0, 140));
  ok(String(op().driver_ok || '') === '', 'والنقلة ما اتلمستش', op().driver_ok);

  // ٣) رفض بسبب
  r = await call('POST', '/api/driver/ops/' + s0.op + '/accept', tokMine, { ok: false, note: 'العربية مش مطابقة للحمولة' });
  ok(r.status === 200, 'رفض بسبب = ٢٠٠', r.status + ' ' + r.body.slice(0, 140));
  const o1 = op();
  ok(String(o1.driver_ok) === 'لا', 'driver_ok = لا', o1.driver_ok);
  ok(String(o1.status) === 'ملغاة', 'والنقلة بقت «ملغاة»', o1.status);
  ok(String(o1.cancel_reason || '').indexOf('رفض السواق') >= 0 && String(o1.cancel_reason || '').indexOf('العربية') >= 0, 'وسبب الإلغاء مكتوب بالسبب', o1.cancel_reason);

  // ٤) قبول على نقلة تانية
  const op2 = H.code(D.insert('operations', { offer: s0.offer, client: s0.client, supplier: s0.supplier, truck: s0.truck, driver: s0.driver, status: 'جاري التنفيذ', start_date: '2026-12-20', c_rate: 100, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا', driver_ok: null, owner_ok: 'نعم', price_mode: 'سعر مسند' }, 'test'));
  D.bump();
  r = await call('POST', '/api/driver/ops/' + op2 + '/accept', tokMine, { ok: true });
  ok(r.status === 200, 'قبول السواق = ٢٠٠', r.status + ' ' + r.body.slice(0, 140));
  const o2 = D.db.prepare('SELECT driver_ok FROM operations WHERE code=?').get(op2) || {};
  ok(String(o2.driver_ok) === 'نعم', "driver_ok = نعم", o2.driver_ok);

  // ٥) قبول تاني على نفس النقلة — إيه اللي بيحصل بالظبط؟
  const before = audits();
  r = await call('POST', '/api/driver/ops/' + op2 + '/accept', tokMine, { ok: true });
  const after = audits();
  console.log('   ↳ قبول تاني: status=' + r.status + ' · body=' + String(r.body).slice(0, 120) + ' · تدقيق قبل/بعد=' + before + '/' + after);
  ok(r.status === 400 && /مقبول/.test(r.body), 'قبول تاني = ٤٠٠ برسالة مفهومة («الرحلة مقبولة»)', r.status + ' ' + r.body.slice(0, 120));
  ok(after === before, 'ومفيش تدقيق مكرر (مفيش أثر مكرر)', { before, after });

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
