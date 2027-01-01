'use strict';
// ============================================================================
// VALIDATION-PRESERVES-FORM — أي إعادة رسم/رسالة تحقق مابتضيّعش قيم الفورم.
//   العيب: render() بتبني الحقول من الأول ⇒ قيم الخطوة الحالية تضيع والفورم «بيتقفل».
//   الفحص بياخد _captureFields/_restoreFields **من الكود نفسه** ويشغّلهم على DOM حقيقي (jsdom):
//   نملأ الحقول، نقراها، نبني الـDOM من جديد (زي render)، نرجّعها ⇒ القيم موجودة.
//   التشغيل: node test/VALIDATION-PRESERVES-FORM.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, d) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (d === undefined ? '' : ' — ' + String(d).slice(0, 160)))); };

const mc = src.match(/const _captureFields = \(\) => \{[\s\S]*?\} catch \(e\) \{ \} return o; \};/);
const mr = src.match(/const _restoreFields = \(o\) => \{[\s\S]*?\} \} catch \(e\) \{ \} \};/);
t('١) فيه التقاط واسترجاع للحقول', !!mc && !!mr);

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const doc = dom.window.document;
let cap = null, res = null;
if (mc && mr) {
  cap = new Function('document', 'return (' + mc[0].replace(/^const _captureFields = /, '').replace(/;$/, '') + ')')(doc);
  res = new Function('document', 'return (' + mr[0].replace(/^const _restoreFields = /, '').replace(/;$/, '') + ')')(doc);
}
t('٢) الاتنين اتفسّروا', typeof cap === 'function' && typeof res === 'function');

if (typeof cap === 'function' && typeof res === 'function') {
  const build = () => { doc.body.innerHTML = ''; const mk = (n, v) => { const i = doc.createElement('input'); i.name = n; i.value = v; doc.body.appendChild(i); return i; };
    mk('from_place', ''); mk('to_place', ''); mk('cargo', ''); mk('tons', ''); const cb = doc.createElement('input'); cb.type = 'checkbox'; cb.name = 'terms_ack'; doc.body.appendChild(cb); };
  build();
  // نملأ القيم (زي المستخدم)
  doc.querySelector('[name=from_place]').value = 'القاهرة';
  doc.querySelector('[name=to_place]').value = 'أسيوط';
  doc.querySelector('[name=cargo]').value = 'حديد';
  doc.querySelector('[name=tons]').value = '1500';
  doc.querySelector('[name=terms_ack]').checked = true;
  const snap = cap();
  t('٣) الالتقاط شاف القيم', snap.from_place === 'القاهرة' && snap.tons === '1500' && snap.terms_ack === true, JSON.stringify(snap));
  build();   // إعادة بناء = نفس اللي render() بتعمله
  res(snap);
  const g = (n) => doc.querySelector('[name=' + n + ']');
  t('٤) from_place رجع', g('from_place').value === 'القاهرة', g('from_place').value);
  t('٥) to_place رجع', g('to_place').value === 'أسيوط', g('to_place').value);
  t('٦) cargo رجع', g('cargo').value === 'حديد', g('cargo').value);
  t('٧) tons رجع', g('tons').value === '1500', g('tons').value);
  t('٨) التشيك بوكس رجع', g('terms_ack').checked === true);
  // ٩) ماينفعش يطمس قيمة المستخدم بقديمة
  g('from_place').value = 'الجيزة';
  res(snap);
  t('٩) القيمة الجديدة ماتطمسش بقيمة قديمة', g('from_place').value === 'الجيزة', g('from_place').value);
}
t('١٠) render بتلتقط قبل البناء وترجّع بعده', /const _keep = _captureFields\(\);/.test(src) && /_restoreFields\(_keep\);/.test(src));

console.log('\nVALIDATION-PRESERVES-FORM: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
