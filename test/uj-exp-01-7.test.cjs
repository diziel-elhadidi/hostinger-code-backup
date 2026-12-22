'use strict';
// UJ-EXP-01-7 — بوابة التحرك من التحميل: رسالة المنع على زر التحرك، وخمسة شروط من مصدر واحد.
const H = require('./_ujops');
const { D } = H.boot('exp017');
const CF = require('../custodyflow');
const t = H.harness();

const s = H.seed(D);
H.seedCustody(D, s);

console.log('== الشروط الخمسة ==');
const g0 = CF.gate(s.op);
t.ok('البوابة بترجع خمس شروط', g0.conditions.length === 5, 'count=' + g0.conditions.length);
t.ok('الترتيب: سجل العهدة · المكان والوقت · إقرار السواق · التفويض · إقرار العميل',
  g0.conditions.map((c) => c.key).join(',') === 'custody_record,place_time,driver_ack,delegation,client_ack');
t.ok('المنع بيرجع قايمة أسباب مكتوبة', Array.isArray(g0.blocked) && g0.blocked.length >= 2, JSON.stringify(g0.blocked));
t.ok('قبل أي إقرار: البوابة مقفولة', g0.ok === false);

console.log('== لما الشروط تتحقق ==');
CF.recordDriverAck(s.op, { name: 'سواق تجربة', stage: 'بعد التحميل', by_user: 'driver1' });
CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'client1' });
const g1 = CF.gate(s.op);
t.ok('بعد الإقرارين: البوابة مفتوحة', g1.ok === true, JSON.stringify(g1.blocked));
t.ok('مفيش أسباب منع', g1.blocked.length === 0);

console.log('== الشرط متعلق على مرحلة التحرك (١٠) ==');
const stg = H.read('stages.js');
const drv = H.read('driver.js');
t.ok('stages.js بيحرس «تحرك للتسليم» بالبوابة', /NUM\.MOVE_UNLOAD\)\s*\{\s*const _g = require\('\.\/custodyflow'\)\.gate/.test(stg));
t.ok('الخطأ بيطلع بالشروط الناقصة مش برسالة عامة', /مش هيتحرك من التحميل قبل شروط بوابة العهدة: ' \+ _g\.blocked\.join/.test(stg));
t.ok('رسالة السواق بترشده لأول شرط ناقص', /need_custody_confirm/.test(drv));
t.ok('الشاشة بتعرض حالة البوابة وشروطها', /tripCustodyAckPanel|custodyAckCard/.test(H.read('public/app.js')));

console.log('== البوابة تتقفل تاني لو إقرار العميل اتلغى ==');
D.db.prepare("UPDATE custody_acks SET void=1 WHERE operation=? AND party='client'").run(s.op);
t.ok('إلغاء إقرار العميل بيرجع البوابة مقفولة', CF.gate(s.op).ok === false);

// 2026-12-22 (أمر main): الفحص القديم كان بيقيس ترتيب سطر جوه driver.js. بنستبدله بفحص سلوكي:
// نفس طلب السواق «في الطريق» يترفض طالما إقرار العميل ملغي، ويعدّي بعد ما يترجع.
console.log('== مسار السواق: البوابة بتمنعه فعلاً (سلوك) ==');
const { server } = require('../server');
const { Readable } = require('node:stream');
const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change) VALUES('e7drv','سواق تجربة','driver','s','h',1,0)").run().lastInsertRowid);
try { D.db.prepare('UPDATE users SET phone_verified=1 WHERE id=?').run(uid); } catch (e) { /* العمود بيتعمل في codes.js */ }
D.db.prepare('UPDATE drivers SET user_id=?, approval=? WHERE code=?').run(uid, 'معتمد', s.driver);
const tok = 'tok-e7-' + Math.random().toString(36).slice(2);
D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(tok, uid, new Date(Date.now() + 3600e3).toISOString());
D.db.prepare("UPDATE operations SET status='تم التحميل', driver_ok='نعم', client_ok='موافق', stage_events_on=0 WHERE code=?").run(s.op);
D.bump();
const call = (method, url, tk, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]);
  req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tk, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = {
    statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {},
    writeHead: (x) => { status = x; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => {}, once: () => {}, emit: () => {},
  };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
(async () => {
  const CA = require('../custodyack'); CA.ensure();
  // إقرار السواق موجود، وإقرار العميل ناقص — عشان الفحص يفشل بسبب العميل بالتحديد مش بسبب «الطرفين»
  D.db.prepare('UPDATE operations SET custody_driver_ack=?, custody_client_ack=NULL WHERE code=?')
    .run(JSON.stringify({ at: D.now(), name: 'سواق تجربة', by: 'driver1' }), s.op);
  D.bump();
  let r = await call('POST', '/api/driver/status', tok, { code: s.op, to: 'في الطريق' });
  t.ok('السواق مش بيعرف يحرّك «في الطريق» وإقرار العميل ملغي', r.status === 400, r.status + ' ' + r.body.slice(0, 200));
  t.ok('الرد بيرجّع need_custody_confirm وبيسمّي الناقص «العميل»', /need_custody_confirm/.test(r.body) && /العميل/.test(r.body), r.body.slice(0, 200));
  const st1 = D.db.prepare('SELECT status FROM operations WHERE code=?').get(s.op) || {};
  t.ok('والنقلة ما اتحركتش', String(st1.status) === 'تم التحميل', st1.status);
  CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'client1' });
  D.db.prepare('UPDATE operations SET custody_client_ack=? WHERE code=?')
    .run(JSON.stringify({ at: D.now(), name: 'مسؤول العميل', by: 'client1' }), s.op);
  D.bump();
  r = await call('POST', '/api/driver/status', tok, { code: s.op, to: 'في الطريق' });
  const st2 = D.db.prepare('SELECT status FROM operations WHERE code=?').get(s.op) || {};
  t.ok('وبعد الإقرارين السواق بيتحرك فعلاً', r.status === 200 && String(st2.status) === 'في الطريق', r.status + ' ' + r.body.slice(0, 200) + ' · ' + st2.status);
  t.done();
})();
