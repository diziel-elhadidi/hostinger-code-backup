'use strict';
// ============================================================================
// ARCHIVE-NAME-COLLISION — نسختين في نفس الدقيقة = ملفين، مش ملف واحد
//
// العيب: اسم الأرشيف `dz-<يوم>-<ساعة:دقيقة>.dzbk` (backuparchive.js). نسختين في نفس الدقيقة
// التانية بتكتب على الأولى — والنسخة الأولى بتضيع في السكوت (البناء «نجح» والملف القديم راح).
//
// بعد: archiveName() بيتأكد إن الاسم مش موجود قبل الاستخدام، ولو موجود بياخد -2 · -3 …
// التيست بيحاكي دقيقتين متتاليتين بنفس اليوم/الدقيقة: تلات نداءات = تلات أسماء مختلفة،
// والملف الأول مابيتغيّرش محتواه.
//
//   node test/archive-name-collision.test.cjs
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-arch-name-'));
fs.writeFileSync(path.join(DIR, '.drill'), new Date().toISOString());
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
const stub = (rel, exports) => { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; } catch (e) { } };
stub('../envguard', { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('../procsafe', { alert: () => { }, note: () => { }, warn: () => { } });

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

let BA = null;
try { BA = require('../backuparchive'); } catch (e) { console.log('✗ تحميل backuparchive — ' + e.message); }
const nameOf = (d, day, hm) => (BA && typeof BA.archiveName === 'function') ? BA.archiveName(d, day, hm) : null;

const A = path.join(DIR, 'backups-archive');
fs.mkdirSync(A, { recursive: true });

// (١) الدالة موجودة
ok(!!nameOf(A, '2026-12-25', '1830'), '(١) archiveName موجودة وبترجّع اسم');

// (٢) أول نسخة في الدقيقة
const n1 = nameOf(A, '2026-12-25', '1830');
ok(n1 === 'dz-2026-12-25-1830.dzbk', '(٢) النسخة الأولى بالاسم المعتاد', n1);
if (n1) fs.writeFileSync(path.join(A, n1), 'COPY-ONE');

// (٣) تاني نسخة في نفس الدقيقة = اسم مختلف
const n2 = nameOf(A, '2026-12-25', '1830');
ok(!!n2 && n2 !== n1, '(٣) تاني نسخة في نفس الدقيقة اسمها مختلف', n2);
if (n2) fs.writeFileSync(path.join(A, n2), 'COPY-TWO');

// (٤) تالت نسخة كذلك
const n3 = nameOf(A, '2026-12-25', '1830');
ok(!!n3 && n3 !== n1 && n3 !== n2, '(٤) تالت نسخة اسمها مختلف برضه', n3);

// (٥) النسخة الأولى ما اتداستش
let one = null;
try { one = fs.readFileSync(path.join(A, n1), 'utf8'); } catch (e) { one = null; }
ok(one === 'COPY-ONE', '(٥) محتوى النسخة الأولى زي ما هو (مفيش دهس)', one);

// (٦) أرشيف مختلف الدقيقة لسه بياخد الاسم المعتاد
const n4 = nameOf(A, '2026-12-26', '0900');
ok(n4 === 'dz-2026-12-26-0900.dzbk', '(٦) دقيقة تانية = الاسم المعتاد', n4);

// (٧) build() بيستخدم الدالة دي فعلًا (مش الاسم القديم)
let src = '';
try { src = fs.readFileSync(path.join(__dirname, '..', 'backuparchive.js'), 'utf8'); } catch (e) { src = ''; }
// ٢٥ ديسمبر ٢٠٢٦: السلوك اتغيّر بقصد في فرع ARCHIVE-NAME-COLLISION — build() بياخد الاسم من reserveName
// (dz-YYYYMMDD-HHMM-6hex مع حجز wx) بدل archiveName. الاتنين بيمنعوا التصادم؛ reserveName هو الأحدث والمعتمد.
ok(/reserveName\(day, hm\)/.test(src) && /function reserveName\(/.test(src), '(٧) build() بياخد الاسم من reserveName (السلوك الجديد)');
ok(/function archiveName\(/.test(src), '(٧-ب) archiveName لسه موجودة للتوافق');
ok(!/const name = `dz-\$\{day\}-\$\{hm\}\.dzbk`/.test(src), '(٧) الاسم القديم بالدقيقة اتشال');

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
// ٢٥ ديسمبر ١١:٣٢م (مراجعة كلود): reserveName هي الدالة المستخدمة فعليًا — استدعاءين في نفس الدقيقة لازم يدّوا اسمين مختلفين.
{
  const BA2 = (() => { try { return require('../backuparchive'); } catch (e) { return null; } })();
  if (BA2 && typeof BA2.reserveName === 'function') {
    try { fs.mkdirSync(path.join(process.env.DATA_DIR || '', 'backups-archive'), { recursive: true }); } catch (e) {}   // reserveName بيحجز ملف بـwx جوه المجلد
    const d1 = BA2.reserveName('2026-12-25', '1830');
    const d2 = BA2.reserveName('2026-12-25', '1830');
    ok(!!d1 && !!d2 && d1.name !== d2.name, '(٨) استدعاءين لنفس الدقيقة ⇒ اسمين مختلفين', [d1 && d1.name, d2 && d2.name]);
  } else ok(false, '(٨) reserveName مش مصدّرة من backuparchive', typeof (BA2 && BA2.reserveName));
}
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
