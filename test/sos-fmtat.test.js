'use strict';
// ============================================================================
// test/sos-fmtat.test.js — شاشة الطوارئ #/sos كانت بترمي ReferenceError
//
// العيب: public/app.js بينادي fmtAt في مستوى الموديول (sosWhen + خط زمني + خريطة)،
// لكن fmtAt كانت معرّفة جوه notesSection بس، فالشاشة كانت بتقع أول ما ترسم.
// الإصلاح: fmtAt اتعرفت على مستوى الموديول جنب باقي دوال التنسيق، والنسخة الداخلية اتشالت.
//
// الاختبار بينفّذ سطور الكود الحقيقية من public/app.js (مش بيقروا ويقارنوا نص):
//   node test/sos-fmtat.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const LINES = APP.split('\n');
const lineStarts = (p) => LINES.filter((l) => l.startsWith(p));
const defLines = lineStarts('const fmtAt = ');
const sosLines = lineStarts('const sosWhen = ');

// ١) فيه تعريف واحد بس لـfmtAt على مستوى الموديول (مفيش نسخة داخلية مكررة)
ok(defLines.length === 1, 'fmtAt معرّفة مرة واحدة على مستوى الموديول', 'عدد التعريفات: ' + defLines.length);
ok(sosLines.length === 1, 'sosWhen موجودة على مستوى الموديول', 'عدد: ' + sosLines.length);

// ٢) مفيش استخدام لـfmtAt قبل سطر تعريفها (مشكلة TDZ لو حصل)
const defIdx = LINES.findIndex((l) => l.startsWith('const fmtAt = '));
const uses = [];
LINES.forEach((l, i) => { if (l.includes('fmtAt(') && !l.startsWith('const fmtAt =')) uses.push(i + 1); });
ok(defIdx > -1 && uses.every((u) => u > defIdx + 1), 'كل استخدامات fmtAt بعد تعريفها', 'تعريف: ' + (defIdx + 1) + ' · أول استخدام: ' + uses[0]);

// ٣) تنفيذ: الكود الحقيقي بيرسم وقت عربي/إنجليزي من غير كسر
function run(withDef, lang) {
  const sandbox = { L10N: { lang: lang || 'ar' }, Intl, Date };
  vm.createContext(sandbox);
  const code = (withDef ? defLines[0] + '\n' : '') + sosLines[0] + '\nglobalThis.__out = sosWhen;';
  vm.runInContext(code, sandbox);
  return sandbox.__out;
}
let ar;
try { ar = run(true, 'ar'); ok(true, 'تحميل fmtAt + sosWhen من الكود الحقيقي'); }
catch (e) { ok(false, 'تحميل fmtAt + sosWhen من الكود الحقيقي', e.message); }

if (ar) {
  const when = ar('2026-12-20T00:30:00Z');
  ok(typeof when === 'string' && when.length > 5, 'sosWhen بترجّع وقت منسّق', JSON.stringify(when));
  ok(/(20|٢٠)/.test(when) && /:/.test(when), 'الوقت فيه اليوم والساعة', JSON.stringify(when));
  ok(ar(null) === '—' && ar('') === '—', 'قيمة فاضية بترجّع شرطة مش كسر');
  const en = run(true, 'en');
  ok(typeof en('2026-12-20T00:30:00Z') === 'string' && en('2026-12-20T00:30:00Z').length > 5, 'بترسم بالإنجليزي كمان');
}

// ٤) إثبات إن العيب كان حقيقي: نفس السطر من غير تعريف fmtAt بيرمي ReferenceError
let threw = null;
try { run(false, 'ar')('2026-12-20T00:30:00Z'); } catch (e) { threw = e; }
ok(threw && threw.name === 'ReferenceError', 'من غير تعريف fmtAt: ReferenceError (ده اللي كان بيحصل في الشاشة)', threw ? threw.message : 'ما رمتش خطأ');

// ٥) الشاشة نفسها بتستخدم الدالة: sosWhen جوه صفحة الطوارئ + الخط الزمني
ok(/sosWhen\(r\.arrived_at\)/.test(APP), 'قائمة الطوارئ بتستخدم sosWhen على arrived_at');
ok(/fmtAt\(cur\.started_at\)/.test(APP) || /fmtAt\(cur\.started_at\)/.test(APP), 'الخط الزمني بيستخدم fmtAt على started_at');

console.log(fails ? `\nFAILED=${fails}` : '\nALL PASS');
process.exit(fails ? 1 : 0);
