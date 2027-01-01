'use strict';
// test/uj-exp-01-office-move-gate.test.js — UJ-EXP-01 «العهدة في موقع التحميل» (C-UJ-EXP-01)
// القرار (محمد ١٩ ديسمبر): العهدة بتتاخد في موقع التحميل قبل ما العربية تتحرك من التحميل.
// السلوك المطلوب: «تحرك للتسليم» (١٠) مايتسجلش على نقلة عليها عهدة غير لما بوابة العهدة
// (سجل · مكان ووقت · إقرار السواق · تفويض · إقرار العميل) تتحقق — من **أي** مسار:
// مسار السواق (كان محروس) ومسار المكتب POST /op-stages (كان بيكتفي بإن مرحلة ٩ اتسجلت).
const H = require('./_ujops');
const { D } = H.boot('exp01office');
const SG = require('../stages');
const CF = require('../custodyflow');
const t = H.harness();

const s = H.seed(D);
H.seedCustody(D, s);
// release: «تم التحميل» (٨) بيقفل حق المالك ⇒ بوابتا الإسناد (عميل ← مالك) لازم يكونوا متسجلين (assignmentgates.js)
const passGates = (op) => D.db.prepare('UPDATE operations SET gates_passed=? WHERE code=?').run(JSON.stringify({ client: { at: '2027-01-01T09:00:00Z', by: 'test' }, owner: { at: '2027-01-01T09:05:00Z', by: 'test' } }), op);
require('../assignmentgates').ensure(); passGates(s.op);
for (const st of [2, 3, 4, 5, 6, 8, 9]) SG.rec(s.op, st, { user: 'ops1', role: 'operations', reason: 'تجهيز تيست' });

const ops = { username: 'ops1', role: 'operations' };
async function officeStage(stage) {
  let out = null, err = null;
  const ctx = {
    req: {}, res: {}, p: ['op-stages'], method: 'POST', u: ops,
    readBody: async () => ({ code: s.op, stage }),
    send: (_r, code, body) => { out = { code, body }; },
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; },
  };
  try { await SG.route(ctx); } catch (e) { err = e; }
  return { out, err };
}

(async () => {
  console.log('== قبل أي إقرار: المكتب مايقدرش يحرّك العربية من التحميل ==');
  t.ok('البوابة نفسها مقفولة (مفيش إقرار سواق ولا عميل)', CF.gate(s.op).ok === false, JSON.stringify(CF.gate(s.op).blocked));
  const r1 = await officeStage(10);
  t.ok('POST /op-stages مرحلة ١٠ اترفض', !!r1.err && r1.err.status === 400, r1.err ? r1.err.message : JSON.stringify(r1.out && r1.out.body));
  t.ok('الرفض بيقول شروط بوابة العهدة', !!r1.err && /بوابة العهدة/.test(r1.err.message), r1.err && r1.err.message);
  t.ok('الرفض بيرجّع الشروط للشاشة (extra.custody_gate)', !!(r1.err && r1.err.extra && r1.err.extra.custody_gate && r1.err.extra.custody_gate.conditions.length === 5));
  t.ok('مرحلة ١٠ ماتسجلتش', SG.has(s.op, 10) === false);
  const st1 = D.db.prepare('SELECT status FROM operations WHERE code=?').get(s.op).status;
  t.ok('حالة النقلة ماتغيرتش لـ«في الطريق»', st1 !== 'في الطريق', st1);

  console.log('== إقرار السواق لوحده مش كفاية ==');
  CF.recordDriverAck(s.op, { name: 'سواق تجربة', stage: 'بعد التحميل', by_user: 'driver1' });
  const r2 = await officeStage(10);
  t.ok('مرحلة ١٠ لسه مرفوضة من غير إقرار العميل', !!r2.err && /إقرار العميل/.test(r2.err.message), r2.err ? r2.err.message : 'اتسجلت');

  console.log('== بعد الإقرارين: المكتب يحرّك العربية ==');
  CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'client1' });
  t.ok('البوابة مفتوحة', CF.gate(s.op).ok === true, JSON.stringify(CF.gate(s.op).blocked));
  const r3 = await officeStage(10);
  t.ok('POST /op-stages مرحلة ١٠ نجح', !r3.err && r3.out && r3.out.code === 200, r3.err && r3.err.message);
  t.ok('مرحلة ١٠ اتسجلت', SG.has(s.op, 10) === true);

  console.log('== نقلة من غير عهدة مش متأثرة ==');
  const s2 = H.seed(D);
  passGates(s2.op);
  for (const st of [2, 3, 4, 5, 6, 7, 8]) SG.rec(s2.op, st, { user: 'ops1', role: 'operations', reason: 'تجهيز تيست' });
  s.op = s2.op;   // officeStage بيقرا s.op
  const r4 = await officeStage(10);
  t.ok('نقلة بلا عهدة: مرحلة ١٠ بتتسجل عادي', !r4.err && r4.out && r4.out.code === 200, r4.err && r4.err.message);

  t.done();
})();
