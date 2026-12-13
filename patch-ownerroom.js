'use strict';
/* باتش تركيب غرفتي + مهام الفريق + صفحة الوكيل على كود التيست.
   كل خطوة بتتأكد إن النص الأصلي موجود (must) — لو أي خطوة مش لاقية مكانها بتوقف ومش بتكتب. */
const fs = require('fs');
const path = require('path');
const ROOT = '/home/u203575446/domains/test.diziel.app/nodejs';
const TS = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
let fail = 0;

function patch(rel, fn) {
  const p = path.join(ROOT, rel);
  const orig = fs.readFileSync(p, 'utf8');
  let s = orig;
  const must = (a, b, label) => {
    if (s.indexOf(a) < 0) { console.log('MISS ' + rel + ' :: ' + label); fail = 1; return; }
    s = s.split(a).join(b);
    console.log('OK   ' + rel + ' :: ' + label);
  };
  fn(must, s);
  return { p, orig, s };
}

const edits = [];

/* 1) server.js: تسجيل الراوتر */
edits.push(patch('server.js', (must) => {
  must(
    "  if (await require('./requests').route(ctx)) return;   // سجل الطلبات والأوامر (staff)\n",
    "  if (await require('./requests').route(ctx)) return;   // سجل الطلبات والأوامر (staff)\n" +
    "  if (await require('./ownerroom').route(ctx)) return;   // غرفتي + مهام الفريق + صفحة الوكيل (المالك فقط، 2026-12-08)\n",
    'register ownerroom route'
  );
}));

/* 2) app.js: مسارات الصفحات + أسماء القائمة */
edits.push(patch('public/app.js', (must) => {
  must(
    "    else if (S.meta.entities[k]) await pageEntity(main, k, parts[1]);\n",
    "    else if (k === 'myroom') { if (typeof window.pageMyRoom === 'function') await window.pageMyRoom(main); else main.append(h('p', { class: 'err' }, 'صفحة غرفتي مش متحمّلة.')); }\n" +
    "    else if (k === 'team') { if (typeof window.pageTeamTasks === 'function') await window.pageTeamTasks(main); else main.append(h('p', { class: 'err' }, 'صفحة مهام الفريق مش متحمّلة.')); }\n" +
    "    else if (k === 'instinct') { if (typeof window.pageInstinct === 'function') await window.pageInstinct(main); else main.append(h('p', { class: 'err' }, 'صفحة الوكيل مش متحمّلة.')); }\n" +
    "    else if (S.meta.entities[k]) await pageEntity(main, k, parts[1]);\n",
    'router branches myroom/team/instinct'
  );
  must(
    "NAV.push(['twofaadmin', 'إدارة التحقق']);",
    "NAV.push(['twofaadmin', 'إدارة التحقق']); NAV.push(['myroom', 'غرفتي'], ['team', 'مهام الفريق'], ['instinct', 'الوكيل']);   // 2026-12-08: شاشات المالك الثلاث",
    'nav labels'
  );
}));

/* 3) index.html: تحميل ملف الواجهة */
edits.push(patch('public/index.html', (must) => {
  must(
    '<script src="/requests.js?v=74798762205cb9684c22c1a0a7c7d0f4"></script>',
    '<script src="/requests.js?v=74798762205cb9684c22c1a0a7c7d0f4"></script><script src="/ownerroom.js?v=1"></script>',
    'load ownerroom.js'
  );
}));

if (fail) { console.log('STOP: في خطوة مش لاقية مكانها — مفيش أي كتابة'); process.exit(1); }
for (const e of edits) {
  if (e.orig === e.s) { console.log('SKIP (already patched) ' + e.p); continue; }
  fs.writeFileSync(e.p + '.bak-ownerroom-' + TS, e.orig);
  fs.writeFileSync(e.p, e.s);
  console.log('WROTE ' + e.p);
}
console.log('DONE ts=' + TS);
