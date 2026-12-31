'use strict';
// test/ui-053.test.js — بند UI-053: كل ملف بيعرّف window.dzErrOf لازم يرجّع رسالة الخطأ، مش ينادي نفسه.
// العيب القديم: جوه dzErrOf كان `return dzErrOf(j) ? dzErrOf(j) : '';` — نداء ذاتي لا نهائي.
// على أي صفحة من غير public/app.js (اللي بتعرّف errMsgOf) أي خطأ سيرفر كان بيطلع
// «Maximum call stack size exceeded» بدل الرسالة الحقيقية (مثال: تسجيل وكيل برقم مكرر).
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = path.join(__dirname, '..', 'public');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const MARK = 'window.dzErrOf = function';
const blocks = [];
for (const f of fs.readdirSync(PUB).filter((n) => n.endsWith('.js')).sort()) {
  const src = fs.readFileSync(path.join(PUB, f), 'utf8');
  const i = src.indexOf(MARK);
  if (i < 0) continue;
  const start = src.indexOf('{', i + MARK.length);
  let depth = 0, end = -1;
  for (let k = start; k < src.length; k++) {
    const ch = src[k];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (!depth) { end = k + 1; break; } }
  }
  if (end > 0) blocks.push({ f, body: src.slice(i, end) });
}
ok(blocks.length >= 20, 'UI-053: ملفات بتعرّف dzErrOf اتقرأت', 'عدد: ' + blocks.length);

// ١) نصًا: ممنوع النداء الذاتي
const selfCall = blocks.filter((b) => /return\s+dzErrOf\(j\)\s*\?\s*dzErrOf\(j\)/.test(b.body));
ok(selfCall.length === 0, 'UI-053: مفيش نداء ذاتي dzErrOf(j) ? dzErrOf(j) في أي ملف', selfCall.map((b) => b.f).join(' · '));

// ٢) سلوكيًا: كل ملف لوحده في sandbox — الخطأ بيرجع، مش بيوقع
for (const b of blocks) {
  // window هو الكائن العام نفسه زي المتصفح — عشان النداء الذاتي يتصرف بالظبط زي الصفحة (RangeError)
  const sandbox = { localStorage: { getItem: () => null }, document: { documentElement: { getAttribute: () => null } } };
  sandbox.window = sandbox;
  try { vm.runInNewContext(b.body, sandbox); } catch (e) { ok(false, b.f + ': التعريف اتحمّل', e.message); continue; }
  const fn = sandbox.window.dzErrOf;
  if (typeof fn !== 'function') { ok(false, b.f + ': dzErrOf اتعرّفت'); continue; }
  let ar = null, empty = null;
  try { ar = fn({ error: 'رسالة عربية' }); } catch (e) { ar = 'THREW ' + e.message; }
  try { empty = fn({}); } catch (e) { empty = 'THREW ' + e.message; }
  ok(ar === 'رسالة عربية', b.f + ': خطأ عربي بيرجع زي ما هو', String(ar).slice(0, 90));
  ok(empty === '', b.f + ': من غير رسالة بيرجع فاضي', String(empty).slice(0, 90));
}

console.log((fail ? 'FAIL' : 'OK') + ' ui-053 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
