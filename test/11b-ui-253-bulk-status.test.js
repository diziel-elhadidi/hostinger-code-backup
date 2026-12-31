'use strict';
// test/11b-ui-253-bulk-status.test.js — UI-253 (دفعة ١١-ب)
// العيب: التحديد الجماعي في pageEntity كان بيشتغل بس للكيانات اللي فيها حقل stage، والعمليات حقلها status —
// فمفيش تحديد كذا نقلة وتغيير حالتهم مرة واحدة.
// الإصلاح: نفس المسار بيشتغل على status كمان (وبيبعت اسم الحقل الصح)، و«ملغاة» مستثناة (الإلغاء فردي بسبب).
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const META = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

ok(/stF = fields\.find\(f => f\.k === 'stage' && f\.t === 'select'\) \|\| fields\.find\(f => f\.k === 'status' && f\.t === 'select'\)/.test(SRC), 'التحديد الجماعي بيشتغل على status لما مفيش stage');
ok(/body: \{ \[stF\.k\]: st \}/.test(SRC), 'النداء بيبعت اسم الحقل الصح (مش stage ثابت)');
ok(/x !== 'ملغاة'/.test(SRC), '«ملغاة» مستثناة من النقل الجماعي');
ok(/نقل المحدد إلى حالة…/.test(SRC), 'نص القايمة بقى «حالة» مش «مرحلة»');

// العمليات فعلًا عندها status من نوع select (وإلا الإصلاح مش هيشتغل عليها)
const iOps = META.indexOf('operations: { title:');
const opsBlock = iOps > 0 ? META.slice(iOps, META.indexOf('\n  },', iOps)) : '';
ok(iOps > 0 && opsBlock.length > 200, 'بلوك العمليات موجود في meta', opsBlock.length);
ok(/F\('status','[^']*','select'/.test(opsBlock), 'العمليات عندها حقل status من نوع select');

console.log('\n11b-ui-253: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
