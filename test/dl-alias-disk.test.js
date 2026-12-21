'use strict';
const test=require('node:test'); const assert=require('node:assert');
const A=require('../dlalias');
test('لو السجل فاضي بيدور على الملف على الديسك', () => {
  const u=A.targetOrDisk({apps:[]}, 'client');
  assert.ok(/^\/download\/apk\/client\/.+\.apk$/.test(u), 'got: '+u);
});
test('لو السجل فيه نسخة متاحة بيفضلها', () => {
  assert.strictEqual(A.targetOrDisk({apps:[{key:'client',latest:{available:true,url:'/x.apk'}}]}, 'client'), '/x.apk');
});
test('مفتاح مش موجود → فاضي', () => { assert.strictEqual(A.fromDisk('nope-key'), ''); });
