'use strict';
// NOTIF-TYPE / UJ-NOTIF-TYPE — تيست سلوك على الهيلبر نفسه، مش grep على نصوص.
//   node test/notif-type-portal-sharp.test.js
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

const start = SRC.indexOf('function _notifyTyped(');
ok(start > -1, 'portal.js فيه الهيلبر _notifyTyped');
let body = '';
if (start > -1) { let d = 0; const b = SRC.indexOf('{', start); for (let k = b; k < SRC.length; k++) { if (SRC[k] === '{') d++; else if (SRC[k] === '}') { d--; if (!d) { body = SRC.slice(start, k + 1); break; } } } }
ok(body.length > 40, 'استخرجت جسم الهيلبر كامل');

const sent = [], aud = [];
const req = (m) => (m === './notify' ? { notify: (list, n) => { sent.push({ list, n }); return 1; }, safe: (f) => f() } : m === './db' ? { audit: (...a) => aud.push(a) } : {});
let fn = null;
try { fn = new Function('require', 'D', body + '\nreturn _notifyTyped;')(req, { audit: (...a) => aud.push(a) }); } catch (e) { }
ok(typeof fn === 'function', 'الهيلبر بيشتغل لما يتنادى');
if (typeof fn === 'function') {
  fn(['u1', 'u2'], { title: 'x', tag: 'geo-OP-1' }, 'trip');
  ok(sent.length === 1 && sent[0].n.type === 'trip', 'النوع بيتحط على الإشعار قبل الإرسال', sent[0] && sent[0].n);
  ok(JSON.stringify(sent[0].list) === '["u1","u2"]', 'المستلمين زي ما هم');
  const before = sent.length;
  fn([], { title: 'y', tag: 't1' }, 'offers');
  ok(sent.length === before, 'مستلم فاضي = مفيش إرسال');
  ok(aud.some((a) => a[1] === 'notify_skipped_no_recipients'), 'المستلم الفاضي بيتسجل في التدقيق بدل ما الإشعار يضيع');
  fn([null, '', 0, 'u3'], { title: 'z' }, 'drivers');
  ok(sent.length === before + 1 && sent[sent.length - 1].list.length === 1, 'الفاضي بيتشال من القايمة');
  fn('u9', { title: 'w' }, 'account');
  ok(sent[sent.length - 1].list.length === 1 && sent[sent.length - 1].list[0] === 'u9', 'مستلم واحد مش مصفوفة');
}
const calls = (SRC.match(/_notifyTyped\(/g) || []).length;
// ٢٨ ديسمبر ٢٠٢٦ — قرار main: إشعار «طلب إضافي» اتضاف فعلًا (نداءين)، والعدّاد الصح ٢٨ مش ٢٧.
// التيست بيتحدّث للسلوك الحالي؛ الكود مش بيتغيّر عشان عدّاد.
// ٣٠ ديسمبر ٢٠٢٦ — TRUCK-CHANGE-CLIENT-NOTIFY: إشعار «تغيير عربية في نقلتك» للعميل (نداء واحد مصنّف) ⇒ العدّاد ٢٩.
ok(calls === 29, '٢٥ نداء + الهيلبر + إشعار ٢٦٦٥ «طلب إضافي» (نداءين) + إشعار تغيير العربية = ٢٩', calls);
const ALLOWED = ['trip', 'account', 'contract', 'offers', 'approvals', 'incident', 'drivers'];
const types = (SRC.match(/, '(trip|account|contract|offers|approvals|incident|drivers)'\)/g) || []).map((s) => s.slice(3, -2));
ok(types.length === 26, '٢٥ نداء مصنّف', types.length);
ok(types.every((t) => ALLOWED.indexOf(t) >= 0), 'كل نوع من القايمة');
ok(SRC.indexOf('NTm.notify(list, Object.assign({}, n, { type }))') > 0, 'الإرسال بيمر من مكان واحد بلا نوع ناقص');
console.log(fail ? 'FAILED ' + fail : 'PASS');
process.exit(fail ? 1 : 0);
