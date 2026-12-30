'use strict';
// test/478-twofa-single-source.test.js — بند ٤٧٨: سياسة التحقق بخطوتين من مصدر واحد.
//   قبل: otp.js كان فيه رقمه الخاص (GRACE_DAYS) و twofa.js بيقرا الرقم لوحده → تغيير الإعداد ماكانش بيأثر على المسارين بنفس الشكل.
//   بعد: الرقم الوحيد GRACE_DEFAULT في twofa.js، والقراءة من settings.twofa_grace_days في graceDays() واحدة، و otp.js بيستدعيها.
// التشغيل: node test/478-twofa-single-source.test.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-478');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const K = require('../compute');
const TF = require('../twofa');
const OTP = require('../otp');

const OTP_SRC = fs.readFileSync(path.join(__dirname, '..', 'otp.js'), 'utf8');
const TF_SRC = fs.readFileSync(path.join(__dirname, '..', 'twofa.js'), 'utf8');
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const TODAY = K.todayISO();
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0 }); }

(async () => {
  // ===== ١) مفيش رقم مهلة مكرر في الكود =====
  const lit = (s) => (s.match(/GRACE_DEFAULT\s*=\s*\d+/g) || []);
  ok(lit(TF_SRC).length === 1 && lit(TF_SRC)[0].includes('3'), 'الرقم الافتراضي معرّف مرة واحدة في twofa.js (=3)', lit(TF_SRC));
  ok(lit(OTP_SRC).length === 0, 'otp.js مفيهوش رقم افتراضي خاص بيه', lit(OTP_SRC));
  ok(/require\('\.\/twofa'\)\.graceDays\(\)/.test(OTP_SRC), 'otp.js بيستدعي graceDays من twofa.js');
  ok(!/twofa_grace_days/.test(OTP_SRC), 'otp.js مبقاش بيقرا settings.twofa_grace_days بنفسه');

  // ===== ٢) تغيير الإعداد مرة واحدة → المسارين بنفس القيمة =====
  for (const [set, want] of [[1, 1], [5, 5], [0, 0], [99, 7]]) {
    D.setSetting('twofa_grace_days', set);
    const a = TF.graceDays(), b = OTP.graceDays(), c = TF.policy().grace_days;
    ok(a === want && b === want && c === want, 'twofa_grace_days=' + set + ' → المسارين ' + want, { twofa: a, otp: b, policy: c });
  }
  D.setSetting('twofa_grace_days', '');
  ok(TF.graceDays() === 3 && OTP.graceDays() === 3 && TF.policy().grace_days === 3, 'من غير إعداد → الافتراضي ٣ في المسارين', { twofa: TF.graceDays(), otp: OTP.graceDays() });

  // ===== ٣) سلوكيًا: نفس الرقم بيتكتب على الحساب من نفس المصدر =====
  D.setSetting('twofa_grace_days', 2);
  D.setSetting('twofa_paused', '0'); D.setSetting('require_2fa', false);
  const u = user('t478-a', 'operations');
  OTP.enforced(u);
  const g = D.db.prepare('SELECT twofa_grace FROM users WHERE id=?').get(u).twofa_grace;
  ok(String(g) === addDays(TODAY, 2), 'مهلة الموظف اتكتبت من نفس الإعداد (=٢ يوم)', { grace: g, expected: addDays(TODAY, 2) });
  ok(TF.policy().grace_days === 2, 'والسياسة بتقرا نفس الرقم', TF.policy().grace_days);

  // ===== ٤) الإيقاف المؤقت جزء من نفس السياسة (مسار واحد) =====
  D.setSetting('twofa_paused', '1');
  ok(TF.policy().paused === true && OTP.enforced(u) === false, 'الإيقاف المؤقت بيلغي الإجبار على المسارين', { paused: TF.policy().paused, enforced: OTP.enforced(u) });
  D.setSetting('twofa_paused', '0');
  ok(TF.policy().paused === false && OTP.enforced(u) === false, 'بعد رجوع الإيقاف: الحساب لسه جوّه مهلته (٢ يوم) مش مقفول', { enforced: OTP.enforced(u) });

  console.log('\n478: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('x استثناء: ' + (e && e.stack || e)); process.exit(1); });
