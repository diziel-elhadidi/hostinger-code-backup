// UI-268-NO-CONFIRM — الشيت قال «صفر window.confirm ⇒ كل مسارات الحذف بضغطة واحدة».
// الحقيقة: فيه `askConfirm` مستخدمة ١٤١ مرة، فالتأكيد موجود — لكن الزرار الافتراضي كان «تأكيد» بلون عادي،
//   فالحذف بيبان زي أي موافقة. المطلوب: زرار **أحمر** مكتوب عليه **«احذف»** على مسارات الحذف.
// الفحص ده بينفّذ `askConfirm` نفسها (مش بيقرا نص) وبيشوف الزرار اللي بيطلع.
const fs = require('node:fs'), path = require('node:path'), assert = require('assert');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = SRC.indexOf('function askConfirm(');
assert.ok(i > 0, 'askConfirm موجودة في app.js');
const j = SRC.indexOf('function askText(', i);
const src = SRC.slice(i, j);

const h = (tag, props, ...kids) => ({ tag, props: props || {}, kids });
let lastTree = null;
const dialog = (fn) => { lastTree = fn(() => {}); return Promise.resolve(false); };
const askConfirm = new Function('h', 'dialog', src + '\nreturn askConfirm;')(h, dialog);

const buttons = (tree) => (tree.kids || []).flatMap((k) => (k && k.kids ? buttons(k) : [])).concat((tree.kids || []).filter((k) => k && k.tag === 'button'));
const okBtn = () => { const bs = (lastTree.kids || []).find((k) => k && k.tag === 'div'); return (bs.kids || [])[0]; };

(async () => {
  // ١) رسالة حذف ⇒ الزرار «احذف» وأحمر
  await askConfirm('حذف هذا النشاط؟');
  let b = okBtn();
  assert.strictEqual(b.kids[0], 'احذف', 'رسالة حذف ⇒ الزرار «احذف» — الفعلي ' + b.kids[0]);
  assert.ok(/danger/.test(b.props.class), 'الزرار أحمر — الفعلي ' + b.props.class);

  // ٢) رسالة مسح/إلغاء كمان
  for (const m of ['مسح الملف؟', 'تلغي لينك المشاركة؟', 'إلغاء الطلب؟']) {
    await askConfirm(m);
    const bb = okBtn();
    assert.strictEqual(bb.kids[0], 'احذف', m + ' ⇒ «احذف» — الفعلي ' + bb.kids[0]);
    assert.ok(/danger/.test(bb.props.class), m + ' ⇒ أحمر');
  }

  // ٣) رسالة عادية ⇒ «تأكيد» مش أحمر (مش بنلوّن كل حاجة)
  await askConfirm('تحفظ التغييرات؟');
  let n = okBtn();
  assert.strictEqual(n.kids[0], 'تأكيد', 'رسالة عادية ⇒ «تأكيد» — الفعلي ' + n.kids[0]);
  assert.ok(!/danger/.test(n.props.class), 'رسالة عادية ⇒ مش أحمر');

  // ٤) اللي بيمرر اسم/لون بنفسه مش بيتغيّر
  await askConfirm('حذف؟', 'امسح خالص', false);
  let c = okBtn();
  assert.strictEqual(c.kids[0], 'امسح خالص', 'الاسم الممرَّر بيتحترم');
  assert.ok(!/danger/.test(c.props.class), 'اللون الممرَّر بيتحترم');

  // ٥) زر «رجوع» موجود دايماً
  const back = (lastTree.kids.find((k) => k && k.tag === 'div').kids || [])[1];
  assert.strictEqual(back.kids[0], 'رجوع', 'زرار رجوع موجود');

  console.log('UI-268-DELETE-CONFIRM PASS ' + JSON.stringify({ delete_label: 'احذف', danger: true, normal_label: 'تأكيد', back: 'رجوع' }));
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
