// ROLE-LEAD-NAME-MISMATCH — مدير القسم واقع من القوايم المكتوبة باسمه الخام (١ يناير ٢٠٢٧)
// الضابط السالب: شيل القبول المزدوج من roles.matches ⇒ الفحص الأول يقع.
const R = require('../roles');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const AICLOSE = ['admin', 'executive', 'ops_mgr'];      // aiclose.js:123
const FIN = ['admin', 'executive', 'fin_mgr', 'acc_mgr', 'accountant'];  // partners.js:10

// ١) مدير التشغيل لازم يدخل الإغلاق الآلي (كان واقع قبل الإصلاح)
ok(R.matches({ username: 'u1', role: 'ops_mgr' }, AICLOSE) === true, '١) ops_mgr ⇒ داخل الإغلاق الآلي');
// ٢) التشغيل العادي مش في القايمة ⇒ بره (مفيش توسيع)
ok(R.matches({ username: 'u2', role: 'operations' }, AICLOSE) === false, '٢) operations العادي ⇒ بره الإغلاق الآلي');
// ٣) admin بيدخل زي ما هو
ok(R.matches({ username: 'u3', role: 'admin' }, AICLOSE) === true, '٣) admin ⇒ داخل');
// ٤) المبيعات مش في قايمة الماليات ⇒ بره
ok(R.matches({ username: 'u4', role: 'sales' }, FIN) === false, '٤) sales ⇒ بره الماليات');
// ٥) مدير الحسابات داخل الماليات (اسمه الخام في القايمة)
ok(R.matches({ username: 'u5', role: 'acc_mgr' }, FIN) === true, '٥) acc_mgr ⇒ داخل الماليات');
// ٦) مدير الحسابات **هو** accountant بعد التطبيع (الاسم الخام alias مش دور تاني) ⇒ بيدخل
ok(R.matches({ username: 'u6', role: 'acc_mgr' }, ['accountant']) === true, '٦) acc_mgr = accountant بعد التطبيع ⇒ داخل');
// ٧) accountant الأساسي بيدخل
ok(R.matches({ username: 'u7', role: 'accountant' }, FIN) === true, '٧) accountant ⇒ داخل');
// ٨) الاسم العربي بيتطبّع وبيتطابق
ok(R.matches({ username: 'u8', role: 'مدير تشغيل' }, AICLOSE) === true, '٨) «مدير تشغيل» العربي ⇒ داخل');
// ٩) قايمة فاضية ⇒ مفيش حد
ok(R.matches({ username: 'u9', role: 'admin' }, []) === false, '٩) قايمة فاضية ⇒ مفيش حد');
console.log(fail ? ('ROLE-LEAD-NAME-MISMATCH: ' + fail + ' فحص فاشل') : 'ROLE-LEAD-NAME-MISMATCH PASS');
process.exit(fail ? 1 : 0);
