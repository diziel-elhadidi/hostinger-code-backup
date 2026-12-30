'use strict';
// DUPLICATE-FUNCTION-DEFINITIONS — تعريفين لنفس الدالة في نفس الملف: الأخير بيلغي الأول بصمت.
// العيب اللي اتسجل كان في paygate.js (checkMove/guardMove مرتين). في شجرة release لسه موجود في ٣ ملفات:
// server.js (_sgPeerIp/_sgDrillLocal) · taskplan.js (esc) · opsaccept.js (ownersOfTruck). التيست ده بوابه على النمط كله.
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

function dupTopLevel(file) {
  const s = fs.readFileSync(file, 'utf8');
  const seen = new Set(), dups = [];
  const re = /^function\s+([A-Za-z_$][\w$]*)\s*\(/gm;
  let m;
  while ((m = re.exec(s))) { if (seen.has(m[1])) dups.push(m[1]); else seen.add(m[1]); }
  return dups;
}

const root = path.join(__dirname, '..');
const bad = [];
for (const f of fs.readdirSync(root).filter((x) => x.endsWith('.js'))) {
  const d = dupTopLevel(path.join(root, f));
  if (d.length) bad.push(f + ': ' + d.join(', '));
}
ok(bad.length === 0, 'DUPLICATE-FUNCTION-DEFINITIONS: صفر تعريفات مكررة على المستوى الأعلى في جذر الريبو', bad);

// الثلاثة اللي كانوا مكررين — والدالة لسه موجودة مرة (مش اتشالت بالغلط)
for (const [file, fn] of [['server.js', '_sgDrillLocal'], ['taskplan.js', 'esc'], ['opsaccept.js', 'ownersOfTruck']]) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  const n = (src.match(new RegExp('^function\\s+' + fn + '\\s*\\(', 'gm')) || []).length;
  ok(n === 1, 'DUPLICATE-FUNCTION-DEFINITIONS: ' + file + ' فيه ' + fn + ' مرة واحدة بس', n);
}

console.log('\ndup-function-defs: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
