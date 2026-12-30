'use strict';
// ops/guard-catch-scan.js — مسح `catch` اللي بيسيب الباب مفتوح (٢٢ ديسمبر ٢٠٢٦)
//   node ops/guard-catch-scan.js [مسار الجذر]
// ليه: المسح الخام على ٥٥٩ موديول طلّع ٥٦ إصابة، أغلبها `return true` معناه «الطلب اتعالج» في
// route handlers — مش سماح. الفلترة اللي تحت وصلت لـ٧، وبعد قراءة الـcaller فضل ٢.
// القاعدة (احفظها): الإصابة بتتحسب لو واحد من الاتنين:
//   (أ) القيمة المرجعة **قرار** صريح: {ok|allowed|pass|granted|can|valid|permitted: true} أو {blocked: false}.
//   (ب) القيمة `return true` **واسم الدالة المحيطة حارس** (can/is/has/allow/guard/gate/check/perm/see/verify/auth/deny/block/need/scope/own/access/valid).
// وأي إصابة لازم تتقرا مع الـcaller قبل الحكم: `return true` ممكن يكون معناه «مرفوض» (زي mcp.usedNonce)
// أو «اتعالج» (route handlers). الماسح بيضيّق البحث، مابيحكمش.
const fs = require('node:fs'), path = require('node:path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
const GUARDISH = /(can|is[A-Z_]|has[A-Z_]|allow|guard|gate|check|perm|see|visib|verify|auth|deny|block|need|must|require|scope|own|access|valid)/i;
const DECISION = /return\s*\{[^}]*\b(ok|allowed|pass|granted|blocked|can|checked|valid|permitted)\s*:\s*(true|false)/;
const rows = [];
for (const f of fs.readdirSync(ROOT).filter((x) => x.endsWith('.js'))) {
  let s; try { s = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { continue; }
  for (const m of s.matchAll(/catch\s*(?:\([^)]*\))?\s*\{/g)) {
    let i = m.index + m[0].length, d = 1, j = i;
    while (j < s.length && d > 0) { if (s[j] === '{') d++; else if (s[j] === '}') d--; j++; }
    const body = s.slice(i, j - 1); if (body.length > 500) continue;
    const line = s.slice(0, m.index).split('\n').length;
    let fn = null;
    for (const fm of s.slice(0, m.index).matchAll(/(?:function\s+([A-Za-z_$][\w$]*)\s*\(|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\()/g)) fn = fm[1] || fm[2] || fn;
    const dec = DECISION.exec(body); const pt = /return\s+true\b/.test(body);
    let cat = null;
    if (dec) { const v = dec[0]; if (/:?\s*true/.test(v) && !/blocked\s*:\s*true/.test(v)) cat = 'A'; else if (/blocked\s*:\s*false/.test(v)) cat = 'A'; }
    if (!cat && pt && fn && GUARDISH.test(fn)) cat = 'B';
    if (cat) rows.push(cat + ' | ' + f + ':' + line + ' | ' + (fn || '?') + ' | ' + body.replace(/\s+/g, ' ').slice(0, 110));
  }
}
console.log(rows.sort().join('\n'));
console.log('TOTAL=' + rows.length);
