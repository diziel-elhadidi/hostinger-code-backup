'use strict';
const test=require('node:test'); const assert=require('node:assert');
const fs=require('node:fs'); const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','compute.js'),'utf8');
test('total معرّف صريح في قايمة value', () => {
  assert.ok(/const _VBM_VALUE = \['value', 'total'/.test(src));
});
test('commission لسه بقايمته', () => {
  assert.ok(/const _VBM_COMM = \['commission', 'العمولة فقط', 'عمولة'\]/.test(src));
});
test('القائمتين مستخدمتين', () => {
  assert.ok(/_VBM_COMM\.includes\(_vbmRaw\)/.test(src));
  assert.ok(/_VBM_VALUE\.includes\(_vbmRaw\)/.test(src));
});
