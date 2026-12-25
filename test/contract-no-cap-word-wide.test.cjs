'use strict';
// ============================================================================
// CONTRACT-NO-CAP-WORD-WIDE — البوابة لازم تمسك سطر سقف مدسوس في أي مدخل ترجمة
//
// العيب اللي حصل فعلًا (٢٥ ديسمبر): `public/i18n-en.js:18077` كان فيه «وبسقف المسؤولية
// المتفق عليه» / "the agreed liability cap" في مدخل مش تابع لنص البوليصة، والبوابة
// كانت بتفحص سطور «ديزل وسيط شحن» بس — فالسطر عدّى.
//
// التيست ده بيبني نسخة من الشجرة في مجلد مؤقت، بيأكد إن البوابة سليمة على النسخة الأصلية،
// وبعدين بيحقن سطر سقف في الترجمة (مش نص بوليصة) وبيتأكد إن البوابة **بترفض** وتقول ملف:سطر.
//
//   node test/contract-no-cap-word-wide.test.cjs
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const REPO = path.join(__dirname, '..');
const GATE = path.join(REPO, 'test', 'contract-no-cap-word-272.test.js');
const FILES = ['templates/legal/terms.html', 'docs/contracts/AGR-C-v4.md', 'docs/contracts/AGR-S-v3.md', 'meta.js', 'public/i18n-en.js', 'i18n/catalog.json', 'bol.js', 'docsen.js'];

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-nocap-'));
for (const f of FILES) {
  const dst = path.join(ROOT, f);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  try { fs.copyFileSync(path.join(REPO, f), dst); } catch (e) { console.log('(تعذر نسخ ' + f + ': ' + e.message + ')'); }
}
const run = () => spawnSync(process.execPath, [GATE, ROOT, '--gate'], { encoding: 'utf8' });

// (١) النسخة الأصلية: البوابة سليمة
const a = run();
ok(a.status === 0, '(١) النسخة الأصلية بتعدي (hits=0)', (a.stdout || '').trim().split('\n').slice(-2).join(' | '));

// (٢) حقن سطر سقف في الترجمة — مدخل عادي مش نص بوليصة
const i18n = path.join(ROOT, 'public', 'i18n-en.js');
const before = fs.readFileSync(i18n, 'utf8');
const injected = '  "ملاحظة قانونية":"مسؤولية الشركة محدودة وبسقف المسؤولية المتفق عليه",';
fs.writeFileSync(i18n, before.replace(/\n?$/, '\n') + injected + '\n');
const b = run();
const out = String(b.stdout || '') + String(b.stderr || '');
ok(b.status === 1, '(٢) سطر سقف مدسوس = البوابة بترفض (exit 1)', (b.stdout || '').trim().split('\n').slice(-2).join(' | '));
ok(/public\/i18n-en\.js:\d+/.test(out), '(٢) الرسالة بتقول ملف:سطر', out.split('\n').filter((l) => l.includes('i18n-en')).slice(0, 2).join(' | '));
ok(/سقف المسؤولية/.test(out), '(٢) الرسالة بتسمّي العبارة نفسها', out.split('\n').filter((l) => l.includes('بسقف')).slice(0, 1).join(''));

// (٣) صيغة إنجليزية برضه
fs.writeFileSync(i18n, before.replace(/\n?$/, '\n') + '  "note":"subject to the agreed liability cap",\n');
const c = run();
ok(c.status === 1 && /liability cap/.test(String(c.stdout || '')), '(٣) صيغة إنجليزية للحد بترفض كمان', (c.stdout || '').trim().split('\n').slice(-2).join(' | '));

// (٤) «declared value» لوحدها مش سقف (حقل تأمين) — متبلّغش غلط
fs.writeFileSync(i18n, before);
const d = run();
ok(d.status === 0, '(٤) «القيمة المعلنة» كحقل تأمين مش سقف ومابتوقفش البوابة', (d.stdout || '').trim().split('\n').slice(-2).join(' | '));

try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (e) { }
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
