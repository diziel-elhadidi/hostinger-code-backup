'use strict';
const test=require('node:test'); const assert=require('node:assert');
const src=require('fs').readFileSync(require('path').join(__dirname,'..','notify.js'),'utf8');
test('مسار حذف فردي موجود وبيقيّد بالمستخدم', () => {
  assert.ok(/if \(p\[1\] === 'delete'\)/.test(src));
  assert.ok(/DELETE FROM notifications WHERE id=\? AND user_id=\?/.test(src));
});
test('مسح الكل بيقيّد بالمستخدم', () => { assert.ok(/if \(b\.all\) \{ const r = D\.db\.prepare\('DELETE FROM notifications WHERE user_id=\?'\)/.test(src)); });
test('مسح تلقائي أقدم من ٣٠ يوم', () => { assert.ok(/DELETE FROM notifications WHERE user_id=\? AND at < \?/.test(src) && /30 \* 24 \* 3600 \* 1000/.test(src)); });
