'use strict';
// SEC-DB-IN-GIT (قرار محمد M-268 · ١ يناير ٢٠٢٧): مفيش ملف قاعدة بيانات متتبَّع في الريبو.
// data/app.db* اتضافوا في 53faff307 رغم إن .gitignore فيه data/ (اتضافوا بالقوة).
// التيست بيقرا قايمة الملفات المتتبَّعة من git نفسه (مش من القرص — القرص عليه الملفات عادي ومتجاهَلة).
//   node test/sec-no-db-in-git.test.js [root]
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const root = process.argv[2] || path.join(__dirname, '..');
let files = null;
try { files = execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0').filter(Boolean); }
catch (e) { console.log('SKIP: مفيش git في ' + root + ' (نسخة من غير .git) — ' + String(e.message).slice(0, 80)); process.exit(0); }
const bad = files.filter((f) => /\.(db|sqlite|sqlite3)(-wal|-shm|-journal)?$/i.test(f));
// M-276: ملفات runtime بتتولد على السيرفر مكانها مش في الجيت
const runtime = files.filter((f) => /^data\/(\.drill|.*\.log)$/.test(f) || /(^|\/)(stderr|stdout)\.log(\.\d+)?$/.test(f));
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (x ? ' — ' + x : '')); } };
ok(files.length > 100, '١) قايمة الملفات المتتبَّعة اتقرت (' + files.length + ' ملف)');
ok(bad.length === 0, '٢) مفيش ملف قاعدة بيانات متتبَّع', bad.slice(0, 10).join(' · '));
ok(runtime.length === 0, '٢ب) مفيش ملف runtime متتبَّع (data/.drill · data/*.log · stderr.log*)', runtime.slice(0, 10).join(' · '));
const ig = (() => { try { return require('node:fs').readFileSync(path.join(root, '.gitignore'), 'utf8'); } catch (e) { return ''; } })();
ok(/^data\/\*\.db\*$/m.test(ig), '٣) .gitignore فيه data/*.db*');
console.log('\nsec-no-db-in-git: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
