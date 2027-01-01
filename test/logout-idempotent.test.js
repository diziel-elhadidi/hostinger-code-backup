'use strict';
const test=require('node:test'); const assert=require('node:assert');
const src=require('fs').readFileSync(require('path').join(__dirname,'..','server.js'),'utf8');
test('الخروج من غير جلسة بيرجّع 200', () => {
  assert.ok(/if \(!u && p\[0\] === 'logout' && req\.method === 'POST'\)/.test(src));
  assert.ok(/return send\(res, 200, \{ ok: true, session: 'none' \}/.test(src));
});
test('بوابة 401 لسه موجودة لباقي المسارات', () => {
  assert.ok(/if \(!u\) \{ const _e = new HttpErr\(401, 'سجّل الدخول'\)/.test(src));
});
