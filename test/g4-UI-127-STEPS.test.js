'use strict';
// test/g4-UI-127-STEPS.test.js — UI-127-STEPS: تقسيم فورم طلب العميل لمراحل.
// قرار محمد (282219607، ٢٨ ديسمبر ٢٠٢٦): «اقسم الطلب لمراحل أو أقسام أفضل».
// القواعد المقيسة هنا: ٦ خطوات بالترتيب · مفيش حقل ضاع ومفيش حقل اتكرر · نفس الباكدج بيتبعت بالحرف ·
// «التالي» بيتقفل على حقول الخطوة · الرجوع مفتوح · المراجعة قراءة بس · المسودة بتفضل بعد القفل.
const { src, fnBody, ok, done } = require('./_g4');
const A = src('public/app.js');

// المفاتيح الـ٣٦ اللي كانت في الفورم قبل التقسيم (مقيسة على 66ef03d) — أي نقص هنا = حقل ضاع.
// ٣١ ديسمبر ٢٠٢٦: permit_no وpermit_exp اتضافوا بقصد (حقول التصريح في خطوة التشغيل، والتحقق
//   بيطلبهم لما permit_req = نعم — app.js:13500). ضفناهم لخط الأساس بدل ما الفحص يعدّهم «تسرّب».
const BASELINE = ['permit_no', 'permit_exp', 'advance_pct', 'cargo_overhang', 'cargo_safety', 'cargo_value', 'client_ref', 'country', 'credit_days', 'credit_kind', 'customs_bearer', 'customs_port', 'deliver_by', 'det_load_yn', 'det_unload_yn', 'ins_type', 'notes', 'pay_due_date', 'pay_method', 'pay_notes', 'pay_terms', 'permit_cargo_auth', 'permit_req', 'permit_type', 'pickup_date', 'pickup_time', 'project', 'receiver_name', 'receiver_note', 'receiver_phone', 'tf_', 'tons', 'truck_desc2', 'truck_desc_ui', 'truck_type', 'unit', 'unit_price', 'unload_papers'];

