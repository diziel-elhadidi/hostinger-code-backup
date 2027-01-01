'use strict';
// test/wizard-autoload-undefined.test.js — WIZ-AUTOLOAD-UNDEF
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
ok(!/mode\.onchange\(\); autoLoad\(\);/.test(SRC), 'مفيش نداء عريان لـautoLoad()');
ok(/try \{ if \(typeof autoLoad === 'function'\) autoLoad\(\); \} catch \(e\) \{ \}/.test(SRC), 'النداء محروس بـtypeof');
// سلوكيًا: ننفّذ السطر في سياق autoLoad غير معرّفة
const at = SRC.indexOf("mode.onchange(); try { if (typeof autoLoad === 'function')");
let threw = 'not-run';
if (at > 0) {
  const snippet = "mode.onchange(); try { if (typeof autoLoad === 'function') autoLoad(); } catch (e) { } maxLoad.value = d0.maxLoad || '';";
  const mode = { onchange: () => {} }, maxLoad = { value: '' }, d0 = { maxLoad: '30' };
  try { new Function('mode', 'maxLoad', 'd0', snippet)(mode, maxLoad, d0); threw = 'ok'; } catch (e) { threw = 'THREW:' + e.message; }
}
ok(threw === 'ok', 'استرجاع مسودة مع autoLoad غير معرّفة مبيرميش', threw);
console.log('\nwizard-autoload-undefined: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
