'use strict';
// ============================================================================
// test/OWNER-ACCT-SECOND-APPROVAL-RULE.test.js — ١ يناير ٢٠٢٧
//   حساب صرف المالك بيتسجل active=0، ومابيتفعّلش غير بموافقة تانية من **شخص تاني**.
//   OWNER-SELF-APPROVE (قرار محمد ١ يناير ٢٠٢٧ — «ايوا موافق»): المالك يقدر يوافق على حسابه اللي
//   سجّله بنفسه **بسبب مكتوب** (١٠ حروف على الأقل) بيتسجل في سجل التدقيق — وأي حد تاني لسه ممنوع.
//   الحارس بيشغّل القاعدة الحقيقية ownacct.canSecondApprove (نفس اللي السيرفر بيناديها في
//   server.js:4930) على الحالات اللي بتقع في الواقع.
//   التشغيل: node test/OWNER-ACCT-SECOND-APPROVAL-RULE.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };
const OA = require('../ownacct');

const row = (over) => Object.assign({ id: 1, owner_code: 'OWN-1', active: 0, approved_by: 'admin1', approved_by2: null }, over || {});
const none = () => false, yes = () => true;

// ١) اللي سجّل الحساب + مش مالك ⇒ مرفوض دايمًا
t('١) اللي سجّل الحساب ومش مالك ⇒ مرفوض',
  OA.canSecondApprove(row(), { username: 'admin1' }, none, yes).ok === false,
  OA.canSecondApprove(row(), { username: 'admin1' }, none, yes));

// ١ب) المالك اللي سجّل الحساب بنفسه من غير سبب ⇒ مرفوض بسبب واضح (الضابط السالب)
{ const r = OA.canSecondApprove(row(), { username: 'admin1' }, yes, none);
  t('١ب) المالك من غير سبب ⇒ مرفوض ويطلب سبب', r.ok === false && r.need_reason === true && /سبب مكتوب/.test(String(r.why)), r); }

// ١ج) المالك + سبب مكتوب ⇒ موافقة، والسبب بيرجع مع النتيجة عشان يتسجل
{ const r = OA.canSecondApprove(row(), { username: 'admin1' }, yes, none, 'سجلت الحساب بنفسي ومحتاج تفعيله للصرف');
  t('١ج) المالك + سبب ⇒ موافقة بمسار owner_self', r.ok === true && r.via === 'owner_self' && /تفعيله/.test(String(r.reason)), r); }

// ١د) سبب قصير (أقل من ١٠ حروف) ⇒ مرفوض — «تم» مش سبب
t('١د) سبب قصير ⇒ مرفوض', OA.canSecondApprove(row(), { username: 'admin1' }, yes, none, 'تم').ok === false,
  OA.canSecondApprove(row(), { username: 'admin1' }, yes, none, 'تم'));

// ٢) شخص تاني وهو المالك ⇒ يوافق
t('٢) شخص تاني + مالك ⇒ موافقة مقبولة',
  OA.canSecondApprove(row(), { username: 'owner-mohamed' }, yes, none).ok === true);

// ٣) شخص تاني من غير منحة ⇒ مرفوض برسالة تسمّي الصلاحية
{ const r = OA.canSecondApprove(row(), { username: 'ops1' }, none, none);
  t('٣) شخص تاني بلا منحة ⇒ مرفوض وبيسمّي الصلاحية', r.ok === false && String(r.why).indexOf('owneracct:approve2') >= 0, r); }

// ٤) شخص تاني عنده المنحة ⇒ يوافق
t('٤) شخص تاني عنده منحة owneracct:approve2 ⇒ موافقة مقبولة',
  OA.canSecondApprove(row(), { username: 'fin1' }, none, yes).ok === true);

// ٥) معتمد بالفعل ⇒ مرفوض
t('٥) حساب معتمد بالفعل ⇒ مرفوض', OA.canSecondApprove(row({ approved_by2: 'fin1' }), { username: 'admin2' }, yes, yes).ok === false);

// ٦) السبب بيتقصّر على ٣٠٠ حرف قبل ما يتسجل (مايتخزنش نص طويل في السجل)
{ const r = OA.canSecondApprove(row(), { username: 'admin1' }, yes, none, 'س'.repeat(500));
  t('٦) السبب بيتقصّر على ٣٠٠ حرف', r.ok === true && String(r.reason).length === 300, String(r.reason || '').length); }

// ٨) الصف اللي بيتسجل بيفضل inactive (الحقيقة اللي الشاشة بتعرضها)
t('٨) needsSecond بترجّع true للصف الجديد', OA.needsSecond(row()) === true && OA.needsSecond(row({ active: 1, approved_by2: 'x' })) === false);

console.log('\nOWNER-ACCT-SECOND-APPROVAL-RULE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
