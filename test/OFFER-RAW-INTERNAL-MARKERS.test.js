'use strict';
// ============================================================================
// OFFER-RAW-INTERNAL-MARKERS — الماركر الداخلي الخام (SELF| / DUAL|) مابيوصلش للشاشة.
//   البند: كل عرض كان بيطلع approval_note = "SELF|" زي ما هو في tooltip الاعتماد.
//   الإصلاح: noteText() في public/app.js بتحوّله لكلام مفهوم — والقيمة المخزّنة زي ما هي
//   (approve.js:59/58 بيكتبها، وcompute.js:647 بيقراها لبناء العلم).
//   node test/OFFER-RAW-INTERNAL-MARKERS.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } else { pass++; console.log('✓ ' + l); } };

// الدالة موجودة ومربوطة في المكانين اللي بيعرضوا الاعتماد
ok(/function noteText\(note\)/.test(SRC), 'noteText موجودة في app.js');
const chips = SRC.match(/title: noteText\([td]\.approval_note\)/g) || [];
ok(chips.length === 2, 'شارة صاحب العربية وشارة السواق بيستخدموا noteText', chips.length);
ok(!/title: t\.approval_note \|\| ''/.test(SRC) && !/title: d\.approval_note \|\| ''/.test(SRC), 'مفيش مكان لسه بيعرض approval_note خام');

// سلوك الدالة نفسها — بنستخرجها من المصدر ونشغّلها
const m = SRC.match(/function noteText\(note\) \{[\s\S]*?\n\}/);
ok(!!m, 'الدالة قابلة للاستخراج');
let noteText = null;
if (m) { try { noteText = new Function('return (' + m[0] + ')')(); } catch (e) { noteText = null; } }
ok(typeof noteText === 'function', 'الدالة اتشغلت');
if (typeof noteText === 'function') {
  const self = noteText('SELF|');
  ok(self.indexOf('SELF|') === -1, 'SELF| مابيظهرش', self);
  ok(/اعتماد ذاتي/.test(self), 'SELF| بقى «اعتماد ذاتي — محتاج معتمد تاني»', self);
  const dual = noteText('DUAL|');
  ok(dual.indexOf('DUAL|') === -1 && /المدير التنفيذي/.test(dual), 'DUAL| بقى كلام مفهوم', dual);
  const withTail = noteText('SELF|\n[2026-12-30] اتغيّر بعد القبول: price');
  ok(withTail.indexOf('SELF|') === -1 && /اتغيّر بعد القبول/.test(withTail), 'النص اللي بعد الماركر بيفضل ظاهر', withTail);
  ok(noteText('قبول تحت التكلفة: سببه') === 'قبول تحت التكلفة: سببه', 'الملاحظات العادية زي ما هي');
  ok(noteText(null) === '' && noteText(undefined) === '', 'null/undefined مابيكسروش');
}

// القيمة المخزّنة ماتغيّرتش: approve.js لسه بيكتب الماركر وcompute.js لسه بيقراه
const APPR = fs.readFileSync(path.join(__dirname, '..', 'approve.js'), 'utf8');
const COMP = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
ok(/approval_note = 'SELF\|'/.test(APPR), 'approve.js لسه بيكتب SELF| (التخزين ما اتغيّرش)');
ok(/startsWith\('SELF\|'\)/.test(COMP), 'compute.js لسه بيقرا SELF| للعلم');

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
