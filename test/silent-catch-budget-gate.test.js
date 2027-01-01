'use strict';
// test/silent-catch-budget-gate.test.js — SILENT-CATCH-GUARD (صف ٣٣١٨)
// البند: «حارس في البيلد: أي catch فاضي جديد = فشل».
// التيست ده بيثبت إن الحارس **بيbite** فعلًا: بيزرع catch فاضي في شجرة مؤقتة،
// وبيتأكد إن العدّاد شايفه؛ وبيتأكد إن catch مسجّل (procsafe) **مش** بيتحسب.
// ومابيلمسش الريبو — الشجرة المؤقتة في /tmp.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const G = require('./silent-catch-budget.test.js');

let ok = 0, bad = 0;
const t = (c, l, x) => { if (c) { ok++; console.log('✓ ' + l); } else { bad++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const mk = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-'));
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body);
  return dir;
};

// ١) catch فاضي جديد = بيتحسب (يعني الحارس هيفشّل البيلد لو البيسلاين ما اتحدّثش)
const emptyDir = mk({
  'newmod.js': "function f(){ try { return 1; } catch (e) { } }\n",
});
const s1 = G.scanAt(emptyDir);
t(s1.empty === 1, 'catch فاضي مزروع: العدّاد شايفه', s1.empty);

// ٢) catch مسجّل = مش بيتحسب
const loudDir = mk({
  'newmod.js': "function f(){ try { return 1; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'x:1' }); } }\n",
});
const s2 = G.scanAt(loudDir);
t(s2.empty === 0, 'catch مسجّل بـprocsafe: مش بيتحسب فاضي', s2.empty);

// ٣) catch بيرمي/بيسجل بكونسول = مش بيتحسب (مش صامت)
const loud2Dir = mk({ 'newmod.js': "function f(){ try { return 1; } catch (e) { console.error(e); } }\n" });
t(G.scanAt(loud2Dir).empty === 0, 'catch بيسجل بكونسول: مش بيتحسب', G.scanAt(loud2Dir).empty);

// ٤) catch ببلوك تعليق بس = صامت (التعليق مش تسجيل)
const commentDir = mk({ 'newmod.js': "function f(){ try { return 1; } catch (e) { /* مش مهم */ } }\n" });
t(G.scanAt(commentDir).empty === 1, 'catch بتعليق بس: بيتحسب صامت', G.scanAt(commentDir).empty);

// ٥) البيسلاين الحالي مطابق للشجرة (الحارس أخضر على الفرع)
const BASE = JSON.parse(fs.readFileSync(path.join(__dirname, 'silent-catch-baseline.json'), 'utf8'));
const cur = G.scanAt(path.join(__dirname, '..'));
t(cur.empty <= Number(BASE.empty_baseline), 'الشجرة الحالية ≤ بيسلاين catch الفاضي', { now: cur.empty, base: BASE.empty_baseline });
t(cur.keys.length <= Number(BASE.baseline), 'قراءات الراوت الصامتة ≤ البيسلاين', { now: cur.keys.length, base: BASE.baseline });
const baseKeys = new Set(BASE.keys || []);
const added = cur.keys.filter((k) => !baseKeys.has(k));
t(added.length === 0, 'مفيش catch قراءة صامت جديد في الشجرة', added.slice(0, 10));

console.log('COUNTER ok=' + ok + ' bad=' + bad);
process.exit(bad ? 1 : 0);
