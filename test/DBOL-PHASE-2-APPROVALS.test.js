'use strict';
// ============================================================================
// test/DBOL-PHASE-2-APPROVALS.test.js — البند: DBOL-PHASE-2-APPROVALS
//   «المرحلة ٢ — الاعتماد والتوثيق: موافقات العميل والناقل · توقيع وOTP ·
//    إثبات التحميل والتسليم · صور ومرفقات · صلاحيات الأطراف»
//   معيار القبول: كل طرف بيعتمد بصلاحيته، والتوقيع والـOTP متسجلين على البوليصة،
//   وإثبات التحميل والتسليم مرفق.
//   node test/DBOL-PHASE-2-APPROVALS.test.js
// ============================================================================
const N = require('./_named')('DBOL-PHASE-2-APPROVALS');
const D = N.boot();
const B = N.req('bol');
const A = N.req('dbol');

const bol = B.issue({ opCode: 'OP-P2-1', snapshot: { route: { from_place: 'القاهرة', to_place: 'أسوان' }, cargo: { desc: 'بطاطس', tons: 12 }, money: { client_total: 5000 } }, isTest: true }, 'mohamed');

try {
  // ── صلاحيات الأطراف ───────────────────────────────────────────────────────
  let bad = null;
  try { A.approve(bol.bol_no, { role: 'hacker', decision: 'approved' }, 'x'); } catch (e) { bad = e; }
  N.ok(bad && bad.message === 'BAD_ROLE', '١) دور مش من أطراف البوليصة ⇒ مرفوض');

  // ── اعتماد بتوقيع ────────────────────────────────────────────────────────
  const c1 = A.approve(bol.bol_no, { role: 'client', decision: 'approved', method: 'signature', party: 'CL-1' }, 'client.user');
  N.ok(c1.role === 'client' && c1.method === 'signature' && c1.version === 1, '٢) اعتماد العميل بالتوقيع متسجل على الإصدار الحالي');

  // ── اعتماد بـOTP ─────────────────────────────────────────────────────────
  const otp = A.sendOtp(bol.bol_no, '01000000000', 'ops', 10);
  N.ok(otp.otp_id > 0 && !!otp.expires_at, '٣) كود OTP اتولّد للطرف');
  N.ok(!('code' in otp) || otp.code === undefined, '٤) الكود نفسه مش بيترجع في الرد (مخزّن مشفّر)');
  let wrong = null;
  try { A.approve(bol.bol_no, { role: 'carrier', decision: 'approved', method: 'otp', otp_id: otp.otp_id, code: '000000' }, 'carrier.user'); } catch (e) { wrong = e; }
  N.ok(wrong && wrong.message === 'OTP_INVALID', '٥) كود غلط ⇒ الاعتماد مرفوض');
  const okOtp = A.approve(bol.bol_no, { role: 'carrier', decision: 'approved', method: 'otp', otp_id: otp.otp_id, code: otp._test_code }, 'carrier.user');
  N.ok(okOtp.role === 'carrier' && okOtp.method === 'otp', '٦) كود صح ⇒ الناقل اعتمد');
  let reuse = null;
  try { A.approve(bol.bol_no, { role: 'agent', decision: 'approved', method: 'otp', otp_id: otp.otp_id, code: otp._test_code }, 'agent.user'); } catch (e) { reuse = e; }
  N.ok(reuse && reuse.message === 'OTP_INVALID', '٧) نفس الكود مايتستخدمش تاني');

  const ap = A.approvals(bol.bol_no);
  N.ok(ap.approvals.length === 2, '٨) الاعتمادات المتسجلة على البوليصة: عميل + ناقل');
  N.ok(ap.pending.length === 0, '٩) مفيش طرف مطلوب ناقص');

  // ── إثبات التحميل والتسليم ───────────────────────────────────────────────
  const p1 = A.attachProof(bol.bol_no, { kind: 'loading', name: 'تحميل-1.jpg', mime: 'image/jpeg', size: 1234 }, 'driver.user');
  N.ok(p1.id > 0 && p1.kind === 'loading', '١٠) إثبات التحميل مرفق على البوليصة');
  let pbad = null;
  try { A.attachProof(bol.bol_no, { kind: 'anything', name: 'x.jpg' }, 'driver.user'); } catch (e) { pbad = e; }
  N.ok(pbad && pbad.message === 'BAD_PROOF_KIND', '١١) نوع إثبات غير معروف ⇒ مرفوض');
  const before = A.proofs(bol.bol_no);
  N.ok(before.missing.includes('delivery'), '١٢) قبل التسليم: إثبات التسليم ناقص');
  A.attachProof(bol.bol_no, { kind: 'delivery', name: 'تسليم-1.pdf', mime: 'application/pdf', size: 4321 }, 'driver.user');
  const after = A.proofs(bol.bol_no);
  N.ok(after.missing.length === 0 && after.proofs.length === 2, '١٣) بعد التسليم: الإثباتين مرفقين ومفيش ناقص');

  // ── الاعتماد على إصدار جديد مايلغيش القديم ───────────────────────────────
  B.bumpVersion(bol.id, { snapshot: { route: {}, cargo: { desc: 'بطاطس', tons: 13 }, money: { client_total: 5000 } }, changeNote: 'تعديل' }, 'ops');
  const v2 = A.approvals(bol.bol_no);
  N.ok(v2.version === 2 && v2.pending.length === 2, '١٤) الإصدار الجديد محتاج اعتماد جديد من الطرفين');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
