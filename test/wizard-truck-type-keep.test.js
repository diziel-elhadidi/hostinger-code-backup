'use strict';
// test/wizard-truck-type-keep.test.js — WIZ-TRUCK-TYPE-KEEP (٢٩ ديسمبر ٢٠٢٦)
// العيب: المعالج بيتفتح من «طلب نقل جديد» وPORTAL.reqType فاضي، فـsyncScope كان بيمسح نوع الشاحنة
// بمجرد اختياره ⇒ الزر يفضل «اختار نوع الشاحنة» والفحص يقول «محلي/دولي ونوع الشاحنة».
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const at = SRC.indexOf('const syncScope = () =>');
const end = SRC.indexOf('\n', at);
ok(at > 0 && end > at, 'syncScope موجودة');
let mk = null;
if (at > 0 && end > at) {
  const line = SRC.slice(at, end);
  mk = (scopeVal, vehVal, prefType) => {
    const scopeP = { value: scopeVal }, vehP = { value: vehVal }, tempP = { style: {}, value: '' };
    const fn = new Function('scopeP', 'vehP', 'tempP', 'prefType', line + '\nreturn syncScope;')(scopeP, vehP, tempP, prefType);
    fn();
    return vehP.value;
  };
}
if (mk) {
  ok(mk('محلي', 'ترلة', 'محلي') === 'ترلة', 'نوع الشاحنة بيفضل بعد اختياره لما نوع النقل متسجل', mk('محلي', 'ترلة', 'محلي'));
  // TRUCK-TYPE-SILENT-DROP (١ يناير ٢٠٢٧): القرار إن الاختيار مبيتمسحش أبدًا — حتى لو نوع النقل لسه فاضي.
  //   البند القديم كان بيتأكد من المسح، وده العيب اللي التيست نفسه بيحكيه في أوله.
  ok(mk('', 'ترلة', '') === 'ترلة', 'مفيش نوع نقل ومفيش prefType ⇒ الاختيار بيفضل (مش بيتمسح)', mk('', 'ترلة', ''));
  ok(mk('', 'ترلة', 'محلي') === 'ترلة', 'prefType موجود ⇒ الاختيار مبيتمسحش', mk('', 'ترلة', 'محلي'));
}
ok(/PORTAL\.reqType = String\(scopeP\.value \|\| ''\)/.test(SRC), 'اختيار نوع النقل بيتحفظ في PORTAL.reqType');
console.log('\nwizard-truck-type-keep: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
