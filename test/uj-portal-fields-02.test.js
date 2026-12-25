'use strict';
// test/uj-portal-fields-02.test.js — UJ-PORTAL-FIELDS-02 (قسم ١ العميل)
//   البند: قايمة سماح العميل (allow-list) بدل منع بالأسماء. أي حقل مش في القايمة بيتشال
//   قبل ما يوصل للإنشاء — يعني العميل ما يقدرش يكتب سعر ولا مسافة ولا نسبة.
//   node test/uj-portal-fields-02.test.js
const fs = require('node:fs'); const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const i = SRC.indexOf('const PORTAL_ALLOW = new Set([');
const j = SRC.indexOf(']);', i);
const block = i >= 0 && j > i ? SRC.slice(i, j) : '';
ok(block.length > 0, 'UJ-PORTAL-FIELDS-02: قايمة السماح معرّفة كـSet', String(block.length));
ok(/new Set\(\[\.\.\.PORTAL_FIELDS_CREATE, \.\.\.PORTAL_FIELDS_EDIT/.test(block), 'UJ-PORTAL-FIELDS-02: القايمة مبنية من قوايم الحقول (إنشاء + تعديل)', block.slice(0, 80));

// القايمة سماح: أي حقل مش فيها بيتشال — مش العكس
ok(/for \(const _ak of Object\.keys\(b\)\) if \(!PORTAL_ALLOW\.has\(_ak\)\) delete b\[_ak\]/.test(SRC), 'UJ-PORTAL-FIELDS-02: الطلب بيتنضف بحذف كل حقل مش في القايمة', 'مش موجود');
const denyNames = SRC.match(/DENY_FIELDS|BLOCKED_FIELDS|ممنوع.*الحقول/g) || [];
ok(denyNames.length === 0, 'UJ-PORTAL-FIELDS-02: مفيش قايمة منع بالأسماء بديلة', JSON.stringify(denyNames));

// حقول الفلوس والداخلية ممنوعة على العميل
const money = ['price', 'client_price', 'c_rate', 's_rate', 'margin', 'unit_price'];
const leaked = money.filter((k) => new RegExp("'" + k + "'").test(block));
ok(leaked.length === 0, 'UJ-PORTAL-FIELDS-02: حقول السعر والهامش مش في قايمة العميل', JSON.stringify(leaked));

const internal = ['is_test', 'created_by', 'offer', 'status'];
const leaked2 = internal.filter((k) => new RegExp("'" + k + "'").test(block));
ok(leaked2.length === 0, 'UJ-PORTAL-FIELDS-02: حقول داخلية (is_test · created_by · offer · status) مش في قايمة العميل', JSON.stringify(leaked2));

// الحقول المشروعة موجودة (القايمة مش فاضية ولا مقفولة على كل حاجة)
const ci = SRC.indexOf('const PORTAL_FIELDS_CREATE = new Set([');
const cj = SRC.indexOf(']);', ci);
const createBlock = ci >= 0 && cj > ci ? SRC.slice(ci, cj) : '';
const legit = ['from_place', 'to_place', 'tons'];
const missing = legit.filter((k) => createBlock.indexOf("'" + k + "'") < 0);
ok(missing.length === 0, 'UJ-PORTAL-FIELDS-02: الحقول المشروعة للطلب موجودة في القايمة', JSON.stringify(missing));

console.log('\nuj-portal-fields-02: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
