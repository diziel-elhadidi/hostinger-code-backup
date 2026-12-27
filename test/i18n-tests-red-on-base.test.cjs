'use strict';
// I18N-TESTS-RED-ON-BASE: تيستات الترجمة بتفشل على الأساس 6466f44b
const N = require('./_named')('I18N-TESTS-RED-ON-BASE');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const FILES = ['i18n-display-only.test.js', 'i18n-duplicate-keys-132.test.js', 'i18n-logic-values.test.js', 'i18n-norm.test.js', 'i18n-visible-strings.test.js', 'uj-38-i18n4-names.test.js', 'uj-45-i18n2-ui-en.test.js', 'uj-i18n-5-sharp.test.js'];
const red = [];
for (const f of FILES) {
  let out = '';
  try {
    out = execFileSync(process.execPath, [path.join(__dirname, f)], { cwd: ROOT, env: Object.assign({}, process.env, { DZ_ENVGUARD_CI: '1' }), timeout: 90000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (/✗|FAIL|failed|not ok/i.test(out)) red.push(f + ':red-line');
  } catch (e) {
    red.push(f + ':exit' + (e.status == null ? '?' : e.status));
  }
}
console.log('RED ' + JSON.stringify(red));
N.ok(red.length > 0, 'فيه تيستات ترجمة حمراء على الأساس', red);
N.done();
