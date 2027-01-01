'use strict';
// ============================================================================
// UJ-NOTIF-TYPED — كل نداء إشعار لازم يكون معاه نوعه (type/kind) صريح
//   الماسح بيمشي على كل ملفات .js، وبيستثني بس اللي في test/notif-typed-exclusions.json.
//   لما وكيل البوابة يخلّص portal.js: امسح "portal.js" من ملف الاستثناءات وشغّل ده —
//   لو نجح، يبقى الملف بقى مصنّف فعلاً. لو فشل، الرسالة بتقول السطر الناقص.
//   node test/uj-notif-typed.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const EXC = JSON.parse(fs.readFileSync(path.join(__dirname, 'notif-typed-exclusions.json'), 'utf8'));

function scan(f) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const re = /notify\s*\(/g; let m; const out = [];
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length, depth = 0, start = -1;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === '(') depth++;
      else if (c === ')') { if (depth === 0) break; depth--; }
      else if (c === '{' && depth === 0) { start = i; break; }
    }
    if (start < 0) continue;
    let d = 0, j = start;
    for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (d === 0) { j++; break; } } }
    const obj = src.slice(start, j);
    if (!/title\s*:/.test(obj)) continue;
    const typed = /\b(type|kind|ref_type)\s*:/.test(obj);
    out.push({ f, line: src.slice(0, m.index).split('\n').length, typed });
  }
  return out;
}

const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js') && fs.statSync(path.join(ROOT, f)).isFile());
ok(EXC.every((e) => files.includes(e)), 'الاستثناءات كلها ملفات موجودة', EXC.join(','));
const inScope = files.filter((f) => !EXC.includes(f));
const sites = inScope.flatMap(scan);
ok(sites.length >= 100, 'الماسح لقى نداءات في نطاق الفحص', sites.length);
const untyped = sites.filter((s) => !s.typed);
ok(untyped.length === 0, 'كل نداء إشعار في النطاق معاه نوعه', untyped.slice(0, 8).map((s) => s.f + ':' + s.line).join(' · '));

// الملفات المستثناة: نعرض الرقم ونمنع إن حد يستثني ملف مش في القايمة المعروفة
const known = ['portal.js', 'quotes.js', 'guards.js', 'seo.js'];
ok(EXC.every((e) => known.includes(e)), 'مفيش ملف غريب اتستثنى', EXC.filter((e) => !known.includes(e)).join(','));
for (const f of EXC) {
  const s = scan(f);
  const u = s.filter((x) => !x.typed).length;
  console.log('  · ' + f + ': ' + s.length + ' نداء · ' + u + ' بلا نوع');
  ok(u === 0 || EXC.includes(f), f + ' — مستثنى بشكل صريح (' + u + ' بلا نوع)', '');
}
console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
