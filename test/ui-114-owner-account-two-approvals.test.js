'use strict';
// UI-114: حساب صرف مالك العربية بيتعتمد بموافقتين من شخصين مختلفين (approved_by2).
//   الموافقة التانية: المالك من غير منحة، أو حد عنده منحة صريحة على owneracct:approve2 (آلية caps).
//   واللي سجّل الحساب يترفض دايمًا — حتى لو المالك نفسه.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let OA; try { OA = require(path.join(__dirname, '..', 'ownacct.js')); } catch (e) { OA = { canSecondApprove: () => ({ ok: null, why: 'الوحدة مش موجودة' }), needsSecond: () => null, CAP: 'x' }; }
t(!!fs.existsSync(path.join(__dirname, '..', 'ownacct.js')), 'وحدة قاعدة الموافقتين موجودة (ownacct.js)');
const srv = R('server.js'), app = R('public/app.js'), caps = R('caps.js');
const mig = fs.existsSync(path.join(__dirname, '..', 'migrations', '2026-12-25-owner-accounts-approved-by2.sql')) ? R('migrations/2026-12-25-owner-accounts-approved-by2.sql') : '';

console.log('UI-114 — موافقتين مختلفتين على حساب الصرف');
const owner = (u) => String(u.username) === 'mohamed';
const granted = (u) => String(u.username) === 'mona';
const row = { approved_by: 'ahmed', active: 0, approved_by2: null };

// ١) سجّله X ووافق محمد ⇒ يتفعّل
const c1 = OA.canSecondApprove(row, { username: 'mohamed' }, owner, granted);
t(c1.ok === true && c1.via === 'owner', 'سجّله X ووافق محمد (المالك) ⇒ يتفعّل من غير منحة');
// ٢) سجّله X ووافق حد مصرّح له باسمه ⇒ يتفعّل
const c2 = OA.canSecondApprove(row, { username: 'mona' }, owner, granted);
t(c2.ok === true && c2.via === 'grant', 'سجّله X ووافق حد عنده منحة owneracct:approve2 ⇒ يتفعّل');
// ٣) X نفسه يحاول ⇒ يترفض
const c3 = OA.canSecondApprove(row, { username: 'ahmed' }, owner, granted);
t(c3.ok === false && /شخص تاني/.test(c3.why), 'اللي سجّل الحساب يحاول يوافق ⇒ يترفض');
// ٣ب) حد مش مصرّح له ⇒ يترفض
const c3b = OA.canSecondApprove(row, { username: 'sara' }, owner, granted);
t(c3b.ok === false && /مصرّح/.test(c3b.why), 'حد مش مصرّح له ⇒ يترفض');
// ٤) محمد سجّل الحساب وحاول يوافق بنفسه ⇒ يترفض (الشرط قبل شرط المالك)
const c4 = OA.canSecondApprove({ approved_by: 'mohamed', active: 0, approved_by2: null }, { username: 'mohamed' }, owner, granted);
t(c4.ok === false && /شخص تاني/.test(c4.why), 'محمد سجّل الحساب وحاول يوافق بنفسه ⇒ يترفض');
t(OA.canSecondApprove({ approved_by: 'ahmed', active: 1, approved_by2: 'mona' }, { username: 'mohamed' }, owner, granted).ok === false, 'حساب معتمد بالفعل مايتعمدش تاني');
t(OA.canSecondApprove(row, { username: '' }, owner, granted).ok === false, 'من غير مستخدم معروف — مرفوض');
t(OA.needsSecond({ active: 0, approved_by: 'ahmed' }) === true, 'الحساب بيتحسب «مستني موافقة تانية» قبل التفعيل');

// الصلاحية بالآلية الموجودة
t(OA.CAP === 'owneracct:approve2', 'اسم الصلاحية owneracct:approve2');
t(/require\('\.\/caps'\)/.test(srv) && /CAPS\.can\(uu, OA\.CAP\)/.test(srv), 'السيرفر بيستخدم آلية caps الموجودة للمنحة');
t(/CAPS\.isOwner/.test(srv), 'المالك بيعدّي من غير منحة');
t(/OA\.CAP/.test(caps) && /registry/.test(caps), 'الصلاحية مسجّلة في سجل الصلاحيات (تظهر للمالك يمنحها)');
t(!/CREATE TABLE IF NOT EXISTS (owner_pay_approvals|approvals|owner_acct_approvals)/i.test(srv), 'مفيش جدول موافقات جديد');
t(/CREATE TABLE IF NOT EXISTS caps/.test(R('caps.js')) || /'caps'/.test(caps), 'الصلاحية على جدول caps الموجود — مفيش جدول صلاحيات جديد');

// السيرفر
t(/active=0/.test(srv.slice(srv.indexOf('INSERT INTO owner_pay_accounts'))), 'الإضافة بتسجل الحساب inactive (مابيتفعّلش قبل الموافقة التانية)');
t(/p\[2\] === 'approve2'/.test(srv), 'فيه مسار موافقة تانية على السيرفر');
t(/SET approved_by2=\?, active=1/.test(srv), 'التفعيل بيحصل مع الموافقة التانية بس');
t(/PRAGMA table_info\(owner_pay_accounts\)/.test(srv) && /لسه ماتضافش/.test(srv), 'لو العمود لسه ماتضافش: رسالة واضحة بدل ما الكود يقع');
t(!/approved2_at/.test(srv + app), 'مفيش أي عمود زيادة غير approved_by2');

// الشاشة
t(/بانتظار موافقة تانية/.test(app), 'الشاشة بتعرض حالة «بانتظار موافقة تانية»');
t(/owner-accounts\/' \+ a\.id \+ '\/approve2'/.test(app), 'زرار الموافقة التانية موجود في الشاشة');
t(/String\(a\.approved_by \|\| ''\) !== String\(me\)/.test(app), 'الزرار مايظهرش للي سجّل الحساب نفسه');

// الـmigration
t(/ALTER TABLE owner_pay_accounts ADD COLUMN approved_by2 TEXT;/.test(mig), 'ملف الـmigration فيه نص الـALTER بالحرف');
t(!/UPDATE|DELETE|DROP/i.test(mig.replace(/--.*$/gm, '')), 'الـmigration مافيهوش UPDATE ولا DELETE ولا DROP (مفيش backfill)');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
