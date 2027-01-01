'use strict';
// hosting.js — بند UJ-IT-1 «السيرفرات والاستضافة».
//
// الغرض: تخطيط الاستضافة يبقى مكتوب في مكان واحد ومفحوص، مش معرفة في دماغ حد ولا في تعليقات كود.
// قاعدة المسارات: envguard.ROOTS هو المرجع الوحيد لمجلدات البيانات (هو الحارس اللي بيمنع خلط تيست/برود).
// الملف ده بيضيف اللي الحارس مش عارفه — الدومينات، دور كل بيئة، مجلد النسخ الاحتياطية، وحدود الفحص —
// وبيتحقق إن الاتنين متطابقين في الاتجاهين. أي اختلاف = مشكلة صريحة، مش تحذير.
//
// الاستخدام:
//   const H = require('./hosting');
//   H.verify({ requireHost: true })   // فحص كامل من داخل السيرفر
//   node ops/hosting-check.js --require-host
const fs = require('node:fs');
const path = require('node:path');

const P = 'UJ-IT-1:';
const SPEC_FILE = path.join(__dirname, 'hosting.json');
// ممنوع أي حقل شكله سر في ملف التخطيط — المفاتيح مكانها ops-data/keys مش هنا
const SECRET_KEY_RE = /^(password|passwd|secret|token|api[_-]?key|private[_-]?key|credential|authorization)$/i;
const SECRET_VALUE_RE = /(ghp_[A-Za-z0-9]{20,}|sk_live_[A-Za-z0-9]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|password\s*=\s*\S)/;

function spec(file) {
  const f = file || SPEC_FILE;
  let raw;
  try { raw = fs.readFileSync(f, 'utf8'); } catch (e) {
    const err = new Error(P + ' مفيش ملف تخطيط استضافة: ' + f);
    err.hostingProblems = [err.message];
    throw err;
  }
  let s;
  try { s = JSON.parse(raw); } catch (e) {
    const err = new Error(P + ' ملف التخطيط مش JSON صالح: ' + e.message);
    err.hostingProblems = [err.message];
    throw err;
  }
  const problems = validate(s);
  if (problems.length) {
    const err = new Error(P + ' ملف التخطيط غير صالح:\n  ' + problems.join('\n  '));
    err.hostingProblems = problems;
    throw err;
  }
  return s;
}

function validate(s) {
  const p = [];
  if (!s || typeof s !== 'object' || Array.isArray(s)) return ['الملف مش كائن'];
  const h = s.host || {};
  if (!h.provider) p.push('host.provider ناقص — مين الاستضافة');
  if (!h.home || !/^\/home\/[^/]+$/.test(String(h.home))) p.push('host.home لازم يكون /home/<user>');
  if (!/^\d+\.\d+$/.test(String(h.node_min || ''))) p.push('host.node_min لازم يكون زي 22.13');
  if (!h.timezone) p.push('host.timezone ناقص');
  if (!Number.isInteger(h.http_port_default) || h.http_port_default < 1 || h.http_port_default > 65535) p.push('host.http_port_default لازم يكون بورت صالح');
  if (!Array.isArray(h.services) || !h.services.length) p.push('host.services لازم تكون قايمة الخدمات اللي بتشتغل على السيرفر');
  const envs = s.environments;
  if (!envs || typeof envs !== 'object' || Array.isArray(envs) || !Object.keys(envs).length) p.push('environments فاضي — لازم بيئة واحدة على الأقل');
  for (const [name, m] of Object.entries(envs || {})) {
    if (!m || typeof m !== 'object') { p.push('بيئة ' + name + ': التعريف مش كائن'); continue; }
    if (!m.role) p.push('بيئة ' + name + ': role ناقص — دور البيئة إيه');
    if (!Array.isArray(m.domains) || !m.domains.length) p.push('بيئة ' + name + ': domains فاضية');
    else if (m.domains.some((d) => !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(String(d)))) p.push('بيئة ' + name + ': فيه دومين مش صالح');
    // المسارات مصدرها الحارس — أي محاولة تكتبها هنا ترفض
    for (const k of ['data_dir', 'dataDir', 'code_root', 'codeRoot', 'keys_dir', 'keysDir', 'db_file']) {
      if (m[k] != null) p.push('بيئة ' + name + ': ' + k + ' ممنوع هنا — المسارات بتتكتب في envguard.ROOTS بس');
    }
    if (m.backups_dir && !String(m.backups_dir).startsWith(String(h.home || '') + '/')) p.push('بيئة ' + name + ': backups_dir لازم يكون جوه ' + h.home);
    if (m.tls !== undefined && typeof m.tls !== 'boolean') p.push('بيئة ' + name + ': tls لازم true/false');
  }
  const bad = [];
  (function scan(n, at) {
    if (n == null) return;
    if (Array.isArray(n)) { n.forEach((v, i) => scan(v, at + '[' + i + ']')); return; }
    if (typeof n === 'object') { for (const [k, v] of Object.entries(n)) { if (SECRET_KEY_RE.test(k)) bad.push(at + '.' + k); scan(v, at + '.' + k); } return; }
    if (typeof n === 'string' && SECRET_VALUE_RE.test(n)) bad.push(at + ' (قيمة شكلها سر)');
  })(s, 'hosting');
  if (bad.length) p.push('ممنوع أسرار في ملف التخطيط: ' + bad.join(' · '));
  return p;
}

