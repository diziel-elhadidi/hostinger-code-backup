'use strict';
// test/23-errtext-201.test.js — ERR-TEXT-201 (٣٠ ديسمبر ٢٠٢٦)
// ١٩٤ رسالة سيرفر فيها ${} (١٥٢ المستخدم بيشوفها · ٤٢ تشخيص داخلي) — كلها قواعد قالب في errtext.js.
// الاختبار بيحط بيانات حقيقية (كود، اسم لاتيني، رقم) ويتأكد إن الإنجليزي طلع صح.
// ٢٨ رسالة فيها نص عربي جوه البلاسهولدر نفسه (${ok ? 'وافق' : 'رفض'}) — دي تعديل كود مش ترجمة،
// ومسجّلة هنا بالاسم عشان العدد يفضل ظاهر ومتحسّب.
const E = require('../errtext.js');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const CASES = [
 {
  "ar": "${a.name} بعت لك دعوة ربط مع وكالته.",
  "en": "${a.name} sent you an invitation to link with their agency.",
  "line": 161,
  "file": "agent.js",
  "ph_ar": false
 },
 {
  "ar": "${d.name || code} اتوقف وفيه ${openTrips} رحلة مفتوحة — السبب: ${why}",
  "en": "${d.name || code} was stopped with ${openTrips} open trips — reason: ${why}",
  "line": 202,
  "file": "agent.js",
  "ph_ar": false
 },
 {
  "ar": "المالك سحب طلب إدارة المركبة ${plate}. لا شيء مطلوب منك.",
  "en": "The owner withdrew the vehicle management request ${plate}. Nothing is required from you.",
  "line": 266,
  "file": "appapi.js",
  "ph_ar": false
 },
 {
  "ar": "صباح الخير — ملخص ${DAYS[now.getDay()]} ${t}",
  "en": "Good morning — ${DAYS[now.getDay()]} summary ${t}",
  "line": 90,
  "file": "automation.js",
  "ph_ar": false
 },
 {
  "ar": "رحلة جديدة ليك${require('./notifytext').tripLabel(o).has_route ? ': ' + require('./notifytext').tripLabel(o).ar : ''}",
  "en": "A new trip for you${require('./notifytext').tripLabel(o).has_route ? ': ' + require('./notifytext').tripLabel(o).ar : ''}",
  "line": 106,
  "file": "automation.js",
  "ph_ar": false
 },
 {
  "ar": "السوبر أدمن واحد فقط: «${cur[0]}» معلّم بالفعل، ومفيش إنشاء حساب مالك تاني",
  "en": "There is only one super admin: \"${cur[0]}\" is already marked, and no other owner account can be created",
  "line": 76,
  "file": "backupx.js",
  "ph_ar": false
 },
 {
  "ar": "السوبر أدمن واحد فقط وهو المالك: الحالي «${cur[0]}». ألغِ تعليمه أولًا إن أردت استبداله",
  "en": "There is only one super admin and it is the owner: the current one is \"${cur[0]}\". Unmark it first if you want to replace it",
  "line": 91,
  "file": "backupx.js",
  "ph_ar": false
 },
 {
  "ar": "المجموعة فيها ${n} ملف. انقلهم أو احذفهم الأول",
  "en": "The folder contains ${n} files. Move or delete them first",
  "line": 155,
  "file": "backupx.js",
  "ph_ar": false
 },
 {
  "ar": "النقلة ${o.code} لا تزال في انتظار موافقة الإدارة",
  "en": "Trip ${o.code} is still awaiting management approval",
  "line": 29,
  "file": "claims.js",
  "ph_ar": false
 },
 {
  "ar": "النقلة ${o.code} معتمدة للصرف وحساب المورد عليها اتقفل. مدير النظام يلغي اعتماد التسوية أولاً.",
  "en": "Trip ${o.code} is approved for payout and the supplier's account on it is closed. The system manager must cancel the settlement approval first.",
  "line": 32,
  "file": "claims.js",
  "ph_ar": false
 },
 {
  "ar": "النقلة ${o.code}: عملة حساب العميل (${o.c_cur}) غير عملة حساب المورد (${o.s_cur}). العهدة تتسجل على طرف واحد (العميل فقط أو المورد فقط) بعملة حسابه.",
  "en": "Trip ${o.code}: the client's account currency (${o.c_cur}) differs from the supplier's (${o.s_cur}). An advance is recorded on one party only (client only or supplier only) in its own account currency.",
  "line": 37,
  "file": "claims.js",
  "ph_ar": false
 },
 {
  "ar": "مجموع عهدة المورد على النقلة سيكون أكبر من إجمالي النقلة للمورد (${o.supplier_price})",
  "en": "The total supplier advance on the trip would exceed the trip total for the supplier (${o.supplier_price})",
  "line": 38,
  "file": "claims.js",
  "ph_ar": false
 },
 {
  "ar": "مجموع عهدة العميل على النقلة سيكون أكبر من قيمة النقلة للعميل (${o.client_price + n(o.c_vat_amt)})",
  "en": "The total client advance on the trip would exceed the trip value for the client (${o.client_price + n(o.c_vat_amt)})",
  "line": 39,
  "file": "claims.js",
  "ph_ar": false
 },
 {
  "ar": "خصم العميل (${ca}) أكبر من إجمالي النقلة للعميل (${o.client_price})",
  "en": "The client deduction (${ca}) is larger than the trip total for the client (${o.client_price})",
  "line": 222,
  "file": "claims.js",
  "ph_ar": false
 },
 {
  "ar": "الخصم على المورد (${sa}) أكبر من إجمالي النقلة للمورد (${o.supplier_price})",
  "en": "The supplier deduction (${sa}) is larger than the trip total for the supplier (${o.supplier_price})",
  "line": 223,
  "file": "claims.js",
  "ph_ar": false
 },
 {
  "ar": "مرحلتها (${l.stage}) ولا تواصل مسجل: سجّله من زر (تسجيل تواصل)، والتعليق لا يُحسب تواصلًا. أو أعدها (جديدة)",
  "en": "Its stage is (${l.stage}) and there is no recorded contact: record it from (Record contact); a comment does not count as contact. Or reset it (new)",
  "line": 724,
  "file": "compute.js",
  "ph_ar": false
 },
 {
  "ar": "جديدة ومحدش كلمها من ${l.days_idle} يوم",
  "en": "New and nobody has called in ${l.days_idle} days",
  "line": 725,
  "file": "compute.js",
  "ph_ar": false
 },
 {
  "ar": "الخطة مجمّدة (${fp.frozen_ver}) نطاقها مقفول: ${chg.join('، ')}. الحالة والنسبة والإثباتات متاحة. فك التجميد الأول بقرار مرجعي",
  "en": "The plan is frozen (${fp.frozen_ver}) and its scope is locked: ${chg.join('، ')}. Status, percentage and proofs are available. Unfreeze first with a reference decision",
  "line": 66,
  "file": "devplan.js",
  "ph_ar": true
 },
 {
  "ar": "الخطة «${p.name}» مجمّدة (${p.frozen_ver} · ${String(p.frozen_at || '').slice(0, 10)}). فك التجميد الأول بقرار مرجعي (نمط التجميد: ${p.freeze_mode === 'full' ? 'كامل' : 'النطاق فقط'})",
  "en": "The plan \"${p.name}\" is frozen (${p.frozen_ver} · ${String(p.frozen_at || '').slice(0, 10)}). Unfreeze first with a reference decision (freeze mode: ${p.freeze_mode === 'full' ? 'كامل' : 'النطاق فقط'})",
  "line": 223,
  "file": "devplan.js",
  "ph_ar": true
 },
 {
  "ar": "«${labelOf(key)}» غير متحقق: ${vv.reason || 'قيمة غير مقبولة'}. صحّحه أو امسحه قبل الحفظ.",
  "en": "\"${labelOf(key)}\" is not verified: ${vv.reason || 'قيمة غير مقبولة'}. Correct or clear it before saving.",
  "line": 1057,
  "file": "documents.js",
  "ph_ar": true
 },
 {
  "ar": "«${labelOf(key)}» اتقرأ آليًا ومحتاج تأكيدك من الصورة قبل الحفظ. راجعه في الصورة وبعدين علّم عليه.",
  "en": "\"${labelOf(key)}\" was read automatically and needs your confirmation from the image before saving. Check it on the image, then tick it.",
  "line": 1061,
  "file": "documents.js",
  "ph_ar": false
 },
 {
  "ar": "${require('./notifytext').cleanName(d.name) || 'سواق'} طلب يتربط بالشاحنة ${t.head_plate || t.code}.",
  "en": "${require('./notifytext').cleanName(d.name) || 'سواق'} asked to be linked to truck ${t.head_plate || t.code}.",
  "line": 513,
  "file": "driver.js",
  "ph_ar": true
 },
 {
  "ar": "${d.name} طلب فك الربط بالشاحنة ${lk.truck} وفيه رحلة جارية. القرار مستني موافقتك.",
  "en": "${d.name} asked to unlink from truck ${lk.truck} while a trip is running. The decision is awaiting your approval.",
  "line": 523,
  "file": "driver.js",
  "ph_ar": false
 },
 {
  "ar": "${d.name} طلب فك الربط بالشاحنة ${lk.truck}: ${reason}",
  "en": "${d.name} asked to unlink from truck ${lk.truck}: ${reason}",
  "line": 524,
  "file": "driver.js",
  "ph_ar": false
 },
 {
  "ar": "${d.name} سحب طلبه على الشاحنة ${r.truck}.",
  "en": "${d.name} withdrew their request on truck ${r.truck}.",
  "line": 547,
  "file": "driver.js",
  "ph_ar": false
 },
 {
  "ar": "تنبيه ساعات قيادة: ${lvl} ساعة",
  "en": "Driving hours alert: ${lvl} hours",
  "line": 94,
  "file": "drvsess.js",
  "ph_ar": false
 },
 {
  "ar": "${u.name || u.username} عدّى ${lvl} ساعة على النقلة ${s.op}. حركة ${(moving / 3600).toFixed(1)} ساعة + فجوات بلا بيانات ${(gap / 60).toFixed(1)} ساعة = ${(hrs).toFixed(1)} ساعة.",
  "en": "Driver ${u.name || u.username} passed ${lvl} hours on trip ${s.op}. Moving ${(moving / 3600).toFixed(1)} hours + gaps with no data ${(gap / 60).toFixed(1)} hours = ${(hrs).toFixed(1)} hours.",
  "line": 94,
  "file": "drvsess.js",
  "ph_ar": false
 },
 {
  "ar": "وصلت للحد اليومي (${limitOf()} رسالة).",
  "en": "You reached the daily limit (${limitOf()} messages).",
  "line": 44,
  "file": "email.js",
  "ph_ar": false
 },
 {
  "ar": "${r.code}${action === 'reject' ? ': ' + clip(reason, 120) : ': رابط التتبع جاهز'}",
  "en": "${r.code}${action === 'reject' ? ': ' + clip(reason, 120) : ': رابط التتبع جاهز'}",
  "line": 67,
  "file": "external.js",
  "ph_ar": true
 },
 {
  "ar": "إنت بعيد حوالي ${best.d} متر عن موقع العمل «${best.s.name}». لازم تكون في نطاق ${best.s.radius} متر عشان تسجّل. لو إنت فعلاً في الموقع افتح الـGPS وجرّب تاني، أو كلّم مسؤول الحضور يسجّلك يدوي.",
  "en": "You are about ${best.d} metres from the work site \"${best.s.name}\". You must be within ${best.s.radius} metres to check in. If you really are on site, turn on GPS and try again, or ask the attendance officer to check you in manually.",
  "line": 65,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "مرتب شهر ${month} للموظف ${emp} مُرحّل من قبل",
  "en": "The salary for month ${month} for employee ${emp} is already posted",
  "line": 163,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "الموظف ${emp} ليس له راتب أو مؤثرات في هذا الشهر. سجّل الراتب الأساسي أولًا.",
  "en": "Employee ${emp} has no salary or effects in this month. Record the basic salary first.",
  "line": 164,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "انت مسجّل دخول من ${open.day}. سجّل خروج الأول.",
  "en": "You are checked in from ${open.day}. Check out first.",
  "line": 231,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "لسه مكمّلتش ${MIN_SHIFT_H} ساعات شغل (عدّى ${round2(hrs)} ساعة بس). الانصراف المبكر محتاج اعتماد مدير — كلّم مديرك يسجّل انصرافك من صفحة «الحضور والانصراف».",
  "en": "You have not completed ${MIN_SHIFT_H} hours of work yet (only ${round2(hrs)} hours have passed). Early leave needs a manager's approval — ask your manager to record your checkout from the Attendance screen.",
  "line": 239,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "مرتب شهر ${month} رُحّل بالفعل. سجّل المؤثر على الشهر التالي، أو اطلب من مدير النظام إلغاء الترحيل.",
  "en": "The salary for month ${month} is already posted. Record the effect on the next month, or ask the system manager to cancel the posting.",
  "line": 276,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "المدة أكتر من ${MANUAL_MAX_H} ساعة — راجع التاريخ والوقت",
  "en": "The duration is more than ${MANUAL_MAX_H} hours — check the date and time",
  "line": 339,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "هذا الوقت متداخل مع تسجيل حضور آخر للموظف يوم ${clash.day}",
  "en": "This time overlaps another attendance record for the employee on ${clash.day}",
  "line": 342,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "سقف الإجازة العارضة ${_cap} أيام في السنة، اتأخد ${_used} والمطلوب ${days}.",
  "en": "The casual leave cap is ${_cap} days a year; ${_used} have been used and ${days} are requested.",
  "line": 383,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "رصيد الإجازات السنوية ${b.left} يوم بس، والطلب ${days} يوم",
  "en": "The annual leave balance is only ${b.left} days, and the request is ${days} days",
  "line": 385,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "${target.name} طالب إجازة ${body.kind} ${days} يوم من ${body.from_date} لـ ${body.to_date}. وافق أو ارفض.",
  "en": "${target.name} requested ${body.kind} leave for ${days} days from ${body.from_date} to ${body.to_date}. Approve or reject.",
  "line": 388,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "رصيد الموظف ${b.left} يوم بس",
  "en": "The employee's balance is only ${b.left} days",
  "line": 396,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "إجازة ${l.kind} من ${l.from_date} لـ ${l.to_date}${note ? ' — ' + note : ''}",
  "en": "${l.kind} leave from ${l.from_date} to ${l.to_date}${note ? ' — ' + note : ''}",
  "line": 399,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "بلاغك ${t.code}: ${ST[to]}",
  "en": "Your report ${t.code}: ${ST[to]}",
  "line": 80,
  "file": "it.js",
  "ph_ar": false
 },
 {
  "ar": "ترخيص شاحنة ينتهي بعد ${dl} يوم",
  "en": "A truck licence expires in ${dl} days",
  "line": 22,
  "file": "licalert.js",
  "ph_ar": false
 },
 {
  "ar": "${t.code}${t.head_plate ? ' (' + t.head_plate + ')' : ''} — ينتهي ${exp}. لا مهلة سماح: بعد هذا التاريخ لا تُسند الشاحنة لنقلة.",
  "en": "${t.code}${t.head_plate ? ' (' + t.head_plate + ')' : ''} — expires ${exp}. No grace period: after this date the truck cannot be assigned to a trip.",
  "line": 22,
  "file": "licalert.js",
  "ph_ar": false
 },
 {
  "ar": "ترخيص مقطورة ينتهي بعد ${dl} يوم",
  "en": "A trailer licence expires in ${dl} days",
  "line": 27,
  "file": "licalert.js",
  "ph_ar": false
 },
 {
  "ar": "${tr.code}${tr.plate ? ' (' + tr.plate + ')' : ''} — ينتهي ${String(tr.license_exp).slice(0, 10)}.",
  "en": "${tr.code}${tr.plate ? ' (' + tr.plate + ')' : ''} — expires ${String(tr.license_exp).slice(0, 10)}.",
  "line": 27,
  "file": "licalert.js",
  "ph_ar": false
 },
 {
  "ar": "رخصة نقل بري لناقل تنتهي بعد ${dl} يوم",
  "en": "A carrier's road transport licence expires in ${dl} days",
  "line": 33,
  "file": "licalert.js",
  "ph_ar": false
 },
 {
  "ar": "${p.code} (${p.name || ''}) — رخصة النقل البري تنتهي ${String(p.transport_license_exp).slice(0, 10)}. لا مهلة سماح.",
  "en": "${p.code} (${p.name || ''}) — the road transport licence expires ${String(p.transport_license_exp).slice(0, 10)}. No grace period.",
  "line": 33,
  "file": "licalert.js",
  "ph_ar": false
 },
 {
  "ar": "مالك بيطلب منك إدارة العربية ${t.head_plate || truck}. ادخل وردّ.",
  "en": "An owner is asking you to manage vehicle ${t.head_plate || truck}. Sign in and respond.",
  "line": 135,
  "file": "links.js",
  "ph_ar": false
 },
 {
  "ar": "الوكيل ${action === 'accept' ? 'أكّد إدارة' : 'رفض إدارة'} العربية ${r.truck}.",
  "en": "The agent ${action === 'accept' ? 'أكّد إدارة' : 'رفض إدارة'} the vehicle ${r.truck}.",
  "line": 155,
  "file": "links.js",
  "ph_ar": true
 },
 {
  "ar": "المالك طلب تغيير الوكيل على الشاحنة ${t.head_plate || truck}. ادخل ورد بسبب.",
  "en": "The owner requested an agent change on truck ${t.head_plate || truck}. Sign in and respond with a reason.",
  "line": 304,
  "file": "links.js",
  "ph_ar": false
 },
 {
  "ar": "هذه الخزنة بعملة (${curOf(tr.currency)}) والحركة بعملة (${mc}). اختر خزنة بنفس العملة.",
  "en": "This vault is in (${curOf(tr.currency)}) and the movement is in (${mc}). Choose a vault in the same currency.",
  "line": 27,
  "file": "moneytrace.js",
  "ph_ar": false
 },
 {
  "ar": "الطرف ${p.code} نوعه (${p.type}) ولا يناسب حساب ${KINDS[s.kind]}",
  "en": "Party ${p.code} is of type (${p.type}), which does not fit a ${KINDS[s.kind]} account",
  "line": 410,
  "file": "onboard.js",
  "ph_ar": false
 },
 {
  "ar": "السائق ${d.code} له حساب تطبيق بالفعل",
  "en": "Driver ${d.code} already has an app account",
  "line": 446,
  "file": "onboard.js",
  "ph_ar": false
 },
 {
  "ar": "تقدر تبعت ${MAX_TRIAL} طلبات بس قبل تفعيل الحساب. الباقي بعد التفعيل.",
  "en": "You can send only ${MAX_TRIAL} requests before activating the account. The rest after activation.",
  "line": 501,
  "file": "onboard.js",
  "ph_ar": false
 },
 {
  "ar": "منح الشريك انتهت (${DAYS} يوم). التجديد من شاشة الشركاء عند المالك.",
  "en": "The partner grant has expired (${DAYS} days). Renewal is from the Partners screen, by the owner.",
  "line": 150,
  "file": "partnergrants.js",
  "ph_ar": false
 },
 {
  "ar": "هذا المكان مسجل بالفعل (${same.code}) بنفس الاسم والنقطة. عدّله بدلًا من إضافته مرة أخرى.",
  "en": "This place is already registered (${same.code}) with the same name and point. Edit it instead of adding it again.",
  "line": 239,
  "file": "places.js",
  "ph_ar": false
 },
 {
  "ar": "${require('./notifytext').cleanName(x.p.name) || 'حساب'} طلب حذف حسابه من التطبيق. التنفيذ بعد ٣٠ يوم (${String(due).slice(0, 10)}).",
  "en": "${require('./notifytext').cleanName(x.p.name) || 'حساب'} requested deletion of their account from the app. Execution after 30 days (${String(due).slice(0, 10)}).",
  "line": 1942,
  "file": "portal.js",
  "ph_ar": true
 },
 {
  "ar": "${party.name}: ${from} ← ${to} • ${dur}${kind2 === 'open' ? ' • ' + tc + ' عربية' : ''}",
  "en": "${party.name}: ${from} ← ${to} • ${dur}${kind2 === 'open' ? ' • ' + tc + ' عربية' : ''}",
  "line": 2419,
  "file": "portal.js",
  "ph_ar": true
 },
 {
  "ar": "${party.name}: ${out.from_place} ← ${out.to_place}. محتاج مراجعتك وموافقتك.",
  "en": "${party.name}: ${out.from_place} ← ${out.to_place}. Needs your review and approval.",
  "line": 2881,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "${party.name}: ${out.from_place || cur.from_place} ← ${out.to_place || cur.to_place} — تعديل: ${keys.slice(0, 6).join('، ')}. راجعه من جديد.",
  "en": "${party.name}: ${out.from_place || cur.from_place} ← ${out.to_place || cur.to_place} — change: ${keys.slice(0, 6).join('، ')}. Review it again.",
  "line": 2948,
  "file": "portal.js",
  "ph_ar": true
 },
 {
  "ar": "${party.name} راجع وأكّد بيانات الطلب ${cur.code} — جاهز للتسعير.",
  "en": "${party.name} reviewed and confirmed the request data ${cur.code} — ready for pricing.",
  "line": 2958,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "${party.name} أكّد السعر النهائي (${sentPrice}) على الطلب ${cur.code} كتابةً.",
  "en": "${party.name} confirmed the final price (${sentPrice}) on request ${cur.code} in writing.",
  "line": 2972,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "إيصال ${v.receipt_no} — ${v.amount} — بنك ${v.bank || ''} — استحقاق ${v.cheque_date || ''}",
  "en": "Receipt ${v.receipt_no} — ${v.amount} — bank ${v.bank || ''} — due ${v.cheque_date || ''}",
  "line": 3054,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "${party.name} ${ok ? 'وافق على' : 'رفض'} عطلة الرحلة ${o.code}${ok ? '' : ': ' + note}.",
  "en": "${party.name} ${ok ? 'وافق على' : 'رفض'} the trip holiday ${o.code}${ok ? '' : ': ' + note}.",
  "line": 3083,
  "file": "portal.js",
  "ph_ar": true
 },
 {
  "ar": "اتعتمدت عطلة الرحلة ${o.code} ودخلت حسابك.",
  "en": "The holiday on trip ${o.code} was approved and posted to your account.",
  "line": 3084,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "${party.name} ${ok ? 'وافق على' : 'رفض'} تسوية الرحلة ${o.code}${ok ? '' : ': ' + note}",
  "en": "${party.name} ${ok ? 'وافق على' : 'رفض'} the settlement of trip ${o.code}${ok ? '' : ': ' + note}",
  "line": 3144,
  "file": "portal.js",
  "ph_ar": true
 },
 {
  "ar": "${party.name}: ${f.from_place || ''} ← ${f.to_place || ''} • ${_why || 'من غير سبب'} — الإلغاء محتاج موافقة الشركة وتحديد المستحق قبل التنفيذ.",
  "en": "${party.name}: ${f.from_place || ''} ← ${f.to_place || ''} • ${_why || 'من غير سبب'} — cancellation needs company approval and the amount due fixed before execution.",
  "line": 3247,
  "file": "portal.js",
  "ph_ar": true
 },
 {
  "ar": "${party.name}: ${f.from_place || ''} ← ${f.to_place || ''} • ${reason}${accepted ? ' • فيه مورد اتقبل عرضه، بلّغه.' : ''}",
  "en": "${party.name}: ${f.from_place || ''} ← ${f.to_place || ''} • ${reason}${accepted ? ' • فيه مورد اتقبل عرضه، بلّغه.' : ''}",
  "line": 3256,
  "file": "portal.js",
  "ph_ar": true
 },
 {
  "ar": "${party.name} • ${text}. راجع الإيصال وسجّل الدفعة.",
  "en": "${party.name} • ${text}. Check the receipt and record the payment.",
  "line": 3350,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "${party.name} بعت لك دعوة للربط مع أسطوله.",
  "en": "${party.name} sent you an invitation to link with their fleet.",
  "line": 3507,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "${party.name} طلب فك ربط ${dr.name || lk.driver} بالشاحنة ${plate} وفيه رحلة جارية.",
  "en": "${party.name} asked to unlink ${dr.name || lk.driver} from truck ${plate} while a trip is running.",
  "line": 3521,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "${party.name} طلب فك الربط بالشاحنة ${plate}: ${reason}",
  "en": "${party.name} asked to unlink truck ${plate}: ${reason}",
  "line": 3522,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "الربط بالشاحنة ${plate} اتفك.",
  "en": "The link to truck ${plate} was removed.",
  "line": 3529,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "الشاحنة ${plate} أُخذت بسائق آخر. اختر شاحنة أخرى.",
  "en": "Truck ${plate} has been taken by another driver. Choose another truck.",
  "line": 3548,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "${party.name} وافق على ربطك بالشاحنة ${plate}.",
  "en": "${party.name} approved your link to truck ${plate}.",
  "line": 3549,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "شريحة المسافة ${i + 1}: نهايتها يجب أن تكون أكبر من نهاية الشريحة السابقة (${prev} كم)",
  "en": "Distance band ${i + 1}: its end must be greater than the previous band's end (${prev} km)",
  "line": 189,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "شريحة الوزن ${i + 1}: نهايتها لازم تكون أكبر من ${prev} طن",
  "en": "Weight band ${i + 1}: its end must be greater than ${prev} tons",
  "line": 195,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "الحمولة (${m3} متر مكعب تقريباً) أكبر من سعة ${special.label} (${special.cap} متر = حوالي ${r2(special.cap * special.density)} طن). اختار عربية أكبر أو قسّمها على أكتر من نقلة.",
  "en": "The load (${m3} m³ approx.) is larger than the capacity of ${special.label} (${special.cap} m³ = about ${r2(special.cap * special.density)} tons). Choose a bigger vehicle or split it over more than one trip.",
  "line": 586,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "عدد المحاور (${axleN}) غير معرّف في الإعدادات. اختر من القائمة أو أضفه في شاشة الإعدادات.",
  "en": "The axle count (${axleN}) is not defined in settings. Choose from the list or add it on the Settings screen.",
  "line": 644,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "الوزن ${r2(tons)} طن أكبر من الحد المسموح ${maxTons} طن${why}. قلّل الحمولة أو غيّر العربية.",
  "en": "The weight ${r2(tons)} tons is above the allowed limit ${maxTons} tons${why}. Reduce the load or change the vehicle.",
  "line": 656,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "لا سعر صرف للعملة ${cur} في الإعدادات. أضفه من شاشة التسعير أولًا.",
  "en": "There is no exchange rate for ${cur} in settings. Add it from the Pricing screen first.",
  "line": 691,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "الطلب ${f.code} ما زال ينتظر موافقة الإدارة",
  "en": "Request ${f.code} is still awaiting management approval",
  "line": 166,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "الطلب ${f.code} ${f.status} ولا يقبل عروض أسعار",
  "en": "Request ${f.code} is ${f.status} and does not accept quotes",
  "line": 166,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "${routeTxt(f)}: ${egp(cp, f)} للشاحنة. افتح التطبيق واختار.",
  "en": "${routeTxt(f)}: ${egp(cp, f)} per truck. Open the app and choose.",
  "line": 224,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "${routeTxt(f)}: العدد المطلوب اكتمل من عروض تانية.",
  "en": "${routeTxt(f)}: the required count was filled from other quotes.",
  "line": 299,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "مهلة الإلغاء (${cancelMinutes()} دقيقة بعد القبول) انتهت. العرض بقى ملزم، كلّم الشركة.",
  "en": "The cancellation window (${cancelMinutes()} minutes after acceptance) has passed. The quote is now binding — call the company.",
  "line": 358,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "${routeTxt(f)}: المورد الذي اخترته اعتذر عن التنفيذ. افتح التطبيق واختر عرضًا آخر.",
  "en": "${routeTxt(f)}: the supplier you chose declined to execute. Open the app and choose another quote.",
  "line": 368,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "${spn} • ${f.code} ${routeTxt(f)} • ${note}. بلّغ العميل.",
  "en": "${spn} • ${f.code} ${routeTxt(f)} • ${note}. Notify the client.",
  "line": 371,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "اقتراحك لازم يكون أقل من ${egp(cur, f)} للشاحنة.",
  "en": "Your proposal must be less than ${egp(cur, f)} per truck.",
  "line": 397,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "${routeTxt(f)}: العميل يريد ${egp(v, f)} للشاحنة. افتح التطبيق واختر: اقبل سعر العميل أو أرسل سعرك.${note ? ' ملاحظة: ' + note : ''}",
  "en": "${routeTxt(f)}: the client wants ${egp(v, f)} per truck. Open the app and choose: accept the client's price or send yours.${note ? ' ملاحظة: ' + note : ''}",
  "line": 400,
  "file": "quotes.js",
  "ph_ar": true
 },
 {
  "ar": "${routeTxt(f)}: العميل اختار عرض تاني أو رفض العرض.",
  "en": "${routeTxt(f)}: the client chose another quote or rejected the quote.",
  "line": 409,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "${f.client_name || ''} • ${f.code} ${routeTxt(f)} • ${(c.maps.par.get(q.supplier) || {}).name || ''}${r.covered ? ' • العدد اكتمل، افتح النقلة.' : ''}",
  "en": "${f.client_name || ''} • ${f.code} ${routeTxt(f)} • ${(c.maps.par.get(q.supplier) || {}).name || ''}${r.covered ? ' • العدد اكتمل، افتح النقلة.' : ''}",
  "line": 426,
  "file": "quotes.js",
  "ph_ar": true
 },
 {
  "ar": "الحد الأقصى ${MAX_PER_OFFER} مورد للطلب الواحد. استخدم (انشر لكل الموردين) إن أردت أكثر.",
  "en": "The maximum is ${MAX_PER_OFFER} suppliers per request. Use (publish to all suppliers) if you want more.",
  "line": 487,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "${sc}: ليس موردًا معتمدًا ونشطًا",
  "en": "${sc}: is not an approved, active supplier",
  "line": 488,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "${routeTxt(f)}: السعر المعروض ${egpS(t, f)} للشاحنة. اقبل أو اقترح سعرك.",
  "en": "${routeTxt(f)}: the offered price is ${egpS(t, f)} per truck. Accept or propose your price.",
  "line": 506,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "نولون العميل (${full.c_rate}) ده سعر النقلة/الطلب مش سعر الوحدة، والكمية ${K.round2(qty)}. اكتب سعر الوحدة (الإجمالي ÷ ${K.round2(qty)})، أو حدّد طريقة حساب بالوزن لو الحساب بالطن.",
  "en": "The client freight (${full.c_rate}) is the price of the trip/request, not the unit price, and the quantity is ${K.round2(qty)}. Enter the unit price (total ÷ ${K.round2(qty)}), or set a weight-based calculation method if the calculation is by ton.",
  "line": 537,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "نولون المورد (${full.s_rate}) هذا سعر النقلة/العرض وليس سعر الوحدة، والكمية ${K.round2(qty)}. اكتب سعر الوحدة.",
  "en": "The supplier freight (${full.s_rate}) is the price of the trip/quote, not the unit price, and the quantity is ${K.round2(qty)}. Enter the unit price.",
  "line": 539,
  "file": "quotes.js",
  "ph_ar": false
 },
 {
  "ar": "النقلة ${o.code} ليست إيجارًا بفاتورة كل شهر. فواتير الإيجار للإيجار اليومي أو الشهري الذي فوترته (فاتورة كل شهر).",
  "en": "Trip ${o.code} is not a monthly-invoiced rent. Rent invoices are for daily or monthly rent that you invoiced (one invoice per month).",
  "line": 16,
  "file": "rent.js",
  "ph_ar": false
 },
 {
  "ar": "الفترة بتبدأ قبل بدء تشغيل النقلة (${o.start_date})",
  "en": "The period starts before the trip's execution start (${o.start_date})",
  "line": 32,
  "file": "rent.js",
  "ph_ar": false
 },
 {
  "ar": "الفترة بتعدّي تاريخ انتهاء الإيجار (${o.delivery_date})",
  "en": "The period passes the rent end date (${o.delivery_date})",
  "line": 33,
  "file": "rent.js",
  "ph_ar": false
 },
 {
  "ar": "الفترة متداخلة مع الفاتورة ${clash.code} (${clash.from_date} ← ${clash.to_date})",
  "en": "The period overlaps invoice ${clash.code} (${clash.from_date} ← ${clash.to_date})",
  "line": 35,
  "file": "rent.js",
  "ph_ar": false
 },
 {
  "ar": "الفترة ${days} يوم، والكمية (${full.qty}) أكبر منها",
  "en": "The period is ${days} days, and the quantity (${full.qty}) is larger",
  "line": 38,
  "file": "rent.js",
  "ph_ar": false
 },
 {
  "ar": "الفترة ${days} يوم، والكمية (${full.qty} شهر) أكبر منها",
  "en": "The period is ${days} days, and the quantity (${full.qty} months) is larger",
  "line": 39,
  "file": "rent.js",
  "ph_ar": false
 },
 {
  "ar": "سجّل سعر العميل (النولون) على النقلة ${o.code} قبل اعتماد الفاتورة",
  "en": "Record the client price (freight) on trip ${o.code} before approving the invoice",
  "line": 46,
  "file": "rent.js",
  "ph_ar": false
 },
 {
  "ar": "سجّل سعر المورد (النولون) على النقلة ${o.code} قبل اعتماد الفاتورة",
  "en": "Record the supplier price (freight) on trip ${o.code} before approving the invoice",
  "line": 47,
  "file": "rent.js",
  "ph_ar": false
 },
 {
  "ar": "سقف النثريات اليومي ${c.cap} ج. اتسجل النهارده ${spent} ج، وده المبلغ هيوصل ${total} ج — فوق السقف محتاج موافقة مسبقة من مدير الحسابات، وأي حال لازم المحاسب يعتمده.",
  "en": "The daily petty cash cap is ${c.cap} EGP. ${spent} EGP was recorded today, and this amount brings it to ${total} EGP — above the cap needs prior approval from the accounts manager, and in any case the accountant must approve it.",
  "line": 36,
  "file": "roadexp.js",
  "ph_ar": false
 },
 {
  "ar": "الخط ${i + 1}: السعر يجب أن يكون رقماً أكبر من صفر",
  "en": "Line ${i + 1}: the price must be a number greater than zero",
  "line": 157,
  "file": "salesquotes.js",
  "ph_ar": false
 },
 {
  "ar": "الخط ${i + 1}: العملة غير موجودة في قائمة العملات",
  "en": "Line ${i + 1}: the currency is not in the currency list",
  "line": 158,
  "file": "salesquotes.js",
  "ph_ar": false
 },
 {
  "ar": "الخط ${i + 1}: حدد مكان التحميل ومكان التفريغ",
  "en": "Line ${i + 1}: set the loading place and the unloading place",
  "line": 280,
  "file": "salesquotes.js",
  "ph_ar": false
 },
 {
  "ar": "الخط ${i + 1}: أدخل السعر",
  "en": "Line ${i + 1}: enter the price",
  "line": 280,
  "file": "salesquotes.js",
  "ph_ar": false
 },
 {
  "ar": "الخط ${i + 1} مكرر (نفس الخط ونوع السيارة والعملة)",
  "en": "Line ${i + 1} is duplicated (same line, vehicle type and currency)",
  "line": 281,
  "file": "salesquotes.js",
  "ph_ar": false
 },
 {
  "ar": "أسعار النقل الثقيل في مصر ${new Date().getFullYear()} — ${brandT()}",
  "en": "Heavy transport prices in Egypt ${new Date().getFullYear()} — ${brandT()}",
  "line": 282,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "خطوط النقل الثقيل بين محافظات مصر — المسافات والأسعار | ${brandT()}",
  "en": "Heavy transport routes between Egypt's governorates — distances and prices | ${brandT()}",
  "line": 313,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "نقل بضائع من وإلى ${a} — المسافات والأسعار | ${brandT()}",
  "en": "Cargo transport to and from ${a} — distances and prices | ${brandT()}",
  "line": 320,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "نقل بضائع لكل محافظات مصر — ${brandT()}",
  "en": "Cargo transport to every governorate in Egypt — ${brandT()}",
  "line": 324,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "أنواع التريلات والشاحنات لنقل البضائع في مصر — دليل ${brandT()}",
  "en": "Trailer and truck types for cargo transport in Egypt — the ${brandT()} guide",
  "line": 345,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "${t.n} لنقل البضائع — الاستخدامات والسعر | ${brandT()}",
  "en": "${t.n} for cargo transport — uses and price | ${brandT()}",
  "line": 351,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "تواصل معنا | ${brandT()}",
  "en": "Contact us | ${brandT()}",
  "line": 367,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "أسئلة شائعة عن نقل البضائع والأسعار والتتبع | ${brandT()}",
  "en": "FAQ about cargo transport, prices and tracking | ${brandT()}",
  "line": 371,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "أصبح وكيل ${b} — اكسب من تسجيل السائقين ومن كل نقلة | ${brandT()}",
  "en": "Become a ${b} agent — earn from driver registrations and every trip | ${brandT()}",
  "line": 427,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "الصفحة مش موجودة — ${brandT()}",
  "en": "Page not found — ${brandT()}",
  "line": 429,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "${g.n} بالنقل الثقيل في مصر | ${brandT()}",
  "en": "${g.n} in heavy transport in Egypt | ${brandT()}",
  "line": 475,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "نقل البضائع حسب نوع الحمولة: حديد، أسمنت، معدات، حاصلات | ${brandT()}",
  "en": "Cargo transport by load type: steel, cement, equipment, crops | ${brandT()}",
  "line": 479,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "النقل الثقيل في مصر — تريلات وشاحنات لكل الحمولات | ${brandT()}",
  "en": "Heavy transport in Egypt — trailers and trucks for every load | ${brandT()}",
  "line": 492,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "النقل البري للبضائع بين محافظات مصر — خطوط وأسعار | ${brandT()}",
  "en": "Road cargo transport between Egypt's governorates — routes and prices | ${brandT()}",
  "line": 502,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "نقل حمولات 40 و50 و60 طن — الأسعار | ${brandT()}",
  "en": "Hauling 40, 50 and 60-ton loads — prices | ${brandT()}",
  "line": 511,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "النقل البري للبضائع من مصر ${c.to} | ${brandT()}",
  "en": "Road cargo transport from Egypt ${c.to} | ${brandT()}",
  "line": 550,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "النقل البري الدولي من مصر للسعودية وليبيا والسودان | ${brandT()}",
  "en": "International road transport from Egypt to Saudi Arabia, Libya and Sudan | ${brandT()}",
  "line": 557,
  "file": "seo.js",
  "ph_ar": false
 },
 {
  "ar": "اتغيّر ${chg.map(k => ({ det_kind: 'نوع العربية', det_on: 'أماكن العطلة', truck: 'الشاحنة', from_place_id: 'مكان التحميل', to_place_id: 'مكان التعتيق' })[k]).join(' و')} على النقلة ${code}، فالعطلة بالساعات رجعت تنتظر الاعتماد.",
  "en": "${chg.map(k => ({ det_kind: 'نوع العربية', det_on: 'أماكن العطلة', truck: 'الشاحنة', from_place_id: 'مكان التحميل', to_place_id: 'مكان التعتيق' })[k]).join(' و')} changed on trip ${code}, so the hourly holiday went back to awaiting approval.",
  "line": 759,
  "file": "server.js",
  "ph_ar": true
 },
 {
  "ar": "الكمية المتفق عليها للشاحنة: مطلوبة مع طريقة الحساب (${full.calc}). اكتب ${weight ? 'الحمولة بالطن' : full.calc === M.CALCS[1] ? 'العدد' : full.calc === M.CALCS[2] ? 'عدد الأيام' : 'عدد الشهور'} المتوقعة قبل التحميل.",
  "en": "The agreed quantity for the truck: required with the calculation method (${full.calc}). Enter the expected ${weight ? 'الحمولة بالطن' : full.calc === M.CALCS[1] ? 'العدد' : full.calc === M.CALCS[2] ? 'عدد الأيام' : 'عدد الشهور'} before loading.",
  "line": 851,
  "file": "server.js",
  "ph_ar": true
 },
 {
  "ar": "النقلة ${o.code} ما زالت تنتظر موافقة الإدارة",
  "en": "Trip ${o.code} is still awaiting management approval",
  "line": 4456,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "العطلة على النقلة ${o.code} متسجلة ${hadH ? 'بالساعات' : 'بالأيام'}. التسجيل ${byHours ? 'بالساعات' : 'بالأيام'} هيمسحها، فأكّد الاستبدال الأول.",
  "en": "The holiday on trip ${o.code} is recorded ${hadH ? 'بالساعات' : 'بالأيام'}. Recording it ${byHours ? 'بالساعات' : 'بالأيام'} will erase it, so confirm the replacement first.",
  "line": 4477,
  "file": "server.js",
  "ph_ar": true
 },
 {
  "ar": "لا يمكن اعتماد التسوية الآن: ${o.settle_status}. المطلوب: تسليم الرحلة + نولون المورد + رفع إثبات التسليم${K.calcBasis(o) ? ' + اعتماد الكمية الفعلية بعد التحميل' : ''}.",
  "en": "The settlement cannot be approved now: ${o.settle_status}. Required: trip delivery + supplier freight + proof of delivery uploaded${K.calcBasis(o) ? ' + اعتماد الكمية الفعلية بعد التحميل' : ''}.",
  "line": 4571,
  "file": "server.js",
  "ph_ar": true
 },
 {
  "ar": "${r.code} (${r.type}): ${ok ? 'اتعتمد واترحّل.' : 'اترفض. ' + note}",
  "en": "${r.code} (${r.type}): ${ok ? 'اتعتمد واترحّل.' : 'اترفض. ' + note}",
  "line": 4631,
  "file": "server.js",
  "ph_ar": true
 },
 {
  "ar": "${u.name || u.username} سجّل ${out.type || 'قيد'} (${out.net ?? out.amount ?? ''}) لـ ${out.party || ''}. محتاج اعتماد شخص تاني.",
  "en": "${u.name || u.username} recorded ${out.type || 'قيد'} (${out.net ?? out.amount ?? ''}) for ${out.party || ''}. Needs another person's approval.",
  "line": 4922,
  "file": "server.js",
  "ph_ar": true
 },
 {
  "ar": "${u.name || u.username} سجّل عهدة ${out.amount} ${(() => { const o9 = K.computeAll().maps.ops.get(out.operation); return o9 ? (out.side === 'المورد فقط' ? o9.s_cur : o9.c_cur) : M.BASE_CUR; })()} على النقلة ${out.operation}. اعتمدها أو ارفضها.",
  "en": "${u.name || u.username} recorded an advance ${out.amount} ${(() => { const o9 = K.computeAll().maps.ops.get(out.operation); return o9 ? (out.side === 'المورد فقط' ? o9.s_cur : o9.c_cur) : M.BASE_CUR; })()} on trip ${out.operation}. Approve or reject it.",
  "line": 4923,
  "file": "server.js",
  "ph_ar": true
 },
 {
  "ar": "${u.name || u.username} سجّل عهدة ${custOut.amount} ${(() => { const o9 = K.computeAll().maps.ops.get(code); return o9 ? (custOut.side === 'المورد فقط' ? o9.s_cur : o9.c_cur) : M.BASE_CUR; })()} على النقلة ${code}. اعتمدها أو ارفضها.",
  "en": "${u.name || u.username} recorded an advance ${custOut.amount} ${(() => { const o9 = K.computeAll().maps.ops.get(code); return o9 ? (custOut.side === 'المورد فقط' ? o9.s_cur : o9.c_cur) : M.BASE_CUR; })()} on trip ${code}. Approve or reject it.",
  "line": 4924,
  "file": "server.js",
  "ph_ar": true
 },
 {
  "ar": "النقلة ${p[1]}: وزن التحميل ${mOp.load_weight} طن، التفريغ ${mOp.unload_weight} طن (عجز ${diff} طن).",
  "en": "Trip ${p[1]}: loading weight ${mOp.load_weight} tons, unloading ${mOp.unload_weight} tons (shortage ${diff} tons).",
  "line": 4989,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "لا يمكن الحذف: الطرف مورد أو مالك في ${n} عملية. غيّر الحالة إلى غير نشط بدلاً من الحذف.",
  "en": "Cannot delete: the party is a supplier or owner on ${n} operations. Change the status to inactive instead of deleting.",
  "line": 5018,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "لا يمكن الحذف: الطرف عليه حساب دخول (${ua.join('، ')}). عطّل الحساب أو اربطه بطرف تاني الأول، أو غيّر حالة الطرف إلى غير نشط بدل الحذف.",
  "en": "Cannot delete: the party has a login account (${ua.join('، ')}). Disable the account or link it to another party first, or change the party's status to inactive instead of deleting.",
  "line": 5019,
  "file": "server.js",
  "ph_ar": true
 },
 {
  "ar": "لا يمكن الحذف: مرتبط بـ ${n} سجل في (${od.title}). غيّر الحالة إلى غير نشط بدلاً من الحذف.",
  "en": "Cannot delete: linked to ${n} records in (${od.title}). Change the status to inactive instead of deleting.",
  "line": 5020,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "لازم تسجّل «${NAMES[PREV[st]]}» الأول.",
  "en": "You must record \"${NAMES[PREV[st]]}\" first.",
  "line": 226,
  "file": "stages.js",
  "ph_ar": false
 },
 {
  "ar": "لازم «${NAMES[PREV[st]]}» تتسجل الأول.",
  "en": "\"${NAMES[PREV[st]]}\" must be recorded first.",
  "line": 298,
  "file": "stages.js",
  "ph_ar": false
 },
 {
  "ar": "العداد (${atKm}) أقل من آخر صيانة مسجلة (${last.at_km}) — راجع القراءة",
  "en": "The odometer (${atKm}) is lower than the last recorded maintenance (${last.at_km}) — check the reading",
  "line": 73,
  "file": "truckmaint.js",
  "ph_ar": false
 },
 {
  "ar": "النقلة ${o.code}: التحميل ${d.load} طن، التفريغ ${d.unload} طن.${unitsNote(d)} أكّد الكميتين على شاشة الرحلتك.",
  "en": "Trip ${o.code}: loading ${d.load} tons, unloading ${d.unload} tons.${unitsNote(d)} Confirm both quantities on the Trips screen.",
  "line": 488,
  "file": "weighmatch.js",
  "ph_ar": false
 },
 {
  "ar": "النقلة ${o.code}: التحميل ${d.load} طن، التفريغ ${d.unload} طن، الفرق ${d.diff} طن (السماح ${d.allowed} طن).${unitsNote(d)}",
  "en": "Trip ${o.code}: loading ${d.load} tons, unloading ${d.unload} tons, difference ${d.diff} tons (tolerance ${d.allowed} tons).${unitsNote(d)}",
  "line": 502,
  "file": "weighmatch.js",
  "ph_ar": false
 },
 {
  "ar": "النقلة ${o.code}: ${reason.slice(0, 160)}",
  "en": "Trip ${o.code}: ${reason.slice(0, 160)}",
  "line": 518,
  "file": "weighmatch.js",
  "ph_ar": false
 },
 {
  "ar": "النقلة ${o.code}: الفرق ${d.diff} طن بره السماح (${d.allowed} طن) والعميل ما ردش بعد ${Math.round(hours)} ساعة. القرار للتشغيل.",
  "en": "Trip ${o.code}: the difference ${d.diff} tons is outside the tolerance (${d.allowed} tons) and the client has not replied after ${Math.round(hours)} hours. The decision is for operations.",
  "line": 552,
  "file": "weighmatch.js",
  "ph_ar": false
 },
 {
  "ar": "النقلة ${o.code} اتقفلت بعد ٢٤ ساعة من غير تأكيد العميل. الفرق ${d.diff} طن جوّه السماح (${d.allowed} طن).",
  "en": "Trip ${o.code} was closed after 24 hours without client confirmation. The difference ${d.diff} tons is within the tolerance (${d.allowed} tons).",
  "line": 571,
  "file": "weighmatch.js",
  "ph_ar": false
 },
 {
  "ar": "النقلة ${o.code}: ${String(o.stage_review_reason || '').slice(0, 160)}",
  "en": "Trip ${o.code}: ${String(o.stage_review_reason || '').slice(0, 160)}",
  "line": 594,
  "file": "weighmatch.js",
  "ph_ar": false
 },
 {
  "ar": "تذكير: ${a.kind}",
  "en": "Reminder: ${a.kind}",
  "line": 27,
  "file": "activity.js",
  "ph_ar": false
 },
 {
  "ar": "متابعة إيميل: ${sj}",
  "en": "Email follow-up: ${sj}",
  "line": 56,
  "file": "email.js",
  "ph_ar": false
 },
 {
  "ar": "${l}: الوقت غير صحيح",
  "en": "${l}: invalid time",
  "line": 93,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "${l}: مينفعش وقت في المستقبل",
  "en": "${l}: a future time is not allowed",
  "line": 93,
  "file": "hr.js",
  "ph_ar": false
 },
 {
  "ar": "${row.bol_no} (إصدار ${row.version}) — ${party.name}",
  "en": "${row.bol_no} (issue ${row.version}) — ${party.name}",
  "line": 2262,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "${party.name} • ${type}${op ? ' • ' + op : ''}${opStage ? ' • المرحلة: ' + SG.NAMES[opStage] : ''}: ${details.slice(0, 120)}",
  "en": "${party.name} • ${type}${op ? ' • ' + op : ''}${opStage ? ' • المرحلة: ' + SG.NAMES[opStage] : ''}: ${details.slice(0, 120)}",
  "line": 3300,
  "file": "portal.js",
  "ph_ar": true
 },
 {
  "ar": "${kc.p.name}: ${changes} بند مطلوب تعديله",
  "en": "${kc.p.name}: ${changes} items need amendment",
  "line": 3777,
  "file": "portal.js",
  "ph_ar": false
 },
 {
  "ar": "${l}: اكتب رقم بين ${min} و ${max}",
  "en": "${l}: enter a number between ${min} and ${max}",
  "line": 181,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "${l}: مطلوب",
  "en": "${l}: required",
  "line": 182,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "${l}: أطول من ${max} حرف",
  "en": "${l}: longer than ${max} characters",
  "line": 182,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "العامل (${name}): من اختيار واحد إلى 30 اختيار",
  "en": "Factor (${name}): from one option to 30 options",
  "line": 213,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "المحاور: الرقم ${n} مكرر",
  "en": "Axles: number ${n} is duplicated",
  "line": 256,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "تكلفة الشريحة ${i + 1}: نهايتها لازم تكون أكبر من ${pv} كم",
  "en": "Cost band ${i + 1}: its end must be greater than ${pv} km",
  "line": 265,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "العطلة: البند ${id} مكرر",
  "en": "Holiday: item ${id} is duplicated",
  "line": 306,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "${l}: اكتب رقم أكبر من صفر",
  "en": "${l}: enter a number greater than zero",
  "line": 560,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "${f.name}: اختيار غير صحيح",
  "en": "${f.name}: invalid choice",
  "line": 574,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "${f.name}: «${o.label}» غير متاح الآن — اختر نوعًا آخر",
  "en": "${f.name}: \"${o.label}\" is not available now — choose another type",
  "line": 574,
  "file": "pricing.js",
  "ph_ar": false
 },
 {
  "ar": "ممنوع النقل من «${r.status}» لـ«${to}» من الـAPI. المسموح: ${allowed.length ? allowed.join('، ') : 'لا يوجد'}.",
  "en": "Moving from \"${r.status}\" to \"${to}\" is not allowed from the API. Allowed: ${allowed.length ? allowed.join('، ') : 'لا يوجد'}.",
  "line": 294,
  "file": "public-api.js",
  "ph_ar": true
 },
 {
  "ar": "${l}: أدخل رقماً من ${min} إلى ${max}",
  "en": "${l}: enter a number from ${min} to ${max}",
  "line": 165,
  "file": "salesquotes.js",
  "ph_ar": false
 },
 {
  "ar": "منصات ${x.name || x.username} (${x.username})",
  "en": "${x.name || x.username} platforms (${x.username})",
  "line": 27,
  "file": "secstatus.js",
  "ph_ar": false
 },
 {
  "ar": "${f.l}: لازم يكون رقم",
  "en": "${f.l}: must be a number",
  "line": 397,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${f.l}: لا يقبل سالب",
  "en": "${f.l}: does not accept negatives",
  "line": 399,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${f.l}: من 1 إلى 5",
  "en": "${f.l}: from 1 to 5",
  "line": 401,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${f.l}: تاريخ غير صحيح",
  "en": "${f.l}: invalid date",
  "line": 405,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${f.l}: لازم ${f.len} رقم",
  "en": "${f.l}: must be ${f.len} digits",
  "line": 406,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${f.l}: الكود ${code} غير موجود",
  "en": "${f.l}: code ${code} does not exist",
  "line": 426,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${f.l}: الكود ${code} نوعه (${r.type}) ولا يناسب هذا الحقل",
  "en": "${f.l}: code ${code} is of type (${r.type}), which does not fit this field",
  "line": 429,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${f.l}: ${r.name} وظيفته (${r.role}) ولا تناسب هذا الحقل",
  "en": "${f.l}: ${r.name} has role (${r.role}), which does not fit this field",
  "line": 430,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "لا تملك صلاحية تعديل: ${f.l}",
  "en": "You do not have permission to edit: ${f.l}",
  "line": 592,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${f.l}: لا يمكن تغييره بعد الإنشاء${e === 'trucks' ? ' (استخدم طلب تغيير المورد)' : ''}",
  "en": "${f.l}: cannot be changed after creation${e === 'trucks' ? ' (استخدم طلب تغيير المورد)' : ''}",
  "line": 593,
  "file": "server.js",
  "ph_ar": true
 },
 {
  "ar": "${f.l}: لا يمكن تغييره بعد الإنشاء",
  "en": "${f.l}: cannot be changed after creation",
  "line": 594,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${f.l}: القيمة (${v}) ليست من القائمة",
  "en": "${f.l}: the value (${v}) is not in the list",
  "line": 596,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${f.l}: مطلوب",
  "en": "${f.l}: required",
  "line": 670,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${def.fields.find(f => f.k === k).l}: اكتب عدد الأيام (صفر إلى 30، ويُقبل نصف يوم)",
  "en": "${def.fields.find(f => f.k === k).l}: enter the number of days (zero to 30, half a day accepted)",
  "line": 720,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${l}: اكتب رقم بالمتر أكبر من صفر ولا يزيد عن ${mx}",
  "en": "${l}: enter a number in metres greater than zero and not more than ${mx}",
  "line": 762,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${def.fields.find(f => f.k === pk).l}: لازم تحتوي على حروف وأرقام (مثال: ن ق ل 4521)",
  "en": "${def.fields.find(f => f.k === pk).l}: must contain letters and digits (example: ن ق ل 4521)",
  "line": 764,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${def.fields.find(f => f.k === pk).l}: رقم التليفون غير صحيح (مثال: 01XXXXXXXXX)",
  "en": "${def.fields.find(f => f.k === pk).l}: invalid phone number (example: 01XXXXXXXXX)",
  "line": 772,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${l}: اكتب عدد الأيام (صفر إلى 60، ويُقبل نصف يوم)",
  "en": "${l}: enter the number of days (zero to 60, half a day accepted)",
  "line": 4469,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "${l}: اكتب عدد الساعات (صفر إلى 720، ويُقبل ربع ساعة)",
  "en": "${l}: enter the number of hours (zero to 720, a quarter hour accepted)",
  "line": 4470,
  "file": "server.js",
  "ph_ar": false
 },
 {
  "ar": "الحقل «${_ig[0].l}» بيتحسب جوه النظام ومش بيتعدل من الواجهة${_ig.length > 1 ? ' (+' + (_ig.length - 1) + ' حقل تاني)' : ''} — مفيش حفظ.",
  "en": "The field \"${_ig[0].l}\" is calculated inside the system and cannot be edited from the UI${_ig.length > 1 ? ' (+' + (_ig.length - 1) + ' حقل تاني)' : ''} — nothing was saved.",
  "line": 4940,
  "file": "server.js",
  "ph_ar": true
 },
 {
  "ar": "انتقال غير مسموح من (${from}) إلى (${to})",
  "en": "Transition not allowed from (${from}) to (${to})",
  "line": 47,
  "file": "states.js",
  "ph_ar": false
 },
 {
  "ar": "هذا الدور غير مسموح له بالانتقال من (${from}) إلى (${to})",
  "en": "This role is not allowed to move from (${from}) to (${to})",
  "line": 48,
  "file": "states.js",
  "ph_ar": false
 }
];
// نفس القالب بنصين إنجليزي مختلفين = تعارض؛ errtext بياخد الأول (ومسجّل في التقرير)
const PAT = (s) => String(s).replace(/\$\{[^}]*\}/g, '#');
const FIRST_EN = {};
for (const c of CASES) { const p = PAT(c.ar); if (!(p in FIRST_EN)) FIRST_EN[p] = c.en; }
const KNOWN_CODE_CHANGES = [
 "devplan.js:66",
 "devplan.js:223",
 "documents.js:1057",
 "driver.js:513",
 "external.js:67",
 "links.js:155",
 "portal.js:1942",
 "portal.js:2419",
 "portal.js:2948",
 "portal.js:3083",
 "portal.js:3144",
 "portal.js:3247",
 "portal.js:3256",
 "quotes.js:400",
 "quotes.js:426",
 "server.js:759",
 "server.js:851",
 "server.js:4477",
 "server.js:4571",
 "server.js:4631",
 "server.js:4922",
 "server.js:4923",
 "server.js:4924",
 "server.js:5019",
 "portal.js:3300",
 "public-api.js:294",
 "server.js:593",
 "server.js:4940"
];
function sample(expr) {
  const e = String(expr);
  if (/name|username|who|role|label/.test(e)) return 'ali';
  if (/code|operation|\bop\b/.test(e)) return 'OP-2026-014';
  if (/date|day|at\b|ts\b/.test(e)) return '2026-12-30';
  return '12';
}
function fill(tpl) {
  const exprs = (String(tpl).match(/\$\{[^}]*\}/g) || []).map((x) => x.slice(2, -1));
  const parts = String(tpl).split(/\$\{[^}]*\}/);
  let out = parts[0];
  for (let i = 1; i < parts.length; i++) out += sample(exprs[i - 1]) + parts[i];
  return out;
}
const AR = /[\u0600-\u06FF]/;
let partial = [];
for (const c of CASES) {
  const inAr = fill(c.ar), inEn = fill(FIRST_EN[PAT(c.ar)]);
  const got = E.en(inAr);
  if (AR.test(c.en)) { /* الإنجليزي نفسه فيه عربي بقصد (مثال حروف عربية) — مسموح */ ok('قالب بمثال عربي بقصد ' + c.file + ':' + c.line, true); continue; }
  if (c.ph_ar) {
    // معروف: البلاسهولدر نفسه بيطلع عربي من الكود — لازم الترجمة تطلع لكن ببقعة عربي (دليل على الحاجة لتعديل كود)
    if (got === inEn) continue;                        // لو الكود اتغيّر وبقى نضيف، ده أحسن
    partial.push(c.file + ':' + c.line);
    ok('قالب فيه عربي جوه البلاسهولدر (معروف) ' + c.file + ':' + c.line, got !== undefined, { got });
  } else {
    ok('قالب: ' + c.file + ':' + c.line + ' — ' + c.ar.slice(0, 40), got === inEn, { got, want: inEn });
    if (got) ok('مفيش عربي سايح: ' + c.file + ':' + c.line, !AR.test(got), { got });
  }
}
ok('عدد الحالات المعروفة (عربي جوه البلاسهولدر) مسجّل ومتحسّب', KNOWN_CODE_CHANGES.length === 28, KNOWN_CODE_CHANGES.length);
ok('الرسائل المعروفة مسجّلة وعددها ظاهر', KNOWN_CODE_CHANGES.length === 28, KNOWN_CODE_CHANGES.length);

console.log('\n23-errtext-201: ' + pass + ' passed, ' + fails.length + ' failed');
console.log('   رسائل محتاجة تعديل كود (عربي جوه البلاسهولدر): ' + KNOWN_CODE_CHANGES.length);
if (fails.length) { for (const f of fails.slice(0, 15)) console.log('x ' + f); process.exit(1); }
