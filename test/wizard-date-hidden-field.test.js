'use strict';
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const at = SRC.indexOf('const domVal = ');
const end = SRC.indexOf('\n', at);
ok(at > 0 && end > at, 'domVal موجودة في public/app.js');
let domVal = null;
if (at > 0 && end > at) {
  try { domVal = new Function('document', SRC.slice(at, end) + '\nreturn domVal;')(null); } catch (e) { ok(false, 'domVal بتتحلل', e.message); }
}
const mk = (v, vis) => ({ value: v, getBoundingClientRect: () => (vis ? { width: 707, height: 47 } : { width: 0, height: 0 }) });
const fakeDoc = { querySelectorAll: () => [mk('', false), mk('2027-01-09', true)] };
const fakeDocQ = { querySelectorAll: () => [mk('', false), mk('2027-01-09', true)], querySelector: () => mk('', false) };
const run = (doc) => { try { return new Function('document', SRC.slice(at, end) + '\nreturn domVal;')(doc)('deliver_by', null); } catch (e) { return 'ERR:' + e.message; } };
if (domVal) {
  ok(run(fakeDoc) === '2027-01-09', 'الحقل المخفي الفاضي مبيسبقش المرئي المليان', run(fakeDoc));
  ok(run(fakeDocQ) === '2027-01-09', 'حتى لو querySelector بيرجع المخفي، domVal بيلاقي المليان', run(fakeDocQ));
  ok(run({ querySelectorAll: () => [] }) === '', 'مفيش حقل ⇒ فاضي');
}
ok(/add\('آخر ميعاد تسليم', domVal\('deliver_by', dlv\)\)/.test(SRC), 'reviewNodes بيقرا آخر ميعاد تسليم من domVal');
ok(!/add\('آخر ميعاد تسليم', dlv\.value\)/.test(SRC), 'مفيش قراءة من dlv.value في المراجعة');
console.log('\nwizard-date-hidden-field: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
