'use strict';
// APPROVAL-STATE-AUDIT (٣٠/١٢/٢٠٢٦، أمر main): أي تغيير على driver_ok/owner_ok/client_ok بيتسجل في التدقيق
//   بقيمة قبل/بعد ومين عمله. قبل كده الإسناد من بوابة المالك كان بيصفّر driver_ok وowner_ok بصمت.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
try {
  const src = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
  ok(/APPROVAL-STATE-AUDIT/.test(src), '١) البلوك موجود ومعلَّم');
  ok(/'driver_ok', 'owner_ok', 'client_ok'/.test(src), '٢) التلاتة مغطّيين (مش واحد بس)');
  ok(/audit\(user, 'approval_state_change', 'operations', code, _chg\)/.test(src), '٣) بيتسجل في التدقيق بالكيان والكود الصح');
  ok(/before: _b\[k\] == null \? null : _b\[k\], after: patch\[k\] == null \? null : patch\[k\]/.test(src), '٤) قبل/بعد الاتنين متسجلين');
  ok(/e === 'operations'/.test(src), '٥) على النقلة بس');
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
