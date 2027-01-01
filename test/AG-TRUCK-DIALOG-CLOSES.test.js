'use strict';
// ============================================================================
// test/AG-TRUCK-DIALOG-CLOSES.test.js — ٢ يناير ٢٠٢٧
//   AG-TRUCK-DIALOG-STUCK: دايلوج «تسجيل عربية» مش بيتقفل — «إغلاق» و«×» والكليك برّه
//   كلهم فشلوا والمستخدم محتاج reload.
//   السبب: `_modalDirty()` كان بيعدّ **أي** حقل فيه قيمة = بيانات مكتوبة. والدايلوج فيه
//   `<select>` لنوع الشاحنة **مختار افتراضيًا** من غير ما المستخدم يكتب حاجة ⇒ النموذج
//   «متّسخ» على طول ⇒ كل إغلاق بيروح على تأكيد، والتأكيد نفسه مش بيوصل للمستخدم.
//   الإصلاح: بنقارن بقيمة الحقل وقت الفتح (pristine)، مش بكونه فاضي.
//   التيست بيشغّل **دوال app.js الحقيقية** (modal/closeModal/_modalDirty/dialog) في jsdom.
//   التشغيل: node test/AG-TRUCK-DIALOG-CLOSES.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m); process.exit(1); } }
const fs = require('fs'), path = require('path');
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const KW = new Set('if for while return const let var function async await new typeof of in else try catch finally this true false null undefined Math Object JSON String Number Date Array Set Map Promise document window console parseInt parseFloat isNaN encodeURIComponent decodeURIComponent switch case default break continue do delete void instanceof throw class extends super static get set'.split(' '));
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);

function declOf(name) {
  let m = new RegExp('^[ \\t]*(?:async )?function ' + name + '\\s*\\(', 'm').exec(SRC);
  if (m) { let p = SRC.indexOf('(', m.index), pd = 0, j = p;
    for (; j < SRC.length; j++) { const c = SRC[j]; if (c === '(') pd++; else if (c === ')') { pd--; if (!pd) { j++; break; } } }
    let d = 0; for (; j < SRC.length; j++) { if (SRC[j] === '{') break; }
    for (; j < SRC.length; j++) { const c = SRC[j]; if (c === '{') d++; else if (c === '}') { d--; if (!d) return SRC.slice(m.index, j + 1); } }
    return ''; }
  m = new RegExp('^[ \\t]*(?:const|let|var) ' + name + '\\s*=', 'm').exec(SRC);
  if (!m) return '';
  let d = 0; for (let j = m.index; j < SRC.length; j++) { const c = SRC[j]; if ('({['.includes(c)) d++; else if (')}]'.includes(c)) d--; else if (c === ';' && d === 0) return SRC.slice(m.index, j + 1); }
  return '';
}

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://test.diziel.app/' });
const document = dom.window.document, window = dom.window;
const tr = (s) => String(s == null ? '' : s);
const sb = { document, window, console, String, Number, Object, JSON, Math, Date, Array, Set, Map, Promise, RegExp, Error, Boolean, setTimeout, clearTimeout,
  tr, guard: (el, fn) => fn, TR_ATTR: new Set(), icon: () => null, toast: () => { }, dzSilent: () => true };

const parts = ['modal', 'modalEl', 'closeOverlay', 'closeModal', '_closeOk', '_modalDirty', 'askConfirm', 'dialog', 'h'];
const missing = parts.filter((n) => !declOf(n));
if (missing.length) { console.log('✗ مش لاقي الدوال دي في app.js: ' + missing.join(' · ')); process.exit(1); }
const code = parts.map((n) => '/* ' + n + ' */\n' + declOf(n)).join('\n');
const free = [...new Set((code.match(/[A-Za-z_$][\w$]*/g) || []))].filter((id) => !parts.includes(id) && !KW.has(id) && !(id in sb));
const ctx = new Function(...Object.keys(sb), ...free, code + '\nreturn {modal, closeModal, closeOverlay, _modalDirty, h, modalEl:()=>modalEl};')(...Object.keys(sb).map((k) => sb[k]), ...free.map(() => undefined));

