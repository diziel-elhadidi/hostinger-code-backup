'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-SUSPENDED-MSG-WRONG-AUDIENCE:
// نص «الحساب موقوف» كان موجّه لصاحب حساب قديم، ومش بيقول للعميل الجديد يعمل إيه.
// الصواب: نفس الرسالة تفرّق بين «لسه مسجّل جديد» و«حساب قديم محتاج تفعيل»، وتقول طريق تواصل.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('CLIENT-SUSPENDED-MSG-WRONG-AUDIENCE');
const files = ['guards.js', 'emailauth.js', 'onboard.js', 'portal.js'].map((f) => ({ f, s: fs.readFileSync(path.join(ROOT, f), 'utf8') }));
const hits = [];
for (const { f, s } of files) for (const m of s.matchAll(/الحساب موقوف حالياً[^'"]{0,400}/g)) hits.push({ f, t: m[0] });
N.ok(hits.length >= 1, '١) رسالة «الحساب موقوف» موجودة في مسار الدخول', hits.length + ' موضع');
N.ok(hits.every((h) => /لو لسه مسجّل جديد/.test(h.t)), '٢) كل نسخة بتخاطب المسجّل الجديد صراحةً («لو لسه مسجّل جديد…»)', JSON.stringify(hits.map((h) => h.f)));
N.ok(hits.every((h) => /استنى رسالة التفعيل/.test(h.t)), '٣) بتقول له يعمل إيه: يستنى رسالة التفعيل');
N.ok(hits.every((h) => /كلّم الشركة على واتساب|info@diziel\.com/.test(h.t)), '٤) وبتدي طريق تواصل (واتساب/إيميل)');
N.ok(hits.every((h) => !/^الحساب موقوف\. كلّم الإدارة\.$/.test(h.t)), '٥) مفيش الرسالة القديمة المبهمة «كلّم الإدارة» بس');
const err = fs.readFileSync(path.join(ROOT, 'errtext.js'), 'utf8');
N.ok(/Your account is suspended, so you cannot sign in right now\. If you just registered/.test(err), '٦) [بنيوي] فيه مقابل إنجليزي بيقول نفس التفرقة');
N.done();
