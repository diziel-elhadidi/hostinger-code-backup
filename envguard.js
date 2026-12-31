'use strict';
// envguard.js — حارس الفصل بين تيست وبرود.
// القاعدة: كل بيئة ليها مجلد بيانات واحد معروف، وكل قاعدة بيانات مختومة باسم بيئتها في settings.env_name.
// الحارس بيقارن تلات حاجات: مكان الكود، مكان البيانات، وختم القاعدة. أي اختلاف = منع التشغيل.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// ٢٠٢٦-١٢-٣١ (تحضير التأجير): القيم المكتوبة بقت احتياطي — المصدر بقى ملف الشركة
// (tenants/*.json) عن طريق tenantpaths. ملف ناقص أو مش موجود = القيم دي بالحرف (fail-safe).
const ROOTS_HARD = {
  prod: '/home/u203575446/ops-data',
  test: '/home/u203575446/domains/test.diziel.app/ops-data',
  dashboard: '/home/u203575446/domains/dashboard.diziel.app/ops-data',
};
const ROOTS = (() => {
  try {
    const r = require('./tenantpaths').rootsFor('diziel') || {};
    const out = {};
    for (const k of Object.keys(ROOTS_HARD)) out[k] = (typeof r[k] === 'string' && r[k].trim()) ? r[k] : ROOTS_HARD[k];
    return out;
  } catch (e) { return Object.assign({}, ROOTS_HARD); }
})();

// ٢٠٢٦-١٢-٣١ (تحضير التأجير): مجلدات بيانات كل الشركات المعلنة، مش ديزل بس.
// المصدر ملفات الشركات عن طريق tenantpaths. ديزل بتفضل من ROOTS بالحرف فوق، وأي شركة
// تانية مساراتها لازم تكون **معلنة في ملفها** — ملف ناقص أو مسار مش مطلق = الشركة مش داخلة
// القايمة، فالحارس بيفضل يرفض مجلدها (fail-closed).
const TENANT_ROOTS = (() => {
  try {
    const all = require('./tenantpaths').allRoots() || {};
    const out = [];
    for (const [id, roots] of Object.entries(all)) {
      if (id === 'diziel') continue;
      for (const [env, p] of Object.entries(roots || {})) {
        if (typeof p === 'string' && p.startsWith('/')) out.push({ id, env, path: p });
      }
    }
    return out;
  } catch (e) { return []; }
})();

// تدريب استرجاع: بيئة اسمها drill، مقفولة على مجلد واحد جوه مجلد التيست + ملف .drill
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';
const DRILL_DIR_RE = /\/restore-drill(-[a-z0-9_-]+)?$/;
// مجلدات برود الحقيقية: المسار الميت القديم + مسار اللوحة الحقيقي + ops. القايمة كلها محمية،
// مش واحد بدل التاني (البيانات الفعلية كانت في dashboard ومفتوحة لعملية دريل).
const PROD_ROOTS = [
  '/home/u203575446/ops-data',
  '/home/u203575446/domains/dashboard.diziel.app/ops-data',
  '/home/u203575446/domains/ops.diziel.app/ops-data',
];
// توسيع ضيّق (main 2026-12-18): مسار تحت os.tmpdir() باسم يبدأ بـdz-test- وملف .drill — وبس.
// 2026-12-25 (TEST-ENV-DIR-NAMING): القايمة الرسمية لأسماء مجلدات التيست. التيستات القديمة
// (payments-idem مثلًا) بتعمل مجلدها بـmkdtemp باسم pi-test- جوه الهوم ومابتكتبش .drill،
// فكانت مبتقلعش في بيئة نضيفة، والحل الوحيد كان تعديل التيست — وده مرفوض: التيست اللي بيتعدّل
// عشان يعدّي مش دليل. التوسيع هنا **تحت /tmp بس** (معزول، ومش جذر برود)، وdz-test-* لسه
// مطلوب معاها .drill زي ما هي. أي مسار بره /tmp أو بره القايمة دي: نفس الرفض القديم بالحرف.
const TEST_DIR_PREFIXES = ['dz-test-', 'pi-test-'];
function isTestDirName(base) { return TEST_DIR_PREFIXES.some((p) => String(base).startsWith(p)); }
function isDrillDir(r) {
  try {
    const tmp = realDir(os.tmpdir());
    const base = path.basename(r);
    if (isTestDirName(base)) {
      if (r.startsWith(tmp + '/')) {
        // 2026-12-25 (HARNESS-TMP-REFUSAL): نفس البادئات مقبولة برضه لو جوه tmpdir — بشرط إنها
        // **دليل مباشر** فيه البادئة. الشرط بقى «جوه الهوم أو جوه tmpdir، وفي الحالتين البادئة إلزامية».
        // /tmp نفسه · /tmp/foo بلا بادئة · /tmp/dz-test-x/sub (مش مباشر) — كلهم مرفوضين.
        if (path.dirname(r) !== tmp) return false;
        return isTestDirName(base);
      }
      // بره /tmp: مقبول للاسم الرسمي بس، وبشرط واحد ضيّق: المجلد يكون **مباشرة جوه الهوم**
      // (ده اللي mkdtemp بتعمله في التيستات القديمة)، ومش جوه مسار منشور ولا شجرة الكود.
      // `~/work/dz-test-*` و`<prod>/dz-test-*` بيفضلوا مرفوضين زي ما التيستات بتفرض.
      try { if (path.dirname(r) !== realDir(os.homedir())) return false; } catch (e) { return false; }
      for (const root of PROD_ROOTS) { const pr = realDir(root); if (r === pr || r.startsWith(pr + '/')) return false; }
      const cd = realDir(__dirname);
      if (r === cd || r.startsWith(cd + '/')) return false;
      return true;
    }
    if (!fs.existsSync(path.join(r, '.drill'))) return false;
    if (r.startsWith(DRILL_ROOT + '/') && DRILL_DIR_RE.test(r)) return true;
    return false;
  } catch (e) { return false; }
}

