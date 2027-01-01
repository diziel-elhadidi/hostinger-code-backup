'use strict';
// test/require-exports-checker.test.js — REQUIRE-EXPORTS-FALSE-POSITIVE (2026-12-25)
//
// الخلفية: حارس `test/require-exports.test.js` كان بيقول إن `envguard.forceFilterAllowed`
// مش متصدّرة — وهي متصدّرة فعلًا. السبب: هارنس التيستات بيستبدل envguard بـstub ناقص
// **قبل** أي require، فالحارس كان بيقيس نسخة الـstub مش الملف.
//
// الإصلاح: الحارس بيسأل الملف الحقيقي (عملية Node منفصلة، مفيش stubs فيها) قبل ما يحكم.
// التيست ده بيثبت الحالتين اللي طلبها main:
//   ١) تصدير shorthand  `module.exports = { fnA }`  → يعدّي
//   ٢) تصدير صريح       `module.exports = { fnB: fnB }` → يعدّي
//   ٣) تصدير ناقص فعلًا (دالة مش موجودة) → **يفشل** (مفيش سكوت)
//
//   node test/require-exports-checker.test.js

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const RD = require('./_realdeps');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-reqexports-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');

const shorthand = path.join(DIR, 'shorthand.js');
fs.writeFileSync(shorthand, "'use strict';\nfunction fnA() { return 'a'; }\nmodule.exports = { fnA };\n");

const explicit = path.join(DIR, 'explicit.js');
fs.writeFileSync(explicit, "'use strict';\nfunction fnB() { return 'b'; }\nmodule.exports = { fnB: fnB };\n");

const partial = path.join(DIR, 'partial.js');
fs.writeFileSync(partial, "'use strict';\nfunction fnC() { return 'c'; }\nmodule.exports = { fnC };\n");

// ١) shorthand — من الكائن اللي في الإيد
const mA = require(shorthand);
ok(typeof mA.fnA === 'function', 'REQUIRE-EXPORTS-FALSE-POSITIVE: shorthand `{ fnA }` متصدّرة');
ok(RD.hasFunction(mA, 'fnA', shorthand).ok === true, 'REQUIRE-EXPORTS-FALSE-POSITIVE: الحارس بيقبل shorthand من الكائن', RD.hasFunction(mA, 'fnA', shorthand));

// ٢) صريح — من الكائن اللي في الإيد
const mB = require(explicit);
ok(typeof mB.fnB === 'function', 'REQUIRE-EXPORTS-FALSE-POSITIVE: صريح `{ fnB: fnB }` متصدّرة');
ok(RD.hasFunction(mB, 'fnB', explicit).ok === true, 'REQUIRE-EXPORTS-FALSE-POSITIVE: الحارس بيقبل الصريح من الكائن', RD.hasFunction(mB, 'fnB', explicit));

// ٣) نفس الحالتين من **الملف الحقيقي** — وده بالظبط وضع الـstub: كائن فاضي في الإيد
const stub = {};
const viaA = RD.hasFunction(stub, 'fnA', shorthand);
const viaB = RD.hasFunction(stub, 'fnB', explicit);
ok(viaA.ok === true && viaA.via === 'real-module', 'REQUIRE-EXPORTS-FALSE-POSITIVE: shorthand بيتقبل من الملف الحقيقي لما الكائن stub', viaA);
ok(viaB.ok === true && viaB.via === 'real-module', 'REQUIRE-EXPORTS-FALSE-POSITIVE: الصريح بيتقبل من الملف الحقيقي لما الكائن stub', viaB);

// ٤) تصدير ناقص فعلًا — لازم يفشل، من الكائن ومن الملف
const viaMissing = RD.hasFunction(stub, 'fnMissing', shorthand);
ok(viaMissing.ok === false, 'REQUIRE-EXPORTS-FALSE-POSITIVE: دالة مش متصدّرة فعلًا بتفشل (مفيش سكوت)', viaMissing);
const viaMissing2 = RD.hasFunction(require(partial), 'fnC', partial);
ok(viaMissing2.ok === true, 'REQUIRE-EXPORTS-FALSE-POSITIVE: fnC موجودة في partial', viaMissing2);
ok(RD.hasFunction(require(partial), 'fnNotThere', partial).ok === false, 'REQUIRE-EXPORTS-FALSE-POSITIVE: fnNotThere مش موجودة في partial');

// ٥) الحالة الحقيقية اللي فتحت البند: envguard.forceFilterAllowed من الملف الحقيقي
const EG = path.join(__dirname, '..', 'envguard.js');
const real = RD.realExports(EG);
ok(!!real && real.forceFilterAllowed === 'function', 'REQUIRE-EXPORTS-FALSE-POSITIVE: envguard.forceFilterAllowed متصدّرة فعلًا في الملف', real && real.forceFilterAllowed);
ok(RD.hasFunction({}, 'forceFilterAllowed', EG).ok === true, 'REQUIRE-EXPORTS-FALSE-POSITIVE: الحارس بيلاقيها حتى لو الكائن stub');

// ٦) الحارس نفسه شغّال على الشجرة: مفيش مشكلة حقيقية متبقية
const cp = require('node:child_process');
let out = '';
try {
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-reqexports-run-'));
  fs.writeFileSync(path.join(d2, '.drill'), '');
  out = cp.execFileSync(process.execPath, [path.join(__dirname, 'require-exports.test.js')], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign({}, process.env, { DATA_DIR: d2 }),
  });
  try { fs.rmSync(d2, { recursive: true, force: true }); } catch (e) {}
} catch (e) { out = String((e.stdout || '') + (e.stderr || '')); }
ok(/OK reqexports/.test(out), 'REQUIRE-EXPORTS-FALSE-POSITIVE: test/require-exports.test.js بيعدّي كله', out.split('\n').filter((l) => /viaRealModule|OK reqexports|FAIL/.test(l)).slice(0, 3));
ok(/viaRealModule=1 :: test\/marksfilter-force-test-env\.test\.js → \.\.\/envguard\.forceFilterAllowed/.test(out), 'REQUIRE-EXPORTS-FALSE-POSITIVE: الحالة اللي فتحت البند اتأكدت من الملف الحقيقي', out.split('\n').filter((l) => /viaRealModule/.test(l)).slice(0, 2));

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
console.log('\nREQUIRE-EXPORTS-FALSE-POSITIVE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exitCode = fail ? 1 : 0;
