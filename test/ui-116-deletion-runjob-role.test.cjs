'use strict';
// UI-116 — تنفيذ طلبات الحذف المستحقة (تعمية نهائية مالهاش رجوع) من غير تأكيد، وبيظهر للتنفيذي كمان.
//   السيرفر بيمنع «التنفيذي» من execute الفردي (accountdel.js:70) لكن run-job بيسمح له
//   وبيـنفّذ كل الطلبات المستحقة مرة واحدة (accountdel.js:90 → runJob:331).
//   الفحص: جلسة تنفيذي حقيقية + POST حقيقي على المنفذ ⇒ لازم تترفض.
const http = require('node:http'), crypto = require('node:crypto');
const U = require('./_uiharness.js'); U.makeEnv('ui116');
const D = require('../db'); const { server } = require('../server');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map(r => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map(x => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map(x => o[x])).lastInsertRowid; };
function post(port, p, body, cookie) {
  return new Promise((resolve) => {
    const data = JSON.stringify(body || {});
    const rq = http.request({ host: '127.0.0.1', port, path: p, method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app', 'content-length': Buffer.byteLength(data), cookie } }, (rs) => {
      const c = []; rs.on('data', x => c.push(x)); rs.on('end', () => { const t = Buffer.concat(c).toString(); let j = null; try { j = JSON.parse(t); } catch (e) { } resolve({ status: rs.statusCode, json: j, body: t.slice(0, 300) }); });
    });
    rq.on('error', e => resolve({ status: 0, body: String(e.message) })); rq.end(data);
  });
}
(async () => {
  const h = D.hashPw('pw-ui116');
  const mk = (username, role) => { const uid = ins('users', { username, name: username, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: username + '@diziel-staff.com' }); const tok = crypto.randomBytes(24).toString('hex'); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return { uid, cookie: 'sid=' + tok }; };
  const ex = mk('exec1', 'executive');
  const ad = mk('admin1', 'admin');
  // طلب حذف مستحق (تاريخ الاستحقاق فات)
  require('../accountdel').route && null;
  ins('account_delete_requests', { user_id: ex.uid, username: 'exec1', status: 'بانتظار التنفيذ', due_at: new Date(Date.now() - 86400000).toISOString(), created_at: new Date().toISOString() });

  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  const r1 = await post(port, '/api/account-deletion/run-job', {}, ex.cookie);
  ok('التنفيذي ما يقدرش يشغّل مهمة الحذف', r1.status === 403, 'status=' + r1.status + ' body=' + String(r1.body).slice(0, 90));
  const r2 = await post(port, '/api/account-deletion/execute', { id: 1 }, ex.cookie);
  ok('التنفيذي ما يقدرش ينفّذ طلب فردي (المرجع)', r2.status === 403, 'status=' + r2.status);
  const r3 = await post(port, '/api/account-deletion/run-job', {}, ad.cookie);
  ok('المدير بيقدر (ضبط)', r3.status === 200, 'status=' + r3.status);

  try { server.close(); } catch (e) { }
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
