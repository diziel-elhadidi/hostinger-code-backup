'use strict';
// PRICE-ON-BEHALF-FIN-GATE (٣٠/١٢/٢٠٢٦): دور التشغيل كان بياخد ٤٠٣ «لا تملك صلاحية تعديل البيانات المالية»
//   على c_rate/s_rate رغم استثناء _opsPrice — لأن بوابة f.fin كانت لسه بترفض.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const M = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
ok(/PRICE-ON-BEHALF-FIN-GATE/.test(S), '١) البند معلَّم في الكود');
ok(/if \(!_opsPrice && !_opsConv && \(\(f\.fin && !finSee\(u, f\)\)/.test(S), '٢) استثناء _opsPrice بيمشي على بوابة f.fin كمان');
ok(/_opsPrice = \(\(\) => \{[\s\S]{0,400}\['operations', 'ops_mgr'\]\.includes/.test(S), '٣) الاستثناء لدور التشغيل/مدير التشغيل بس');
ok(/_opsPrice = \(\(\) => \{[\s\S]{0,500}price_on_behalf/.test(S), '٤) كل كتابة سعر بالنيابة بتتسجل price_on_behalf');
ok(/const PRICING = \['admin','executive','fin_mgr','sales'\]/.test(M), '٥) المحاسب مش من أدوار التسعير (canSeeFin) — البديل المالي مش هينفع');
ok(/F\('c_rate','نولون العميل للوحدة','money',Object\.assign\(\{\},CL/.test(M), '٦) c_rate حقل مالي (fin:true) — وده أصل الرفض');
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
