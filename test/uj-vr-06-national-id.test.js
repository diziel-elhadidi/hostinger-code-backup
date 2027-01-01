'use strict';
// ============================================================================
// UJ-VR-06 — الرقم القومي وربطه بالحساب
//   node test/uj-vr-06-national-id.test.js
//
// اللي البند بيقيسه: كل شخص طبيعي (عميل فرد) بيدخل رقمه القومي وقت التسجيل،
// السيرفر بيتحقق منه (١٤ رقم وبيبدأ بـ١-٩) وبيوحّد الأرقام العربية، والرقم بيتخزن
// على التسجيل والطرف والملف الشخصي (persons) مرة واحدة وبيتربط بيهم. الشركة
// (شخص اعتباري) مش مطالب برقم قومي، والنظام مش بيعمل شخص مكرر بنفس الرقم.
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-vr06');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.DIZIEL_OTP_ECHO_FILE = path.join(DIR, 'otp.txt'); process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Vr06!pass1234'; process.env.FEATURE_2FA = '0';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const _inproc = require('./_inproc')(server);
const PN = require(path.join(ROOT, 'persons.js'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } };
let ipN = 0;
const post = (url, body) => _inproc('POST', url, { body, ip: '10.8.' + (++ipN) + '.1' });
const row = (sql, ...a) => D.db.prepare(sql).get(...a);
const all = (sql, ...a) => D.db.prepare(sql).all(...a);
const PW = 'Passw0rd!x';
const NID = '29001011234567';
const signupOf = (email) => { const u = row('SELECT * FROM users WHERE lower(email)=?', email); return u ? { u, s: row('SELECT * FROM signups WHERE user_id=? ORDER BY id DESC LIMIT 1', u.id) } : {}; };
const partyOf = (code) => D.withTest(() => row('SELECT * FROM parties WHERE code=?', code));

(async () => {
try {
  // ---------- ١) التحقق من الرقم نفسه ----------
  ok(PN.validNid(NID) === true, '١) رقم ١٤ بيبدأ بـ٢ صحيح', PN.validNid(NID));
  ok(PN.validNid('1234') === false, '٢) رقم ٤ أرقام مرفوض', PN.validNid('1234'));
  ok(PN.validNid('09001011234567') === false, '٣) رقم بيبدأ بصفر مرفوض', PN.validNid('09001011234567'));
  ok(PN.normNid('290-0101-1234567') === NID, '٤) الشرطات والمسافات بتتشال والرقم بيتوحد', PN.normNid('290-0101-1234567'));

  // ---------- ٢) عميل فرد: الرقم بيتخزن وبيتربط ----------
  const c1 = await post('/api/signup', { kind: 'client', name: 'عميل رقم قومي', phone: '01060000001', email: 'vr06-ind@example.test', password: PW, accept_terms: true, client_class: 'فرد', national_id: '٢٩٠٠١٠١١٢٣٤٥٦٧' });
  ok(c1.status === 200, '٥) عميل فرد سجّل برقم قومي بالأرقام العربية', c1.status + ' ' + JSON.stringify(c1.json || {}).slice(0, 120));
  const { u: u1, s: s1 } = signupOf('vr06-ind@example.test');
  ok(!!s1 && s1.national_id === NID, '٦) الرقم محفوظ على صف التسجيل موحّد', s1 && s1.national_id);
  const p1 = u1 && u1.party ? partyOf(u1.party) : null;
  ok(!!p1 && p1.national_id === NID, '٧) الرقم محفوظ على الطرف', p1 && p1.national_id);
  const per1 = row('SELECT * FROM persons WHERE national_id=?', NID);
  ok(!!per1 && per1.missing_national_id === 0, '٨) ملف شخص اتعمل بالرقم نفسه (persons)', per1 && (per1.code + ' / ' + per1.national_id));
  ok(!!per1 && per1.name === 'عميل رقم قومي', '٩) ملف الشخص مربوط بنفس الاسم', per1 && per1.name);

  // ---------- ٣) الرفض ----------
  const r1 = await post('/api/signup', { kind: 'client', name: 'بدون رقم', phone: '01060000002', email: 'vr06-r1@example.test', password: PW, accept_terms: true, client_class: 'فرد' });
  ok(r1.status === 400 && /الرقم القومي/.test(r1.json.error || ''), '١٠) عميل فرد بدون رقم = ٤٠٠', r1.status + ' ' + (r1.json && r1.json.error));
  const r2 = await post('/api/signup', { kind: 'client', name: 'رقم قصير', phone: '01060000003', email: 'vr06-r2@example.test', password: PW, accept_terms: true, client_class: 'فرد', national_id: '2900101123' });
  ok(r2.status === 400 && /١٤/.test(r2.json.error || ''), '١١) رقم أقل من ١٤ = ٤٠٠ برسالة الرقم الصح', r2.status + ' ' + (r2.json && r2.json.error));
  const r3 = await post('/api/signup', { kind: 'client', name: 'رقم بصفر', phone: '01060000004', email: 'vr06-r3@example.test', password: PW, accept_terms: true, client_class: 'فرد', national_id: '09001011234567' });
  ok(r3.status === 400, '١٢) رقم بيبدأ بصفر = ٤٠٠', r3.status + ' ' + (r3.json && r3.json.error));
  const r4 = await post('/api/signup', { kind: 'client', name: 'رقم بحروف', phone: '01060000005', email: 'vr06-r4@example.test', password: PW, accept_terms: true, client_class: 'فرد', national_id: 'abc' });
  ok(r4.status === 400, '١٣) رقم فيه حروف = ٤٠٠', r4.status + ' ' + (r4.json && r4.json.error));

  // ---------- ٤) الشركة: مش شخص طبيعي ----------
  const c2 = await post('/api/signup', { kind: 'client', name: 'شركة بلا رقم قومي', phone: '01060000006', email: 'vr06-co@example.test', password: PW, accept_terms: true, client_class: 'شركة' });
  const { u: u2, s: s2 } = signupOf('vr06-co@example.test');
  const p2 = u2 && u2.party ? partyOf(u2.party) : null;
  ok(c2.status === 200 && !!p2 && !p2.national_id, '١٤) العميل الشركة بيتسجل من غير رقم قومي', c2.status + ' ' + (p2 && p2.national_id));

  // ---------- ٥) نفس الشخص بأكثر من دور: مفيش منع ----------
  const c3 = await post('/api/signup', { kind: 'supplier', name: 'عميل رقم قومي', phone: '01060000007', email: 'vr06-owner@example.test', password: PW, accept_terms: true, supplier_class: 'فرد' });
  ok(c3.status === 200, '١٥) نفس الاسم يقدر يسجل كمورد كمان (أدوار متعددة مسموحة)', c3.status + ' ' + JSON.stringify(c3.json || {}).slice(0, 120));
  const perCount = all('SELECT code FROM persons WHERE national_id=?', NID).length;
  ok(perCount === 1, '١٦) مفيش شخص مكرر اتخلق لنفس الرقم من التسجيل التاني', perCount);
} catch (e) {
  fail++; console.log('✗ استثناء غير متوقع — ' + (e && e.stack || e));
}
try { server.close(); } catch (e) { }
console.log('\nUJ-VR-06: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
})();
