'use strict';
// envguard.js — حارس الفصل بين تيست وبرود.
// القاعدة: كل بيئة ليها مجلد بيانات واحد معروف، وكل قاعدة بيانات مختومة باسم بيئتها في settings.env_name.
// الحارس بيقارن تلات حاجات: مكان الكود، مكان البيانات، وختم القاعدة. أي اختلاف = منع التشغيل.
const fs = require('node:fs');
const path = require('node:path');

const ROOTS = {
  prod: '/home/u203575446/ops-data',
  test: '/home/u203575446/domains/test.diziel.app/ops-data',
  dashboard: '/home/u203575446/domains/dashboard.diziel.app/ops-data',
};

// تدريب استرجاع: بيئة اسمها drill، مقفولة على مجلد واحد جوه مجلد التيست + ملف .drill
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';
const DRILL_DIR_RE = /\/restore-drill(-[a-z0-9_-]+)?$/;
function isDrillDir(r) { return DRILL_DIR_RE.test(r) && r.startsWith(DRILL_ROOT + '/') && fs.existsSync(path.join(r, '.drill')); }

// الختم المخزّن في القواعد القديمة اسمه ops مش prod — بنوحّد الاسمين
// قيم settings بتتخزن JSON-encoded، يعني "test" بالعلامات — بنفكها قبل المقارنة
function plainVal(v) {
  let s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (s[0] === '"' || s[0] === '{' || s[0] === '[') { try { const p = JSON.parse(s); if (typeof p === 'string') return p; } catch (e) {} }
  return s;
}

function norm(s) {
  s = String(s || '').trim().toLowerCase();
  if (s === 'ops' || s === 'prod' || s === 'production') return 'prod';
  if (s === 'test') return 'test';
  return s;
}

function realDir(p) { try { return fs.realpathSync(p); } catch (e) { return path.resolve(p); } }

function envOfPath(p) {
  const r = realDir(p);
  for (const [env, root] of Object.entries(ROOTS)) {
    if (r === realDir(root)) return env;
  }
  if (isDrillDir(r)) return 'drill';
  return null;
}

// العملية دي شغالة على تدريب؟
function drillActive() {
  if (process.env.DIZIEL_DRILL === '1') return true;
  const d = process.env.DATA_DIR ? realDir(process.env.DATA_DIR) : '';
  return !!d && isDrillDir(d);
}

// أي كتابة على برود من عملية تدريب = رفض. القراءة مسموحة (التدريب بيسترجع من نسخة برود).
function assertNotProdWrite(p) {
  if (!drillActive()) return true;
  const r = realDir(p), pr = realDir(ROOTS.prod);
  if (r === pr || r.startsWith(pr + '/')) {
    const err = new Error('ENV GUARD: عملية drill ممنوع تكتب على برود: ' + r);
    err.envGuard = { drill: true, blockedPath: r };
    throw err;
  }
  return true;
}

// ===== بوابة الاختبارات — للتيست فقط (أمر main 2026-12-17) =====
// المتغير الصريح: DZ_ENVGUARD_TEST_ALLOW=1
// إيه اللي بتعمله: بتسمح للهارنس بالشغل لما الكود والبيانات الاتنين جوه شجرة التيست
// (domains/test.diziel.app) حتى لو مجلد البيانات مش ops-data بالظبط (worktree أو drill أو مجلد مؤقت).
// ممنوع على برود بالكود نفسه: لو مكان الكود أو مكان البيانات جوه ops-data بتاعة برود
// أو domains/dashboard.diziel.app، البوابة بتتجاهل المتغير وترجع للحارس العادي — يعني بتقفل.
// ملاحظة: ده استثناء للتشغيل في التيست بس، مش تخفيف للحارس، ومش بيتفعّل في أي بيئة تانية.
const TEST_ALLOW_ENV = 'DZ_ENVGUARD_TEST_ALLOW';
const TEST_TREE_ROOT = '/home/u203575446/domains/test.diziel.app';
const PROD_TREE_ROOTS = [ROOTS.prod, ROOTS.dashboard];
function inTree(p, root) {
  const r = realDir(p), rr = realDir(root);
  return r === rr || r.startsWith(rr + '/');
}
function testAllowOn(codeDir, dataDir) {
  if (String(process.env[TEST_ALLOW_ENV] || '') !== '1') return false;
  const c = realDir(codeDir), d = realDir(dataDir);
  for (const pr of PROD_TREE_ROOTS) { if (inTree(c, pr) || inTree(d, pr)) return false; }
  return inTree(c, TEST_TREE_ROOT) && inTree(d, TEST_TREE_ROOT);
}

