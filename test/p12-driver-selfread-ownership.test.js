'use strict';
// p12-driver-selfread-ownership.test.js — بند الشيت DRIVER-SELFREAD-OWNERSHIP (P12)
// البند: قراءة السواق لصفه + تيست الملكية — الهوية من user_id بتاع المتصل، مش من كود في الطلب.
// التيست بينادي راوتر السيرفر الحقيقي (driver.route) بحسابين سواقين مختلفين، وبيتحقق إن:
//   ١) كل سواق بيشوف رحلته هو بس.
//   ٢) لو حد زوّد ?driver=<كود التاني> أو ?code=<نقلة التانية> في الطلب، الرد مايتغيّرش — الهوية من الجلسة.
//   ٣) حساب مش سواق ⇒ ٤٠٣.
const path = require('node:path');
const H = require('./_ujops');
const { D } = H.boot('drvselfread');
const DRV = require('../driver');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

// سواقين + حسابين + نفلتين (كل سواق على نقلته)
const s1 = H.seed(D);
const uid1 = (D.db.prepare('INSERT INTO users(username,name,role,active) VALUES(?,?,?,?)').run('drvA', 'سواق أ', 'driver', 1), D.db.prepare('SELECT id FROM users WHERE username=?').get('drvA').id);
D.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(uid1, s1.driver);
const uA = { id: uid1, username: 'drvA', name: 'سواق أ', role: 'driver' };

const _d2 = D.insert('drivers', { name: 'سواق ب', phone: '01000000009', status: 'نشط' }, 'test');
const code2 = (typeof _d2 === 'string') ? _d2 : _d2.code;
const uid2 = (D.db.prepare('INSERT INTO users(username,name,role,active) VALUES(?,?,?,?)').run('drvB', 'سواق ب', 'driver', 1), D.db.prepare('SELECT id FROM users WHERE username=?').get('drvB').id);
D.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(uid2, code2);
const uB = { id: uid2, username: 'drvB', name: 'سواق ب', role: 'driver' };

const _t2 = D.insert('trucks', { head_plate: 'TEST-2', type: 'تريلا', status: 'متاحة' }, 'test');
const truck2 = (typeof _t2 === 'string') ? _t2 : _t2.code;
const _o2 = D.insert('operations', { offer: s1.offer, truck: truck2, driver: code2, status: 'جاري التنفيذ', start_date: '2026-12-20', c_rate: 200, s_rate: 150, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' }, 'test');
const op2 = (typeof _o2 === 'string') ? _o2 : (_o2 && _o2.code);
// APPROVAL-DEFAULT-1227: أي سجل جديد = «بانتظار الموافقة»، والـcontext بيقرا المعتمد بس — فالاعتماد جزء من التمهيد
for (const c of [s1.op, op2]) D.db.prepare('UPDATE operations SET approval=? WHERE code=?').run('معتمد', c);
ok(!!op2 && op2 !== s1.op, 'تمهيد: نفلتين لسواقين مختلفين (' + s1.op + ' / ' + op2 + ')');

async function call(method, urlPath, user) {
  const mk = (st) => (m) => { const e = new Error(m); e.status = st; return e; };
  let out = { status: null, body: null };
  const ctx = {
    req: { socket: { remoteAddress: '127.0.0.1' }, headers: {} }, res: {}, url: urlPath,
    p: urlPath.split('?')[0].replace(/^\/+|\/+$/g, '').split('/'), method, u: user,
    send: (res, status, payload) => { out.status = status; out.body = payload; return true; },
    readBody: async () => ({}), bad: mk(400), forbid: mk(403), nf: mk(404),
  };
  try { await DRV.route(ctx); } catch (e) { out.status = e.status || 500; out.body = { error: e.message }; }
  return out;
}

(async () => {
// ---- ١) كل سواق بيشوف رحلته ----
const a = await call('GET', '/driver/home', uA);
const b = await call('GET', '/driver/home', uB);
const sa = JSON.stringify(a.body || {}), sb = JSON.stringify(b.body || {});
ok(a.status === 200 && sa.includes(s1.op), '١) السواق أ بيشوف نقلته (' + s1.op + ')', a.status);
ok(b.status === 200 && sb.includes(op2), '١ب) السواق ب بيشوف نقلته (' + op2 + ')', b.status);

// ---- ٢) الملكية: كل واحد مش شايف نقلة التاني ----
ok(!sa.includes(op2), '٢) رد السواق أ مافيهوش نقلة السواق ب', { op2 });
ok(!sb.includes(s1.op), '٢ب) رد السواق ب مافيهوش نقلة السواق أ', { op1: s1.op });

// ---- ٣) الهوية من الجلسة: كود في الطلب مايغيّرش حاجة ----
const a2 = await call('GET', '/driver/home?driver=' + encodeURIComponent(code2) + '&code=' + encodeURIComponent(op2), uA);
const sa2 = JSON.stringify(a2.body || {});
ok(a2.status === 200 && !sa2.includes(op2), '٣) ?driver=<كود التاني>&code=<نقلته> مايفتحش نقلة السواق ب — الهوية من الجلسة', a2.status);

// ---- ٤) حساب مش سواق ⇒ ٤٠٣ ----
const clientUser = { id: 999999, username: 'clientX', name: 'عميل', role: 'client', party: s1.client };
const c = await call('GET', '/driver/home', clientUser);
ok(c.status === 403, '٤) حساب مش سواق على /driver/home ⇒ ٤٠٣', c);

console.log('\np12-driver-selfread-ownership: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
})();
