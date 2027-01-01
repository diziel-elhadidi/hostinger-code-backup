'use strict';
// ============================================================================
// WIZ-STEP1-ONE-SOURCE (١ يناير ٢٠٢٧) — عيب من التحقق على برود:
//   خطوة ١ (الميعاد + آخر ميعاد تسليم) كانت بتتبني من جديد بعد Next، فالقيمة اللي العميل كتبها
//   بتضيع: الزرار يبان متعلَّم ✓، والفحص يقرا الفاضي، ويطلع «لازم تكمل: الميعاد».
//   الحكم: مصدر واحد (كائن الحالة) — الفحص وال✓ والخانات كلهم منه، والقيمة بتعيش بعد إعادة البناء.
// التيست ده بيشغّل الدوال الحقيقية من app.js على DOM مزيّف، وبيسقط لو رجعنا للنسخة القديمة.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// ---------- استخراج الكود الحقيقي ----------
const startAt = SRC.indexOf('  const wiz1 = {');
const endMark = "for (const _el of [pdate, ptime, dlv]) _el.addEventListener('input', wiz1Read), _el.addEventListener('change', wiz1Read);";
const endAt = SRC.indexOf(endMark);
ok(startAt > 0 && endAt > startAt, '١) لقيت كتلة الحالة wiz1 في app.js');
const stateSrc = SRC.slice(startAt, endAt + endMark.length);
const mpLine = (SRC.match(/const modePicked = \(\) => [^\n]+/) || [])[0] || '';
ok(/wiz1\.mode/.test(mpLine), '٢) modePicked بتقرا من كائن الحالة', mpLine.slice(0, 120));

// ---------- DOM مزيّف: سيلكت مخفي + ٢ أزرار + ٣ خانات ----------
function makeBtn(v) {
  const cls = new Set(), attrs = {}, children = [];
  const o = {
    dataset: { v },
    classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) },
    setAttribute: (k, val) => { attrs[k] = val; },
    getAttribute: (k) => attrs[k],
    querySelector: (sel) => (sel === '.dz-pick-mark' ? (children[0] || null) : null),
    append: (n) => children.push(n),
    remove: () => { children.length = 0; },
  };
  return o;
}
function build() {
  const b1 = makeBtn('حجز الآن'), b2 = makeBtn('حجز مسبق');
  const seg = { querySelectorAll: () => [b1, b2], querySelector: (sel) => (sel === '.dz-s2b.on' ? [b1, b2].find((b) => b.classList.contains('on')) || null : null) };
  const mkInput = () => { const o = { value: '', handlers: {} }; o.addEventListener = (ev, fn) => { o.handlers[ev] = fn; }; return o; };
  const mode = { value: '', style: {}, onchange: null };
  const pdate = mkInput(), ptime = mkInput(), dlv = mkInput();
  const whenBox = { style: {} };
  const fn = new Function('mode', 'modeSeg', 'whenBox', 'pdate', 'ptime', 'dlv', 'h',
    stateSrc + '\n' + mpLine + '\nreturn { wiz1, wiz1Read, wiz1Restore, modePicked };');
  const api = fn(mode, seg, whenBox, pdate, ptime, dlv, (t, a, ...k) => ({ t, a, k }));
  return { api, mode, seg, pdate, ptime, dlv, b1, b2 };
}

// ---------- ٣) العميل بيختار ويكتب ----------
const A = build();
A.mode.onchange = () => { for (const b of [A.b1, A.b2]) b.classList.toggle('on', b.dataset.v === A.mode.value); };
A.mode.value = 'حجز مسبق'; A.api.wiz1.mode = 'حجز مسبق';
A.dlv.value = '2027-01-05'; A.api.wiz1Read();
ok(A.api.wiz1.mode === 'حجز مسبق' && A.api.wiz1.deliver_by === '2027-01-05', '٣) الاختيار والتاريخ دخلوا كائن الحالة', A.api.wiz1);
ok(A.api.modePicked() === true, '٤) الميعاد «مختار» حسب الكائن');

// ---------- ٤) إعادة البناء: الـDOM بيتمسح زي ما بيحصل بعد Next ----------
A.mode.value = ''; A.dlv.value = ''; A.b1.classList.toggle('on', false); A.b2.classList.toggle('on', false);
ok(A.mode.value === '' && A.dlv.value === '', '٥) إعادة البناء مسحت الـDOM (الحالة اللي شافها العميل)');
ok(A.api.modePicked() === true, '٦) الفحص لسه شايف الميعاد (من الكائن) — مش بيقول «ناقص»', A.api.wiz1);
A.api.wiz1Restore();
ok(A.mode.value === 'حجز مسبق' && A.dlv.value === '2027-01-05', '٧) القيم رجعت للشاشة بعد إعادة البناء', { mode: A.mode.value, dlv: A.dlv.value });
ok(A.b2.classList.contains('on') === true, '٨) وال✓ رجع على نفس الزرار من نفس المصدر');

// ---------- ٥) التحكم السلبي: النسخة القديمة (من غير كائن الحالة) ----------
const oldModePicked = () => !!A.mode.value || !!(A.seg && A.seg.querySelector('.dz-s2b.on'));
A.mode.value = ''; A.b2.classList.toggle('on', false);
ok(oldModePicked() === false, '٩) التحكم السلبي: الفحص القديم بيقول «مفيش ميعاد» على نفس الحالة ⇒ ده العيب اللي كان');

// ---------- ٦) الحارس موصول في app.js ----------
ok(/wiz1Restore\(\);/.test(SRC), '١٠) render() بترجّع القيم من الكائن قبل أي إعادة بناء');
ok(!/if \(!domVal\('deliver_by', dlv\)\) miss\.push/.test(SRC), '١١) فحص «آخر ميعاد تسليم» مابقاش على الـDOM لوحده');
ok(/for \(const _el of \[pdate, ptime, dlv\]\) _el\.addEventListener\('input', wiz1Read\)/.test(SRC), '١٢) الكتابة في الكائن بتحصل وقت الإدخال مش وقت الفحص');

console.log('\nWIZ-STEP1-ONE-SOURCE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
