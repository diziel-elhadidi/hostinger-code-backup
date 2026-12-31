'use strict';
// UJ-ERR-01 — POST /api/client-errors بيرد 403 «نوع حسابك بوابة» لحساب عميل.
//   الفحص: سيرفر حقيقي + جلسة حساب عميل (role = portal) + POST حقيقي على المنفذ.
//   المطلوب: العميل يقدر يبلّغ عن خطأ في شاشته (ده الغرض من المسار) — والصف يتخزن.
const http = require('node:http'), crypto = require('node:crypto');
const U = require('./_uiharness.js'); U.makeEnv('ujerr01');
const D = require('../db'); const { server } = require('../server');
const PT_ROLE = require('../portal').ROLE;
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map(r => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map(x => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map(x => o[x])).lastInsertRowid; };
function post(port, p, body, cookie) {
  return new Promise((resolve) => {
    const data = JSON.stringify(body || {});
    const rq = http.request({ host: '127.0.0.1', port, path: p, method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app', 'content-length': Buffer.byteLength(data), cookie } }, (rs) => {
      const c = []; rs.on('data', x => c.push(x)); rs.on('end', () => { const t = Buffer.concat(c).toString(); let j = null; try { j = JSON.parse(t); } catch (e) { } resolve({ status: rs.statusCode, json: j, body: t.slice(0, 200) }); });
    });
    rq.on('error', e => resolve({ status: 0, body: String(e.message) })); rq.end(data);
  });
}
(async () => {
  const h = D.hashPw('pw-ujerr');
  const uid = ins('users', { username: 'client1', name: 'عميل', role: PT_ROLE, salt: h.salt, hash: h.hash, active: 1, must_change: 0, party: 'CL-1', email: 'client1@test.local' });
  const tok = crypto.randomBytes(24).toString('hex');
  ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 });
  const cookie = 'sid=' + tok;
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const r = await post(port, '/api/client-errors', { kind: 'error', screen: '#/shipment', action: 'render', message: 'فحص UJ-ERR-01' }, cookie);
  ok('حساب العميل يقدر يبلّغ عن خطأ في شاشته (200)', r.status === 200, 'status=' + r.status + ' body=' + String(r.body).slice(0, 90));
  const row = D.db.prepare("SELECT message FROM client_errors ORDER BY id DESC LIMIT 1").get();
  ok('البلاغ اتخزن فعلاً', !!row && /UJ-ERR-01/.test(String(row.message || '')), row ? String(row.message).slice(0, 40) : 'مفيش صف');
  try { server.close(); } catch (e) { }
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