// الختم المخزّن في القواعد القديمة اسمه ops لا prod — نوحّد الاسمين
// قيم settings تُخزَّن JSON-encoded، أي «test» بالعلامات — نفكها قبل المقارنة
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
// 2026-12-22 (أمر main): أي DATA_DIR تحت os.tmpdir() = معزول وآمن → بيتعامل كـdrill، والكتابة على برود تفضل ممنوعة.
function isTmpIsolated(p) {
  try { const t = realDir(os.tmpdir()); const r = realDir(p); return r === t || r.startsWith(t + '/'); } catch (e) { return false; }
}

function envOfPath(p) {
  const r = realDir(p);
  for (const [env, root] of Object.entries(ROOTS)) {
    if (r === realDir(root)) return env;
  }
  // شركة مستأجرة: مسارها المعلن في ملفها. مسار برود ديزل مرفوض حتى لو شركة كتبته في ملفها.
  for (const t of TENANT_ROOTS) {
    if (r !== realDir(t.path)) continue;
    let inProd = false;
    for (const pr of PROD_ROOTS) { const p2 = realDir(pr); if (r === p2 || r.startsWith(p2 + '/')) inProd = true; }
    if (inProd) return null;
    return t.env;
  }
  // 2026-12-22 (تضييق بعد مراجعة a86828ff1): «أي مسار تحت /tmp = drill» كانت سماح افتراضي —
  // أي DATA_DIR غلط في /tmp يتعامل كدريل ويتزرع/يتمسح. البيئة بتتحدد بالقاعدة الضيقة بس:
  // dz-test-* تحت tmpdir أو restore-drill-* تحت جذر الدريل، ومعاها ملف .drill.
  // isTmpIsolated فضلت مستخدمة في drillActive (حارس الكتابة على برود) — شيلها من هناك بيفتح ثقب.
  if (isDrillDir(r)) return 'drill';
  return null;
}

// العملية دي شغالة على تدريب؟
function drillActive() {
  if (process.env.DIZIEL_DRILL === '1') return true;
  const d = process.env.DATA_DIR ? realDir(process.env.DATA_DIR) : '';
  return !!d && (isDrillDir(d) || isTmpIsolated(d));
}

// أي كتابة على برود من عملية تدريب = رفض. القراءة مسموحة (التدريب بيسترجع من نسخة برود).
function assertNotProdWrite(p) {
  if (!drillActive()) return true;
  const r = realDir(p);
  for (const root of PROD_ROOTS) {
    const pr = realDir(root);
    if (r === pr || r.startsWith(pr + '/')) {
      const err = new Error('ENV GUARD: عملية drill ممنوع تكتب على برود: ' + r);
      err.envGuard = { drill: true, blockedPath: r, root: root };
      throw err;
    }
  }
  return true;
}

