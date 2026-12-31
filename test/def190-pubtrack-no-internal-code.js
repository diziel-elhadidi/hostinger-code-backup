'use strict';
// DEF-190 — التتبع العام ما يقبلش كود النقلة الداخلي المتسلسل، والرد العام ما يرجّعش الكود الداخلي.
// نص البند: «التتبع العام شغال بكود النقلة الداخلي المتسلسل OP-سنة-رقم … أي حد يقدر يجرّب أرقام متتالية».
// الحالة على الأساس: اللينك بقى برقم عشوائي DZ+١٠ والـAPI بيرفض أي حاجة تانية — لكن الرد كان لسه
// بيرجّع الكود الداخلي في الحقل code، والصفحة كانت بتعرضه. التيست ده بيقفل الاتنين.
const fs = require('fs'); const path = require('path'); const os = require('os');
process.env.DATA_DIR = path.join(os.tmpdir(), 'dz-test-def190-' + process.pid);
const SRC = fs.readFileSync(path.join(__dirname, '..', 'pubtrack.js'), 'utf8');
const PT = require('../pubtrack');

let pass = 0, fail = 0;
const ok = (n, c, got) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (got === undefined ? '' : ' — got ' + JSON.stringify(got))); } };

console.log('DEF-190 — التتبع العام والكود الداخلي');

// 1) الكود الداخلي المتسلسل مش رقم تتبع عام
ok('«OP-2026-0007» مش رقم عام', PT.isPublicNo('OP-2026-0007') === false, PT.isPublicNo('OP-2026-0007'));
ok('«OP-26-1» مش رقم عام', PT.isPublicNo('OP-26-1') === false);
ok('رقم DZ+١٠ عشوائي هو الرقم العام', PT.isPublicNo(PT.newTrackNo()) === true, PT.newTrackNo());
ok('أرقام DZ عشوائية مختلفة كل مرة', PT.newTrackNo() !== PT.newTrackNo());

// 2) البحث بالكود الداخلي بيرجع ٤٠٤ (null) — يعني الـAPI بيرفض النداء أصلًا
ok('byTrackNo بالكود الداخلي ⇒ null', PT.byTrackNo('OP-2026-0007') === null);
ok('byTrackNo برقم عام مش موجود ⇒ null', PT.byTrackNo('DZAAAAAAAAAA') === null);

// 3) الرد العام ما بيرجّعش الكود الداخلي
ok('payload مابيعملش code: o.code', !/code:\s*o\.code/.test(SRC));
ok('تعليق DEF-190 موجود عند الحقل', /DEF-190/.test(SRC));
ok('الصفحة بتعرض رقم التتبع مش الكود الداخلي', /\[.رقم التتبع., d\.track_no\]/.test(SRC) && !/\['كود النقلة', d\.code\]/.test(SRC));

// 4) الحقول الممنوعة لسه بتتشال (فلوس) — ما اتلمستش
ok('فلتر الحقول المالية لسه موجود', /const money = new Set\(\[/.test(SRC) && /for \(const k of Object\.keys\(out\)\) if \(money\.has\(k\)\) delete out\[k\]/.test(SRC));
// 5) الحد ٣٠/دقيقة لسه موجود على الـAPI والصفحة
ok('حد ٣٠/دقيقة على الـAPI', /TR\.tooMany\('pubtrack\|'/.test(SRC) && /const PER_MIN = 30/.test(SRC));
ok('حد ٣٠/دقيقة على الصفحة', /TR\.tooMany\('pubtrackp\|'/.test(SRC));
// 6) الإلغاء لسه شغال
ok('byTrackNo بيحترم الإلغاء', /if \(isRevoked\(t\)\) return null/.test(SRC));

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
