'use strict';
// test/uj-sec-01-no-pusher-secrets.test.js — UJ-SEC-01 «تدوير مفاتيح Pusher» (C-UJ-SEC-01)
// المفاتيح اتكشفت في لقطة قديمة (33c367a80 · diziel.com/public_html/{newapi,test}/PUSHER_SETUP_COMPLETE.md:8-9
// وملفات تعليمات فلاتر). الكود الحالي مابيستخدمش Pusher خالص. التيست ده حارس: أي مفتاح/سر Pusher
// يرجع لملف متتبّع في الشجرة = فشل، والمفتاح نفسه مش مكتوب هنا (بنمسك الشكل مش القيمة).
//   node test/uj-sec-01-no-pusher-secrets.test.js [مجلد]   — المجلد الافتراضي جذر الريبو
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (x ? ' :: ' + x : '')); } };

const PATTERNS = [
  /PUSHER_(APP_)?SECRET\s*[:=]\s*['"]?[0-9a-f]{16,}/i,
  /PUSHER_(APP_)?KEY\s*[:=]\s*['"]?[0-9a-f]{16,}/i,
  /pusher(Key|Secret|AppKey|AppSecret)\s*=\s*['"][0-9a-f]{16,}['"]/i,
  /App (Key|Secret)\s*:\s*[0-9a-f]{16,}/i,
  /apiKey\s*:\s*['"][0-9a-f]{20}['"][\s\S]{0,80}cluster/i,
];
const hit = (txt) => PATTERNS.findIndex((re) => re.test(txt));

// ١) الماسك بيشتغل فعلًا (عينة مصطنعة — مش مفتاح حقيقي)
const fake = 'PUSHER_APP_SECRET=' + 'ab12'.repeat(5);
ok('الماسك بيمسك سر Pusher مكتوب', hit(fake) >= 0);
ok('الماسك مابيمسكش القالب الفاضي', hit('PUSHER_APP_SECRET=your_pusher_app_secret') < 0 && hit("'secret' => env('PUSHER_APP_SECRET')") < 0);

// ٢) كل الملفات المتتبّعة (أو كل ملفات المجلد لو مش ريبو)
let files = [];
try { files = execFileSync('git', ['-C', ROOT, 'ls-files', '-z', '--cached'], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0').filter(Boolean); }
catch (e) { const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => x.isDirectory() ? (x.name === '.git' || x.name === 'node_modules' ? [] : walk(path.join(d, x.name))) : [path.relative(ROOT, path.join(d, x.name))]); files = walk(ROOT); }
const SELF = path.relative(ROOT, __filename);
const found = [];
for (const f of files) {
  if (f === SELF) continue;
  const p = path.join(ROOT, f);
  let st; try { st = fs.statSync(p); } catch (e) { continue; }
  if (!st.isFile() || st.size > 4 << 20) continue;
  let txt; try { txt = fs.readFileSync(p, 'utf8'); } catch (e) { continue; }
  if (!/pusher|PUSHER|App Secret|App Key/.test(txt)) continue;
  const lines = txt.split('\n');
  lines.forEach((l, i) => { const k = hit(l + (lines[i + 1] || '')); if (k >= 0) found.push(f + ':' + (i + 1) + ' (شكل ' + k + ')'); });
}
ok('مفيش مفتاح أو سر Pusher في أي ملف متتبّع (' + files.length + ' ملف)', found.length === 0, found.slice(0, 10).join(' · '));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
