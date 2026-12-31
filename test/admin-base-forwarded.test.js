'use strict';
// ============================================================================
// admin-base-forwarded.test.js — انحدار p7: `opts.adminBase` كان بيتستقبل ويتجاهل.
//   القاعدة: الإداري يتحسب على الوعاء اللي النقلة بتحدده (السعر − الإضافات)،
//   عشان المحرك والفاتورة ما يفرقوش.
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('pricelayer مابيعدّيش adminBase على الفاضي', () => {
  assert.ok(/const _adminBase = \+o\.adminBase > 0/.test(read('pricelayer.js')), 'adminBase مش مقروء في pricelayer');
});

test('moneyrule بيعرف adminBase', () => {
  assert.ok(/const adminBase = \+o\.adminBase > 0/.test(read('moneyrule.js')), 'moneyrule مابيعرفش adminBase');
});

test('الإداري بيتحسب على الوعاء مش على B دايمًا', () => {
  assert.ok(/const admin = r2\(adminBase \* c\.admin\);/.test(read('moneyrule.js')), 'admin لسه على B');
});

test('التمرير بيوصل في المسارين (بسعر مالك ومن غيره)', () => {
  const s = read('pricelayer.js');
  const hits = (s.match(/adminBase: _adminBase/g) || []).length;
  assert.ok(hits === 2, 'التمرير مش في المسارين — لقيت ' + hits);
});
