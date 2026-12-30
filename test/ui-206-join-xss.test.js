// UI-206 — حملة الدعوة كانت بتتحط في innerHTML، فأي لينك بحملة فيها سكربت بيشتغل في متصفح اللي يفتحه.
// القرار: النص الجاي من السيرفر يتحط بـtextContent، واللي لازم HTML يتحط بـesc().
// التيست بيشغّل سكربت join.html الحقيقي في DOM وهمي وبيبعت حملة فيها <img onerror>.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'join.html'), 'utf8');
const PAYLOAD = '<img src=x onerror="window.__pwned=1">';

function scriptText() {
  const m = HTML.match(/<script>([\s\S]*?)<\/script>/);
  assert(m && m[1] && m[1].length > 500, 'join.html: مفيش سكربت مضمّن نلاقيه');
  return m[1];
}

function makeEl(id) {
  const el = {
    id: id || '', tagName: 'DIV', className: '', style: {}, value: '', checked: false, disabled: false,
    textContent: '', innerHTML: '', children: [],
    classList: { toggle() {}, add() {}, remove() {} },
    appendChild(n) { this.children.push(n); if (n && n.textContent) this.textContent += n.textContent; return n; },
    addEventListener() {}, focus() {}, querySelector() { return null; }, remove() {}
  };
  return el;
}

function run(withPayload) {
  const els = {};
  ['top', 'h1', 'sub', 'f', 'pwbox', 'sclsbox', 'otp', 'otpmsg', 'msg', 'go', 'otpgo', 'name', 'phone', 'email',
    'marketing', 'password', 'supplier_class', 'trucks_count', 'otpcode'].forEach((k) => { els[k] = makeEl(k); });
  const document = {
    getElementById: (id) => els[id] || (els[id] = makeEl(id)),
    createElement: (tag) => { const e = makeEl(''); e.tagName = String(tag).toUpperCase(); return e; },
    createTextNode: (t) => ({ textContent: String(t), nodeType: 3 }),
    querySelector: () => null,
    addEventListener: () => {}
  };
  const sandbox = {
    document,
    location: { search: '?c=INV-1', hash: '' },
    URLSearchParams,
    window: {},
    console,
    setTimeout,
    Promise,
    fetch: () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        kind: 'client', kind_ar: 'عميل',
        company: withPayload ? PAYLOAD : 'شركة النيل',
        campaign: withPayload ? PAYLOAD : 'حملة يوليو'
      })
    })
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(scriptText(), sandbox, { filename: 'join.html:inline' });
  return new Promise((res) => setTimeout(() => res(els), 60));
}

(async () => {
  const els = await run(true);

  // 1) اللي اتكتب في sub لازم يكون نص خام، مش HTML
  assert(!/<img/i.test(els.sub.innerHTML || ''), 'UI-206: الحملة دخلت innerHTML — XSS لسه موجود');
  assert(els.sub.textContent.includes(PAYLOAD), 'UI-206: نص الحملة لازم يظهر زي ما هو (مش يتمسح)');

  // 2) مفيش أي innerHTML في الصفحة استقبل الـpayload
  const leaked = Object.keys(els).filter((k) => /<img/i.test(els[k].innerHTML || ''));
  assert.deepStrictEqual(leaked, [], 'UI-206: الـpayload ظهر في innerHTML عند: ' + leaked.join(', '));

  // 3) الحالة العادية لسه بتشتغل
  const ok = await run(false);
  assert(/شركة النيل/.test(ok.sub.textContent), 'UI-206: اسم الشركة العادي اختفى');
  assert(/حملة يوليو/.test(ok.sub.textContent), 'UI-206: اسم الحملة العادي اختفى');
  assert(/نوع الحساب/.test(ok.sub.textContent), 'UI-206: سطر نوع الحساب اختفى');

  console.log('ui-206-join-xss: 5✓ 0✗');
})().catch((e) => { console.error('ui-206-join-xss: FAIL — ' + e.message); process.exit(1); });
