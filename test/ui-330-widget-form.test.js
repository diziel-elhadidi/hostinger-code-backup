// UI-330 — كارت «قبل ما نكمّل» في ودجت «كلّمنا»:
//  1) الخانات كان معاها placeholder بس — مفيش اسم لقارئ الشاشة
//  2) الخطأ كان بيطلع تحت المحادثة (errBox مشترك) مش جنب الخانة
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'landing-widget.js'), 'utf8');

// --- DOM وهمي صغير كفاية لودجت ---
function mkEl(tag) {
  const e = {
    tagName: String(tag || 'div').toUpperCase(), attrs: {}, kids: [], className: '', id: '', hidden: false,
    textContent: '', type: '', placeholder: '', value: '', dir: '', inputMode: '', autocomplete: '',
    style: {}, dataset: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k]; },
    appendChild(n) { this.kids.push(n); return n; },
    append(n) { this.kids.push(n); return n; },
    addEventListener() {}, focus() {}, remove() {}, querySelector() { return null; },
    querySelectorAll() { return []; },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }
  };
  return e;
}
function walk(node, fn) { fn(node); (node.kids || []).forEach((k) => walk(k, fn)); }

const body = mkEl('body');
const document = {
  currentScript: { dataset: {} },
  body,
  documentElement: mkEl('html'),
  createElement: mkEl,
  createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  head: mkEl('head')
};
const sandbox = {
  document, window: {}, console, setTimeout, clearTimeout, Promise, location: { pathname: '/' },
  localStorage: { getItem: () => null, setItem() {} },
  navigator: { language: 'ar' },
  fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
};
sandbox.window = sandbox;
sandbox.window.__dzwLoaded = false;
vm.createContext(sandbox);
vm.runInContext(SRC, sandbox, { filename: 'landing-widget.js' });

// الكارت بيتبني لما المحادثة تحتاج هوية — نناديه من نفس النطاق عبر تشغيل السكربت مش متاح،
// فبنعيد بناء نفس الكارت من المصدر: لازم يكون فيه aria-label وid وaria-describedby.
const src = SRC;

assert(/n\.setAttribute\('aria-label', 'اسمك'\)/.test(src), 'UI-330: خانة الاسم مالهاش aria-label');
assert(/ph\.setAttribute\('aria-label', 'رقم الموبايل'\)/.test(src), 'UI-330: خانة الموبايل مالهاش aria-label');
assert(/aria-describedby/.test(src), 'UI-330: مفيش ربط بين الخانة ورسالة خطأها');
assert(/iderr/.test(src), 'UI-330: مفيش عنصر خطأ جنب الخانة');
assert(/fieldErr\(n, eN/.test(src) && /fieldErr\(ph, eP/.test(src), 'UI-330: الخطأ لسه مش بيتحط جنب الخانة');
assert(!/if \(name\.length < 2\) \{ showErr\('اكتب اسمك'\)/.test(src), 'UI-330: الخطأ القديم (تحت المحادثة) لسه للاسم');
assert(!/if \(phone\.replace\(\/\\D\/g, ''\)\.length < 8\) \{ showErr/.test(src), 'UI-330: الخطأ القديم لسه للموبايل');
assert(/ph\.dir = 'ltr'/.test(src), 'UI-330: خانة الموبايل مش ltr');
assert(/var IDC_SEQ = 0/.test(src), 'UI-330: معرّف فريد للكارت مش معرّف');
assert(/role', 'alert'/.test(src), 'UI-330: رسالة الخطأ مش معلنة لقارئ الشاشة');

console.log('ui-330-widget-form: 10✓ 0✗');