// التخطيط الكامل: مسارات الحارس + وصف hosting.json، مع تغطية في الاتجاهين
function inventory(opts) {
  const o = opts || {};
  const EG = require('./envguard');
  const s = o.spec || spec(o.specFile);
  const roots = (EG && EG.ROOTS) || {};
  const problems = [];
  const envs = {};
  for (const [name, root] of Object.entries(roots)) {
    const m = s.environments[name];
    if (!m) { problems.push(P + ' بيئة موجودة في الحارس ومش موصوفة في hosting.json: ' + name); continue; }
    envs[name] = Object.assign({ env: name, dataDir: root, keysDir: path.join(root, 'keys') }, m);
  }
  for (const name of Object.keys(s.environments)) {
    if (!roots[name]) problems.push(P + ' بيئة موصوفة في hosting.json ومش موجودة في الحارس: ' + name);
  }
  return { spec: s, environments: envs, problems };
}

// قاعدة التشغيل: على Hostinger الكود جوه /home/<user>/domains/<domain>/... والبيانات في ops-data جنبه
// (نفس القاعدة المكتوبة في hostinger.js — والفحص بيتأكد إنها مطابقة للمعلن)
function dataDirForCodePath(dir) {
  const m = String(dir || '').match(/^(\/home\/[^/]+\/domains\/[^/]+)\//);
  return m ? path.join(m[1], 'ops-data') : null;
}

function envOfCodePath(dir) {
  const EG = require('./envguard');
  return (EG && typeof EG.envOfCode === 'function' && EG.envOfCode(dir || __dirname)) || null;
}

function cmpVer(a, b) {
  const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

function freeMbOf(dir) {
  try { const st = fs.statfsSync(dir); return Math.floor((st.bavail * st.bsize) / 1048576); } catch (e) { return null; }
}

function verify(opts) {
  const o = opts || {};
  const out = { ok: false, onHost: false, env: null, checks: [], problems: [] };
  const add = (name, good, detail) => {
    out.checks.push({ name: name, ok: !!good, detail: detail == null ? '' : String(detail) });
    if (!good) out.problems.push(P + ' ' + name + (detail ? ' — ' + detail : ''));
  };

  let inv;
  try { inv = inventory(o); } catch (e) { out.problems.push(e.message); return out; }
  inv.problems.forEach((msg) => add('تخطيط الاستضافة', false, msg));
  const s = inv.spec;

  // ١) إصدار Node
  const cur = String(o.nodeVersion || process.versions.node);
  add('إصدار Node', cmpVer(cur, s.host.node_min) >= 0, cur + ' · المطلوب ≥ ' + s.host.node_min);

  // ٢) البيئة من مكان الكود — مفيش افتراض لبيئة
  const env = o.env || envOfCodePath(o.codeDir) || null;
  out.env = env;
  out.onHost = !!env;
  if (!env) {
    if (o.requireHost) add('مكان الكود', false, 'الكود مش شغال جوه بيئة معروفة — مفيش افتراض لبيئة');
  } else if (!inv.environments[env]) {
    add('مكان الكود', false, 'البيئة ' + env + ' مش موصوفة في التخطيط');
  } else {
    add('مكان الكود', true, env);
  }

  const meta = env && inv.environments[env] ? inv.environments[env] : null;
  const target = o.target || (meta ? { dataDir: meta.dataDir, backupsDir: meta.backups_dir } : null);

  if (target) {
    // ٣) المسار اللي الكود هيحسبه بنفسه = المسار المعلن
    const derived = dataDirForCodePath(o.codeDir);
    if (derived && meta) {
      add('قاعدة مجلد البيانات', path.resolve(derived) === path.resolve(meta.dataDir),
        'الكود بيحسب ' + derived + ' والمعلن ' + meta.dataDir);
    }
    // ٤) مجلد البيانات موجود وبيتكتب فيه
    let exists = false, writable = false;
    try { exists = fs.existsSync(target.dataDir); } catch (e) {}
    try { fs.accessSync(target.dataDir, fs.constants.W_OK); writable = true; } catch (e) {}
    add('مجلد البيانات', exists && writable,
      target.dataDir + (exists ? '' : ' (مش موجود)') + (writable ? '' : ' (مش قابل للكتابة)'));

    // ٥) المفاتيح مقفولة على المالك
    const keysDir = o.keysDir || (meta ? meta.keysDir : path.join(target.dataDir, 'keys'));
    let kExists = false;
    try { kExists = fs.existsSync(keysDir); } catch (e) {}
    if (!kExists) add('مجلد المفاتيح', false, keysDir + ' (مش موجود)');
    else {
      let mode = 0;
      try { mode = fs.statSync(keysDir).mode & 0o777; } catch (e) {}
      add('مجلد المفاتيح', (mode & 0o077) === 0, keysDir + ' بصلاحية ' + mode.toString(8));
      const open = [];
      try {
        for (const f of fs.readdirSync(keysDir)) {
          const fp = path.join(keysDir, f);
          let st; try { st = fs.statSync(fp); } catch (e) { continue; }
          if (!st.isFile()) continue;
          if ((st.mode & 0o077) !== 0) open.push(f + '=' + (st.mode & 0o777).toString(8));
        }
      } catch (e) {}
      add('ملفات المفاتيح', open.length === 0, open.slice(0, 5).join(' · '));
    }

    // ٦) مساحة القرص
    const free = o.freeMb != null ? Number(o.freeMb) : freeMbOf(target.dataDir);
    const minMb = Number(o.minFreeMb != null ? o.minFreeMb : (s.checks && s.checks.min_free_mb) || 0);
    if (free == null) add('مساحة القرص', false, 'مقدرناش نقيس المساحة في ' + target.dataDir);
    else add('مساحة القرص', free >= minMb, free + ' ميجا متاحة · الحد ' + minMb);

    // ٧) النسخ الاحتياطية (لو البيئة ليها مجلد نسخ)
    const bk = o.backupsDir != null ? o.backupsDir : (meta ? meta.backups_dir : null);
    if (bk) {
      let bOk = false; try { bOk = fs.existsSync(bk); } catch (e) {}
      add('مجلد النسخ الاحتياطية', bOk, bk + (bOk ? '' : ' (مش موجود)'));
    }
  }

  // ٨) المنطقة الزمنية (على السيرفر بس — مطابقة المعلن)
  if (env) {
    const tz = String(o.tz || process.env.TZ || (function () { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return ''; } })());
    add('المنطقة الزمنية', tz === s.host.timezone, tz + ' · المعلن ' + s.host.timezone);
  }

  // ٩) البورت
  const rawPort = o.port != null ? o.port : process.env.PORT;
  const port = rawPort == null || rawPort === '' ? s.host.http_port_default : Number(rawPort);
  add('البورت', Number.isInteger(port) && port > 0 && port <= 65535,
    (rawPort == null || rawPort === '' ? 'افتراضي ' : 'من البيئة ') + port);

  out.ok = out.problems.length === 0;
  return out;
}

module.exports = { SPEC_FILE, spec, validate, inventory, dataDirForCodePath, envOfCodePath, verify, cmpVer };
