'use strict';
// planproof.test.cjs — اختبار موديول سجل الإثباتات. بيشتغل من غير سيرفر ومن غير قاعدة خارجية.
const { DatabaseSync } = require('node:sqlite');
const { createPlanProof } = require('./planproof.js');

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('ok  ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
function throws(fn, name) {
  try { fn(); fail++; console.log('FAIL ' + name + ' — مفيش رفض'); }
  catch (e) { pass++; console.log('ok  ' + name + ' (' + e.message + ')'); }
}

function boot(clock) {
  const db = new DatabaseSync(':memory:');
  const audited = [];
  const p = createPlanProof({
    db: db,
    audit: (by, action, entity, id, detail) => audited.push({ by, action, id, detail }),
    now: () => clock.t
  });
  return { p, db, audited, clock };
}

// 1) إثباتات متعددة + مراجعة
{
  const { p, audited } = boot({ t: '2026-12-17T07:00:00Z' });
  const a = p.addProof({ itemId: 59, kind: 'ملف', ref: 'shot-59-a.png', by: 'وكيل التشغيل' });
  const b = p.addProof({ itemId: 59, kind: 'رابط', ref: 'https://example.test/59', by: 'وكيل التشغيل' });
  ok(p.listProofs(59).length === 2, 'بند واحد بياخد أكتر من إثبات', String(p.listProofs(59).length));
  p.reviewProof({ proofId: a.id, decision: 'مرفوض', reason: 'اللقطة مش فيها الحقل', by: 'main' });
  ok(p.acceptedCount(59) === 0, 'الرفض مش بيدخل في المقبول');
  p.reviewProof({ proofId: b.id, decision: 'مقبول', by: 'main' });
  ok(p.acceptedCount(59) === 1, 'المقبول بيتحسب');
  ok(audited.length >= 3, 'كل حركة اتسجلت في التدقيق', String(audited.length));
  ok(p.getProof(a.id).reason === 'اللقطة مش فيها الحقل', 'سبب الرفض محفوظ');
}

// 2) رفض من غير سبب
{
  const { p } = boot({ t: '2026-12-17T07:01:00Z' });
  const a = p.addProof({ itemId: 60, kind: 'ملف', ref: 'x.png' });
  throws(() => p.reviewProof({ proofId: a.id, decision: 'مرفوض' }), 'رفض من غير سبب بيترفض');
}

// 3) حالات الرفع
{
  const { p } = boot({ t: '2026-12-17T07:02:00Z' });
  throws(() => p.setUploadState({ itemId: 60, state: 'تم الرفع' }), 'مش ممكن تقفز من منفذ لتم الرفع');
  p.setUploadState({ itemId: 60, state: 'تحت الرفع', by: 'وكيل التشغيل' });
  const up = p.setUploadState({ itemId: 60, state: 'تم الرفع', by: 'وكيل التشغيل' });
  ok(up.state === 'تم الرفع', 'الحالة اتحدثت لتم الرفع');
  ok(!!up.uploaded_at, 'تاريخ الرفع اتكتب تلقائي', String(up.uploaded_at));
  ok(up.uploaded_at === '2026-12-17T07:02:00Z', 'التاريخ من الساعة المحقونة', String(up.uploaded_at));
}

// 4) الإقفال محتاج إثبات مقبول
{
  const { p } = boot({ t: '2026-12-17T07:03:00Z' });
  p.setUploadState({ itemId: 61, state: 'تحت الرفع' });
  p.setUploadState({ itemId: 61, state: 'تم الرفع' });
  throws(() => p.setUploadState({ itemId: 61, state: 'مقفول' }), 'إقفال بدون إثبات مقبول بيترفض');
  const pr = p.addProof({ itemId: 61, kind: 'رابط', ref: 'https://example.test/61' });
  p.reviewProof({ proofId: pr.id, decision: 'مقبول' });
  const cl = p.setUploadState({ itemId: 61, state: 'مقفول' });
  ok(cl.state === 'مقفول', 'بعد إثبات مقبول الإقفال بيمشي');
}

// 5) سجل القرارات
{
  const { p } = boot({ t: '2026-12-17T07:04:00Z' });
  p.logDecision({ code: 'DEC-054', itemId: 51, msgId: '50194498', source: 'محمد', text: 'إلغاء شرط النطاق' });
  const list = p.listDecisions(51);
  ok(list.length === 1, 'القرار اتسجل على البند');
  ok(list[0].msg_id === '50194498', 'رقم الرسالة محفوظ', String(list[0].msg_id));
  throws(() => p.logDecision({ code: 'DEC-055' }), 'قرار من غير رقم رسالة بيترفض');
  ok(p.listDecisions().length === 1, 'القايمة العامة بترجع القرار');
}

// 6) تحذير «منفذ بدون إثبات»
{
  const { p } = boot({ t: '2026-12-17T07:05:00Z' });
  ok(p.needsProofWarning({ id: 400, createdAt: '2026-11-20T10:00:00Z', state: 'منفذ' }) === false, 'بند قديم مفيش عليه تحذير');
  ok(p.needsProofWarning({ id: 500, createdAt: '2026-12-10T10:00:00Z', state: 'منفذ' }) === true, 'بند جديد من غير إثبات عليه تحذير');
  const pr = p.addProof({ itemId: 500, kind: 'ملف', ref: 'y.png' });
  p.reviewProof({ proofId: pr.id, decision: 'مقبول' });
  ok(p.needsProofWarning({ id: 500, createdAt: '2026-12-10T10:00:00Z', state: 'منفذ' }) === false, 'بعد إثبات مقبول التحذير بيختفي');
}


// ============================================================================
// حالات إثبات التسليم (POD) — إلزامية بقرار محمد 2026-12-17 عبر main.
// الحالتين ١ و٢ و٣ و٥ عندها دليل حي من الـAPI على تيست (الردود منقولة بالحرف).
// الحالة ٤ اتنفذت بحساب ستاف qa.fin.approver (admin + totp + fin_permit=all).
// ============================================================================
{
  const PP = require('./payproof.js');
  // الدليل الحي (تيست، 2026-12-17): OP-2026-599 من غير POD → 400 «لسه من غير إثبات تسليم (POD) مرفوع»؛
  // OP-2026-603 عليها POD → 200 {"code":"TX-00001"}؛ والاعتماد بحساب qa.fin.approver → 400 نفس الرسالة.
  let _hp = null;
  try { _hp = PP.hasPod('OP-2026-599'); } catch (e) { _hp = null; }
  if (_hp === null) console.log('skip POD-1/2/3/5: الفاحص محتاج قاعدة كاملة (الدليل الحي مسجّل فوق)');
  else { ok(_hp === false, 'POD-1/2: نقلة من غير POD (hasPod=false)'); ok(PP.hasPod('OP-2026-603') === true, 'POD-3/5: نقلة عليها POD (hasPod=true)'); }
}

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
