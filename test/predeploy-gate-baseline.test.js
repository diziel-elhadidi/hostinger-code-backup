'use strict';
// اختبار قرار بوابة الرفعة مقابل البيزلاين (scripts/gate-baseline.js).
// القاعدة (قرار محمد 2026-12-22): البوابة تمنع الفشل الجديد، وماتقبلش عدد فاشل مساوي أو أكبر،
// وترفض لو البيزلاين ناقص/فاضي/بتاع كوميت تاني.
const fs = require('node:fs');
const path = require('node:path');
const G = require('../scripts/gate-baseline');

let fails = 0;
function ok(cond, msg) { if (cond) { console.log('✓ ' + msg); } else { fails++; console.log('✗ ' + msg); } }

const SHA = '6b4d42c057';
// ١ يناير ٢٠٢٧ (قرار main): صيغة سطر البيزلاين بقت `<ملف>|<كود سبب>|<دليل>`.
//   السبب: ٥١ ملف مالي كان أحمر على برود بلا سبب مكتوب، والبوابة كانت بتعدّيه.
//   الفيكستشر هنا بيولّد السطر بالسبب عشان التيست يقيس القرار مش الصيغة العريانة.
function baseline(files, sha) {
  const lines = files.map((f) => f + '|OLD-DEBT|فشل على برود قبل النشرة — دين قديم');
  return ['# baseline_sha=' + (sha || SHA), '# ملفات فاشلة على برود'].concat(lines).join('\n') + '\n';
}
function logRows(okList, failList, skipList) {
  const out = [];
  for (const f of (okList || [])) out.push('OK    ' + f.padEnd(28) + ' ✓3 ✗0');
  for (const f of (failList || [])) out.push('FAIL  ' + f.padEnd(28) + ' ✓1 ✗2');
  for (const f of (skipList || [])) out.push('SKIP  ' + f.padEnd(28) + ' ✓0 ✗0');
  return out.join('\n') + '\n';
}

// (١) نفس ملفات البيزلاين بالظبط → رفض: العدد ماقلّش
{
  const b = ['a.test.js', 'b.test.js', 'c.test.js'];
  const r = G.decide({ baselineText: baseline(b), logText: logRows(['x.test.js'], b), expectSha: SHA });
  ok(r.ok === false && r.reason === 'not_lower', 'نفس ملفات البيزلاين → رفض (not_lower) — ' + r.reason);
}

// (٢) ملف من البيزلاين اتصلح والعدد قل → قبول
{
  const b = ['a.test.js', 'b.test.js', 'c.test.js'];
  const r = G.decide({ baselineText: baseline(b), logText: logRows(['a.test.js', 'x.test.js'], ['b.test.js', 'c.test.js']), expectSha: SHA });
  ok(r.ok === true && r.reason === 'pass', 'اتصلح واحد والعدد قل → قبول — ' + r.reason);
  ok(r.fixed.length === 1 && r.fixed[0] === 'a.test.js', 'FIXED فيه a.test.js');
  ok(r.new_failures.length === 0, 'NEW فاضي');
}

// (٣) ملف فاشل مش في البيزلاين → رفض حتى لو العدد قل
{
  const b = ['a.test.js', 'b.test.js', 'c.test.js'];
  const r = G.decide({ baselineText: baseline(b), logText: logRows([], ['a.test.js', 'brand-new.test.js']), expectSha: SHA });
  ok(r.ok === false && r.reason === 'new_failures', 'فشل جديد → رفض (new_failures) — ' + r.reason);
  ok(r.new_failures.length === 1 && r.new_failures[0] === 'brand-new.test.js', 'NEW سمّى brand-new.test.js');
  ok(r.candidate_failed < r.baseline_files, 'العدد كان أقل فعلًا (٢ < ٣) وبرضه اترفض');
}

// (٤) fail closed: بيزلاين مش موجود / فاضي / sha غلط / صفر صفوف
{
  const r1 = G.decide({ baselineText: null, logText: logRows([], ['a.test.js']), expectSha: SHA });
  ok(r1.ok === false && r1.reason === 'baseline_missing', 'بيزلاين مش موجود → رفض');
  const r2 = G.decide({ baselineText: '# baseline_sha=' + SHA + '\n', logText: logRows([], ['a.test.js']), expectSha: SHA });
  ok(r2.ok === false && r2.reason === 'baseline_empty', 'بيزلاين فاضي → رفض');
  const r3 = G.decide({ baselineText: baseline(['a.test.js'], 'e39a42eb9e'), logText: logRows([], ['a.test.js']), expectSha: SHA });
  ok(r3.ok === false && r3.reason === 'baseline_sha_mismatch', 'sha البيزلاين مش مطابق للي على برود → رفض');
  const r4 = G.decide({ baselineText: baseline(['a.test.js']), logText: '', expectSha: SHA });
  ok(r4.ok === false && r4.reason === 'no_rows', 'لوج السويب فاضي (صفر فحص) → رفض');
  const r5 = G.decide({ baselineText: baseline(['a.test.js']), logText: logRows([], []), expectSha: null });
  ok(r5.ok === false && r5.reason === 'no_expected_sha', 'مش عارفين كوميت برود (هيلث مش متاح) → رفض');
}

// (٥) SKIP مش إصلاح: ملف فاشل في البيزلاين بقى SKIP → مش counted كـFIXED
{
  const b = ['a.test.js', 'b.test.js'];
  const r = G.decide({ baselineText: baseline(b), logText: logRows(['x.test.js'], ['b.test.js'], ['a.test.js']), expectSha: SHA });
  ok(r.fixed.indexOf('a.test.js') === -1, 'SKIP ماتحسبش إصلاح');
  ok(r.ok === true, 'وباقي الملف اتصلح والعدد قل → قبول (SKIP مش فشل)');
}

