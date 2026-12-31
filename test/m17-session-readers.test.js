'use strict';
// test/m17-session-readers.test.js — M17: مين تاني بيقرا الجلسة بطريقته؟
// بعد ما الجلسات بقت هاش، أي قارئ بيتخطى sessionRow وبيضرب sessions بالتوكن الخام بيفضل «مش مسجل» بصمت.
// الملف ده بيثبت إن التلات مسارات (كلمة سر الأدمن · غرفة العميل · مهام المشاريع) لسه بتفتح لصاحب الجلسة الصح.
const H = require('./_evharness').boot('m17readers');
const D = H.D;

const REQ = (tok) => ({ headers: { cookie: 'sid=' + tok } });
const mk = (name) => H.user(name, 'operations', { email_verified: 1 });
const sess = (uid, shape) => {
  const tok = 'rt-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  const key = shape === 'hashed' ? (D.th ? D.th(tok) : tok) : tok;
  H.ins('sessions', { token: key, user_id: uid, expires: Date.now() + 86400000 });
  return tok;
};

const PATHS = [
  ['كلمة سر الأدمن (adminpw.who)', () => require('../adminpw').who],
  ['غرفة العميل (clientroom.staffFromReq)', () => require('../clientroom').staffFromReq],
  ['مهام المشاريع (projtasks.who_)', () => require('../projtasks').who_],
];

H.ok('D.th موجود (M17 متطبق)', typeof D.th === 'function', typeof D.th);
for (const [label, get] of PATHS) {
  let fn = null; try { fn = get(); } catch (e) { H.ok(label + ' — تحميل', false, e.message); continue; }
  H.ok(label + ' — الدالة متصدّرة', typeof fn === 'function', typeof fn);
  if (typeof fn !== 'function') continue;
  const u = mk('qa-reader-' + label.slice(0, 6).replace(/[^a-z]/g, '') + Math.random().toString(36).slice(2, 6));
  const tokH = sess(u, 'hashed'), tokRaw = sess(u, 'raw');
  let rH = null, rR = null;
  try { rH = fn(REQ(tokH)); } catch (e) { rH = { err: e.message }; }
  try { rR = fn(REQ(tokRaw)); } catch (e) { rR = { err: e.message }; }
  H.ok(label + ' — بيفتح الجلسة المخزنة هاش', !!rH && Number(rH.id) === Number(u), JSON.stringify(rH).slice(0, 90));
  H.ok(label + ' — ولسه بيفتح الصف القديم الخام', !!rR && Number(rR.id) === Number(u), JSON.stringify(rR).slice(0, 90));
}
H.done();
