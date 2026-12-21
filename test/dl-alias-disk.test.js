'use strict';
// لو فيه ملف APK فعلي على الديسك → بنخدمه هو (200 بالملف)، والسجل احتياطي.
const test=require('node:test'); const assert=require('node:assert');
const A=require('../dlalias');
test('الملف الموجود على الديسك بيكسب', () => {
  const u=A.targetOrDisk({apps:[{key:'client',latest:{available:true,url:'/x.apk'}}]}, 'client');
  assert.ok(/^\/download\/apk\/client\/.+\.apk$/.test(u), 'got: '+u);
});
test('مفيش ملف → السجل', () => {
  assert.strictEqual(A.targetOrDisk({apps:[{key:'nope-key',latest:{available:true,url:'/x.apk'}}]}, 'nope-key'), '/x.apk');
});
test('مفيش الاتنين → فاضي', () => { assert.strictEqual(A.targetOrDisk({apps:[]}, 'nope-key'), ''); });