// (٦) الحالة الحقيقية لو ملف البيزلاين الحقيقي موجود (بيتولّد من ران الهارنس على 6b4d42c0)
{
  const real = path.join(__dirname, '..', 'ops', 'baseline', 'prod-6b4d42c0.txt');
  if (!fs.existsSync(real)) {
    console.log('SKIP الحالة الحقيقية: ops/baseline/prod-6b4d42c0.txt لسه مش موجود (بيتولّد من ران الهارنس)');
  } else {
    const text = fs.readFileSync(real, 'utf8');
    const base = G.parseBaseline(text);
    ok(base.files.length > 0, 'بيزلاين 6b4d42c0 فيه ' + base.files.length + ' ملف');
    const sha = base.sha || '6b4d42c0';
    // مرشّح اتصلح فيه ملف واحد ومفيش جديد → قبول
    const fixedOne = base.files.slice(1);
    const rPass = G.decide({ baselineText: text, logText: logRows([base.files[0], 'zz-ok.test.js'], fixedOne), expectSha: sha });
    ok(rPass.ok === true, 'البيزلاين الحقيقي + ملف واحد اتصلح → قبول');
    // مرشّح فيه نفس الفشل بالظبط → رفض
    const rSame = G.decide({ baselineText: text, logText: logRows(['zz-ok.test.js'], base.files), expectSha: sha });
    ok(rSame.ok === false && rSame.reason === 'not_lower', 'البيزلاين الحقيقي + نفس الفشل → رفض');
    // مرشّح فيه فشل جديد → رفض
    const rNew = G.decide({ baselineText: text, logText: logRows([], fixedOne.concat(['zz-new.test.js'])), expectSha: sha });
    ok(rNew.ok === false && rNew.reason === 'new_failures', 'البيزلاين الحقيقي + فشل جديد → رفض');
  }
}

// (٧) صياغة السطور اللي البوابة بتطبعها
{
  const r = G.decide({ baselineText: baseline(['a.test.js', 'b.test.js']), logText: logRows(['b.test.js'], ['a.test.js']), expectSha: SHA });
  const L = G.reportLines(r).join('\n');
  ok(/BASELINE sha=6b4d42c057 files=2/.test(L), 'السطر BASELINE صح');
  ok(/CANDIDATE failed=1/.test(L), 'السطر CANDIDATE صح');
  ok(/NEW=\[\]/.test(L) && /FIXED=\[b\.test\.js\]/.test(L), 'السطرين NEW/FIXED صح');
  ok(/DECISION PASS/.test(L), 'سطر القرار صح');
}

// (٨) مطابقة سطر الأمر مع الكود اللي بيتفحص (2026-12-22: البوابة القديمة كانت بتقرا الرقم بس)
{
  const ORD = '# header\n138|e39a42eb|2026-12-22|أمر-138\n149|74ceb19f|2026-12-22|أمر-149\n';
  const CODE = '74ceb19fc9fbf2295998f17bc0606498854e4b45';
  const rOk = G.decideOrder({ orderText: ORD, order: '149', codeSha: CODE });
  ok(rOk.ok === true && rOk.reason === 'pass', 'أمر-149 والكود 74ceb19f → قبول');
  ok(rOk.order_sha === '74ceb19f', 'استخرج الـsha من الخانة التانية صح');

  const rBad = G.decideOrder({ orderText: ORD, order: '149', codeSha: '6b4d42c057681b32a9c347d40d79e493b8348cb1' });
  ok(rBad.ok === false && rBad.reason === 'order_sha_mismatch', 'سطر الأمر 74ceb19f والكود 6b4d42c0 → رفض order_sha_mismatch');
  const L = G.orderReportLines(rBad).join('\n');
  ok(/ORDER line=149\|74ceb19f/.test(L), 'طبع سطر الأمر');
  ok(/CODE_HEAD=6b4d42c0/.test(L), 'طبع كوميت الكود');

  const r138 = G.decideOrder({ orderText: ORD, order: '138', codeSha: CODE });
  ok(r138.ok === false && r138.reason === 'order_sha_mismatch', 'أمر-138 على كود 74ceb19f → رفض');

  const rMissing = G.decideOrder({ orderText: ORD, order: '', codeSha: CODE });
  ok(rMissing.ok === false && rMissing.reason === 'order_missing', 'مفيش DEPLOY_ORDER → رفض');

  const rNotFound = G.decideOrder({ orderText: ORD, order: '999', codeSha: CODE });
  ok(rNotFound.ok === false && rNotFound.reason === 'order_not_found', 'أمر مش موجود → رفض');

  const rNoFile = G.decideOrder({ orderText: null, order: '149', codeSha: CODE });
  ok(rNoFile.ok === false && rNoFile.reason === 'order_file_missing', 'ملف الأوامر مش موجود → رفض');

  const rBadLine = G.decideOrder({ orderText: '149||2026-12-22|x\n', order: '149', codeSha: CODE });
  ok(rBadLine.ok === false && rBadLine.reason === 'order_line_bad', 'سطر بلا sha → رفض');

  const rNoCode = G.decideOrder({ orderText: ORD, order: '149', codeSha: '' });
  ok(rNoCode.ok === false && rNoCode.reason === 'no_code_sha', 'مش قادرين نقرا كوميت الكود → رفض');
}

console.log(fails === 0 ? 'ALL OK' : ('FAILED ' + fails));
process.exit(fails ? 1 : 0);