// نفس شكل دايلوج «تسجيل عربية باسمي» بالحرف: select لنوع الشاحنة مختار افتراضيًا + خانات فاضية
function truckDialog() {
  const plate = ctx.h('input', { placeholder: 'مثال: ق ن د 9001', dir: 'ltr' });
  const type = ctx.h('select', {}, ...['تريلا قلاب', 'تريلا ستارة'].map((x) => ctx.h('option', { value: x }, x)));
  const tons = ctx.h('input', { type: 'number', min: '1', max: '120' });
  ctx.modal('تسجيل عربية باسمي', ctx.h('div', { class: 'grid' },
    ctx.h('div', { class: 'field' }, ctx.h('label', {}, 'لوحة الشاحنة *'), plate),
    ctx.h('div', { class: 'field' }, ctx.h('label', {}, 'نوع الشاحنة *'), type),
    ctx.h('div', { class: 'field' }, ctx.h('label', {}, 'الحمولة (طن)'), tons)), [], 560);
  return { plate, type, tons };
}
const overlays = () => document.querySelectorAll('.overlay').length;

// ---- ١) نموذج ماتلمسش: مفيش بيانات ⇒ الإغلاق فوري، ومفيش أي تأكيد ----
{
  const f = truckDialog();
  t('٠) الدايلوج فتح (overlay واحد) وفيه select مختار افتراضيًا', overlays() === 1 && f.type.value === 'تريلا قلاب', { n: overlays(), v: f.type.value });
  t('١) النموذج **مش** متّسخ قبل ما المستخدم يكتب حاجة', ctx._modalDirty() === false);
  const x = document.querySelector('.dz-modal-x');
  t('٢) زرار «×» موجود', !!x);
  x.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  t('٣) ★ الضغط على «×» قفل الدايلوج على طول', overlays() === 0, overlays());
}

// ---- ٢) «إغلاق» (closeModal) برضه بيقفل من غير تأكيد ----
{
  truckDialog();
  ctx.closeModal();
  t('٤) ★ closeModal قفل الدايلوج من غير ما يعلّق', overlays() === 0, overlays());
}

// ---- ٣) كليك برّه المودال ----
{
  truckDialog();
  const ov = document.querySelector('.overlay');
  ov.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true }));
  t('٥) ★ الكليك برّه قفل الدايلوج', overlays() === 0, overlays());
}

// ---- ٤) الضابط الموجب: المستخدم كتب لوحة ⇒ لازم يتأكد قبل الضياع ----
{
  const f = truckDialog();
  f.plate.value = 'ق ن د 9001';
  t('٦) بعد الكتابة النموذج بقى متّسخ فعلًا', ctx._modalDirty() === true);
  ctx.closeModal();
  t('٧) ★ وفيه تأكيد ظاهر (overlay للتأكيد + الدايلوج لسه مفتوح)', overlays() === 2, overlays());
  const ok = document.querySelector('.dlg-ok');
  t('٨) وزرار التأكيد موجود', !!ok);
  if (ok) ok.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  // الوعد بيتحل بعد ما الهاندلر يخلص — بنستنى دورة واحدة قبل الحكم
  setTimeout(() => {
    t('٩) وبعد التأكيد الدايلوج قفل', overlays() === 0, overlays());

    // ---- ٥) الضابط الموجب للتعديل: قيمة رجعت لأصلها ⇒ مش متّسخ ----
    {
      const f = truckDialog();
      f.plate.value = 'abc'; f.plate.value = '';
      t('١٠) حقل اتكتب فيه ورجع فاضي = مش متّسخ', ctx._modalDirty() === false);
      ctx.closeOverlay();
    }

    console.log('\nAG-TRUCK-DIALOG-CLOSES: ' + pass + ' ✓ / ' + fail + ' ✗');
    process.exit(fail ? 1 : 0);
  }, 20);
}

