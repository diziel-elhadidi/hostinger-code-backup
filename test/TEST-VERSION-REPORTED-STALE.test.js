'use strict';
// ============================================================================
// TEST-VERSION-REPORTED-STALE — بند (١ يناير ٢٠٢٧، أمر main)
//   العيب اللي حصل: بعد رفعة التيست، `/api/version` فضل يقول الـsha القديم
//   (`3047abe01`) لأن health.js بيقرا `.deployed_sha` من **جذر شجرة الكود** الأول،
//   وروتين الرفعة كان بيكتب `domains/test.diziel.app/.deployed_sha` و
//   `nodejs/hbuilds/.deployed_commit` بس — فملف قديم في الجذر كان بيكسب دايمًا.
//   أي رقم إصدار غلط بيكسر أي إثبات بعده، فالبند ده بيقفل المصدر مش الملف.
//   node test/TEST-VERSION-REPORTED-STALE.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execSync } = require('node:child_process');

let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

const ROOT = path.resolve(__dirname, '..');
const H = require('../health');

// ---- ١) ترتيب المصادر: جذر الشجرة بيكسب على hbuilds ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'versha-'));
const A = 'a'.repeat(40), B = 'b'.repeat(40);
const write = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v + '\n'); };

write(path.join(tmp, '.deployed_sha'), A);
write(path.join(tmp, 'hbuilds', '.deployed_sha'), B);
ok(H.readSha(tmp) === A, 'TEST-VERSION-REPORTED-STALE: جذر الشجرة بيكسب على hbuilds (السبب الجذري للعيب)', H.readSha(tmp));

// ---- ٢) لو الجذر مش مكتوب، بيرجع لـhbuilds ----
fs.unlinkSync(path.join(tmp, '.deployed_sha'));
ok(H.readSha(tmp) === B, 'TEST-VERSION-REPORTED-STALE: الجذر فاضي ⇒ hbuilds هو المصدر', H.readSha(tmp));

// ---- ٣) قيمة مش sha بتترمي مش بتتقال ----
write(path.join(tmp, '.deployed_sha'), 'not-a-sha');
ok(H.readSha(tmp) === B, 'TEST-VERSION-REPORTED-STALE: قيمة مش sha ست عشري بتتخطى وبتنزل للمصدر اللي بعده', H.readSha(tmp));
write(path.join(tmp, '.deployed_sha'), '3047abe01 (نسخة قديمة)');
ok(H.readSha(tmp) === '3047abe01', 'TEST-VERSION-REPORTED-STALE: قيمة معاها كلام بتتقري كأول توكن (سلوك مقصود)', H.readSha(tmp));

// ---- ٤) مسار صريح من البيئة بياخد الأولوية ----
const C = 'c'.repeat(40);
write(path.join(tmp, 'explicit.sha'), C);
const prevEnv = process.env.DZ_DEPLOYED_SHA_FILE;
process.env.DZ_DEPLOYED_SHA_FILE = path.join(tmp, 'explicit.sha');
ok(H.readSha(tmp) === C, 'TEST-VERSION-REPORTED-STALE: DZ_DEPLOYED_SHA_FILE بيتحترم قبل أي ملف', H.readSha(tmp));
if (prevEnv === undefined) delete process.env.DZ_DEPLOYED_SHA_FILE; else process.env.DZ_DEPLOYED_SHA_FILE = prevEnv;
ok(H.shaCandidates(tmp)[0] !== '', 'TEST-VERSION-REPORTED-STALE: قايمة المصادر مش فاضية', JSON.stringify(H.shaCandidates(tmp).slice(0, 2)));

// ---- ٥) في شجرة جيت، liveSha = الـsha الحقيقي مش قيمة ملف قديمة ----
let gitSha = null;
try { gitSha = String(execSync('git rev-parse HEAD', { cwd: ROOT, timeout: 3000 })).trim(); } catch (e) { gitSha = null; }
if (gitSha) {
  const live = H.liveSha();
  ok(String(live || '').slice(0, 10) === gitSha.slice(0, 10), 'TEST-VERSION-REPORTED-STALE: liveSha مطابق لـgit rev-parse HEAD', live + ' vs ' + gitSha.slice(0, 10));
} else {
  ok(true, 'TEST-VERSION-REPORTED-STALE: (اتخطى git — مش repo)');
}

// ---- ٦) السموك على برود بيقارن /api/version بالـsha المنشور ----
const SMOKE = process.env.DZ_PROD_DEPLOY_SH || path.join(os.homedir(), 'prod-deploy', 'prod_deploy_v2.sh');
if (fs.existsSync(SMOKE)) {
  const s = fs.readFileSync(SMOKE, 'utf8');
  ok(/VERSION_JSON/.test(s), 'TEST-VERSION-REPORTED-STALE: السموك بيقرا /api/version في اللوج');
  ok(/version reported stale after flip/.test(s), 'TEST-VERSION-REPORTED-STALE: رقم إصدار غلط بعد الفليب = رجوع تلقائي');
  ok(/api\/version/.test(s), 'TEST-VERSION-REPORTED-STALE: السموك بيفحص المسار نفسه');
} else {
  ok(true, 'TEST-VERSION-REPORTED-STALE: (اتخطى فحص السموك — السكربت مش موجود هنا)');
}

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
console.log('\n' + n + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
