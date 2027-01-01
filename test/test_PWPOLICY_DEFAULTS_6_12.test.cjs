'use strict';
// test_PWPOLICY_DEFAULTS_6_12 — DEF-PWPOLICY-6-12 (١ يناير ٢٠٢٧، قرار محمد عبر main)
// المستخدم العادي ٦ أحرف · الموظف ١٢. القيم القديمة (٨/١٦) كانت أضعف من القرار.
const path = require('node:path'); const fs = require('node:fs');
const DIR = require('./_drill').mk('pw612-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
const PW = require('../pwpolicy');
const D = require('../db');
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

// ١) الافتراضي نفسه
ok(PW.DEFAULTS.partner === 6, 'الافتراضي للمستخدم العادي ٦', PW.DEFAULTS.partner);
ok(PW.DEFAULTS.staff === 12, 'الافتراضي للموظف ١٢', PW.DEFAULTS.staff);
try { D.setSetting('password_policy', null); } catch (e) { }
ok(PW.minFor('client') === 6, 'عميل ⇒ ٦', PW.minFor('client'));
ok(PW.minFor('driver') === 6, 'سواق ⇒ ٦', PW.minFor('driver'));
ok(PW.minFor('admin') === 12, 'أدمن ⇒ ١٢', PW.minFor('admin'));
ok(PW.minFor('operations') === 12, 'موظف عمليات ⇒ ١٢', PW.minFor('operations'));

// ٢) السلوك: ٦ يعدي · ٥ يترفض (حساب عادي)
let threw = null;
ok(PW.assert('123456', 'client', bad) === true, 'حساب عادي بكلمة ٦ أحرف يعدي');
try { PW.assert('12345', 'client', bad); } catch (e) { threw = e; }
ok(threw && /(^|\D)6(\D|$)/.test(String(threw.message)), 'حساب عادي بكلمة ٥ أحرف يترفض برسالة فيها ٦', threw && threw.message);

// ٣) السلوك: ١٢ يعدي · ١١ يترفض (موظف)
threw = null;
ok(PW.assert('123456789012', 'admin', bad) === true, 'موظف بكلمة ١٢ حرف يعدي');
try { PW.assert('12345678901', 'admin', bad); } catch (e) { threw = e; }
ok(threw && /(^|\D)12(\D|$)/.test(String(threw.message)), 'موظف بكلمة ١١ حرف يترفض برسالة فيها ١٢', threw && threw.message);

// ٤) الإعداد لو اتحفظ صريح بيسوق الافتراضي (القرار مش رقم مكتوب وبس)
try { D.setSetting('password_policy', { partner: 10, staff: 20 }); } catch (e) { }
ok(PW.minFor('client') === 10 && PW.minFor('admin') === 20, 'الإعداد المحفوظ بيسوق الافتراضي', { p: PW.minFor('client'), s: PW.minFor('admin') });
try { D.setSetting('password_policy', null); } catch (e) { }

// ٥) والقيم القديمة مالهاش طريق ترجع
const SRC = fs.readFileSync(path.join(__dirname, '..', 'pwpolicy.js'), 'utf8');
ok(!/partner:\s*8\b/.test(SRC) && !/staff:\s*16\b/.test(SRC), 'مفيش ٨/١٦ في الكود خلاص');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
