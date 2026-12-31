'use strict';
// test/ui-242-receipt-decision-guard.test.js — UI-242
// العيب: قرار اعتماد/رفض الإيصال كان بضغطة واحدة من غير تأكيد، والرفض كان بياخد سبب فاضي،
// وأي خطأ كان بيطلع توست عادي (من غير true) يعني بلون النجاح.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf("const act = async (r, what, body, ask) => {");
const j = SRC.indexOf('const cols = [', i);
const fn = i > 0 && j > i ? SRC.slice(i, j) : '';
ok(fn.length > 200, 'دالة القرار موجودة', fn.length);

// ١) الاعتماد بقى بتأكيد بيوري التفاصيل
ok(/if \(what === 'approve'\) \{/.test(fn), 'الاعتماد ليه مسار تأكيد لوحده');
// ٣١ ديسمبر ٢٠٢٦: الفحص كان بيدوّر على نص حرفي بين علامة تنصيص واحدة، والكود بينادي
//   askConfirm بـtrf('اعتماد الإيصال {no} — {who} — {amt}؟', …) — نفس السلوك بصياغة تانية.
//   الفحص بقى يتطلب إن النداء نفسه جوه فرع الاعتماد وبياخد الرقم والعميل والمبلغ.
ok(/if \(what === 'approve'\) \{[\s\S]*?askConfirm\([\s\S]*?receipt_no[\s\S]*?client_name[\s\S]*?M\(r\.amount\)/.test(fn), 'بيتأكد قبل ما يعتمد (برقم الإيصال والعميل والمبلغ)');
ok(/r\.receipt_no/.test(fn) && /r\.client_name/.test(fn) && /M\(r\.amount\)/.test(fn), 'التأكيد بيوري رقم الإيصال والعميل والمبلغ');
ok(/if \(!okA\) return;/.test(fn), 'لو المستخدم قال لأ — مفيش اعتماد');

// ٢) الرفض بيسأل السبب كإجباري
ok(/required: true/.test(fn), 'سبب الرفض إجباري');
ok(/if \(why === null\) return;/.test(fn), 'إلغاء نافذة السبب بيلغي القرار');
ok(/payload = \{ reason: why \}/.test(fn), 'السبب بيتبعت للسيرفر');

// ٣) الخطأ بقى توست أحمر
ok(/toast\(tr\(\(e && e\.data && e\.data\.error\) \|\| e\.message\), true\);/.test(fn), 'الخطأ بيطلع أحمر (toast مع true)');
ok(!/toast\(tr\(\(e && e\.data && e\.data\.error\) \|\| e\.message\)\);/.test(fn), 'مفيش توست خطأ عادي فاضل');

// مفيش حاجة اتشالت: الزراير والنداءات زي ما هي
ok(/act\(r, 'approve'\)/.test(SRC), 'زرار الاعتماد لسه بينده نفس المسار');
ok(/act\(r, 'reject', null, 'سبب رفض الإيصال '/.test(SRC), 'زرار الرفض لسه بيسأل سبب');
ok(/payment-receipts\/' \+ encodeURIComponent\(r\.receipt_no\)/.test(fn), 'نفس نداء السيرفر زي ما هو');

console.log('\nui-242: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
