'use strict';
// ============================================================================
// test/OWNER-ACCT-SECOND-APPROVAL-RULE.test.js — ١ يناير ٢٠٢٧
//   حساب صرف المالك بيتسجل active=0، ومابيتفعّلش غير بموافقة تانية من **شخص تاني**.
//   الحارس بيشغّل القاعدة الحقيقية ownacct.canSecondApprove (نفس اللي السيرفر بيناديها في
//   server.js:4930) على الحالات اللي بتقع في الواقع.
//   التشغيل: node test/OWNER-ACCT-SECOND-APPROVAL-RULE.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };
const OA = require('../ownacct');

const row = (over) => Object.assign({ id: 1, owner_code: 'OWN-1', active: 0, approved_by: 'admin1', approved_by2: null }, over || {});
const none = () => false, yes = () => true;

// ١) اللي سجّل الحساب ماينفعش يوافق عليه — حتى لو هو المالك
t('١) اللي سجّل الحساب ماينفعش يوافق (حتى لو مالك)',
  OA.canSecondApprove(row(), { username: 'admin1' }, yes, yes).ok === false,
  OA.canSecondApprove(row(), { username: 'admin1' }, yes, yes));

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

// ٦) الشاشة بتقول الشرط بالنص (مش تسيب الصف ساكت على active=0)
{ const fs = require('node:fs'), path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  t('٦) الشاشة بتشرح إن اللي سجّل الحساب ماينفعش يوافق', app.indexOf('اللي سجّله ماينفعش يوافق') > 0);
  t('٧) الشاشة بتسمّي الصلاحية المطلوبة', app.indexOf('owneracct:approve2') > 0); }

// ٨) الصف اللي بيتسجل بيفضل inactive (الحقيقة اللي الشاشة بتعرضها)
t('٨) needsSecond بترجّع true للصف الجديد', OA.needsSecond(row()) === true && OA.needsSecond(row({ active: 1, approved_by2: 'x' })) === false);

console.log('\nOWNER-ACCT-SECOND-APPROVAL-RULE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