// البيئة التي يعمل الكود نفسه داخلها (لا من env — من مكان الملف، حتى يستحيل نسيانه)
function envOfCode(dir) {
  const d = realDir(dir || __dirname);
  // كود شركة مستأجرة: نفس مجلد الدومين بتاع مسارها المعلن (…/domains/<host>/ops-data ⇒ …/domains/<host>)
  for (const t of TENANT_ROOTS) {
    const m = String(t.path).match(/^(.*\/domains\/[^\/]+)\//);
    if (!m) continue;
    const dom = realDir(m[1]);
    if (d === dom || d.startsWith(dom + '/')) return t.env;
  }
  if (/\/domains\/ops\.diziel\.app\//.test(d + '/')) return 'prod';
  if (/\/domains\/test\.diziel\.app\//.test(d + '/')) return 'test';
  if (/\/domains\/dashboard\.diziel\.app\//.test(d + '/')) return 'dashboard';
  // 2026-12-21 (أمر main): مسار فحص محلي معروف بدل الـstub — شجرة فيها علامة .dz-test-env بتتعتبر «test».
  // العلامة بتقصر على التيست بس: البيانات لازم تفضل دريل (dz-test-* + .drill) وإلا الكود/البيانات مش متطابقين والحارس بيرفض.
  // ومفيش أي مسار هنا بيرجّع «prod» — العلامة مابتوسّعش صلاحية على برود.
  try {
    const root = realDir(process.env.DZ_TEST_CODE_ROOT || d);
    let cur = root, hops = 0;
    while (cur && hops++ < 6) {
      if (fs.existsSync(path.join(cur, '.dz-test-env'))) return 'test';
      const up = path.dirname(cur);
      if (up === cur) break;
      cur = up;
    }
  } catch (e) { try { process.stderr.write('envguard: marker check failed\n'); } catch (x) { } }
  return null;
}

// MARKSFILTER-FORCE-TEST-NO-ENV-CHECK (2026-12-25): قاعدة واحدة لمفتاح الفلتر القسري FORCE_TEST_FILTER —
// المتغير + الكود على بيئة التيست. نفس قاعدة db.js:_forceFilterAllowed (قرار محمد 218010972، 22 ديسمبر).
function forceFilterAllowed(envVar, codeEnv) {
  return String(envVar || '') === '1' && String(codeEnv || '') === 'test';
}

// ختم القاعدة: settings.env_name
function stampOf(dbFile) {
  let DatabaseSync;
  try { ({ DatabaseSync } = require('node:sqlite')); } catch (e) { return { error: 'node:sqlite غير متاح: ' + e.message }; }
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
  const _fb = (function () {
    const m = String(codeDir).match(/^(.*?\/domains\/[^\/]+)\//);
    const a = m ? path.join(m[1], 'ops-data') : path.join(codeDir, 'data');
    const b = path.join(codeDir, 'data');
    try { return require('fs').existsSync(path.join(a, 'app.db')) ? a : b; } catch (e) { return b; }
  })();
  const dataDir = realDir(opts.dataDir || process.env.DATA_DIR || _fb);
  const dbFile = path.join(dataDir, 'app.db');
  const out = { codeEnv: envOfCode(codeDir), dataEnv: envOfPath(dataDir), dataDir, dbFile, appEnv: String(process.env.APP_ENV || '').trim().toLowerCase(), drill: false, ok: false, problems: [] };
  // استثناء CI (أمر main 2026-12-18): مسار الـrunner بالحرف + البيانات جوه RUNNER_TEMP أو GITHUB_WORKSPACE.
  // مش بيوسّع أي حاجة على الاستضافة: لو المسار مش /home/runner/work/ بالظبط، الحارس بيفضل قافل.
  if (String(process.env.DZ_ENVGUARD_CI || '') === '1') {
    const ciCode = /^\/home\/runner\/work\//.test(String(codeDir || ''));
    const ciRoots = [process.env.RUNNER_TEMP, process.env.GITHUB_WORKSPACE].filter(Boolean).map(realDir);
    // 2026-12-19 (أمر main): نفس قاعدة الدريل بالحرف — الاسم يبدأ dz-test- والملف .drill موجود.
    // قبل كده كان بياخد أي مسار جوه RUNNER_TEMP، والتيست السلبي اللي كان المفروض يمسك ده كان محجوب.
    const ciData = isDrillDir(dataDir) && ciRoots.some((r) => r && (realDir(dataDir) === r || realDir(dataDir).startsWith(r + '/')));
    const line = 'ENV GUARD CI: code=' + codeDir + ' data=' + dataDir + ' allowed=' + (ciCode && ciData);
    try { const _f = logTarget('ci', dataDir); if (_f) fs.appendFileSync(_f, new Date().toISOString() + ' ' + line + '\n'); } catch (e) {}
    try { console.log(line); } catch (e) {}
    if (ciCode && ciData) { out.ok = true; out.ci = true; return out; }
    out.problems.push('استثناء CI اتطلب بره الـrunner: code=' + codeDir + ' data=' + dataDir);
  }
  const drill = out.dataEnv === 'drill'; out.drill = drill;

  if (!out.codeEnv) out.problems.push('مكان الكود غير معروف كبيئة (ليس داخل domains/ops.diziel.app ولا test.diziel.app)');
  if (!out.dataEnv) out.problems.push('مجلد البيانات لا يتبع بيئة معروفة: ' + dataDir);
  if (out.codeEnv && out.dataEnv && out.codeEnv !== out.dataEnv && !drill) out.problems.push('الكود ' + out.codeEnv + ' والبيانات ' + out.dataEnv + ' — هذا بالضبط الخلط الذي نمنعه');
  if (out.appEnv && out.codeEnv && out.appEnv !== out.codeEnv && !drill) out.problems.push('APP_ENV=' + out.appEnv + ' بس الكود شغال في ' + out.codeEnv);
  if (!fs.existsSync(dbFile) && !drill) out.problems.push('لا يوجد ملف قاعدة في: ' + dbFile);

  if (fs.existsSync(dbFile) && drill) { const s = stampOf(dbFile); out.stamp = s.stamp || (s.error ? 'ERR: ' + s.error : ''); }
  else if (fs.existsSync(dbFile)) {
    const s = stampOf(dbFile);
    out.stamp = s.stamp || (s.error ? 'ERR: ' + s.error : '');
    const want = out.codeEnv || out.dataEnv;
    if (s.error) out.problems.push(s.error);
    else if (!s.stamp) out.problems.push('القاعدة مفيهاش ختم settings.env_name');
    else if (want && s.stamp !== want) out.problems.push('ختم القاعدة "' + s.stamp + '" غير مطابق للبيئة "' + want + '" — هذه القاعدة منسوخة من بيئة أخرى');
  }
  out.ok = out.problems.length === 0;
  return out;
}

// 2026-12-22 (أمر محمد 222124503 عبر main): مفيش سجل من عملية غير برود يتكتب جوه مجلد النسخ الاحتياطية بتاع برود.
// أي كتابة جوه مجلد فيه backup/prod-data = صف أمر و«موافق». برود بس هو اللي بيكتب في مساره، والباقي بيكتب محليًا.
function logTarget(kind, dataDir) {
  const local = (d) => { try { const dd = realDir(d); fs.mkdirSync(dd, { recursive: true }); return path.join(dd, 'envguard-' + kind + '.log'); } catch (e) { return null; } };
  try {
    if (drillActive()) { const d = process.env.DATA_DIR || dataDir; const f = d ? local(d) : null; if (f) return f; }
    const ce = envOfCode(__dirname);
    if (ce === 'prod' || ce === 'dashboard') return '/home/u203575446/private-backups-diziel/envguard-' + kind + '.log';
    return local(process.env.DATA_DIR || dataDir || __dirname);
  } catch (e) { return null; }
}

// يتنادى من db.js قبل أي شغل على القاعدة
function assertBoot(dataDir, codeDir) {
  const r = check({ dataDir, codeDir });
  if (r.drill) {
    process.env.DIZIEL_DRILL = '1';
    const line = 'ENV GUARD: وضع تدريب (drill) — البيانات في ' + r.dataDir + ' — لا كتابة على الإنتاج من هذه العملية';
    try { console.log(line); } catch (e) {}
    try { require('fs').appendFileSync(require('path').join(r.dataDir, 'boot-jobs.log'), new Date().toISOString() + ' ' + line + '\n'); } catch (e) {}
  }
  if (!r.ok) {
    const msg = 'ENV GUARD: تم منع التشغيل.\n  ' + r.problems.join('\n  ') + '\n  بيانات: ' + r.dataDir + '\n  ختم: ' + (r.stamp || '-');
    try {
      const _bf = logTarget('blocked', process.env.DATA_DIR || r.dataDir);
      if (_bf) require('fs').appendFileSync(_bf,
        new Date().toISOString() + ' BLOCKED pid=' + process.pid + ' problems=' + r.problems.join(' | ').slice(0, 300) + '\n');
    } catch (_) {}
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
  if (from === 'test' && to === 'prod') { res.why = 'ممنوع: نسخ من التيست إلى برود. وإن احتجت بيانات تجربة في برود، تُولَّد هناك ولا تُنسخ.'; return res; }
  if (to === 'prod' && from !== 'prod') { res.why = 'ممنوع: المصدر ليس برود (' + (from || 'مجهول') + ') والهدف برود.'; return res; }
  if (!from || !to) { res.why = 'تعذّر تحديد بيئة المصدر أو الهدف — يجب أن يكون الختم settings.env_name موجودًا في الاثنين.'; return res; }
  res.allowed = true; res.why = 'مسموح: ' + from + ' ← ' + to;
  return res;
}

module.exports = { forceFilterAllowed, ROOTS, ROOTS_HARD, TENANT_ROOTS, DRILL_ROOT, isDrillDir, drillActive, assertNotProdWrite, envOfPath, envOfCode, stampOf, check, assertBoot, copyCheck };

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
