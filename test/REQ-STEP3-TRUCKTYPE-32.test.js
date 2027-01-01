'use strict';
// REQ-STEP3-TRUCKTYPE-32 — «نوع الشاحنة» بيظهر مليان والتحقق بيرفضه
//   الـstate اللي التحقق بيقراه = w.truck_type = ttSel (كيان مركّب بـgetter). الـUI بيكتب في scopeP (نوع النقل)
//   وvehP (نوع الشاحنة) وtDescSel (وصف الشاحنة — حقل تاني خالص).
//   العيب: الـgetter كان بيرجع '' لو vehP فاضي، والشاشة بتعرض نوع النقل بس ⇒ «مليان» + «ناقص» في نفس اللحظة.
//   node test/REQ-STEP3-TRUCKTYPE-32.test.js
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) الحقل اللي التحقق بيقراه
// TRUCK-TYPE-TWO-FIELDS (١ يناير ٢٠٢٧): العقد اتغيّر — الحقل بقى اتنين، والتحقق بيطلب النطاق ونوع الشاحنة الحقيقي.
ok(/if \(!w\.truck_type\.value\) miss\.push\('نوع النقل \(محلي\/دولي\)'\)/.test(APP) && /if \(!String\(\(vehP && vehP\.value\) \|\| ''\)\.trim\(\)\) miss\.push\('نوع الشاحنة'\)/.test(APP), '١) التحقق بيطلب النطاق ونوع الشاحنة الحقيقي (حقلين)');
const m = /Object\.defineProperty\(ttSel, 'value', \{[\s\S]*?get: \(\) => \{([\s\S]*?)\},/.exec(APP);
const getter = m ? m[1] : '';
ok(!!getter, '٢) ttSel ليه getter (الحقل مركّب)');
ok(/scopeP\.value/.test(getter) && /prefType/.test(getter), '٣) الـgetter بياخد نوع النقل (أو النوع المسبق)');
ok(!/if \(!r \|\| !s2\) return ''/.test(getter), '٤) مش بيشترط نوع الشاحنة (vehP) عشان يرجّع قيمة', getter.slice(0, 80));
ok(/s2 \? r \+ /.test(getter), '٥) وبيضيف نوع الشاحنة لو اتحدد');
// ٦) الشاشة بتعرض نوع النقل في نفس الحقل
ok(/const scopeP = sheetPicker\(\(\) => Object\.keys\(TRANSPORT_TREE\)/.test(APP), '٦) نوع النقل (محلي/دولي) هو اللي بيتعرض في الحقل');
ok(/const vehP = sheetPicker\(\(\) => TRUCK_KINDS/.test(APP), '٧) ونوع الشاحنة حقل تاني (vehP)');
ok(/const tDescSel = sheetPicker\(\(\) => DESC_LIST/.test(APP), '٨) و«وصف الشاحنة» حقل تالت (tDescSel) — مش بديل لنوع الشاحنة');

// ٩) محاكاة الـgetter بالقيم اللي الوكيل استخدمها: نوع النقل = محلي، وصف الشاحنة = Flatbed، نوع الشاحنة فاضي
function sim(scope, veh, temp, pref) {
  const r = String(scope || '') || String(pref || ''); const s2 = String(veh || '');
  if (!r) return '';
  return (r === 'دولي' && temp) ? r + ' › ' + s2 + ' › ' + temp : (s2 ? r + ' › ' + s2 : r);
}
ok(sim('محلي', '', '', '') === 'محلي', '٩) «Local» لوحده بقت قيمة صالحة (كانت فاضية ⇒ الرسالة)', sim('محلي', '', '', ''));
ok(sim('', '', '', 'محلي') === 'محلي', '١٠) والنوع المسبق لوحده صالح');
ok(sim('محلي', 'جامبو', '', '') === 'محلي › جامبو', '١١) ولما نوع الشاحنة يتحدد بيتضاف', sim('محلي', 'جامبو', '', ''));
ok(sim('', '', '', '') === '', '١٢) ومفيش نوع نقل خالص ⇒ لسه ناقص (الحقل إجباري)');
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
