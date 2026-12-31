'use strict';
// p12-exp017-ack-reaches-server.test.js — بند الشيت UJ-EXP-01-7-PROOF (P12)
// الفجوة اللي البند بيسميها: التيستات الحالية بتنادي custodyflow.recordDriverAck / custodyack.driverAck
// من الموديول مباشرة، فمفيش إثبات إن **التسجيل بيوصل السيرفر ويغيّر الحالة**. التيست ده بينادي
// راوتر السيرفر الحقيقي (custodyack.route) بنفس الشكل اللي server.js بيناديه بيه (server.js:4475)،
// وبعدها يقرا الحالة من الداتابيز — يعني بيثبت الطريق كامل: POST → تحقق → كتابة → تغيّر البوابة.
const path = require('node:path');
const H = require('./_ujops');
const { D } = H.boot('exp017route');
const CF = require('../custodyflow');
const CA = require('../custodyack');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

const s = H.seed(D);
H.seedCustody(D, s);
// الحالة اللي الشاشة بتكتبها لما السواق يسجل «وصلت للتحميل» — نفس المصدر اللي arrivedAtLoad بيقراه
D.db.prepare('UPDATE operations SET load_arrived_at=? WHERE code=?').run('2026-12-20T06:15:00.000Z', s.op);
(async () => {

// حساب سواق مربوط بسجل السواق (driverCodeOf بيقرا من drivers.user_id)
D.db.prepare('INSERT INTO users(username,name,role,active) VALUES(?,?,?,?)').run('driver1', 'سواق تجربة', 'driver', 1);
const uid = D.db.prepare('SELECT id FROM users WHERE username=?').get('driver1').id;
D.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(uid, s.driver);
const driverUser = { id: uid, username: 'driver1', name: 'سواق تجربة', role: 'driver' };

// هيلبر: بينادي الراوتر بنفس الـctx اللي server.js بيبعته — مفيش سيرفر شغال ومفيش شبكة
async function callRoute(method, urlPath, user, body) {
  const mk = (status) => (m) => { const e = new Error(m); e.status = status; return e; };
  let out = { status: null, body: null };
  const ctx = {
    req: { socket: { remoteAddress: '127.0.0.1' }, headers: {} }, res: {},
    url: urlPath, p: urlPath.replace(/^\/+|\/+$/g, '').split('/'), method, u: user,
    send: (res, status, payload) => { out.status = status; out.body = payload; return true; },
    readBody: async () => body || {},
    bad: mk(400), forbid: mk(403), nf: mk(404),
  };
  try { await CA.route(ctx); } catch (e) { out.status = e.status || 500; out.body = { error: e.message }; }
  return out;
}

// ---- ١) قبل أي إقرار: البوابة مقفولة ----
const g0 = CF.gate(s.op);
ok(g0.ok === false, '١) قبل الإقرار: بوابة العهدة مقفولة', g0.blocked);

// ---- ٢) المسار بيرفض إقرار من غير نسخة النص وبصمتها (تحقق حقيقي مش تسجيل أعمى) ----
const r0 = await callRoute('POST', '/driver/ops/' + s.op + '/custody-ack', driverUser, {});
ok(r0.status === 400 && /نسخة النص/.test(String(r0.body && r0.body.error)), '٢) إقرار من غير نسخة النص ⇒ ٤٠٠ (المسار بيتحقق قبل أي كتابة)', r0);

// ---- ٣) المسار الحقيقي: POST بالنسخة والبصمة ⇒ ٢٠٠ + الكتابة في الداتابيز ----
const tx = CA.ackTextInfo();
const r1 = await callRoute('POST', '/driver/ops/' + s.op + '/custody-ack', driverUser, { ack_text_version: tx.version, ack_text_hash: tx.hash });
ok(r1.status === 200 && r1.body && r1.body.ok === true, '٣) POST /api/driver/ops/<op>/custody-ack ⇒ ٢٠٠ ok', r1);
const row = D.db.prepare('SELECT custody_driver_ack FROM operations WHERE code=?').get(s.op);
let ack = null; try { ack = JSON.parse(row.custody_driver_ack || 'null'); } catch (e) {}
ok(!!ack && !!ack.at, '٣ب) الإقرار اتكتب فعلًا في operations.custody_driver_ack (التسجيل وصل السيرفر)', row);
ok(!!ack && ack.at_source === 'server', '٣ج) الإقرار مكتوب بمصدر «server» — مش تسجيل من الشاشة', ack && ack.at_source);
ok(!!ack && ack.driver_code === s.driver, '٣د) الإقرار مسجّل على السواق الصح', ack && ack.driver_code);

// ---- ٤) الحالة اتغيّرت: شرط السواق بقى متحقق في البوابة ----
const st = CA.state(D.db.prepare('SELECT * FROM operations WHERE code=?').get(s.op));
ok(st && st.driver && !!st.driver.at && st.driver_ok === true, '٤) state() بقى شايف إقرار السواق (driver_ok = true بعد المسار)', st);

// ---- ٥) سواق تاني مالوش علاقة بالنقلة ⇒ ٤٠٣ (الملكية) ----
D.db.prepare('INSERT INTO users(username,name,role,active) VALUES(?,?,?,?)').run('driver2', 'سواق تاني', 'driver', 1);
const uid2 = D.db.prepare('SELECT id FROM users WHERE username=?').get('driver2').id;
const other = { id: uid2, username: 'driver2', name: 'سواق تاني', role: 'driver' };
const r2 = await callRoute('POST', '/driver/ops/' + s.op + '/custody-ack', other, { ack_text_version: tx.version, ack_text_hash: tx.hash });
ok(r2.status === 403, '٥) سواق تاني على نفس النقلة ⇒ ٤٠٣ (الإقرار لسواق النقلة أو المفوض بس)', r2);

// ---- ٦) إقرار مكرر ⇒ ٤٠٩ (مش بيتكتب مرتين) ----
const r3 = await callRoute('POST', '/driver/ops/' + s.op + '/custody-ack', driverUser, { ack_text_version: tx.version, ack_text_hash: tx.hash });
ok(r3.status === 400 && /مسجّل بالفعل/.test(String(r3.body && r3.body.error)), '٦) إقرار تاني لنفس السواق ⇒ مرفوض برسالة «مسجّل بالفعل» (الموديول بيرمي ٤٠٩ والراوتر بيرجّعه ٤٠٠)', r3);

console.log('\np12-exp017-ack-reaches-server: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
})();
