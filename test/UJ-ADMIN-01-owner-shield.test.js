'use strict';
// UJ-ADMIN-01 — «الدخول والحماية» (١ يناير ٢٠٢٧ · فرع instinct/uj-stage1-auth)
// العقد: (أ) التحقق بخطوتين إجباري على الإدارة، (ب) حساب المالك محمي — مفيش حساب تاني
// يعدّله أو يعطّله أو يغيّر كلمته أو صلاحياته أو إيميله.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

// حساب المالك في الاختبار = owner1 (بنستبدل قايمة المالكين قبل تحميل الموديول)
const bxPath = require.resolve('../backupx');
require.cache[bxPath] = { id: bxPath, filename: bxPath, loaded: true, exports: { ownerNames: () => ['owner1'], isOwner: (u) => !!u && String(u.username).toLowerCase() === 'owner1' } };

let OS = null, loadErr = null;
try { OS = require('../ownershield'); } catch (e) { loadErr = e; }
ok('UJ-ADMIN-01 · حارس حساب المالك موديول واحد قابل للاختبار', !!OS && typeof OS.shield === 'function', loadErr && loadErr.message);

if (OS) {
  const throws = (actor, target) => { try { OS.shield(actor, target); return null; } catch (e) { return e; } };
  const e1 = throws({ username: 'admin1', role: 'admin' }, { username: 'owner1' });
  ok('UJ-ADMIN-01 · أدمن تاني مابيعدّلش حساب المالك', !!e1 && Number(e1.status) === 403 && /حساب المالك/.test(String(e1.message)), e1 && (e1.status + ' · ' + e1.message));
  ok('UJ-ADMIN-01 · المالك نفسه يعدّل حسابه', !throws({ username: 'owner1', role: 'admin' }, { username: 'owner1' }));
  ok('UJ-ADMIN-01 · تعديل حساب موظف عادي مسموح', !throws({ username: 'admin1', role: 'admin' }, { username: 'staff1' }));
  ok('UJ-ADMIN-01 · مفيش هدف = مفيش منع', !throws({ username: 'admin1' }, null));
}

const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok('UJ-ADMIN-01 · الحارس مربوط من ownershield.js', /const ownerShield = require\('\.\/ownershield'\)\.shield/.test(SRV));
ok('UJ-ADMIN-01 · تعديل المستخدم وكلمة السر والصلاحيات بيمرّوا على الحارس', (SRV.match(/ownerShield\(u, t\)/g) || []).length >= 2, 'عدد النداءات: ' + (SRV.match(/ownerShield\(u, t\)/g) || []).length);
ok('UJ-ADMIN-01 · إعادة ضبط 2FA لحساب المالك محمية', /reset2fa[\s\S]{0,600}ownerShield\(u, t\)/.test(SRV));
ok('UJ-ADMIN-01 · اعتماد إيميل جديد لحساب المالك محمي', /pw-email-req'[\s\S]{0,1800}ownerShield\(u, \{ username: rq\.username \}\)/.test(SRV));
ok('UJ-ADMIN-01 · server.js مابيستخدمش نسخة تانية من الحارس', !/const ownerShield = \(u, t\)/.test(SRV));

// التحقق بخطوتين إجباري على الإدارة (سياسة twofa)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-ujadm01-'));
fs.writeFileSync(path.join(dir, '.drill'), 'x');
process.env.DATA_DIR = dir;
process.env.NODE_ENV = 'test';
let T = null, tErr = null;
try { T = require('../twofa'); } catch (e) { tErr = e; }
ok('UJ-ADMIN-01 · سياسة 2FA بتحمّل', !!T, tErr && tErr.message);
if (T) {
  ok('UJ-ADMIN-01 · 2FA إجباري على أدمن', Array.isArray(T.DEFAULT_MANDATORY) && T.DEFAULT_MANDATORY.includes('admin'));
  ok('UJ-ADMIN-01 · أدمن = حساب كتابة على المستخدمين والفلوس', T.sensitiveWrite('admin') === true);
  ok('UJ-ADMIN-01 · فئة أدمن = إجباري حتى لو الإعداد حاول يعفيه', T.classOf('admin', T.policy()) === 'mandatory', T.classOf('admin', T.policy()));
}

console.log('\nUJ-ADMIN-01: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
