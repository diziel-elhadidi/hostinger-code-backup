'use strict';
// L3: بوابة CSRF للطلبات اللي راكبة على جلسة كوكي. الاختبار على الدالة نفسها (مش HTTP).
const assert = require('node:assert/strict');
const CS = require('../csrf');
const r = (headers, method) => ({ headers, method: method || 'POST' });
assert.equal(CS.blocked(r({ cookie: 'sid=abc' })), true, 'جلسة كوكي من غير هيدر الواجهة = ممنوع');
assert.equal(CS.blocked(r({ cookie: 'theme=dark; sid=abc' })), true, 'كوكي الجلسة بيتلاقى وسط كوكيز تانية');
assert.equal(CS.blocked(r({ cookie: 'csid=xyz' })), true, 'كوكي جلسة العميل كمان');
assert.equal(CS.blocked(r({ cookie: 'sid=abc', 'x-requested-with': 'app' })), false, 'هيدر الواجهة بيعدي');
assert.equal(CS.blocked(r({ cookie: 'sid=abc', 'x-api-key': 'k' })), false, 'مفتاح API بيعدي');
assert.equal(CS.blocked(r({ cookie: 'sid=abc', authorization: 'Bearer t' })), false, 'توكن Bearer بيعدي');
assert.equal(CS.blocked(r({ cookie: 'theme=dark' })), false, 'من غير كوكي جلسة مفيش CSRF');
assert.equal(CS.blocked(r({})), false, 'طلب عام من غير كوكيز مش بيتوقف');
assert.equal(CS.blocked(r({ cookie: 'sid=abc' }, 'GET')), false, 'القراءة مش بتتوقف');
assert.equal(CS.blocked(r({ cookie: 'sid=abc' }, 'DELETE')), true, 'باقي طرق الكتابة مغطاة');
assert.equal(CS.blocked({ headers: {} }), false, 'طلب من غير هيدرز مابيكسرش');
console.log('OK L3 11 checks');
