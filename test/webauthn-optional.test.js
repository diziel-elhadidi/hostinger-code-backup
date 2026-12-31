'use strict';
// 2026-12-22: غياب @simplewebauthn/server مايقفلش مسار المستخدمين — 503 بدل 500.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { if (c) console.log('✓ ' + m); else { fails++; console.log('✗ ' + m); } };

let OD = {};
try { OD = require(path.join(root, 'optionaldep')); } catch (e) { console.log('load optionaldep: ' + e.message); OD = {}; }
ok(typeof OD.tryRequire === 'function', 'optionaldep بيصدّر tryRequire');
if (typeof OD.tryRequire === 'function') {
  ok(OD.tryRequire('x', () => { throw new Error('MODULE_NOT_FOUND'); }) === null, 'موديول ناقص → null من غير ما يرمي');
  const fake = { a: 1 };
  ok(OD.tryRequire('x', () => fake) === fake, 'موديول موجود → بيرجّعه');
  ok(OD.tryRequire('x', () => null) === null, 'require بيرجّع null → null');
}

const wa = fs.readFileSync(path.join(root, 'webauthn.js'), 'utf8');
ok(/optionaldep'\)\.tryRequire\('@simplewebauthn\/server'\)/.test(wa), 'webauthn بيحمّل الحزمة عبر tryRequire');
ok(!/^} = require\('@simplewebauthn\/server'\);/m.test(wa), 'مفيش require مباشر غير محمي في أول الملف');
ok(/const available = \(\) => !!_SW/.test(wa), 'webauthn بيصدّر available()');
ok(/503/.test(wa) && /WEBAUTHN_UNAVAILABLE/.test(wa), 'المسار بيرجّع 503 برمز واضح بدل 500');
ok(/module\.exports = \{[^}]*available/.test(wa), 'available متصدّر');

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const deps = Object.assign({}, pkg.dependencies, pkg.optionalDependencies);
ok(!!deps['@simplewebauthn/server'], 'الحزمة مذكورة في package.json');

console.log(fails ? (fails + ' فشل') : 'كله نجح');
process.exit(fails ? 1 : 0);
