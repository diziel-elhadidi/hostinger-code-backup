// UI-150 — كارت «مستنداتي» للسواق كان بيعرض الأربع مستندات الاختيارية بس،
// والنص كان بيقول «لن تتأخر رحلتك» مع إن الرخصة/السجل/التأمين/الصورة بتوقف أول نقلة (drvgate).
// السيرفر بيرجّع kinds كاملة + optional_kinds + docs، فالشاشة تعرضهم كلهم وتقول الحقيقة.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'driverdocs.js'), 'utf8');

function el(tag, attrs, ...kids) {
  const e = {
    tag: tag || 'div', attrs: attrs || {}, kids: [], text: '',
    className: (attrs && attrs.class) || '', style: (attrs && attrs.style) || '',
    replaceChildren(...n) { this.kids = n.filter(Boolean); },
    append(...n) { this.kids.push(...n.filter(Boolean)); },
    appendChild(n) { this.kids.push(n); return n; }
  };
  kids.forEach((k) => { if (k != null) e.kids.push(k); });
  return e;
}
function textOf(node) {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  let s = node.text ? node.text : '';
  s += ' ' + (node.kids || []).map(textOf).join(' ');
  return s;
}

const PAYLOAD = {
  kinds: ['رخصة قيادة', 'بطاقة / سجل تجاري', 'تأمين', 'صورة', 'شهادة تحليل مخدرات', 'فيش جنائي', 'تصريح دخول', 'تأشيرة'],
  optional_kinds: ['شهادة تحليل مخدرات', 'فيش جنائي', 'تصريح دخول', 'تأشيرة'],
  docs: [
    { id: 7, kind: 'رخصة قيادة', name: 'lic.jpg', expiry: '2027-05-01', state: 'valid', review: 'معتمد' }
  ],
  items: [
    { kind: 'شهادة تحليل مخدرات', optional: true, doc: { id: 9, kind: 'شهادة تحليل مخدرات', name: 'drug.pdf', expiry: null, state: 'none', review: null } },
    { kind: 'فيش جنائي', optional: true, doc: null },
    { kind: 'تصريح دخول', optional: true, doc: null },
    { kind: 'تأشيرة', optional: true, doc: null }
  ]
};

function render(payload) {
  const sandbox = {
    console,
    h: el,
    api: async () => payload,
    modal: () => {}, toast: () => {}, closeModal: () => {},
    document: { createElement: el }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox, { filename: 'driverdocs.js' });
  return sandbox.window.drvDocsPanel();
}

(async () => {
  const box = render(PAYLOAD);
  await new Promise((r) => setTimeout(r, 30));
  const t = textOf(box);

  // 1) المستندات المطلوبة الأربعة لازم تظهر
  ['رخصة قيادة', 'بطاقة / سجل تجاري', 'تأمين', 'صورة'].forEach((k) => {
    assert(t.includes(k), 'UI-150: المستند المطلوب مش ظاهر: ' + k);
  });
  // 2) الاختيارية لسه ظاهرة
  assert(t.includes('شهادة تحليل مخدرات'), 'UI-150: المستند الاختياري اختفى');
  assert(t.includes('تأشيرة'), 'UI-150: المستند الاختياري اختفى');

  // 3) التمييز مطلوب/اختياري موجود
  assert(/\(مطلوب\)/.test(t), 'UI-150: مفيش علامة (مطلوب)');
  assert(/\(اختياري\)/.test(t), 'UI-150: مفيش علامة (اختياري)');

  // 4) الجملة المضللة اختفت
  assert(!/لن تتأخر رحلتك/.test(t), 'UI-150: جملة «لن تتأخر رحلتك» لسه موجودة');
  assert(!/مستنداتي \(اختيارية\)/.test(t), 'UI-150: العنوان لسه بيقول (اختيارية)');

  // 5) تنبيه بالناقص: الرخصة مرفوعة ومعتمدة، فالناقص = سجل + تأمين + صورة = 3
  assert(/ناقص 3 مستند مطلوب/.test(t), 'UI-150: عدد الناقص غلط — المتوقع 3، النص: ' + t.slice(0, 200));

  // 6) المرفوع والمعتمد بيظهر بحالته
  assert(/معتمد/.test(t), 'UI-150: حالة الاعتماد مش ظاهرة');

  // 7) سيرفر قديم من غير kinds: يرجع لـitems بدل ما يقع
  const old = await (async () => {
    const b = render({ items: PAYLOAD.items });
    await new Promise((r) => setTimeout(r, 30));
    return textOf(b);
  })();
  assert(old.includes('فيش جنائي'), 'UI-150: fallback لسيرفر قديم مش شغال');

  console.log('ui-150-driverdocs: 12✓ 0✗');
})().catch((e) => { console.error('ui-150-driverdocs: FAIL — ' + e.message); process.exit(1); });
