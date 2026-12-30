'use strict';
// test/20-errtext-024.test.js — ERR-TEXT-024 (٣٠ ديسمبر ٢٠٢٦)
// ١٧ رسالة ثابتة + ٤٧ رسالة فيها بيانات (${...}) من server.js.
// الرسالة اللي فيها بيانات مفتاح النص الثابت مش بيمسكها، فبنبنيها بقاعدة قالب:
//   ${...} = أي حاجة، والقيمة بتتحط في نفس مكانها في الإنجليزي.
// الاختبار بيستخدم نص فيه بيانات حقيقية (اسم عربي، كود نقلة، أرقام) — مش نص ثابت.
const fs = require('node:fs'), path = require('node:path');
const E = require('../errtext.js');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

// عيّنة واقعية لكل بلاسهولدر حسب اسمه
function sampleFor(expr) {
  const e = String(expr);
  if (/name|\bwho\b|driver_name|contact/.test(e)) return 'أحمد محمود';
  if (/qty|tons|count|\bn\b|days|pct|rate|amount|price/.test(e)) return '12';
  if (/code|operation|\bop\b/.test(e)) return 'OP-2026-014';
  if (/unit/.test(e)) return 'طن';
  if (/l\b|\.l$|label/.test(e)) return 'الخصم';
  return 'OP-1';
}
function fill(tpl) {
  const parts = String(tpl).split(/\$\{[^}]*\}/);
  const exprs = (String(tpl).match(/\$\{[^}]*\}/g) || []).map((x) => x.slice(2, -1));
  let out = parts[0], vals = [];
  for (let i = 1; i < parts.length; i++) { const v = sampleFor(exprs[i - 1]); vals.push(v); out += v + parts[i]; }
  return { text: out, vals };
}
const CASES = [
 {
  "ar": "${f.l}: النسبة بين 0 و 100%",
  "en": "${f.l}: the percentage must be between 0 and 100%",
  "tpl": true,
  "line": 395
 },
 {
  "ar": "لا توجد مقطورة مسجّلة بالرقم (${v}). إن كانت مقطورة جديدة فسجّلها من زر (إضافة مقطورة).",
  "en": "No trailer is registered with number (${v}). If it is a new trailer, register it from (Add trailer).",
  "tpl": true,
  "line": 428
 },
 {
  "ar": "${u.name || u.username} سجّل ${qty} ${unit} على النقلة ${code} بعد التحميل. اعتمدها أو ارفضها.",
  "en": "${u.name || u.username} recorded ${qty} ${unit} on trip ${code} after loading. Approve or reject it.",
  "tpl": true,
  "line": 464
 },
 {
  "ar": "ربط تليجرام يتم من بوت الموردين بكود تحقق على الرقم — وليس من الفورم أو الـAPI.",
  "en": "Telegram linking is done from the suppliers bot with a verification code sent to the number — not from the form or the API.",
  "tpl": false,
  "line": 517
 },
 {
  "ar": "تأمين البضاعة: اكتب شركة التأمين (ins_company) قبل مبلغ التأمين — المبلغ لا يدخل الفاتورة بدونها",
  "en": "Cargo insurance: enter the insurer (ins_company) before the insurance amount — the amount does not enter the invoice without it",
  "tpl": false,
  "line": 669
 },
 {
  "ar": "السائق ماسك رحلة نشطة: ${other.code} (${other.truck}) — اقفلها أو أسند لسائق تاني.",
  "en": "The driver is on an active trip: ${other.code} (${other.truck}) — close it or assign another driver.",
  "tpl": true,
  "line": 672
 },
 {
  "ar": "المقطورة مربوطة بالقاطرة ${other.code} (${other.head_plate}) وهي في رحلة جارية",
  "en": "The trailer is attached to tractor ${other.code} (${other.head_plate}) and is on a running trip",
  "tpl": true,
  "line": 684
 },
 {
  "ar": "الكمية المتفق عليها قبل التحميل: مطلوبة مع طريقة الحساب (${full.calc}). اكتبها في العرض أو على النقلة.",
  "en": "The agreed pre-loading quantity is required with the calculation method (${full.calc}). Enter it on the quote or on the trip.",
  "tpl": true,
  "line": 701
 },
 {
  "ar": "الكمية المتفق عليها قبل التحميل: مطلوبة مع طريقة الحساب (${full.calc})",
  "en": "The agreed pre-loading quantity is required with the calculation method (${full.calc})",
  "tpl": true,
  "line": 701
 },
 {
  "ar": "سنة الصنع: لازم تكون بين 1970 و ${maxYr}",
  "en": "Year of manufacture: it must be between 1970 and ${maxYr}",
  "tpl": true,
  "line": 761
 },
 {
  "ar": "لوحة الرأس موجودة بالفعل (${dup.code})",
  "en": "The tractor plate already exists (${dup.code})",
  "tpl": true,
  "line": 791
 },
 {
  "ar": "— القاعدة: تليفون المالك + بطاقة الرقم القومي + اسم الرخصة مطابق لاسم البطاقة.",
  "en": "— the rule: the owner's phone + national ID card + a licence name matching the card name.",
  "tpl": false,
  "line": 795
 },
 {
  "ar": "نوع الطرف إجباري — اختار النوع قبل الحفظ",
  "en": "The party type is required — choose the type before saving",
  "tpl": false,
  "line": 799
 },
 {
  "ar": "العميل المحتمل ${ld.code} اتحول للعميل ${ld.client}، فالعرض لازم يكون على نفس العميل",
  "en": "Lead ${ld.code} was converted to client ${ld.client}, so the quote must be on the same client",
  "tpl": true,
  "line": 834
 },
 {
  "ar": "العميل ${cl.name} (${cl.code}) مرفوض من الإدارة، ولا يمكن بدء التشغيل",
  "en": "Client ${cl.name} (${cl.code}) is rejected by management; execution cannot start",
  "tpl": true,
  "line": 920
 },
 {
  "ar": "العميل ${cl.name} (${cl.code}) غير معتمد بعد. أكمل بياناته (الرقم القومي / السجل التجاري، الرقم الضريبي، العنوان، المسؤول) وتعتمده الإدارة قبل التشغيل.",
  "en": "Client ${cl.name} (${cl.code}) is not approved yet. Complete their details (national ID / commercial register, tax number, address, contact person) and have management approve them before execution.",
  "tpl": true,
  "line": 920
 },
 {
  "ar": "العرض ${of_.code} طلب ${of_.trucks_needed} شاحنة وتم فتح ${mine} عمليات بالفعل",
  "en": "Quote ${of_.code} requested ${of_.trucks_needed} trucks and ${mine} operations have already been opened",
  "tpl": true,
  "line": 922
 },
 {
  "ar": "الشاحنة ${full.truck} في عملية جارية أخرى",
  "en": "Truck ${full.truck} is on another running operation",
  "tpl": true,
  "line": 929
 },
 {
  "ar": "مورد الشاحنة (${sp.code}) غير معتمد من الإدارة بعد",
  "en": "The truck's supplier (${sp.code}) is not approved by management yet",
  "tpl": true,
  "line": 943
 },
 {
  "ar": "الشاحنة ${t.code} حالتها «${t.status}» ولا يمكن إسنادها لنقلة. غيّر حالتها إلى «متاحة» أولًا أو اختر شاحنة أخرى.",
  "en": "Truck ${t.code} is in status \"${t.status}\" and cannot be assigned to a trip. Set it to \"available\" first or choose another truck.",
  "tpl": true,
  "line": 949
 },
 {
  "ar": "النقلة ${existing.code} في انتظار اعتماد ${_who} — لا يمكن بدء التنفيذ قبل اكتمال الاعتماد.",
  "en": "Trip ${existing.code} is awaiting approval from ${_who} — execution cannot start before approval is complete.",
  "tpl": true,
  "line": 972
 },
 {
  "ar": "النقلة ${existing.code} ما زالت تنتظر اعتماد الإدارة، ولن تتحرك قبله.",
  "en": "Trip ${existing.code} is still awaiting management approval and will not move before it.",
  "tpl": true,
  "line": 972
 },
 {
  "ar": "تاريخ التسليم (${dd}) قبل تاريخ بداية التشغيل (${sd}). صحّح تاريخ التسليم.",
  "en": "The delivery date (${dd}) is before the execution start date (${sd}). Correct the delivery date.",
  "tpl": true,
  "line": 1039
 },
 {
  "ar": "الوزن / العدد لازم يكون أكبر من صفر ولا يزيد عن ${TONS_MAX} طن (سيبه فاضي بس لو النولون مبلغ مقطوع)",
  "en": "The weight / quantity must be greater than zero and not more than ${TONS_MAX} tons (leave it empty only if the freight is a lump sum)",
  "tpl": true,
  "line": 1041
 },
 {
  "ar": "النقلة ${o9.code} حسابها مع هذا الطرف بعملة (${mine.join(' / ')}). سجّل الحركة بنفس العملة.",
  "en": "Trip ${o9.code} is accounted with this party in (${mine.join(' / ')}). Record the movement in the same currency.",
  "tpl": true,
  "line": 1158
 },
 {
  "ar": "العملية ${o.code} تخص العميل ${cl}",
  "en": "Operation ${o.code} belongs to client ${cl}",
  "tpl": true,
  "line": 1159
 },
 {
  "ar": "الطرف ${full.party} ليس من أطراف العملية ${o.code}",
  "en": "Party ${full.party} is not a party to operation ${o.code}",
  "tpl": true,
  "line": 1159
 },
 {
  "ar": "العملية ${o.code} ملغاة ولا تُسجَّل عليها حركات",
  "en": "Operation ${o.code} is void and no movements can be recorded on it",
  "tpl": true,
  "line": 1160
 },
 {
  "ar": "العملية ${o.code} لا تزال بدون إثبات تسليم (POD) مرفوع — لا يمكن تسجيل تحصيل أو خصم من حساب العميل عليها قبل رفعه.",
  "en": "Operation ${o.code} still has no uploaded proof of delivery (POD) — a collection or deduction on the client's account cannot be recorded before it is uploaded.",
  "tpl": true,
  "line": 1161
 },
 {
  "ar": "النقلة ${o.code} تابعة لأمر الشغل ${o.offer || '—'} وليس ${full.offer}",
  "en": "Trip ${o.code} belongs to work order ${o.offer || '—'}, not ${full.offer}",
  "tpl": true,
  "line": 1163
 },
 {
  "ar": "العرض ${f.code} ليس أمر شغل (حالته ${f.status || '—'})",
  "en": "Quote ${f.code} is not a work order (its status is ${f.status || '—'})",
  "tpl": true,
  "line": 1167
 },
 {
  "ar": "أمر الشغل ${f.code} يخص العميل ${f.client}",
  "en": "Work order ${f.code} belongs to client ${f.client}",
  "tpl": true,
  "line": 1168
 },
 {
  "ar": "الطرف ${full.party} ليس على أي نقلة في أمر الشغل ${f.code}. أضف السيارة أولًا، ثم سجّل الدفعة.",
  "en": "Party ${full.party} is not on any trip in work order ${f.code}. Add the vehicle first, then record the payment.",
  "tpl": true,
  "line": 1169
 },
 {
  "ar": "السداد هيعدّي مستحق المورد على النقلة ${o.code}: المستحق ${o.sinv}، المسدد قبل الدفعة ${o.samt}، الدفعة ${amt}.",
  "en": "The payment exceeds the supplier's due on trip ${o.code}: due ${o.sinv}, paid before this payment ${o.samt}, payment ${amt}.",
  "tpl": true,
  "line": 1196
 },
 {
  "ar": "النقلة ${existing.code} في انتظار اعتماد ${who} — لا يمكن بدء التنفيذ قبل اكتمال الاعتماد.",
  "en": "Trip ${existing.code} is awaiting approval from ${who} — execution cannot start before approval is complete.",
  "tpl": true,
  "line": 1326
 },
 {
  "ar": "تغيير موعد الصرف يحتاج سببًا مكتوبًا في «pay_due_reason» — التأجيل لا يتم بالسكوت.",
  "en": "Changing the payout date needs a written reason in \"pay_due_reason\" — deferral is not done silently.",
  "tpl": false,
  "line": 1350
 },
 {
  "ar": "مفيش دليل من غير رقم شاشة ورقم زرار",
  "en": "No evidence without a screen id and a button id",
  "tpl": false,
  "line": 1596
 },
 {
  "ar": "مش موجود في الشاشة",
  "en": "Not found on the screen",
  "tpl": false,
  "line": 1603
 },
 {
  "ar": "${tu.username} سجل بجوجل بإيميل ${em} والحساب مالوش إيميل. راجع الرقم والإيميل واعتمد من شاشة المستخدمين.",
  "en": "${tu.username} signed up with Google using ${em} and the account has no email. Check the number and the email, then approve from the Users screen.",
  "tpl": true,
  "line": 2148
 },
 {
  "ar": "${r.username} طلب إضافة ${r.email} لاسترجاع كلمة المرور. أضفه من شاشة المستخدمين.",
  "en": "${r.username} asked to add ${r.email} for password recovery. Add it from the Users screen.",
  "tpl": true,
  "line": 2207
 },
 {
  "ar": "الإدارة وافقت على فك ربطك بالشاحنة ${lk.truck}.",
  "en": "Management approved unlinking you from truck ${lk.truck}.",
  "tpl": true,
  "line": 2866
 },
 {
  "ar": "الإدارة وافقت على فك الربط بالشاحنة ${lk.truck}.",
  "en": "Management approved unlinking truck ${lk.truck}.",
  "tpl": true,
  "line": 2867
 },
 {
  "ar": "الملف ليس JSON صحيحًا",
  "en": "The file is not valid JSON",
  "tpl": false,
  "line": 3126
 },
 {
  "ar": "طلب منحة صلاحية IT",
  "en": "IT permission grant request",
  "tpl": false,
  "line": 3148
 },
 {
  "ar": "هذا هو الجهاز الحالي. استخدم تسجيل الخروج",
  "en": "This is the current device. Use sign out",
  "tpl": false,
  "line": 3341
 },
 {
  "ar": "هذا هو الجهاز الحالي: لا يمكن إلغاء تسجيله وأنت عليه",
  "en": "This is the current device: it cannot be deregistered while you are on it",
  "tpl": false,
  "line": 3350
 },
 {
  "ar": "دور المبيعات مقفول — يتفتح من الإعدادات الأول (sales_enabled).",
  "en": "The sales role is off — enable it from settings first (sales_enabled).",
  "tpl": false,
  "line": 3526
 },
 {
  "ar": "القوايم لازم تكون كائن: اسم القايمة ← سطر لكل قيمة. مفيش أي حاجة اتغيرت.",
  "en": "Lists must be an object: list name ← one line per value. Nothing was changed.",
  "tpl": false,
  "line": 3797
 },
 {
  "ar": "مفتاح طوارئ البريد: لازم يكون في المستقبل وبحد أقصى 6 ساعات من الآن",
  "en": "Email emergency key: it must be in the future and at most 6 hours from now",
  "tpl": false,
  "line": 4065
 },
 {
  "ar": "هذه القناة غير مفعّلة بعد — تحتاج مزودًا من المالك",
  "en": "This channel is not enabled yet — it needs a provider from the owner",
  "tpl": false,
  "line": 4072
 },
 {
  "ar": "ربط I-Score: نوع المستند لازم national أو commercial",
  "en": "I-Score link: the document type must be national or commercial",
  "tpl": false,
  "line": 4109
 },
 {
  "ar": "هناك ${_act} رحلة جارية. تعديل الشروط يجب أن يكون مسجلًا بسبب مكتوب (terms_reason، ٥ أحرف على الأقل) — لا تعديل صامت والشروط تتغير على رحلات شغالة.",
  "en": "There are ${_act} running trips. Changing the terms must be recorded with a written reason (terms_reason, at least 5 characters) — no silent edits while terms change on live trips.",
  "tpl": true,
  "line": 4153
 },
 {
  "ar": "الشاحنة في عملية جارية (${act[0].code})، أنهِها أولاً",
  "en": "The truck is on a running operation (${act[0].code}); finish it first",
  "tpl": true,
  "line": 4282
 },
 {
  "ar": "تم تحويله بالفعل إلى ${ex.client}",
  "en": "Already converted to ${ex.client}",
  "tpl": true,
  "line": 4293
 },
 {
  "ar": "النقلة ${o.code} ملغاة",
  "en": "Trip ${o.code} is void",
  "tpl": true,
  "line": 4444
 },
 {
  "ar": "النقلة ${o.code} مقفلة مالياً. الحسابات تفتحها أولاً لو فيه تصحيح.",
  "en": "Trip ${o.code} is financially closed. Accounts must reopen it first if a correction is needed.",
  "tpl": true,
  "line": 4444
 },
 {
  "ar": "النقلة ${o.code} معتمدة للصرف وحساب المورد عليها اتقفل. الإدارة تلغي اعتماد التسوية أولاً.",
  "en": "Trip ${o.code} is approved for payout and the supplier's account on it is closed. Management must cancel the settlement approval first.",
  "tpl": true,
  "line": 4445
 },
 {
  "ar": "عطلة استرشادية على الرحلة ${o.code}: ${r.c_amount} ${r.c_cur}. راجعها ووافق أو ارفض.",
  "en": "Indicative holiday on trip ${o.code}: ${r.c_amount} ${r.c_cur}. Review it and approve or reject.",
  "tpl": true,
  "line": 4451
 },
 {
  "ar": "عطلة النقلة ${o.code}: ${note}",
  "en": "Trip ${o.code} holiday: ${note}",
  "tpl": true,
  "line": 4482
 },
 {
  "ar": "كمية النقلة ${o.code} (${o.tons} ${unit}) اتعتمدت ودخلت الحساب.",
  "en": "Trip ${o.code} quantity (${o.tons} ${unit}) was approved and posted.",
  "tpl": true,
  "line": 4497
 },
 {
  "ar": "كمية النقلة ${o.code}: ${note}",
  "en": "Trip ${o.code} quantity: ${note}",
  "tpl": true,
  "line": 4497
 },
 {
  "ar": "لا توجد بوليصة صادرة وسارية على النقلة — التسوية ممنوعة قبل إصدار البوليصة. أصدرها من شاشة العمليات (زر «إصدار البوليصة») أو من شاشة «بوالص الشحن المكتملة»، والإصدار لمدير النظام أو المدير التنفيذي.",
  "en": "There is no issued, valid waybill on the trip — settlement is not allowed before the waybill is issued. Issue it from the Operations screen (\"Issue waybill\") or the \"Completed waybills\" screen; issuing is for the system manager or the CEO.",
  "tpl": false,
  "line": 4563
 },
 {
  "ar": "العملية ${o.code} لا تزال بدون إثبات تسليم (POD) مرفوع — لا يمكن اعتماد تحصيل أو خصم من حساب العميل عليها قبل رفعه.",
  "en": "Operation ${o.code} still has no uploaded proof of delivery (POD) — a collection or deduction on the client's account cannot be approved before it is uploaded.",
  "tpl": true,
  "line": 4616
 },
 {
  "ar": "${u.name || u.username} سجّل فاتورة إيجار على النقلة ${out.operation} عن الفترة ${out.from_date} ← ${out.to_date}. اعتمدها أو ارفضها.",
  "en": "${u.name || u.username} recorded a rent invoice on trip ${out.operation} for the period ${out.from_date} ← ${out.to_date}. Approve or reject it.",
  "tpl": true,
  "line": 4909
 }
];

const AR = /[\u0600-\u06FF]/;
for (const c of CASES) {
  if (!c.tpl) {
    const got = E.en(c.ar);
    ok('ثابتة (سطر ' + c.line + '): ' + c.ar.slice(0, 40), got === c.en, { got, want: c.en });
  } else {
    const inAr = fill(c.ar), inEn = fill(c.en);
    const got = E.en(inAr.text);
    const want = inEn.text;
    ok('قالب (سطر ' + c.line + '): ' + c.ar.slice(0, 40), got === want, { got, want });
    // مفيش عربي سايح: بعد شيل القيم اللي حطّيناها، لازم مفيش حرف عربي فاضل
    if (got) {
      let rest = String(got);
      for (const v of inAr.vals) rest = rest.split(v).join('|');
      ok('مفيش عربي سايح (سطر ' + c.line + ')', !AR.test(rest), { rest });
    }
  }
}
ok('رسالة مش معروفة بترجع null (مفيش ترجمة مزيّفة)', E.en('رسالة مش موجودة خالص في أي مكان') === null);
ok('نص فاضي بترجع null', E.en('') === null);

console.log('\n20-errtext-024: ' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) { for (const f of fails.slice(0, 25)) console.log('x ' + f); process.exit(1); }