// ١) ست خطوات بالترتيب اللي محمد طلبه
const steps = (A.match(/const REQ_STEPS = \[([^\]]*)\];/) || [])[1] || '';
const labels = (steps.match(/'[^']+'/g) || []).map((x) => x.slice(1, -1));
ok(labels.length === 6, 'UI-127-STEPS · الفورم ٦ خطوات', labels);
ok(labels[0] === 'نوع الطلب وتاريخه' && labels[1] === 'من / إلى' && labels[2] === 'الحمولة والبضاعة' && labels[3] === 'التحميل والتفريغ' && labels[4] === 'السداد' && labels[5] === 'مراجعة وإرسال', 'UI-127-STEPS · ترتيب الخطوات زي ما طلب', labels);
ok(/const panes = \[stepType, stepPlace, stepGoods, stepOps, stepPay, stepReview\];/.test(A), 'UI-127-STEPS · ٦ حاويات خطوات مربوطة بالـpanes');

// ٢) مفيش حقل ضاع ومفيش حقل اتكرر
const form = fnBody(A, 'const requestForm = async (startStep) => {') || '';
const keys = (form.match(/fld\('([a-z0-9_]+)'/g) || []).map((x) => x.replace(/fld\('/, '').replace(/'/, ''));
const uniq = [...new Set(keys)];
const lost = BASELINE.filter((k) => uniq.indexOf(k) < 0);
const added = uniq.filter((k) => BASELINE.indexOf(k) < 0);
ok(lost.length === 0, 'UI-127-STEPS · مفيش مفتاح ضاع من الفورم', lost);
ok(added.length === 0, 'UI-127-STEPS · مفيش مفتاح جديد اتضاف', added);
const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
ok(dup.length === 0, 'UI-127-STEPS · مفيش مفتاح متكرر في أكتر من مكان', [...new Set(dup)]);
ok(keys.length === 38, 'UI-127-STEPS · عدد الحقول ٣٨ (٣٦ الأساس + حقلي التصريح)', keys.length);

// ٣) التوزيع: كل مجموعة في خطوتها
ok(/stepType\.append\(secAppt, intlBox, typeWrap\)/.test(A), 'UI-127-STEPS · خطوة ١ = نوع الطلب + الميعاد');
ok(/stepPlace\.append\(secPlace\)/.test(A) && /\[\.\.\.secTruck\.children\]\.forEach\(\(n\) => stepPlace\.append\(n\)\)/.test(A), 'UI-127-STEPS · خطوة ٢ = من/إلى + العربية');
ok(/stepGoods\.append\(secGoods, insWrap\)/.test(A), 'UI-127-STEPS · خطوة ٣ = البضاعة والوزن + التأمين وقيمة الشحنة');
ok(/kids\.slice\(2\)\.forEach\(\(n\) => stepOps\.append\(n\)\)/.test(A), 'UI-127-STEPS · خطوة ٤ = التصاريح والبوليصة والملاحظات والمستلم');
ok(/kids\.slice\(0, 2\)\.forEach\(\(n\) => stepPay\.append\(n\)\)/.test(A), 'UI-127-STEPS · خطوة ٥ = السداد');

// ٤) السداد من غير أرقام محسوبة
ok(!/h\('label', \{\}, 'إجمالي عند التحميل'\)/.test(form) && !/h\('label', \{\}, 'الباقي عند التفريغ'\)/.test(form), 'UI-127-STEPS · خطوة السداد من غير الأرقام المحسوبة');
ok(/const payBlock = h\('div', \{\},/.test(A), 'UI-127-STEPS · عنصر الدفع لسه موجود (الحساب ما اتلمسش)');

// ٥) نفس الباكدج بيتبعت بالحرف
ok(/for \(const k of \['cargo', 'cargo_safety', 'notes', 'project', 'country', 'customs_port', 'customs_bearer', 'truck_desc', 'permit_req', 'permit_type', 'permit_no', 'permit_exp', 'permit_cargo_auth', 'safety_tools', 'unload_papers'\]\)/.test(form), 'UI-127-STEPS · قايمة الإرسال زي ما هي');
ok(/reqOpsPayload\(b, w, expRows\)/.test(form), 'UI-127-STEPS · حقول التشغيل بتتبعت زي ما هي');
ok(/await api\('portal\/requests', \{ method: 'POST', body: b \}\)/.test(form), 'UI-127-STEPS · نفس نداء الإرسال بنفس الباكدج b');

// ٥-ب) المستمعين (حساب الأبعاد/التأمين/تفويض الحمولة) اتنقلوا مع الحقول — مش سايبين على paneA/paneB
ok(/\[stepType, stepPlace, stepGoods, stepOps, stepPay\]\.forEach\(\(host\) => \{/.test(A), 'UI-127-STEPS · مستمعين الأبعاد/التأمين على حاويات الخطوات');
ok(/host\.addEventListener\('change', syncDims\); host\.addEventListener\('input', syncDims\);/.test(A), 'UI-127-STEPS · syncDims لسه متوصل');
ok(/host\.addEventListener\('change', syncIns\); host\.addEventListener\('input', syncIns\);/.test(A), 'UI-127-STEPS · syncIns لسه متوصل');
ok(/stepOps\.addEventListener\('change', \(e\) => \{ const needAuth/.test(A), 'UI-127-STEPS · إظهار تفويض الحمولة لسه شغال على خطوة التحميل');

// ٦) «التالي» بيتقفل على حقول الخطوة، والرجوع مفتوح
ok(/const stepMissing = \(n\) => \{ const all = validate\(1\);/.test(A), 'UI-127-STEPS · stepMissing بتفحص حقول الخطوة');
ok(/const next = async \(\) => \{[\s\S]{0,160}?const miss = stepMissing\(step\);/.test(A), 'UI-127-STEPS · «التالي» بيستخدم فحص الخطوة');
ok(/const back = \(\) => \{ step--; snapshot\(\); render\(\);/.test(A), 'UI-127-STEPS · الرجوع مفتوح ومش بيتفحص');
// ٣١ ديسمبر ٢٠٢٦: الإرسال النهائي بقى بيفحص [1, 2, 4] — خطوة التشغيل (٤) فيها حقول التصريح
//   اللي بقت إجبارية لما permit_req. الفحص بيتطلب إنه يفحص ١ و٢ و٤ مع بعض.
ok(/for \(const n of \[[^\]]*\]\) \{ const m2 = validate\(n\);/.test(A) && /for \(const n of \[1, 2, 4\]\)/.test(A), 'UI-127-STEPS · الإرسال النهائي بيفحص خطوات ١ و٢ و٤');
const words = (A.match(/const STEP_WORDS = \{[\s\S]*?\n  \};/) || [''])[0];
ok(!!words && [1, 2, 3, 4, 5, 6].every((n) => new RegExp('\\n    ' + n + ': \\[').test(words)), 'UI-127-STEPS · لكل خطوة كلمات فحص');

// ٧) المراجعة قراءة بس
// نافذة reviewNodes: من تعريفها لحد أول ‎  };‎ بعدها (مش fnBody — الدالة جوه requestForm فالنافذة بتتمدد)
const _ri = A.indexOf('const reviewNodes = () => {');
const _re = _ri < 0 ? -1 : A.indexOf('\n  };\n', _ri);
const rev = _ri < 0 ? '' : A.slice(_ri, _re < 0 ? _ri + 2500 : _re);
ok(!!rev && /add\('من'/.test(rev) && /add\('السداد'|add\('ميعاد الدفع'/.test(rev), 'UI-127-STEPS · خطوة المراجعة بتعرض القيم', rev.slice(0, 60));
ok(!/\.value\s*=(?!=)/.test(rev), 'UI-127-STEPS · المراجعة مش بتكتب في أي حقل');   // (?!=) عشان «===» مش كتابة
ok(/if \(step === 6\) stepReview\.replaceChildren\(\.\.\.reviewNodes\(\)\);/.test(A), 'UI-127-STEPS · المراجعة بتترسم في خطوتها');

// ٨) المسودة بتفضل بعد القفل والرجوع
ok(/const snapshot = \(\) => \{ PORTAL\.reqDraft = \{ code: draftCode,[\s\S]*?step,/.test(A), 'UI-127-STEPS · المسودة بتحفظ الخطوة الحالية');
ok(/if \(d0\.step\) step = \+d0\.step;/.test(A), 'UI-127-STEPS · الفتح تاني بيرجع لنفس الخطوة');

done('UI-127-STEPS');
