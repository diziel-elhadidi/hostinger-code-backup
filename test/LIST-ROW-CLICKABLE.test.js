'use strict';
// ============================================================================
// LIST-ROW-CLICKABLE — أمر محمد ١ يناير ٢٠٢٧: «الصفوف في القوايم مش بتفتح بالضغط».
//   القياس: الصف كان div/td من غير دور ولا تركيز، فمفيش مساحة ضغط حقيقية ولا وصول بالكيبورد.
//   الحل: مكوّن واحد `rowlink` في h() بيدّي الصف: role=button · tabindex=0 · الضغط على أي خلية
//   (مش النص بس) بيفتح · Enter وSpace بيفتحوا · focus ظاهر (CSS) · والعناصر جوّه الصف بتتصرف لوحدها.
//   التيست ده بيرندر بـ h() **الحقيقية** من public/app.js، وبيعيد تشغيل **نص الصف الحقيقي** من الملف.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const need = (m) => { try { return require(m); } catch (e) { return require(path.join('/workspace/fix2/node_modules', m)); } };
const { JSDOM } = need('jsdom');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
function sliceCall(src, marker) {
  const i = src.indexOf(marker); if (i < 0) throw new Error('مش لاقي ' + marker);
  const hp = src.indexOf('(', i);
  let d = 0;
  for (let k = hp; k < src.length; k++) {
    const c = src[k];
    if (c === '"' || c === "'" || c === '`') { const q = c; k++; while (k < src.length) { if (src[k] === '\\') { k += 2; continue; } if (src[k] === q) break; k++; } continue; }
    if (c === '(') d++; else if (c === ')') { d--; if (!d) return src.slice(i, k + 1); }
  }
  throw new Error('قوس مش مقفول: ' + marker);
}
function sliceFn(src, marker) {   // من `function x(` لقوس الدالة المقفول
  const i = src.indexOf(marker); if (i < 0) throw new Error('مش لاقي ' + marker);
  let d = 0, started = false;
  for (let k = src.indexOf('{', i); k < src.length; k++) {
    const c = src[k];
    if (c === '"' || c === "'" || c === '`') { const q = c; k++; while (k < src.length) { if (src[k] === '\\') { k += 2; continue; } if (src[k] === q) break; k++; } continue; }
    if (c === '{') { d++; started = true; } else if (c === '}') { d--; if (started && !d) return src.slice(i, k + 1); }
  }
  throw new Error('قوس مش مقفول: ' + marker);
}
const SRC_H = sliceFn(APP, 'function h(tag, attrs, ...kids)');

function mkdom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true });
  const { document, window } = dom.window;
  const tr = (s) => String(s == null ? '' : s);
  const guard = (el, fn) => fn;
  const h = new Function('document', 'tr', 'TR_ATTR', 'guard', SRC_H + '; return h;')(document, tr, new Set(), guard);
  return { dom, document, window, h, tr };
}

