'use strict';
// test/uj-mon-stale.test.js — UJ-MON-STALE: عمر قراءة /api/monitor/status.
// العيب: شاشة «حالة الخدمة» بتعرض أرقام القراءة زي ما هي. لو المراقب آخر مرة بعت
// من ٥ ساعات، الأرقام دي مش لحظية — والمستخدم مش هي عارف. اللون التحذيري لازم معاه سبب.
const path = require('node:path');
const MS = require(path.join(__dirname, '..', 'public', 'monitorstatus-ui.js'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const NOW = Date.parse('2026-12-22T08:00:00Z');
const at = (min) => new Date(NOW - min * 60000).toISOString();

// ١) الدوال موجودة (تفشل على الكود القديم اللي مفيهوش الحساب ده)
ok(typeof MS.ageMinutes === 'function', 'ageMinutes موجودة');
ok(typeof MS.readingNote === 'function', 'readingNote موجودة');
ok(MS.STALE_MIN === 60, 'حد «قديم» = ساعة واحدة');

// ٢) عمر القراءة بالدقايق
ok(MS.ageMinutes(at(5), NOW) === 5, 'قراءة من ٥ دقايق = ٥');
ok(MS.ageMinutes(at(300), NOW) === 300, 'قراءة من ٥ ساعات = ٣٠٠ دقيقة');
ok(MS.ageMinutes(null, NOW) === null, 'مفيش قراءة = null مش صفر');
ok(MS.ageMinutes('مش تاريخ', NOW) === null, 'تاريخ غلط = null');
ok(MS.ageMinutes(new Date(NOW + 600000).toISOString(), NOW) === 0, 'تاريخ في المستقبل مبيبقاش سالب');

// ٣) القراءة الحديثة مبتقولش حاجة (مفيش قلق بلا سبب)
ok(MS.readingNote(at(5), NOW) === null, 'قراءة عمرها ٥ دقايق: مفيش تحذير');
ok(MS.readingNote(at(59), NOW) === null, 'قراءة عمرها ٥٩ دقيقة: مفيش تحذير');
ok(MS.readingNote(null, NOW) === null, 'مفيش قراءة: مفيش تحذير');

// ٤) القراءة القديمة بتقول السبب والعمر
const n90 = MS.readingNote(at(90), NOW);
ok(!!n90 && /أقدم من ساعة/.test(n90), 'قراءة عمرها ٩٠ دقيقة: تحذير بسبب واضح', n90);
ok(/قبل 1 ساعة و30 دقيقة/.test(n90), 'السبب فيه العمر بالأرقام زي باقي الشاشة', n90);
ok(MS.ageText(3) === '3 دقايق' && MS.ageText(2) === '2 دقيقة' && MS.ageText(240) === '4 ساعات', 'صيغة الجمع العربية صح', [MS.ageText(3), MS.ageText(2), MS.ageText(240)]);
const n300 = MS.readingNote(at(300), NOW);
ok(/قبل 5 ساعات/.test(n300), '٥ ساعات بتتكتب بالجمع الصح', n300);
ok(/مش لحظية/.test(n300), 'التحذير بيقول إن الأرقام مش لحظية', n300);

// ٥) summary بيطلّع العمر والملاحظة (ولو مفيش، null)
const FIX = require(path.join(__dirname, 'fixtures', 'monitor-status-sample.json'));
const s1 = MS.summary(FIX, NOW);
ok('reading_age_min' in s1 && 'reading_note' in s1, 'summary بيرجّع reading_age_min و reading_note');
ok(typeof s1.reading_age_min === 'number' && s1.reading_age_min >= 60, 'نموذج القراءة القديم بيتحسب قديم (' + s1.reading_age_min + ' دقيقة)');
ok(!!s1.reading_note, 'ونموذج القراءة القديم بيطلع تحذير');

// ٦) الشاشة بترسم التحذير مع السبب
const fs = require('node:fs');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/if \(S2\.reading_note\) box\.appendChild\(h\('div', \{ style: 'color:#B00020;font-weight:700;font-size:12px;margin:0 0 8px' \}, '⚠ ' \+ S2\.reading_note\)\)/.test(APP), 'شاشة حالة الخدمة بتعرض السبب مع اللون');

console.log('\nuj-mon-stale: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
