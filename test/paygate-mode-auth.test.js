'use strict';
// test/paygate-mode-auth.test.js — ٢٥ ديسمبر ٢٠٢٦: مين يقدر يغيّر وضع بوابة فلوس.
// القاعدة: المصرّح لهم في pay_gate_mode_authorized (seed [3,159]) — غيرهم 403 · كل تغيير يتسجل · مفيش إعداد ⇒ منع.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-pgauth-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const D = require('../db');
const A = require('../paygateauth');

ok(JSON.stringify(A.allowedIds()) === JSON.stringify([3, 159]), 'القايمة الافتراضية [3,159]', A.allowedIds());
ok(A.canChange({ id: 3 }) === true, '٣ (elhadidi) مصرّح له');
ok(A.canChange({ id: 159 }) === true, '١٥٩ (melhadidi) مصرّح له');
ok(A.canChange({ id: 4 }) === false, '٤ (melhadidi93@gmail.com) ممنوع');
ok(A.canChange({ id: 999 }) === false, 'أي id تاني ممنوع');

// (١) المصرّح له بيعدّي وبيتسجل
const r = A.setMode({ id: 3, username: 'elhadidi' }, 'load_pay_gate_mode', 'warn', 'تجربة مصرّح لها');
ok(r && r.ok === true && r.to === 'warn', 'المصرّح له بيغيّر الوضع', r);
const aud = (() => { try { return D.db.prepare("SELECT * FROM audit WHERE action='pay_gate_mode_changed' ORDER BY id DESC LIMIT 1").get(); } catch (e) { return null; } })();
ok(!!aud, 'التغيير اتسجل في التدقيق', aud);
if (aud) {
  const det = String(aud.detail || aud.meta || '');
  ok(/"from":"block"/.test(det) && /"to":"warn"/.test(det), 'السجل فيه from=block وto=warn بالظبط', det.slice(0, 160));
  ok(/تجربة مصرّح لها/.test(det), 'السجل فيه السبب', det.slice(0, 120));
}

// (٢) غير المصرّح له ⇒ 403
let e4 = null; try { A.setMode({ id: 4, username: 'melhadidi93' }, 'load_pay_gate_mode', 'off', 'محاولة غير مصرّح له'); } catch (e) { e4 = e; }
ok(!!e4 && e4.status === 403, 'غير المصرّح له ٤٠٣', e4 && (e4.status + ' ' + e4.message));

// (٣) مفيش إعداد للبوابة ⇒ منع
try { D.db.prepare("DELETE FROM settings WHERE key='credit_gate_mode'").run(); } catch (e) {}
ok(A.modeOf('credit_gate_mode') === 'block', 'مفيش إعداد ⇒ منع (fail-closed)', A.modeOf('credit_gate_mode'));

console.log((fail ? 'FAIL ' : 'OK ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