(async () => {
 try {
  // ---------- (أ) المكوّن نفسه ----------
  const A = mkdom();
  let opened = 0, lastArg = null;
  const row = A.h('tr', { rowlink: (e) => { opened++; lastArg = e && e.type; } },
    A.h('td', {}, 'كود'), A.h('td', {}, 'عميل'), A.h('td', {}, A.h('button', { onclick: () => { } }, 'زرار جوه')));
  A.document.getElementById('root').appendChild(A.h('table', {}, A.h('tbody', {}, row)));

  ok(row.getAttribute('role') === 'button', '(١) الصف عنصر دلالي role=button', row.getAttribute('role'));
  ok(row.getAttribute('tabindex') === '0', '(٢) الصف بيوصله Tab (tabindex=0)', row.getAttribute('tabindex'));
  ok(row.classList.contains('dz-rowlink'), '(٣) الصف عليه كلاس المكوّن .dz-rowlink', row.className);

  // الضغط على **خلية** بعيدة عن النص — ده اللي كان بيفشل قبل كده
  const cell = row.children[1];
  cell.dispatchEvent(new A.window.MouseEvent('click', { bubbles: true }));
  ok(opened === 1, '(٤) الضغط على أي خلية في الصف بيفتح (مش النص بس)', opened);

  row.dispatchEvent(new A.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  ok(opened === 2, '(٥) Enter بيفتح الصف', opened);
  row.dispatchEvent(new A.window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  ok(opened === 3, '(٦) Space بيفتح الصف', opened);

  // عنصر تفاعلي جوّه الصف ما يشغّلش الصف مرتين
  const before = opened;
  row.children[2].querySelector('button').dispatchEvent(new A.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  ok(opened === before, '(٧) Enter على زرار جوّه الصف ما بيفتحش الصف كمان', opened - before);

  // focus ظاهر في CSS
  ok(/\.dz-rowlink\s*\{[^}]*cursor:\s*pointer/.test(CSS), '(٨) CSS: الصف عليه مؤشر ماوس');
  ok(/\.dz-rowlink:focus-visible[^{]*\{[^}]*outline:/.test(CSS), '(٩) CSS: حالة focus ظاهرة (outline)');

  // ---------- (ب) صف حقيقي من الملف: جدول الكيانات (أطراف · مناقصات · عهد · إيجارات · نزاعات · مهام) ----------
  const B = mkdom();
  // نص الصف الحقيقي من public/app.js (h('tr', {rowlink...}) في pageEntity)
  const rowSrc = sliceCall(APP, "h('tr', { rowlink: () => openRow(r) }");
  const openRow = (r) => { B.__opened = r; };
  const makeRow = new Function('h', 'tr', 'ent', 'r', 'cols', 'cell', 'isNum', 'isTestVal', 'openRow', 'bulk', 'sel', 'draw', 'key', 'ci',
    'return (' + rowSrc + ');');
  const rowEl = makeRow(B.h, B.tr, { key: 'parties' }, { code: 'CL-1', name: 'عميل تجريبي', status: 'نشط', is_test: 0 },
    [{ k: 'code', l: 'الكود', t: 'text' }, { k: 'name', l: 'الاسم', t: 'text' }, { k: 'status', l: 'الحالة', t: 'text' }],
    (e, f, v) => B.h('span', {}, String(v == null ? '' : v)), () => false, () => false, openRow, false, new Set(), () => { }, 'parties', 0);
  B.document.getElementById('root').appendChild(B.h('table', {}, B.h('tbody', {}, rowEl)));
  ok(rowEl.getAttribute('role') === 'button' && rowEl.getAttribute('tabindex') === '0', '(١٠) صف القايمة الحقيقي (pageEntity) بقى عنصر تفاعلي', rowEl.outerHTML.slice(0, 120));
  const realCell = rowEl.children[2];   // خلية الحالة — مش النص اللي بيتفتح
  realCell.dispatchEvent(new B.window.MouseEvent('click', { bubbles: true }));
  ok(B.__opened && B.__opened.code === 'CL-1', '(١١) الضغط على خلية في الصف الحقيقي بيفتح السجل فعلًا', JSON.stringify(B.__opened));
  B.__opened = null;
  rowEl.dispatchEvent(new B.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  ok(B.__opened && B.__opened.code === 'CL-1', '(١٢) Enter على الصف الحقيقي بيفتح السجل', JSON.stringify(B.__opened));

  // ---------- (ج) التغطية: مفيش صف بيفتح بالضغط ومش بالمكوّن ----------
  const plainTr = (APP.match(/h\('tr',\s*\{[^}]*\bonclick:/g) || []).length;
  ok(plainTr === 0, '(١٣) مفيش صف جدول بيفتح بـonclick عادي من غير المكوّن', plainTr);
  const links = (APP.match(/rowlink:/g) || []).length;
  ok(links >= 25, '(١٤) المكوّن مطبّق على كل القوايم (' + links + ' صف)', links);

 } catch (e) {
   // فشل واضح مش كراش: لو الاعتماد (المكوّن/الصف الحقيقي) مش موجود، الرسالة بتقول إيه الناقص
   fails++; console.log('✗ الاعتماد الناقص: ' + String((e && e.message) || e));
 }
  console.log('');
  if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
  console.log('OK LIST-ROW-CLICKABLE — الصف كله مساحة ضغط، بالماوس والكيبورد، في المكوّن وفي صف حقيقي');
  process.exit(0);
})();
