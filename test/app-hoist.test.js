'use strict';
// 2026-12-19 (عطل «Cannot access 'txt' before initialization»): أي اسم معرّف بـconst/let في نفس النطاق
// ومستخدم قبل سطر تعريفه = خطأ وقت التشغيل. الدالة المساعدة العامة تبقى function declaration (hoisted).
const fs = require('fs'), path = require('path');
const PUB = path.join(__dirname, '..', 'public');
let n = 0, bad = 0;
const files = fs.readdirSync(PUB).filter((f) => /\.js$/.test(f) && !/i18n-en/.test(f));
for (const f of files) {
  const src = fs.readFileSync(path.join(PUB, f), 'utf8');
  const lines = src.split('\n');
  // الأسماء العامة في الملف (عمود 0) — لو اسم منها اتعمل له const/let جوّه دالة واتنادى قبله، ده TDZ
  const glob = new Set();
  lines.forEach((l) => { const g = l.match(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/); if (g) glob.add(g[1]); });
  lines.forEach((line, i) => {
    const m = line.match(/^(\s+)(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=/);
    if (!m) return;
    const ind = m[1].length, name = m[2];
    if (!glob.has(name)) return;                 // مش اسم عام — الظل مش خطأ هنا
    const call = new RegExp('(^|[^\\w$.])' + name + '\\s*\\(');
    for (let j = Math.max(0, i - 60); j < i; j++) {
      const l = lines[j];
      // حدود النطاق: أي سطر على عمود 0 بيفتح/بيقفل نطاق أعلى — بره نطاق الدالة الحالية
      if (!/^\s/.test(l) && /^(?:function\s|async\s+function\s|\}|const\s|let\s|var\s)/.test(l)) break;
      if (!call.test(l)) continue;
      const lind = (l.match(/^\s*/) || [''])[0].length;
      if (lind < ind) continue;
      if (new RegExp('(?:const|let|var|function)\\s+' + name + '\\b').test(l)) continue;
      n++; bad++;
      console.log('✗ ' + f + ':' + (j + 1) + ' — «' + name + '» (اسم عام) اتعملّه ظل هنا واتنادى قبل تعريفه في السطر ' + (i + 1));
      break;
    }
  });
}
// الدوال المساعدة العامة اللي بتتنادى من كل مكان: لازم function declaration مش const
const app = fs.readFileSync(path.join(PUB, 'app.js'), 'utf8');
for (const g of ['txt', 'tr', 'h']) {
  n++;
  if (new RegExp('^function ' + g + '\\s*\\(', 'm').test(app)) console.log('  ✓ ' + g + '() معرّفة function (hoisted)');
  else { bad++; console.log('  ✗ ' + g + '() لازم تكون function declaration — const بيتعمل قبل تعريفها = TDZ'); }
}
console.log((bad ? '✗ ' : '✓ ') + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
