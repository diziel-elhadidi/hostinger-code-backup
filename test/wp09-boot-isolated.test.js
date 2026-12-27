'use strict';
// ============================================================================
// WP-09 (عزل) — البوت في مجلد عشوائي، والحتمية بالاسم.
//
//   node test/wp09-boot-isolated.test.js
//
// التيست الأصلي (wp09-trip-assignment.test.js) بيعمل قاعدته في .wp09data جوه الشجرة، فأي رانين
// متوازيين بيتخانقوا على نفس المجلد. **التيست الأصلي ما اتلمسش** — ده تيست جديد بيقيس حاجة واحدة:
// نفس الشجرة + مجلدين عشوائيين مختلفين = نفس مجموعة الجداول بالاسم (حتمية بالاسم، قاعدة ٢).
// ============================================================================
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MARK = 'WP09_BOOT_JSON ';
const ROOT = path.join(__dirname, '..');

// ---------- وضع الولد: بوت واحد في المجلد اللي اتبعتله ----------
if (process.env.WP09_DIR) {
  const c = require('./_wp09-common');
  const out = c.bootIn(process.env.WP09_DIR);
  process.stdout.write(MARK + JSON.stringify(out) + '\n');
  process.exit(0);
}

// ---------- الأب ----------
const T = { pass: 0, fail: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; console.log('✓ ' + name); } else { T.fail.push(name); console.log('✗ ' + name + (extra ? ' :: ' + extra : '')); } };
const C = require('./_wp09-common');

function boot(dir) {
  const r = spawnSync(process.execPath, [__filename], { encoding: 'utf8', timeout: 300000, env: Object.assign({}, process.env, { WP09_DIR: dir }) });
  const line = (r.stdout || '').split('\n').filter((l) => l.startsWith(MARK)).pop();
  if (!line) return { error: 'مفيش سطر نتيجة (exit=' + r.status + ') ' + String(r.stderr || '').slice(-400) };
  return JSON.parse(line.slice(MARK.length));
}

const made = [];
const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wp09-boot-')); made.push(d); return d; };
const d1 = mk();
const d2 = mk();
ok('مجلدين عشوائيين مختلفين', d1 !== d2, d1 + ' / ' + d2);
ok('المجلد بره الشجرة (مش .wp09data جوه الريبو)', !d1.startsWith(ROOT + path.sep) && !d2.startsWith(ROOT + path.sep), d1);

const a = boot(d1);
const b = boot(d2);
ok('البوت الأول عمل قاعدة', !a.error && a.count > 500, a.error || ('count=' + a.count));
ok('البوت التاني عمل قاعدة', !b.error && b.count > 500, b.error || ('count=' + b.count));
ok('كل بوت كتب في مجلده هو', a.dir === d1 && b.dir === d2, (a.dir || '?') + ' / ' + (b.dir || '?'));

const setA = (a.tables || []).join(',');
const setB = (b.tables || []).join(',');
ok('نفس مجموعة الجداول بالاسم في المجلدين (حتمية)', setA !== '' && setA === setB, 'A=' + (a.count || 0) + ' B=' + (b.count || 0));

const missA = C.SCHEMABOOT61.filter((t) => !(a.tables || []).includes(t));
const missB = C.SCHEMABOOT61.filter((t) => !(b.tables || []).includes(t));
ok('الـ٦١ جدول بتوع schemaboot موجودين كلهم في الأول', missA.length === 0, missA.join(','));
ok('الـ٦١ جدول بتوع schemaboot موجودين كلهم في التاني', missB.length === 0, missB.join(','));

const leaked = made.filter((d) => !fs.existsSync(d));
ok('كل بوت كتب جوّه مجلده (المجلدات موجودة قبل التنضيف)', leaked.length === 0, leaked.join(','));
for (const d of made) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {} }
const left = made.filter((d) => fs.existsSync(d));
ok('المجلدات المؤقتة اتمسحت بعد التيست', left.length === 0, left.join(','));

console.log('\n' + (T.fail.length ? ('FAILED — ✓' + T.pass + ' ✗' + T.fail.length) : ('PASSED — ✓' + T.pass + ' ✗0')));
process.exit(T.fail.length ? 1 : 0);
