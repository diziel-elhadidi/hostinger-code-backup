'use strict';
// test/infra-guard-skip.test.js — 2026-12-22 · INFRA-GUARD-SKIP
//
// العيب: ops/deploy-guarded.sh (٩٠ سطر) بينشر ويراقب بس مابيفحصش نتيجة السويب، وينفع يتنادى
// لوحده من غير scripts/predeploy-gate.sh؛ وجوه البوابة أي خطوة rc=2 كانت بتتحسب SKIP وتعدّي.
// الإصلاح: (١) البوابة — rc=2 يعدّي بس للخطوة المعلّمة ALLOW_SKIP=1، وغير كده FAIL.
//          (٢) الغلاف — بيشغّل البوابة الأول ويرفض النشر لو فشلت، وبيتخطاها لما البوابة تناديه (GATE_PASSED=1).
//
// بيفشل على الكود القديم (rc=2 = SKIP دايمًا، والغلاف مابيفحصش) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

const gate = read('scripts/predeploy-gate.sh');
const guard = read('ops/deploy-guarded.sh');

ok(gate.length > 0 && guard.length > 0, 'السكربتين موجودين');

// ---- ١) البوابة: rc=2 مش SKIP تلقائي ----
ok(/ALLOW_SKIP:-0/.test(gate), 'البوابة بتقرأ ALLOW_SKIP');
// 2026-12-25 (أمر محمد 253720196): التخطي في البوابة = فشل.
ok(/ALLOW_SKIP:-0\}" = "1" \]; then res="FAIL\(SKIP-غير-مُثبت\)"; FAILED=1/.test(gate), 'rc=2 بإذن = FAIL(SKIP-غير-مُثبت) وبيعلّم FAILED');
ok(!/then res="SKIP"/.test(gate), 'مفيش مسار بيرجّع SKIP كنجاح في البوابة');
ok(/FAIL\(rc2-بلا-إذن\)/.test(gate), 'rc=2 من غير إذن = FAIL');
const skipMarked = (gate.match(/ALLOW_SKIP=1 step /g) || []).length;
ok(skipMarked >= 1, 'فيه خطوة واحدة معلّمة إنها مسموح تـskip', String(skipMarked));
ok(!/ALLOW_SKIP=1 step "regression-sweep/.test(gate), 'السويب نفسه مش معلّم إنه مسموح يـskip');

// ---- ٢) الغلاف: بوابة ناجحة قبل أي نشر ----
ok(/GATE_PASSED/.test(guard), 'الغلاف بيعرف إنه اتنادى من البوابة (GATE_PASSED)');
ok(/GATE_SCRIPT=/.test(guard) && /predeploy-gate\.sh/.test(guard), 'الغلاف بيشغّل البوابة');
ok(/DEPLOY_REFUSED_GATE_FAIL/.test(guard), 'الغلاف بيرفض النشر لو البوابة فشلت');
ok(/DEPLOY_REFUSED_NO_GATE/.test(guard), 'الغلاف بيرفض لو مفيش بوابة أصلًا');
const gateCall = guard.indexOf('GATE_SCRIPT=');
const target = guard.indexOf('TARGET=$(git rev-parse --short HEAD)');
ok(gateCall > 0 && target > 0 && gateCall < target, 'فحص البوابة قبل أي نشر فعلي', gateCall + ' < ' + target);
ok(/GATE_PASSED=1 bash "\$REPO\/ops\/deploy-guarded\.sh"/.test(gate), 'البوابة بتنادي الغلاف بـGATE_PASSED=1 (مفيش دورة)');

// ---- ٣) البوابة نفسها بتمنع النشر عند الفشل ----
ok(/ممنوع النشر — فيه فشل/.test(gate), 'البوابة بتوقف عند أي فشل');

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
