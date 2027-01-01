// ── سبب تعديل التيست (M-268 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99 · كوميت 1d0681a91) ──
//   اتغير إيه: فحص ٧ كان «الشركة: سجل + ضريبية» (اتنين) ⇒ بقى تلاتة ومن ضمنهم بطاقة المسؤول.
//   ليه: قرار محمد ٢٤ ديسمبر (M-186 · M-219): شركة = سجل تجاري + بطاقة ضريبية + بطاقة المسؤول · فرد = بطاقة بس. idverify.requirements على release كانت بتطلب التلاتة أصلًا.
//   القياس المستقل: docreqs.js من release 59a6663d3 ⇒ فحص ٧ يفشل.
// CLIENT-DOC-TYPES (٢٩ ديسمبر ٢٠٢٦): أنواع مستندات العميل وتواريخها — سلوك، مش شكل.
const path = require('path');
const ROOT = path.join(__dirname, '..');
const DQ = require(path.join(ROOT, 'docreqs.js'));

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re ? re.test(String(e.message)) : true; } };

// ١) القايمة: ٥ أنواع، مفيش تأمين، رخصة التشغيل مش إلزامية دلوقتي
ok(DQ.TYPES.length === 4, '١) القايمة فيها ٤ أنواع', DQ.TYPES.length);
ok(!DQ.TYPES.some(t => /تأمين/.test(t.ar)), '٢) بوليصة التأمين مش من أنواع العميل');
ok(!DQ.TYPES.some(t => /رخصة التشغيل/.test(t.ar)), '٢ب) رخصة التشغيل اتشالت خالص (قرار محمد)');
ok(DQ.TYPES.filter(t => t.required).map(t => t.ar).join(' | ') === 'بطاقة الرقم القومي للمسؤول | السجل التجاري | البطاقة الضريبية',
  '٣) الإلزامي: بطاقة (فرد) + سجل وضريبية (شركة)', DQ.TYPES.filter(t => t.required).map(t => t.ar).join(' | '));
ok(DQ.partyKindOf('شركة') === 'company' && DQ.partyKindOf('فرد') === 'individual', '٤) نوع العميل من client_class («شركة»/«فرد»)');
ok(DQ.partyKindOf('client') === null && DQ.partyKindOf('') === null, '٤ب) نوع مش معروف ⇒ null');
ok(DQ.TYPES.find(t => t.key === 'other').label === true, '٥) «مستند آخر» بيطلب اسم');

// ٢) المطلوب حسب نوع الحساب
ok(DQ.requiredFor('فرد').length === 1 && DQ.requiredFor('فرد')[0] === 'بطاقة الرقم القومي للمسؤول', '٦) الفرد: بطاقة بس', JSON.stringify(DQ.requiredFor('فرد')));
// قرار محمد ٢٤ ديسمبر (M-186 · M-219): الشركة = سجل تجاري + بطاقة ضريبية + بطاقة المسؤول
ok(DQ.requiredFor('شركة').length === 3 && DQ.requiredFor('شركة').includes('بطاقة الرقم القومي للمسؤول'), '٧) الشركة: سجل + ضريبية + بطاقة المسؤول', JSON.stringify(DQ.requiredFor('شركة')));
ok(DQ.requiredFor(null).length === 0 && DQ.requiredFor('').length === 0, '٨) نوع مش معروف ⇒ مفيش إلزام');

// ٣) التواريخ
ok(DQ.dates({ issued_at: '2026-01-01', expires_at: '2027-01-01' }, bad).expires_at === '2027-01-01', '٩) تواريخ سليمة بتتقبل');
ok(throws(() => DQ.dates({ issued_at: '2025-06-01', expires_at: '2025-01-01' }, bad), /الانتهاء لازم/), '١٠) النهاية قبل البداية ⇒ مرفوض');
ok(throws(() => DQ.dates({ issued_at: '2030-01-01' }, bad), /المستقبل/), '١١) إصدار في المستقبل ⇒ مرفوض');
ok(throws(() => DQ.dates({ issued_at: '1/1/2026' }, bad), /غير صحيح/), '١٢) صيغة غلط ⇒ مرفوض');
ok(DQ.dates({}, bad).issued_at === null, '١٣) مفيش تواريخ ⇒ null مش خطأ');

// ٤) الحالة
ok(DQ.status({ id: 1, expires_at: null }) === 'nodate', '١٤) مفيش تاريخ انتهاء ⇒ «مش مسجّل» مش «منتهي»');
ok(DQ.status({ id: 1, expires_at: '2020-01-01' }) === 'expired', '١٥) تاريخ عدّى ⇒ منتهي');
ok(DQ.status({ id: 1, expires_at: DQ.today() }) === 'soon', '١٦) بينتهي النهاردة ⇒ قرب ينتهي');
const soon = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
const far = new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10);
ok(DQ.status({ id: 1, expires_at: soon }) === 'soon', '١٧) باقي ١٠ أيام ⇒ قرب ينتهي');
ok(DQ.status({ id: 1, expires_at: far }) === 'valid', '١٨) باقي ٢٠٠ يوم ⇒ ساري');
ok(DQ.status({}) === 'missing', '١٩) مفيش مستند ⇒ ناقص');
ok(DQ.status({ id: 1, review_state: 'rejected' }) === 'rejected', '٢٠) مرفوض ⇒ مرفوض');
ok(DQ.status({ id: 1, review_state: 'needs_review', expires_at: null }) === 'review', '٢١) القديم ⇒ يحتاج مراجعة');

// ٥) الأنواع القديمة بتتحسب سادة الاتنين
ok(DQ.isClientKind('السجل التجاري') && DQ.isClientKind('بطاقة الرقم القومي للمسؤول'), '٢٢) الأنواع المعتمدة بتتقبل');
ok(!DQ.isClientKind('بوليصة تأمين'), '٢٣) نوع مش من القايمة بيترفض');

console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
process.exit(fail ? 1 : 0);
