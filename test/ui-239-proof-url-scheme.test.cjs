'use strict';
// UI-239 — proof_url بيتاخد زي ما هو من غير فحص إنه http/https ⇒ ممكن javascript: أو رابط مش آمن.
//   الدليل: سيرفر حقيقي + POST حقيقي على /api/tasks/<code>/edit (نفس اللي الشاشة بتبعته) + قراءة الصف من الدريل.
const http = require('node:http'), crypto = require('node:crypto');
const U = require('./_uiharness.js'); U.makeEnv('ui239');
const D = require('../db'); const { server } = require('../server');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map(r => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map(x => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map(x => o[x])).lastInsertRowid; };
function post(port, p, body, cookie) {
  return new Promise((resolve) => {
    const data = JSON.stringify(body);
    const rq = http.request({ host: '127.0.0.1', port, path: p, method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app', 'content-length': Buffer.byteLength(data), cookie } }, (rs) => {
      const c = []; rs.on('data', x => c.push(x)); rs.on('end', () => { const t = Buffer.concat(c).toString(); let j = null; try { j = JSON.parse(t); } catch (e) { } resolve({ status: rs.statusCode, json: j, body: t.slice(0, 300) }); });
    });
    rq.on('error', e => resolve({ status: 0, body: String(e.message) })); rq.end(data);
  });
}
(async () => {
  const h = D.hashPw('pw-ui239');
  const uid = ins('users', { username: 'melhadidi', name: 'محمد', role: 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: 'melhadidi@diziel-staff.com' });
  const tok = crypto.randomBytes(24).toString('hex');
  ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 });
  const cookie = 'sid=' + tok;
  ins('tasks', { code: 'T-UI239', title: 'بند فحص رابط الدليل', status: 'مفتوحة', assignee: 'melhadidi', created_by: 'melhadidi' });
  ok('بند التيست اتزرع في tasks', !!D.db.prepare("SELECT code FROM tasks WHERE code='T-UI239'").get());

  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  // (١) رابط خطير: لازم يترفض أو يتنضف
  const evil = await post(port, '/api/tasks/T-UI239/edit', { field: 'proof_url', value: 'javascript:alert(document.cookie)' }, cookie);
  const stored1 = (D.db.prepare("SELECT proof_url FROM tasks WHERE code='T-UI239'").get() || {}).proof_url || '';
  ok('POST javascript: ما اتنفذش كنجاح صامت', !(evil.status === 200 && /javascript:/i.test(String(stored1))), 'status=' + evil.status + ' stored=' + String(stored1).slice(0, 40));
  ok('مفيش javascript: متخزن في proof_url', !/^\s*javascript:/i.test(String(stored1)), JSON.stringify(String(stored1).slice(0, 60)));

  // (٢) رابط سليم: لازم يتقبل زي ما هو (ضبط)
  const good = await post(port, '/api/tasks/T-UI239/edit', { field: 'proof_url', value: 'https://example.com/proof.png' }, cookie);
  const stored2 = (D.db.prepare("SELECT proof_url FROM tasks WHERE code='T-UI239'").get() || {}).proof_url || '';
  ok('رابط https سليم بيتقبل', good.status === 200 && stored2 === 'https://example.com/proof.png', good.status + ' ' + String(stored2).slice(0, 40));

  try { server.close(); } catch (e) { }
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
