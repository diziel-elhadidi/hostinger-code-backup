'use strict';
// ============================================================================
// FU-TDZ-SWEEP — السويب التلقائي للمتابعات بيكمل ويكتب، مش بيرمي TDZ
//   العيب: `sweep()` كان فيه `const today = ...` جوّه الدالة، والمتغير ده بيحجب
//   دالة `today()` في نفس النطاق ⇒ `Cannot access 'today' before initialization`
//   كل ٣٠ دقيقة، والـ`followup_log` على برود فضل صفر صف.
//   التيست بينادي sweep() **من غير وسيط** (زي ما الكرون بينادي) وبيتأكد إنه كمل
//   وكتب `reminded_at` على الصف المستحق.
//   قبل الإصلاح (c10b8612): بيرمي ReferenceError ⇒ التيست بيفشل.
//   node test/fu-sweep-tdz.test.js
// ============================================================================
const H = require('./_evharness').boot('futdz');
const FU = require('../followups');

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  H.user('qa-fu', 'operations', { email_verified: 1 });
  H.ins('followups', { title: 'متابعة اختبار TDZ', due_date: today, status: 'مفتوح', owner: 'qa-fu', created_at: new Date().toISOString() });
  try { H.D.bump(); } catch (e) { }

  let threw = null, res = null;
  try { res = FU.sweep(); } catch (e) { threw = e; }
  H.ok(!threw, '١) sweep() من غير وسيط مايرميش', threw ? String((threw && threw.message) || threw).slice(0, 140) : 'ok');
  H.ok(!!res && res.ok === true, '٢) رجّع ok:true', JSON.stringify(res).slice(0, 160));

  const row = H.db.prepare('SELECT reminded_at, escalated_at FROM followups WHERE title=?').get('متابعة اختبار TDZ') || {};
  H.ok(!!row.reminded_at, '٣) reminded_at اتكتب — السويب كمل فعلًا', JSON.stringify(row).slice(0, 160));
  H.ok(Number(res && res.reminded) >= 1, '٤) العدّاد سجّل تذكير واحد على الأقل', res && res.reminded);

  const lg = (() => { try { return H.db.prepare('SELECT COUNT(*) c FROM followup_log').get().c; } catch (e) { return -1; } })();
  H.ok(lg >= 0, '٥) جدول followup_log موجود (السجل مش بيتقفل بصمت)', lg);
  H.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
