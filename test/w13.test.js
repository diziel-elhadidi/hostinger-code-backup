'use strict';
// W13: isoDate بيقبل 2026-12-18 و18/12/2026 (وأرقام عربي) ويرجّع ISO؛ أي صيغة غلط بترجّع '' (والواجهة بتعرض رسالة صريحة).
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const line = src.split(/\r?\n/).find((l) => l.startsWith('  const isoDate = (v) =>'));
if (!line) { console.error('FAIL isoDate مش موجودة'); process.exit(1); }
const isoDate = new Function(line.replace(/^\s*const isoDate =/, 'return ') + ';')();
const T = [['2026-12-18', '2026-12-18'], ['18/12/2026', '2026-12-18'], ['2026/12/18', '2026-12-18'], ['1-2-2027', '2027-02-01'], ['١٨/١٢/٢٠٢٦', '2026-12-18'], ['2026-12-18 ', '2026-12-18'],
  ['abc', ''], ['', ''], ['31/02/2026', ''], ['2026-13-01', ''], ['18-12-26', ''], ['غدا', '']];
const fail = [];
for (const [i, o] of T) { const r = isoDate(i); if (r !== o) fail.push(JSON.stringify(i) + ' → ' + JSON.stringify(r) + ' (المتوقع ' + JSON.stringify(o) + ')'); }
if (!/مش مفهوم — اكتبه يوم\/شهر\/سنة/.test(src)) fail.push('رسالة الخطأ الصريحة مش موجودة');
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK w13', T.length, 'date cases');
