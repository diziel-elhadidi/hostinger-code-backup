'use strict';
// ============================================================================
// BOL-BLOCKED-AUDIT-DEDUP — بند «حلقة الـaudit» (١ يناير ٢٠٢٧، أمر main)
//
// العيب: كل تِك بيحاول يصدر بوليصة لكل نقلة مسلَّمة، البوابة بترفض، بيتكتب صف
// `bol_issue_blocked`، والمحاولة بتتكرر في التِك اللي بعده — ٢٢٨٠ مسحة على ٢٣٧ نقلة
// = ٥٤٠٥٣٤ صف (٩٥٪ من جدول audit)، ~١٦ صف في الثانية، وكل صف commit بيسقّط كاش compute.
//
// الإصلاح: بصمة (النقلة + أسباب الرفض مرتبة) — نفس البصمة ⇒ مفيش صف جديد.
//   أسباب مختلفة ⇒ صف جديد. وسقف ٥ دقايق لنفس البصمة.
//
// الدليل هنا **سلوك** مش شكل كود: بنعدّ صفوف audit الحقيقية بعد محاولات حقيقية.
// ============================================================================
const H = require('./_evharness').boot('boldedup');
const BOL = require('../bol');
const D = H.D;
const OP = 'T-BOLDEDUP-1';
const rows = () => D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='bol_issue_blocked' AND code=?").get(OP).c;
const lastDetail = () => { const r = D.db.prepare("SELECT detail FROM audit WHERE action='bol_issue_blocked' AND code=? ORDER BY id DESC LIMIT 1").get(OP); try { return JSON.parse(r.detail); } catch (e) { return null; } };

// نقلة مسلَّمة ناقصة البيانات (زي الـ٢٣٧ على برود): مفيش سعر عميل ولا شاحن ولا مشغّل ولا مكان تنزيل
H.ins('operations', { code: OP, status: 'تم التسليم' });
try { D.bump(); } catch (e) { }

// ---------- ١) ٥ محاولات بنفس الأسباب = صف واحد ----------
BOL._resetBlockedSeen();
const r1 = BOL.autoIssue(OP);
const after1 = rows();
for (let i = 0; i < 4; i++) BOL.autoIssue(OP);
const after5 = rows();

H.ok('الرفض رجع GATE (البوابة مقفولة على نقلة ناقصة)', r1 && r1.issued === false && r1.why === 'GATE', JSON.stringify(r1 && { issued: r1.issued, why: r1.why, reasons: (r1.reasons || []).slice(0, 4) }));
H.ok('المحاولة الأولى كتبت صف audit واحد', after1 === 1, 'صفوف=' + after1);
H.ok('BOL-BLOCKED-AUDIT-DEDUP: ٥ محاولات بنفس الأسباب ⇒ صف واحد (مش ٥)', after5 === 1, 'صفوف=' + after5);

// ---------- ٢) الضابط السالب: بدون البصمة (تصفير الذاكرة = سلوك ما قبل الإصلاح) ----------
BOL._resetBlockedSeen();
BOL.autoIssue(OP);
const afterReset = rows();
H.ok('الضابط السالب: تصفير البصمة ⇒ صف جديد (يعني اللي منع الصفوف التانية هي البصمة)', afterReset === 2, 'صفوف=' + afterReset);

// ---------- ٣) البصمة: حساسة لتغيّر الأسباب، ومش حساسة لترتيبها ----------
// (بنختبر الدالة اللي بتاخد القرار مباشرة — سلوك، مش شكل كود. تغيير أسباب حقيقية على النقلة
//  بيتطلب عرض سعر مربوط، واللي بيتغطى في تيست البوابة؛ هنا العقد نفسه.)
BOL._resetBlockedSeen();
H.ok('نفس الأسباب بترتيب مختلف ⇒ مفيش صف جديد', BOL._blockedShouldLog('T-FP-1', ['b', 'a']) === true && BOL._blockedShouldLog('T-FP-1', ['a', 'b']) === false);
H.ok('الأسباب اتغيّرت ⇒ صف جديد', BOL._blockedShouldLog('T-FP-1', ['a', 'c']) === true);
H.ok('نقلة تانية بنفس الأسباب ⇒ صف مستقل', BOL._blockedShouldLog('T-FP-2', ['a', 'c']) === true);
BOL._resetBlockedSeen();

// ---------- ٤) بعد دورة كاملة: محاولة واحدة بتسجّل، واللي بعدها لأ ----------
const n1 = rows();
BOL.autoIssue(OP);
const n2 = rows();
BOL.autoIssue(OP);
const n3 = rows();
H.ok('بعد تصفير البصمة: محاولة واحدة بتسجّل صف واحد', n2 === n1 + 1, 'قبل=' + n1 + ' بعد=' + n2);
H.ok('والمحاولة اللي بعدها مابتكتبش', n3 === n2, 'صفوف=' + n3);

// ---------- ٥) عدّاد /api/health ----------
const st = BOL.blockedStats();
H.ok('٥) عدّاد الصفوف موجود وبيزيد مع الكتابة', st && typeof st.rows_total === 'number' && st.rows_total >= 1, st);
H.done(null, { pass: H.T.pass, fail: H.T.fail.length });
