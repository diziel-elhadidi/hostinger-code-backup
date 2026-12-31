'use strict';
// ============================================================================
// test/duplicate-function-definitions.test.js — DUPLICATE-FUNCTION-DEFINITIONS
//   العيب: تعريفين لدالة بنفس الاسم في نطاق الملف — التاني بيلغي الأول بصمت
//   (paygate.js كان فيه checkMove و guardMove مرتين).
//   الإصلاح: الملفات نضفت، والتيست ده حارس: أي تكرار جديد في نطاق الملف بيفشّل.
//   بيرصد تعريفات عمود صفر بس (نطاق الملف)، فالدالة المتداخلة جوه factory مش تكرار.
//   node test/duplicate-function-definitions.test.js
// ============================================================================
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('./_evharness').boot('dupfn');

const ROOT = path.join(__dirname, '..');
const RE = /^(?:async[ \t]+)?function[ \t]+([A-Za-z_$][\w$]*)[ \t]*\(/gm;

function dupsIn(src) {
  const names = {}; let m;
  RE.lastIndex = 0;
  while ((m = RE.exec(src))) names[m[1]] = (names[m[1]] || 0) + 1;
  return Object.keys(names).filter((n) => names[n] > 1).map((n) => n + ' x' + names[n]);
}
function walk(dir, out) {
  let items = [];
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const it of items) {
    if (it.name === 'node_modules' || it.name === '.git' || it.name === 'test' || it.name === '_bundle') continue;
    const p = path.join(dir, it.name);
    if (it.isDirectory()) walk(p, out);
    else if (it.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = walk(ROOT, []);
const bad = [];
for (const f of files) {
  let src = '';
  try { src = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
  const d = dupsIn(src);
  if (d.length) bad.push(path.relative(ROOT, f) + ': ' + d.join(', '));
}
H.ok('١) مفيش تعريف دالة مكرر في نطاق الملف في الشجرة', bad.length === 0, bad.join(' | ') || ('ملفات مفحوصة: ' + files.length));
H.ok('١) الفحص قرا ملفات فعلًا', files.length > 200, 'ملفات: ' + files.length);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-dup-'));
const f1 = path.join(dir, 'a.js');
fs.writeFileSync(f1, "function checkMove(x){ return 1; }\nfunction guardMove(x){ return 2; }\nfunction checkMove(x){ return 3; }\n");
H.ok('٢) تكرار في نفس النطاق بيتلقط', dupsIn(fs.readFileSync(f1, 'utf8')).length === 1, JSON.stringify(dupsIn(fs.readFileSync(f1, 'utf8'))));

const f2 = path.join(dir, 'b.js');
fs.writeFileSync(f2, "function makeRoute(){ async function route(ctx){ return 1; } return route; }\nfunction route(ctx){ return makeRoute()(ctx); }\n");
H.ok('٣) المتداخل مش تكرار', dupsIn(fs.readFileSync(f2, 'utf8')).length === 0, JSON.stringify(dupsIn(fs.readFileSync(f2, 'utf8'))));

const pg = fs.readFileSync(path.join(ROOT, 'paygate.js'), 'utf8');
H.ok('٤) paygate.js: checkMove و guardMove مرة واحدة', (pg.match(/^function[ \t]+checkMove/gm) || []).length <= 1 && (pg.match(/^function[ \t]+guardMove/gm) || []).length <= 1,
  'checkMove=' + (pg.match(/^function[ \t]+checkMove/gm) || []).length + ' guardMove=' + (pg.match(/^function[ \t]+guardMove/gm) || []).length);

H.done();
