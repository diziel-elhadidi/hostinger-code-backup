'use strict';
// ============================================================================
// WIZ-SCOPE-NO-DECL-AFTER-RETURN (١ يناير ٢٠٢٧) — عيب من الفحص على البناء:
//   زر الإرسال ميت بـ`valEn is not defined`. السبب: `valEn` اتعرفت **جوه** `stepMissing`
//   **بعد** `return _out;` — يعني كود ميت في نطاق مقفول، و`reviewNodes` (خطوة ٦) مش شايفها.
//   الحارس ده بيمنع الصنف كله: أي تعريف `const/let/function` جوه دالة **بعد** `return` على نفس
//   مستوى الأقواس = تعريف ميت. ولازم الدوال المستخدمة في المراجعة تكون معرّفة قبلها.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const R = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

const src = fs.readFileSync(path.join(R, 'public', 'app.js'), 'utf8');
const L = src.split('\n');

// ---------- ١) مفيش تعريف ميت بعد return جوه أي دالة ----------
// بنمشي سطر بسطر ونعد الأقواس؛ لو شفنا `return` على عمق d، أي `const|let|function` بنفس العمق بعده
// (قبل ما العمق ينزل تحت d) = كود ميت.
function deadDecls(lines) {
  const out = [];
  let depth = 0;
  const returnedAt = new Map();   // depth -> line index of return
  const seenStmt = new Map();     // depth -> فيه statements قبل كده؟ (الدالة المعطّلة بـreturn أول سطر مش عيب)
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const trimmed = ln.trim();
    const before = depth;
    for (const ch of ln) { if (ch === '{') depth++; else if (ch === '}') depth--; }
    if (depth > before) for (const d of [...seenStmt.keys()]) if (d >= depth) seenStmt.delete(d);   // بلوك جديد = صفحة جديدة
    // التعريفات على نفس مستوى العمق بعد return
    if (/^(const|let|var|function)\s+[A-Za-z_$]/.test(trimmed)) {
      for (const [d, ri] of returnedAt) if (d === before) out.push({ line: i + 1, decl: trimmed.slice(0, 60), afterReturnLine: ri + 1 });
    }
    // return شرطي (جوه if على سطر واحد) مابيقتلش اللي بعده — بنعلّم بس الـreturn المطلق
    // return أول سطر في الدالة = تعطيل مقصود (زي appBanner) — مش كود ميت
    if (/^return\b/.test(trimmed) && seenStmt.get(before) === true) returnedAt.set(before, i);
    if (trimmed && !/^(\/\/|\/\*|\*)/.test(trimmed)) seenStmt.set(before, true);
    // لما العمق ينزل، امسح الـreturns بتاعة الأعمق
    for (const d of [...returnedAt.keys()]) if (d > depth) returnedAt.delete(d);
  }
  return out;
}
const dead = deadDecls(L);
ok(dead.length === 0, '١) مفيش تعريف ميت بعد return (الصنف اللي قتل زر الإرسال)', dead.slice(0, 5));

// ---------- ٢) valEn معرّفة قبل stepMissing وقبل reviewNodes ----------
const atVal = L.findIndex((l) => l.includes('const valEn ='));
const atStep = L.findIndex((l) => l.includes('const stepMissing = (n) => {'));
const atReview = L.findIndex((l) => l.includes('const reviewNodes = () => {'));
ok(atVal > 0, '٢) valEn معرّفة');
ok(atVal < atStep, '٣) valEn قبل stepMissing (مش جواها)', { valEn: atVal + 1, stepMissing: atStep + 1 });
ok(atVal < atReview, '٤) valEn قبل reviewNodes اللي بتستخدمها', { valEn: atVal + 1, reviewNodes: atReview + 1 });
ok(atStep < atReview, '٥) stepMissing قبل reviewNodes');

// ---------- ٣) كل استخدام لـvalEn جوه نطاق تعريفها ----------
const uses = [];
L.forEach((l, i) => { if (/valEn\(/.test(l) && !/const valEn/.test(l)) uses.push(i + 1); });
ok(uses.length > 0, '٦) فيه استخدام فعلي لـvalEn', uses);
ok(uses.every((n) => n > atVal + 1), '٧) كل الاستخدامات بعد التعريف', uses);

// ---------- ٤) التحكم السلبي: الشجرة قبل الإصلاح ----------
let before = '';
try { before = execFileSync('git', ['show', '17f340ee8:public/app.js'], { cwd: R, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); } catch (e) { before = ''; }
ok(!!before, '٨) قدرت أقرا app.js من الراس اللي قبله');
if (before) {
  const bl = before.split('\n');
  const bVal = bl.findIndex((l) => l.includes('const valEn ='));
  const bStep = bl.findIndex((l) => l.includes('const stepMissing = (n) => {'));
  ok(bVal > bStep, '٩) التحكم السلبي: valEn كانت **جوه** stepMissing (بعد تعريفها)', { valEn: bVal + 1, stepMissing: bStep + 1 });
  ok(deadDecls(bl).length > 0, '١٠) والحارس بيمسك تعريف ميت في النسخة القديمة', deadDecls(bl).slice(0, 3));
}

console.log('\nWIZ-SCOPE-NO-DECL-AFTER-RETURN: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
