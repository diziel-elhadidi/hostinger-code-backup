'use strict';
// error_en (2026-12-15 — قرار محمد): كل رسالة خطأ بترجع للمستخدم لازم معاها نسخة إنجليزية.
// المفتاح = نص الخطأ العربي زي ما بيتولد بالحرف. القيمة = نفس المعنى بالإنجليزي.
// لو مفيش ترجمة، مفيش error_en — والعميل بيرجع للعربي (مفيش نص مكسور).
const fs = require('fs'); const path = require('path');
const MAP = require('./i18n/index.js').errorMap();   // القاموس المرجعي الواحد (i18n/catalog.json) — قسم رسائل الأخطاء
const IDX = {};
for (const k of Object.keys(MAP)) { const kt = k.trim(); let v = MAP[k]; if (/[\s:]$/.test(k) && !/\s$/.test(v)) v = v + ' '; IDX[kt] = v; }   // 2026-12-15: توحيد المسافات — الرسائل بتتبني بـtemplate literals فالمسافة الأخيرة بتضيع
// 2026-12-15: رسائل الحمولة مركّبة بأرقام — قوالب مش مفاتيح ثابتة
const TPL = [
  [/^الحمولة ([0-9.]+) طن للعربية، والمسموح لنوع «(.+?)» ([0-9.]+) طن \(وزن إجمالي على المحاور ([0-9.]+) − وزن فارغ ([0-9.]+)\) — أقصى تجاوز مدفوع ([0-9.]+)% = ([0-9.]+) طن، وفوق كده ممنوع من الكباري\. قلّل الحمولة أو زوّد عدد العربيات\.$/,
    (m) => 'The load is ' + m[1] + ' tons per truck, while the allowed for type «' + m[2] + '» is ' + m[3] + ' tons (gross on axles ' + m[4] + ' − empty weight ' + m[5] + ') — the maximum paid overage is ' + m[6] + '% = ' + m[7] + ' tons; above that bridges are prohibited. Reduce the load or add more trucks.'],
  [/^الحمولة أعلى من المسموح لنوع «(.+?)» بـ([0-9.]+)% \(([0-9.]+) من ([0-9.]+) طن\)(.*)$/,
    (m) => 'The load is above the allowed for type «' + m[1] + '» by ' + m[2] + '% (' + m[3] + ' of ' + m[4] + ' tons)' + String(m[5] || '').replace(/^\s*—\s*/, ' — ').replace('مسموح لحد', 'allowed up to').replace('بتأكيد صريح', 'with explicit confirmation').replace('وفوق', 'and above').replace('بيتحسب', 'is charged').replace('ج عن كل طن زايد', ' EGP per extra ton').replace('أكّد الزيادة (load_confirm=true) أو قلّل الحمولة', 'Confirm the increase (load_confirm=true) or reduce the load').replace(/\.\s*$/, '.')],
  [new RegExp("^لازم توافق على النصوص القانونية الأول \\((\\d+) نص\\) قبل الشغل\\.$"),
    (m) => "You must accept the legal texts first (" + m[1] + " text(s)) before you start."],
  [new RegExp("^بعتنا كود من 6 أرقام على إيميلك (.+)\\. الكود صالح لمدة 10 دقايق\\. لو الكود مش وصلك خلال دقيقتين، كلّم الشركة\\.$"),
    (m) => "We sent a 6-digit code to your email " + m[1] + ". The code is valid for 10 minutes. If it does not arrive within two minutes, contact the company."],
  [new RegExp("^حسابك مش مربوط بطرف في النظام \\(كود (.+)\\) — كلّم الدعم عشان يظبطوا الحساب\\.$"),
    (m) => "Your account is not linked to a party in the system (code " + m[1] + ") — contact support to fix the account."],
  [new RegExp("^وزن التحميل مسجّل قبل ما التحميل يخلص \\(خلاص التحميل (.+)، الوزن (.+)\\)\\. سجّل خلاص التحميل من شاشة العطلة، وبعدها سجّل الوزن\\.$"),
    (m) => "The loading weight was recorded before loading finished (load completed " + m[1] + ", weight " + m[2] + "). Record the load completion from the downtime screen, then record the weight."],
  [new RegExp("^حقول مش معروفة في الطلب: (.+)\\. الحقول المقبولة هي حقول الطلب المعروفة \\(منها calc, unit, unload_papers, need_waybill, ins_type, pay_terms\\) — شيل الحقل الغريب وابعت تاني\\.$"),
    (m) => "Unknown fields in the request: " + m[1] + ". Accepted fields are the known request fields (including calc, unit, unload_papers, need_waybill, ins_type, pay_terms) — remove the odd field and resend."],
  [new RegExp("^القسم ده \\(«(.+)»\\) مقفول: محتاج منحة من المالك \\(30 يوم\\) من شاشة صلاحيات IT$"),
    (m) => "This section is locked: it needs a 30-day grant from the owner on the IT permissions screen"],
  [new RegExp("^نوع النقطة رقم (\\d+) لازم يكون load \\(تحميل\\) أو unload \\(تسليم\\)\\."),
    (m) => "Stop " + m[1] + " type must be load or unload."],
  [new RegExp("^أقصى عدد نقاط في الرحلة (\\d+) \\(وصلت (\\d+)\\)\\.$"),
    (m) => "The maximum number of stops per trip is " + m[1] + " (you reached " + m[2] + ")."],
  [new RegExp("^المرحلة «(.+)» مسجّلة بالفعل في (.+)$"),
    (m) => "This stage is already recorded at " + m[2]],
  [new RegExp("^أبعاد الصورة (\\d+)×(\\d+) والحد (\\d+) بكسل\\. صغّرها من التطبيق وارفعها تاني\\.$"),
    (m) => "The image is " + m[1] + "x" + m[2] + " and the limit is " + m[3] + " pixels. Resize it in the app and upload it again."],
  [new RegExp("^حجم الصورة ([\\d.]+) ميجا والحد (\\d+) ميجا\\. صغّر الصورة من التطبيق \\(1600 بكسل، حوالي 300 كيلو\\) وارفعها تاني\\.$"),
    (m) => "The image is " + m[1] + " MB and the limit is " + m[2] + " MB. Resize it in the app (1600 px, about 300 KB) and upload it again."],
  [new RegExp("^الطلب ده خرج من مرحلة التعديل \\((.+)\\)\\. كلّم التشغيل لو محتاج تغيير\\.$"),
    (m) => "This request is past the editing stage. Contact operations if you need a change."],
  [new RegExp("^الشاحنة: الكود (.+) غير موجود$"),
    (m) => "Truck: code " + m[1] + " was not found"],
  [new RegExp("^كود العرض: الكود (.+) غير موجود$"),
    (m) => "Offer code: " + m[1] + " was not found"],
  [new RegExp("^الحد الائتماني: حد ائتمان العميل (.+) صفر — البيع بالأجل ممنوع\\. وثّق بياناته وقيّمه وارفع حده الأول، أو خلّي الدفع كاش/عند التسليم\\.$"),
    (m) => "Credit limit: this client has a zero credit limit — credit sales are not allowed. Document and rate them and raise their limit first, or make the payment cash/on delivery."],
  [new RegExp("^الدفعة ([\\d,.]+) EGP أكبر من المتبقي ([\\d,.]+) EGP\\. سجّل الزيادة كرصيد دائن\\.$"),
    (m) => "The payment of " + m[1] + " EGP is more than the remaining " + m[2] + " EGP. Record the excess as a credit balance."],
  [new RegExp("^نوع الشاحنة: القيمة \\((.+)\\) ليست من القائمة$"),
    (m) => "Truck type: this value is not in the allowed list"],
  [new RegExp("^الماركة: القيمة \\((.+)\\) ليست من القائمة$"),
    (m) => "Brand: this value is not in the allowed list"],
  [new RegExp("^مواصفات الشاحنة \\(قياسي\\): القيمة \\((.+)\\) ليست من القائمة$"),
    (m) => "Truck specification (standard): this value is not in the allowed list"],
];
// 2026-12-15: رسائل العطلة (dwell) ونقاط الرحلة والحاويات — إنجليزي توجيهي (الخطوة الجاية، مش ترجمة حرفية)
const DWELL_LABEL_EN = { 'وصلت للتحميل': 'Arrived for loading', 'بدأت التحميل': 'Started loading', 'خلصت التحميل': 'Finished loading', 'وصلت للتفريغ': 'Arrived for unloading', 'بدأت التفريغ': 'Started unloading', 'خلصت التفريغ': 'Finished unloading' };
Object.assign(IDX, {
  'الوقت غير مقروء — أرسله بصيغة ISO 8601 مثل 2026-12-15T09:30:00Z.': 'The time could not be read — send it as ISO 8601, e.g. 2026-12-15T09:30:00Z.',
  'الوقت في المستقبل. سجّل الوقت الحالي، ولو الحدث حصل بدري ابعته بوقته الفعلي.': 'That time is in the future. Record the current time; if the event happened earlier, send its actual time.',
  'هذه النقلة ليست على حسابك. افتح «رحلاتي» واختر نقلة من القائمة.': 'This trip is not on your account. Open "My trips" and pick a trip from the list.',
  'النقلة خلصت، فمفيش علامات عطلة جديدة. لو محتاج تسجّل وقت فات، كلّم التشغيل يفتح النقلة.': 'The trip is closed, so no new detention marks can be added. If you need to record a past time, ask operations to reopen the trip.',
  'النقلة غير موجودة. راجع كود النقلة من «رحلاتي» وأعد الإرسال.': 'Trip not found. Check the trip code in "My trips" and send it again.',
  'stops لازم تكون مصفوفة نقاط. ابعتها كـJSON array زي [{"type":"load","place":"المخزن"}].': 'stops must be an array of stops. Send it as a JSON array, e.g. [{"type":"load","place":"warehouse"}].',
  'stops لازم تكون مصفوفة نقاط مرتّبة. ابعتها كـJSON array من الأوبجكتس.': 'stops must be an ordered array of stops. Send it as a JSON array of objects.',
  'رقم الحاوية (container_no) يجب أن يكون من ٤ إلى ٢٠ حرفًا أو رقمًا إنجليزيًا مثل MSKU1234567. اكتبه وأرسل مرة أخرى.': 'container_no must be 4 to 20 English letters/digits, e.g. MSKU1234567. Correct it and resend.',
  'وزن الحاوية (container_weight) بالكيلوجرام يجب أن يكون بين ١ و٤٥٠٠٠ — اكتب الوزن بالكيلو مثل 28000.': 'container_weight is in kilograms and must be between 1 and 45000 — enter the weight in kg, e.g. 28000.',
  'نوع النقل «حاويات» ويحتاج رقم الحاوية. اكتب container_no، أو غيّر نوع النقل إن لم يكن حاويات.': 'Trip type is "containers" and a container number is required. Send container_no, or change the trip type if it is not containers.'
});
TPL.push(
  [/^اختار مرحلة من الستة: (.+?) — وابعت الحقل stage بالقيمة الإنجليزية\.$/,
    (m) => 'Pick one of the six stages: ' + m[1] + ' — send the stage field with the English value.'],
  [/^المرحلة «(.+?)» مسجّلة بالفعل في (.+?) — سجّل المرحلة اللي بعدها، ولو الوقت غلط كلّم التشغيل يعدّله\.$/,
    (m) => 'Stage «' + (DWELL_LABEL_EN[m[1]] || m[1]) + '» is already recorded at ' + m[2] + ' — record the next stage; if the time is wrong, ask operations to correct it.'],
  [/^مفيش علامة سواق على «(.+?)» لسه\. استنى السواق يسجّلها من تطبيقه، أو سجّلها من شاشة النقلة، وبعدها أكّد\.$/,
    (m) => 'No driver mark on «' + (DWELL_LABEL_EN[m[1]] || m[1]) + '» yet. Wait for the driver to record it in the app, or record it from the trip screen, then confirm.'],
  [/^تأكيدك على «(.+?)» مسجّل بالفعل في (.+?) — أكّد مرحلة تانية، ولو الوقت غلط كلّم التشغيل\.$/,
    (m) => 'Your confirmation of «' + (DWELL_LABEL_EN[m[1]] || m[1]) + '» is already recorded at ' + m[2] + ' — confirm another stage; if the time is wrong, ask operations.'],
  [/^أقصى عدد نقاط في الرحلة 12 وانت بعت ([0-9]+)\. قلّل النقاط لـ12، أو قسّم الرحلة على أكتر من طلب\.$/,
    (m) => 'The maximum is 12 stops per trip and you sent ' + m[1] + '. Reduce to 12, or split the trip across more than one request.'],
  [/^النقطة رقم ([0-9]+) غير صالحة\. كل نقطة لازم تكون أوبجكت فيه type و place\.$/,
    (m) => 'Stop ' + m[1] + ' is invalid. Every stop must be an object with type and place.'],
  [/^نوع النقطة رقم ([0-9]+) لازم يكون load \(تحميل\) أو unload \(تسليم\)\. عدّلها وابعت الطلب تاني\.$/,
    (m) => 'Stop ' + m[1] + ' must have type load or unload. Correct it and resend the request.'],
  [/^نقطة رقم ([0-9]+): اكتب المكان في الحقل place، وبعدها ابعت تاني\.$/,
    (m) => 'Stop ' + m[1] + ': enter the place in the place field, then resend.'],
  [/^نقطة رقم ([0-9]+): التاريخ لازم YYYY-MM-DD زي 2026-12-16 — عدّله وابعت تاني\.$/,
    (m) => 'Stop ' + m[1] + ': the date must be YYYY-MM-DD, e.g. 2026-12-16 — correct it and resend.']
);
// 2026-12-18: قوالب الرسائل المتغيّرة (أرقام/أكواد) في i18n/templates.js — نفس القاموس، بس بالبناء.
for (const _t of require('./i18n/templates.js')) TPL.push([_t.re, _t.fn, _t.data]);
const KEYS = Object.keys(IDX).sort((a, b) => b.length - a.length);
let _miss = 0;
function missLog(msg) {
  _miss++; if (_miss > 500) return;
  try { fs.appendFileSync(path.join(process.env.DATA_DIR || '.', 'error-en-misses.log'), JSON.stringify({ at: new Date().toISOString(), msg: String(msg).slice(0, 300) }) + '\n', { mode: 0o600 }); } catch (e) { }
}
function en(msg) {
  const s = String(msg == null ? '' : msg).trim();
  if (!s) return null;
  if (IDX[s]) return IDX[s];
  for (const k of KEYS) { if (s.length > k.length && s.startsWith(k)) { const v = IDX[k], rest = s.slice(k.length); const out = /\s$/.test(v) ? v + rest.replace(/^\s+/, '') : v + rest; if (!/[\u0600-\u06FF]/.test(out)) return out; } }   // 2026-12-15: لو الباقي عربي، دي مش ترجمة
  for (const [re, fn, data] of TPL) { const m = re.exec(s); if (m) { const v = fn(m); if (data || !/[\u0600-\u06FF]/.test(String(v || ''))) return v; } }   // 2026-12-15: ترجمة فيها عربي = مش ترجمة
  missLog(s);
  return null;
}
module.exports = { en, MAP, count: KEYS.length };
