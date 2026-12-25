'use strict';
// UI-114: حساب صرف مالك العربية بيتعتمد بموافقتين من شخصين مختلفين (approved_by2).
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let OA; try { OA = require(path.join(__dirname, '..', 'ownacct.js')); } catch (e) { OA = { canSecondApprove: () => ({ ok: null, why: 'الوحدة مش موجودة' }), needsSecond: () => null }; }
t(!!require('fs').existsSync(path.join(__dirname, '..', 'ownacct.js')), 'وحدة قاعدة الموافقتين موجودة (ownacct.js)');
const srv = R('server.js'), app = R('public/app.js');
const mig = fs.existsSync(path.join(__dirname, '..', 'migrations', '2026-12-25-owner-accounts-approved-by2.sql'))
  ? R('migrations/2026-12-25-owner-accounts-approved-by2.sql') : '';

console.log('UI-114 — موافقتين مختلفتين على حساب الصرف');

// سلوك القاعدة
const first = { approved_by: 'ahmed', active: 0, approved_by2: null };
const same = OA.canSecondApprove(first, 'ahmed');
t(same.ok === false && /شخص مختلف/.test(same.why), 'نفس الشخص ماينفعش يوافق مرتين (' + same.why + ')');
const other = OA.canSecondApprove(first, 'mona');
t(other.ok === true, 'شخص تاني يوافق — مسموح');
const done = OA.canSecondApprove({ approved_by: 'ahmed', active: 1, approved_by2: 'mona' }, 'sara');
t(done.ok === false && /بالفعل/.test(done.why), 'حساب معتمد بالفعل مايتعمدش تاني');
const nobody = OA.canSecondApprove(first, '');
t(nobody.ok === false, 'من غير مستخدم معروف — مرفوض');
t(OA.needsSecond({ active: 0, approved_by: 'ahmed' }) === true, 'الحساب بيتحسب «مستني موافقة تانية» قبل التفعيل');

// السيرفر
t(/active=0/.test(srv.slice(srv.indexOf('INSERT INTO owner_pay_accounts'))), 'الإضافة بتسجل الحساب inactive (مابيتفعّلش قبل الموافقة التانية)');
t(/p\[2\] === 'approve2'/.test(srv), 'فيه مسار موافقة تانية على السيرفر');
t(/canSecondApprove\(row, u\.username\)/.test(srv), 'السيرفر بيفحص إن الموافق التاني مختلف عن الأول');
t(/SET approved_by2=\?, active=1/.test(srv), 'التفعيل بيحصل مع الموافقة التانية بس');
t(!/approved2_at/.test(srv + app), 'مفيش أي عمود زيادة غير approved_by2 (زي ما محمد وافق) — وقت الموافقة التانية = changed_at');
t(/PRAGMA table_info\(owner_pay_accounts\)/.test(srv) && /لسه ماتضافش/.test(srv), 'لو العمود لسه ماتضافش: رسالة واضحة بدل ما الكود يقع');

// الشاشة
t(/بانتظار موافقة تانية/.test(app), 'الشاشة بتعرض حالة «بانتظار موافقة تانية»');
t(/owner-accounts\/' \+ a\.id \+ '\/approve2'/.test(app), 'زرار الموافقة التانية موجود في الشاشة');
t(/String\(a\.approved_by \|\| ''\) !== String\(me\)/.test(app), 'الزرار مايظهرش للي سجّل الحساب نفسه');
t(/الموافقة الأولى/.test(app) && /الموافقة التانية/.test(app), 'الكارت بيعرض مين وافق أول ومين وافق تاني');

// الـmigration: ALTER بس، من غير أي تعديل بيانات
t(/ALTER TABLE owner_pay_accounts ADD COLUMN approved_by2 TEXT;/.test(mig), 'ملف الـmigration فيه نص الـALTER بالحرف');
t(!/UPDATE|DELETE|DROP/i.test(mig.replace(/--.*$/gm, '')), 'الـmigration مافيهوش UPDATE ولا DELETE ولا DROP (مفيش backfill)');
t(/nullable/i.test(mig) || /فاضي/.test(mig), 'العمود nullable وفاضي في الأول — مكتوب في الملف');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
