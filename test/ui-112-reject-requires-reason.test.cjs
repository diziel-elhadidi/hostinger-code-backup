'use strict';
// UI-112 — «الرفض بيبعت سبب ثابت «مرفوض من الإدارة» من غير ما يسأل».
//   الفحص سلوكي: سيرفر حقيقي + POST رفض بدون سبب على المنفذ، وبعدين نقرا اللي اتخزن فعلاً.
//   المطلوب: الرفض من غير سبب يترفض (أو على الأقل ميتخزنش سبب وهمي مكان كلام المستخدم).
const http = require('node:http'), crypto = require('node:crypto');
const U = require('./_uiharness.js'); U.makeEnv('ui112');
const D = require('../db'); require('../server');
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
  const h = D.hashPw('pw-ui112');
  const uid = ins('users', { username: 'admin112', name: 'مدير', role: 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: 'admin112@diziel-staff.com' });
  const tok = crypto.randomBytes(24).toString('hex');
  ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 });
  const cookie = 'sid=' + tok;
  const now = new Date().toISOString();
  D.db.prepare("INSERT INTO fuel_topups(code,date,amount,method,note,created_by,created_at,state) VALUES('FUEL-T1',?,?,?,?,?,?,?)").run(now.slice(0, 10), 1000, 'تحويل', '', 'admin112', now, 'بانتظار الاعتماد');
  ok('طلب شحن اتزرع في fuel_topups', !!D.db.prepare("SELECT code FROM fuel_topups WHERE code='FUEL-T1'").get());

  // بننادي الدالة الحقيقية اللي الراوت بيناديها (server.js:3339 → FA.decideTopup) على نفس الـDB
  const FA = require('../fueladmin');
  let threw = null;
  try { FA.decideTopup({ username: 'admin112', role: 'admin' }, 'FUEL-T1', false, {}); } catch (e) { threw = e; }
  const note = String((D.db.prepare("SELECT note FROM fuel_topups WHERE code='FUEL-T1'").get() || {}).note || '');
  ok('الرفض من غير سبب ما بيعديش كنجاح صامت', !!(threw) || note !== 'مرفوض من الإدارة', 'threw=' + (threw && threw.message) + ' note=' + note.slice(0, 40));
  ok('الملاحظة المخزنة مش سبب وهمي من عند النظام', note !== 'مرفوض من الإدارة', JSON.stringify(note.slice(0, 40)));
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
