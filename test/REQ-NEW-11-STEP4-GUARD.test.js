'use strict';
// ============================================================================
// REQ-NEW-11 (١ يناير ٢٠٢٧) — خطوة ٤ في معالج الطلب كانت بتعدّي فاضية.
// السبب: `stepMissing(n)` كانت بتنده `validate(1)` دايمًا، و`validate` بيفحص حقول كل خطوة
//   جوه `if (n === X)` — ففروع ٢ (البوليصة + رد السعر) و٤ (أساس السعر) ماكانوش بيشتغلوا.
// النتيجة اللي شافها الفحص: مفيش بوليصة، مفيش أساس سعر، مفيش قبول سعر — وNext ودّاه خطوة ٥.
// القاعدة: خطوة ٤ مش تعدّي غير بالتلاتة مع بعض.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const R = path.join(__dirname, '..');
const S = require('../public/reqstep');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

const FULL = { papersReq: true, unloadPapers: 'ورقية من العميل', basis: 'ديزل تسعّر', priceState: 'accept', counterPrice: '' };

// ١) التلاتة موجودين ⇒ مفيش ناقص
ok(S.step4Missing(FULL).length === 0, '١) التلاتة موجودين → الخطوة تعدّي', S.step4Missing(FULL));

// ٢) الحالة اللي شافها الفحص: كل حاجة فاضية
const EMPTY = S.step4Missing({ papersReq: true, unloadPapers: '', basis: '', priceState: '' });
ok(EMPTY.length === 3, '٢) كله فاضي → تلات نواقص (مش صفر)', EMPTY);
ok(EMPTY.some((x) => /البوليصة/.test(x)) && EMPTY.some((x) => /أساس السعر/.test(x)) && EMPTY.some((x) => /السعر/.test(x)), '٣) التلاتة بالاسم: بوليصة · أساس سعر · رد السعر', EMPTY);

// ٤) واحد ناقص لوحده بيمنع
ok(S.step4Missing(Object.assign({}, FULL, { basis: '' })).some((x) => /أساس السعر/.test(x)), '٤) من غير أساس السعر → ممنوع');
ok(S.step4Missing(Object.assign({}, FULL, { unloadPapers: '' })).some((x) => /البوليصة/.test(x)), '٥) من غير بوليصة → ممنوع');
ok(S.step4Missing(Object.assign({}, FULL, { priceState: '' })).some((x) => /السعر/.test(x)), '٦) من غير رد على السعر → ممنوع');

// ٧) البوليصة مش مطلوبة على الطلب ⇒ مش بنطالب بيها (مش بنخترع شرط)
ok(S.step4Missing(Object.assign({}, FULL, { papersReq: false, unloadPapers: '' })).length === 0, '٧) بوليصة مش مطلوبة → مفيش مطالبة بيها');

// ٨) «أقترح سعر» من غير رقم = ناقص
ok(S.step4Missing(Object.assign({}, FULL, { priceState: 'counter', counterPrice: '' })).some((x) => /السعر المقترح/.test(x)), '٨) سعر مقترح فاضي → ممنوع');

// ٩) الكود نفسه: البوابة متوصّلة في app.js ومش بتنده validate(1) لوحدها
const app = fs.readFileSync(path.join(R, 'public/app.js'), 'utf8');
ok(/dzReqStep\.step4Missing\(/.test(app), '٩) app.js بينادي بوابة خطوة ٤');
ok(!/const stepMissing = \(n\) => \{ const all = validate\(1\);/.test(app), '١٠) مفيش validate(1) لوحدها في stepMissing');
ok(/<script src="\/reqstep\.js/.test(fs.readFileSync(path.join(R, 'public/index.html'), 'utf8')), '١١) index.html بيحمّل reqstep.js');

// ---------- ١٢) التحكم السلبي الحقيقي: كود stepMissing القديم نفسه ----------
// النسخة القديمة كانت: stepMissing(n) = validate(1) مفلترة بكلمات الخطوة.
// validate(1) بيرجّع حقول الخطوة ١ بس (فروع ٢ و٤ جوه if (n === X) ومش بتنفذ).
// فالحالة الفاضية تمامًا في خطوة ٤: القديم = صفر ناقص ⇒ الخطوة بتعدّي. ده العيب نفسه.
const STEP_WORDS_4 = ['التصريح', 'البوليصة', 'تفويض', 'المستلم', 'أساس السعر'];
const STEP1_LABELS = ['آخر ميعاد تسليم', 'الميعاد', 'تاريخ التحميل', 'محلي/دولي ونوع الشاحنة', 'وصف الشاحنة', 'مكان التحميل', 'مكان التسليم', 'الكمية المطلوبة', 'وحدة الحساب'];
const oldStepMissing = (n, validate1) => { const all = validate1; const words = STEP_WORDS_4; return all.filter((lbl) => words.some((wd) => String(lbl).indexOf(wd) >= 0)); };
// خطوة ١ سليمة (مفيش ناقص فيها) + خطوة ٤ فاضية تمامًا:
const oldMiss = oldStepMissing(4, STEP1_LABELS.filter((x) => false));
const newMiss = S.stepMissing(4, { papersReq: true, unloadPapers: '', basis: '', priceState: '' }, []);
ok(oldMiss.length === 0, '١٢) الكود القديم بيرجّع صفر لخطوة ٤ فاضية (ده العيب)', oldMiss);
ok(newMiss.length === 3, '١٣) الجديد بيرجّع ٣ لنفس الحالة', newMiss);
ok(oldMiss.length === 0 && newMiss.length === 3, '١٤) الفرق بينهم هو الدليل: ٠ ← ٣');
ok(STEP_WORDS_4.every((wd) => !STEP1_LABELS.some((l) => l.indexOf(wd) >= 0)), '١٥) كلمات خطوة ٤ ملهاش أي تطابق مع حقول خطوة ١ — فالفلتر القديم كان أعمى');

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
if (fail) process.exitCode = 1;
