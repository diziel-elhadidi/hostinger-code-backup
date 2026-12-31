'use strict';
const test=require('node:test'); const assert=require('node:assert');
const fs=require('node:fs'); const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','compute.js'),'utf8');
test('compute بيقبل ton زي meta', () => {
  assert.ok(/=== 'طن' \|\| String\(f\.unit \|\| ''\)\.trim\(\) === 'ton'/.test(src), 'compute لسه بيعرف «طن» بس');
});
test('meta لسه بتقبل الاتنين', () => {
  const m=fs.readFileSync(path.join(__dirname,'..','meta.js'),'utf8');
  assert.ok(/u === 'طن' \|\| u === 'ton'/.test(m), 'meta اتغيّرت');
});
