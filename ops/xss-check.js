'use strict';
// ops/xss-check.js — فحص PROD-XSS-LIVE على أي شجرة أو أي كوميت (٢٢ ديسمبر ٢٠٢٦).
// شرط الإقفال في «خطة البناء»: النشر على برود + dzSafeHtml > ٠ في الـbundle الجديد.
// مفيش قواعد مكررة هنا: الفحص الفعلي بيتنفّذ بـscripts/lint-innerhtml.js نفسه (مصدر واحد للحقيقة)،
// عشان قاعدة الـlint لو اتغيرت السكربت ما يفضلش شايل نسخة قديمة منها.
//
//   node ops/xss-check.js --dir /path/to/nodejs        # شجرة منشورة
//   node ops/xss-check.js --ref fd8acd8aff             # كوميت في الريبو
//   node ops/xss-check.js --ref 928480e6 --strict      # exit 1 لو لسه مكشوف
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const argv = process.argv.slice(2);
const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const dir = get('--dir'), ref = get('--ref'), strict = argv.includes('--strict');
if (!dir && !ref) { console.error('usage: node ops/xss-check.js --dir PATH | --ref SHA [--strict]'); process.exit(2); }

let src = null, label = '';
if (dir) {
  const p = path.join(dir, 'public', 'app.js');
  if (!fs.existsSync(p)) { console.error('مفيش public/app.js في ' + dir); process.exit(2); }
  src = fs.readFileSync(p, 'utf8'); label = p;
} else {
  try { src = execFileSync('git', ['show', ref + ':public/app.js'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); }
  catch (e) { console.error('مش قادر أقرا public/app.js من ' + ref + ': ' + e.message); process.exit(2); }
  label = ref + ':public/app.js';
}

// نجمع نسخة مؤقتة بالشكل اللي الـlint بيفهمه (public/app.js + scripts/lint-innerhtml.js) ونشغّله عليها
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xsscheck-'));
fs.mkdirSync(path.join(tmp, 'public'), { recursive: true });
fs.mkdirSync(path.join(tmp, 'scripts'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'public', 'app.js'), src);
fs.copyFileSync(path.join(__dirname, '..', 'scripts', 'lint-innerhtml.js'), path.join(tmp, 'scripts', 'lint-innerhtml.js'));
let lintOut = '', lintCode = 0;
try { lintOut = execFileSync(process.execPath, [path.join(tmp, 'scripts', 'lint-innerhtml.js')], { cwd: tmp, encoding: 'utf8' }); }
catch (e) { lintOut = String(e.stdout || ''); lintCode = 1; }
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}

const dz = (src.match(/dzSafeHtml/g) || []).length;
const summary = (/lint-innerhtml: .*/.exec(lintOut) || [''])[0];
const ok = lintCode === 0 && dz > 0;
console.log('XSS-CHECK ' + label);
console.log('  ' + (summary || 'lint مامشيش'));
console.log('  dzSafeHtml: ' + dz);
for (const ln of lintOut.split('\n')) if (/^✗/.test(ln)) console.log('  ' + ln);
console.log(ok ? '  النتيجة: نضيف (dzSafeHtml موجود ومفيش مخالفة lint)' : '  النتيجة: لسه مكشوف — ' + (dz === 0 ? 'مفيش dzSafeHtml' : '') + (lintCode ? ' وفيه مخالفات' : ''));
process.exit(strict && !ok ? 1 : 0);
