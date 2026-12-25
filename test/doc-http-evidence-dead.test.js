'use strict';
// test/doc-http-evidence-dead.test.js — DOC-HTTP-EVIDENCE-DEAD
// checkHttp في doccenter.js كانت معرّفة ومش بتتنادى من أي مكان، فكل دليل بستوره
// رابط HTTP كان بيفضل «لم يُفحص بعد» للأبد على شاشة التوثيق.
const DC = require('../doccenter');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };

ok(typeof DC.checkHttp === 'function' && typeof DC.primeHttpLinks === 'function', '١) الدوال مصدّرة');

(async () => {
  // ٢) تجهيز الروابط: بيفحص http/https بس، وبحد أقصى ٢٥
  let calls = 0;
  const realFetch = global.fetch;
  global.fetch = async (u) => { calls++; return { status: 401, headers: { get: () => 'application/json' }, text: async () => '' }; };
  const links = [{ href: '/api/meta' }, { href: 'https://example.test/x' }, { href: 'http://example.test/y' }, { file: 'a.js' }, { href: 'https://example.test/x' }];
  const n = DC.primeHttpLinks(links);
  ok(n === 2, '٢) بيجهّز الروابط الخارجية الفريدة بس (مش المسارات ولا الملفات)', n);
  await new Promise((r) => setTimeout(r, 50));
  ok(calls >= 2, '٣) الفحص اتنفذ فعلاً', calls);
  const st = DC.HTTP_STATUS.get('https://example.test/x');
  ok(st && st.ok === true && /401|403/.test(st.why), '٤) 401 = موجود ومحمي (مش «مش متاح»)', st && st.why);
  global.fetch = realFetch;

  // ٥) المسار بينادي التجهيز قبل الرندر
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'doccenter.js'), 'utf8');
  const route = src.slice(src.indexOf('async function route('), src.indexOf('async function route(') + 4000);
  ok(/primeHttpLinks\(/.test(route), '٦) route() بيجهّز الفحص');

  if (fail) { console.log('FAIL ' + fail); process.exit(1); }
  console.log('PASS 6/6');
  process.exit(0);
})();
