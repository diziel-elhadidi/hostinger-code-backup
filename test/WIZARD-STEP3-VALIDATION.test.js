'use strict';
// ============================================================================
// WIZARD-STEP3-VALIDATION — «القيمة ظاهرة على الشاشة والفاليديشن مش شايفها».
//   السبب: البيكر المخصص (sheetPicker/chipPicker) عنصر div بقيمة على الخاصية .value
//   ومفيش جوّه input — فقراءة الحقل بترجع '' والفاليديشن يقول ناقص.
//   الفحص بياخد دالة قراءة القيمة **من الكود نفسه** ويشغّلها على عناصر حقيقية (jsdom).
//   التشغيل: node test/WIZARD-STEP3-VALIDATION.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, d) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (d === undefined ? '' : ' — ' + String(d).slice(0, 160)))); };

// ١) نسحب pv (قراءة القيمة) من المصدر ونشغّلها
const wiz = src.slice(src.indexOf('const requestForm = async'), src.indexOf('\n};', src.indexOf('const requestForm = async')));
const m = wiz.match(/const _pickVal = \(e\) => \{[\s\S]*?\};/) || src.match(/const pv = \(e\) => \{[\s\S]*?\};/);
t('١) دالة قراءة القيمة موجودة في المصدر', !!m);
const dom = new JSDOM('<!doctype html><html><body></body></html>');
const doc = dom.window.document;
let pv = null;
if (m) { try { pv = new Function('return (' + m[0].replace(/^const (_pickVal|pv) = /, '').replace(/;$/, '') + ')')(); } catch (e) { } }
t('٢) الدالة اتفسّرت', typeof pv === 'function');

if (typeof pv === 'function') {
  const inp = doc.createElement('input'); inp.value = 'سطحه';
  t('٣) input ⇒ قيمته', pv(inp) === 'سطحه', pv(inp));
  // البيكر المخصص: div بقيمة على الخاصية .value (زي sheetPicker)
  const spk = doc.createElement('div'); spk.value = 'Flatbed trailer';
  t('٤) بيكر مخصص (div.value) ⇒ قيمته — ده العيب الأصلي', pv(spk) === 'Flatbed trailer', pv(spk));
  const wrap = doc.createElement('div'); const inner = doc.createElement('input'); inner.value = 'داخلي'; wrap.appendChild(inner);
  t('٥) حقل مركّب (div جوّاه input) ⇒ قيمة الداخلي', pv(wrap) === 'داخلي', pv(wrap));
  t('٦) عنصر فاضي ⇒ سلسلة فاضية', pv(doc.createElement('div')) === '');
  t('٧) null ⇒ سلسلة فاضية', pv(null) === '');
}

// ٨) مفتاح «وصف الشاحنة» في الفاليديشن = اسم الحقل الحقيقي
t('٨) الفاليديشن بيقرا truck_desc2 مش truck_desc', /domV\('truck_desc2', w\.truck_desc2\)/.test(src) && !/domV\('truck_desc', w\.truck_desc\)/.test(src));

console.log('\nWIZARD-STEP3-VALIDATION: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