// البيئة اللي الكود نفسه شغال جواها (مش من env — من مكان الملف، عشان مستحيل يتنسي)
function envOfCode(dir) {
  const d = realDir(dir || __dirname);
  if (/\/domains\/ops\.diziel\.app\//.test(d + '/')) return 'prod';
  if (/\/domains\/test\.diziel\.app\//.test(d + '/')) return 'test';
  if (/\/domains\/dashboard\.diziel\.app\//.test(d + '/')) return 'dashboard';
  return null;
}

// ختم القاعدة: settings.env_name
function stampOf(dbFile) {
  let DatabaseSync;
  try { ({ DatabaseSync } = require('node:sqlite')); } catch (e) { return { error: 'node:sqlite مش متاح: ' + e.message }; }
  try {
    const db = new DatabaseSync(dbFile, { readOnly: true });
    let row;
    try { row = db.prepare('SELECT v FROM settings WHERE k=?').get('env_name'); } catch (e) { return { error: 'قراءة الختم فشلت: ' + e.message }; }
    try { db.close(); } catch (e) {}
    return { stamp: norm(plainVal(row && row.v)) };
  } catch (e) { return { error: 'فتح القاعدة فشل: ' + e.message }; }
}

function check(opts) {
  opts = opts || {};
  const codeDir = opts.codeDir || __dirname;
  const dataDir = realDir(opts.dataDir || process.env.DATA_DIR || path.join(codeDir, 'data'));
  const dbFile = path.join(dataDir, 'app.db');
  const out = { codeEnv: envOfCode(codeDir), dataEnv: envOfPath(dataDir), dataDir, dbFile, appEnv: String(process.env.APP_ENV || '').trim().toLowerCase(), drill: false, ok: false, problems: [] };
  const drill = out.dataEnv === 'drill'; out.drill = drill;

  if (!out.codeEnv) out.problems.push('مكان الكود مش معروف كبيئة (مش جوه domains/ops.diziel.app ولا test.diziel.app)');
  if (!out.dataEnv) out.problems.push('مجلد البيانات مش تابع لبيئة معروفة: ' + dataDir);
  if (out.codeEnv && out.dataEnv && out.codeEnv !== out.dataEnv && !drill) out.problems.push('الكود ' + out.codeEnv + ' والبيانات ' + out.dataEnv + ' — ده بالظبط الخلط اللي بنمنعه');
  if (out.appEnv && out.codeEnv && out.appEnv !== out.codeEnv && !drill) out.problems.push('APP_ENV=' + out.appEnv + ' بس الكود شغال في ' + out.codeEnv);
  if (!fs.existsSync(dbFile) && !drill) out.problems.push('مفيش ملف قاعدة في: ' + dbFile);

  if (fs.existsSync(dbFile) && drill) { const s = stampOf(dbFile); out.stamp = s.stamp || (s.error ? 'ERR: ' + s.error : ''); }
  else if (fs.existsSync(dbFile)) {
    const s = stampOf(dbFile);
    out.stamp = s.stamp || (s.error ? 'ERR: ' + s.error : '');
    const want = out.codeEnv || out.dataEnv;
    if (s.error) out.problems.push(s.error);
    else if (!s.stamp) out.problems.push('القاعدة مفيهاش ختم settings.env_name');
    else if (want && s.stamp !== want) out.problems.push('ختم القاعدة "' + s.stamp + '" مش مطابق للبيئة "' + want + '" — القاعدة دي متنسخة من بيئة تانية');
  }
  if (testAllowOn(codeDir, dataDir)) {
    out.testAllow = true;
    out.problems = out.problems.filter((m) => !/مكان الكود مش معروف كبيئة|مجلد البيانات مش تابع لبيئة معروفة/.test(m));
  }
  out.ok = out.problems.length === 0;
  return out;
}

// يتنادى من db.js قبل أي شغل على القاعدة
function assertBoot(dataDir, codeDir) {
  const r = check({ dataDir, codeDir });
  if (r.drill) {
    process.env.DIZIEL_DRILL = '1';
    const line = 'ENV GUARD: وضع تدريب (drill) — البيانات في ' + r.dataDir + ' — مفيش كتابة على برود من العملية دي';
    try { console.log(line); } catch (e) {}
    try { require('fs').appendFileSync(require('path').join(r.dataDir, 'boot-jobs.log'), new Date().toISOString() + ' ' + line + '\n'); } catch (e) {}
  }
  if (!r.ok) {
    const msg = 'ENV GUARD: تم منع التشغيل.\n  ' + r.problems.join('\n  ') + '\n  بيانات: ' + r.dataDir + '\n  ختم: ' + (r.stamp || '-');
    const err = new Error(msg);
    err.envGuard = r;
    throw err;
  }
  return r;
}

// حارس النسخ: أي نسخ/استرجاع لقاعدة لازم يعدي من هنا. تيست ← برود ممنوع تمامًا.
function copyCheck(src, dst) {
  const srcEnv = envOfPath(path.dirname(src)) || (stampOf(src).stamp || null);
  const dstEnv = envOfPath(path.dirname(dst)) || (stampOf(dst).stamp || null);
  const srcStamp = norm(stampOf(src).stamp || '');
  assertNotProdWrite(dst);
  const dstStamp = norm(stampOf(dst).stamp || '');
  const from = srcStamp || srcEnv, to = dstStamp || dstEnv;
  const res = { from, to, allowed: false, why: '' };
  if (from === 'test' && to === 'prod') { res.why = 'ممنوع: نسخ من التيست لبرود. لو محتاج بيانات تجربة في برود، تتولد هناك مش تتنسخ.'; return res; }
  if (to === 'prod' && from !== 'prod') { res.why = 'ممنوع: المصدر مش برود (' + (from || 'مجهول') + ') والهدف برود.'; return res; }
  if (!from || !to) { res.why = 'مش قادر أحدد بيئة المصدر أو الهدف — لازم الختم settings.env_name يكون موجود في الاتنين.'; return res; }
  res.allowed = true; res.why = 'مسموح: ' + from + ' ← ' + to;
  return res;
}

module.exports = { ROOTS, DRILL_ROOT, testAllowOn, TEST_ALLOW_ENV, isDrillDir, drillActive, assertNotProdWrite, envOfPath, envOfCode, stampOf, check, assertBoot, copyCheck };

if (require.main === module) {
  const cmd = process.argv[2] || 'check';
  if (cmd === 'check') {
    const r = check({});
    console.log(JSON.stringify(r, null, 2));
    process.exit(r.ok ? 0 : 1);
  } else if (cmd === 'copy-check') {
    const r = copyCheck(process.argv[3], process.argv[4]);
    console.log(JSON.stringify(r, null, 2));
    process.exit(r.allowed ? 0 : 1);
  } else { console.error('الاستخدام: node envguard.js [check | copy-check <src> <dst>]'); process.exit(2); }
}
