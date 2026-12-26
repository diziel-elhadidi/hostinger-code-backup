'use strict';
/* ============================================================================
   postdeploy-shell.js — حارس توصيل موديولات الواجهة بعد كل نشر/إعادة تشغيل
   ----------------------------------------------------------------------------
   الاستضافة بتستبدل مجلد التطبيق مع كل نشر (زي ما هو مكتوب في hostinger.js)،
   فممكن index.html يرجع من غير وسوم الموديولات، أو الملفات نفسها تغيب.
   الموديول ده بيرجّعهم — idempotent، مابيعملش حاجة لو كله تمام، ومابيرميش خطأ
   أبدًا (الإقلاع أهم من التوصيل).

   الاستخدام:
     require('./postdeploy-shell').ensure(__dirname)   // من hostinger.js
     node postdeploy-shell.js [appDir]                 // يدوي
   ============================================================================ */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// مهم: عملية التطبيق على الاستضافة تعمل بـ HOME = مجلد الدومين، لا /home/<user>،
// فنحدد مسار الحزمة من /etc/passwd (userInfo) لا من os.homedir().
const USERHOME = (() => { try { return os.userInfo().homedir; } catch (_) { return '/home/' + (process.env.USER || ''); } })();
const BUNDLE = process.env.DZ_SHELL_BUNDLE || [
  path.join(USERHOME, 'dashboard-shell-modules-20261209'),
  path.join(os.homedir(), 'dashboard-shell-modules-20261209'),
  path.join(__dirname, '..', 'dashboard-shell-modules-20261209'),
].find((p) => { try { return fs.existsSync(path.join(p, 'files')); } catch (_) { return false; } }) || path.join(USERHOME, 'dashboard-shell-modules-20261209');
const LOG_DIR = (() => { try { return path.join(USERHOME, 'dashboard-shell-modules-20261209'); } catch (_) { return '/tmp'; } })();
// ٢٦ ديسمبر ٢٠٢٦ (قرار محمد 263318277): النسخ للجذر بس للملفات اللي لسه موجودة في الجذر.
// اللي الريبو نقله أو شاله مابيتنسخش تاني: deficitview.js · roomview.css · tech-table.js · tech-table.css
// بقوا في public/ (والسيرفر بيخدمهم من هناك)، و prayer.js بقى في templates/prayer.js.
const FILES = ['agentroom.js', 'clientroom.js', 'ownerroom.js', 'liccalc.js'];
const HEAD = [
  ['roomview.css', '<link rel="stylesheet" href="/roomview.css?v=1">'],
  ['tech-table.css', '<link rel="stylesheet" href="/tech-table.css?v=c064d3ed">'],
  ['tech-table.js', '<script src="/tech-table.js?v=87dcf984" defer></script>'],
];
const PRE_APP = [
  ['agentroom.js', '<script src="/agentroom.js?v=2"></script>'],
  ['clientroom.js', '<script src="/clientroom.js?v=2"></script>'],
];
const POST_APP = [
  ['ownerroom.js', '<script src="/ownerroom.js?v=1"></script>'],
  ['liccalc.js', '<script src="/liccalc.js?v=1"></script>'],
  ['deficitview.js', '<script src="/deficitview.js?v=093ea27ab3"></script>'],
];
const END = [['prayer.js', '<script src="/prayer.js?v=4" defer></script>']];
const ALL = HEAD.concat(PRE_APP, POST_APP, END);

const present = (s, name) => new RegExp('(?:src|href)="[^"]*/' + name.replace(/\./g, '\\.') + '(?:\\?[^"]*)?"').test(s);
const insertBefore = (s, anchor, tags) => { const i = s.indexOf(anchor); return i < 0 ? null : s.slice(0, i) + tags + s.slice(i); };

function log(line) {
  const line2 = new Date().toISOString() + ' ' + line + '\n';
  try { fs.appendFileSync(path.join(BUNDLE, 'apply.log'), line2); return; } catch (_) {}
  try { fs.appendFileSync(path.join(LOG_DIR, 'postdeploy-shell.log'), line2); } catch (_) {}
}

function ensure(appDir) {
  const out = { changed: false, actions: [] };
  try {
    const PUB = path.join(appDir, 'public');
    const idx = path.join(PUB, 'index.html');
    if (!fs.existsSync(idx)) { log('SKIP: no index.html in ' + PUB); return out; }

    // ١. الملفات الناقصة
    for (const f of FILES) {
      const dst = path.join(PUB, f);
      if (!fs.existsSync(dst)) {
        const src = path.join(BUNDLE, 'files', f);
        if (fs.existsSync(src)) { fs.copyFileSync(src, dst); out.actions.push('restored ' + f); }
        else out.actions.push('MISSING source ' + f);
      }
    }

    // ٢. الوسوم في الـshell
    let s = fs.readFileSync(idx, 'utf8');
    const before = s;
    const missing = ALL.filter(([n]) => !present(s, n));
    const missNames = missing.map((x) => x[0]);
    if (missing.length) {
      const head = HEAD.filter(([n]) => missNames.indexOf(n) >= 0).map((x) => x[1]);
      if (head.length) {
        const i = s.indexOf('<link rel="stylesheet" href="/identity-tokens.css');
        if (i >= 0) { const j = s.indexOf('>', i); s = s.slice(0, j + 1) + '\n' + head.join('\n') + s.slice(j + 1); }
        else s = insertBefore(s, '</head>', head.join('')) || s;
      }
      const pre = PRE_APP.filter(([n]) => missNames.indexOf(n) >= 0).map((x) => x[1]).join('');
      if (pre) s = insertBefore(s, '<script src="/app.js', pre) || insertBefore(s, '</body>', pre) || s;
      const post = POST_APP.filter(([n]) => missNames.indexOf(n) >= 0).map((x) => x[1]).join('');
      if (post) s = insertBefore(s, '<script src="/declog.js', post) || insertBefore(s, '</body>', post) || s;
      const end = END.filter(([n]) => missNames.indexOf(n) >= 0).map((x) => x[1]).join('');
      if (end) s = insertBefore(s, '</body>', end) || s;
    }
    if (s !== before) {
      try { fs.copyFileSync(idx, idx + '.bak-postdeploy-' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15)); } catch (_) {}
      fs.writeFileSync(idx, s);
      out.actions.push('wired ' + missing.length + ' refs');
    }

    if (out.actions.length) { out.changed = true; log('CHANGED ' + appDir + ' :: ' + out.actions.join(', ')); }
    try { fs.writeFileSync(path.join(BUNDLE, 'last-check.txt'), new Date().toISOString() + '  ' + appDir + '  changed=' + out.changed + '\n'); } catch (_) {}
  } catch (e) {
    out.error = String((e && e.message) || e);
    log('ERROR ' + out.error);
  }
  return out;
}

module.exports = { ensure, FILES, ALL };

if (require.main === module) {
  const dir = process.argv[2] || __dirname;
  const r = ensure(dir);
  console.log(JSON.stringify(r, null, 2));
}
