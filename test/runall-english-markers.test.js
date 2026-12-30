'use strict';
// HARNESS-ENGLISH-OK-MARKERS — عدّاد run-all لازم يشوف التيستات اللي بتطبع `ok`/`x` بالإنجليزي.
// قبل الإصلاح: تيست فيه ١٢ `ok` و٠ `x` كان بيتسجل ✓0 ✗0 في جدول run-all (زي uj-form-01-typebox-keep).
const fs = require('node:fs'), path = require('node:path');
const { countMarks } = require('./_marks');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

// ١) علامات إنجليزي (نفس شكل 338/477) بتتعدّ
{
  const out = 'ok موظف عدّت مهلته\nok حساب عليه تطبيق توثيق\nok ومهلة مش مطبقة عليه أصلاً\nx حالة فاشلة\n';
  const m = countMarks(out);
  ok(m.pass === 3, 'HARNESS-ENGLISH-OK-MARKERS: ثلاث `ok` إنجليزي بيتعدّوا ناجح', m);
  ok(m.fail === 1, 'HARNESS-ENGLISH-OK-MARKERS: `x ` إنجليزي بيتعدّ فاشل', m);
}

// ٢) علامات عربي (✓/✗) لسه بتتعدّ زي الأول — مفيش تراجع
{
  const m = countMarks('✓ واحد\n✗ اتنين\n✓ تلاتة\n');
  ok(m.pass === 2 && m.fail === 1, 'HARNESS-ENGLISH-OK-MARKERS: العدّاد العربي ما اتغيّرش', m);
}

// ٣) اللي مش في أول السطر مبيتعدّش (كلمة x جوه جملة أو ok لوحده مش علامة)
{
  const m = countMarks('text x here\n  ok indented\nok\n');
  ok(m.pass === 0 && m.fail === 0, 'HARNESS-ENGLISH-OK-MARKERS: `x` في وسط سطر أو `ok` لوحده مش علامة', m);
}

// ٤) تيست حقيقي في الشجرة بيستخدم الصيغة دي — نفس التيست اللي العدّاد القديم كان أعمى عنه
{
  const src = fs.readFileSync(path.join(__dirname, '338-twofa-grace.test.js'), 'utf8');
  ok(/console\.log\('ok ' \+ l\)/.test(src), 'HARNESS-ENGLISH-OK-MARKERS: 338-twofa-grace بيطبع `ok ` (الصيغة اللي العدّاد كان بيغفلها)');
}

// ٥) run-all نفسه بقى بياخد العدّاد من _marks (مش بيعد ✓/✗ بالإيد)
{
  const ra = fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8');
  ok(/require\(['"]\.\/_marks['"]\)/.test(ra), 'HARNESS-ENGLISH-OK-MARKERS: run-all.js بيستورد _marks');
  ok(!/const pass = \(out\.match\(\/✓\/g\)/.test(ra), 'HARNESS-ENGLISH-OK-MARKERS: العدّ اليدوي العربي اتشال من run-all.js');
}

console.log('\nrunall-english-markers: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
