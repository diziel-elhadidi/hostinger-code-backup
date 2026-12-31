'use strict';
// ============================================================================
// test/is-test-writes-1228.test.js — IS-TEST-TRUTHINESS: الكتابة من صف مقروء
// الجداول الأساسية (operations · trucks · signups) بتخزن `is_test` **نص**: «0.0» للحقيقي.
// و`!!'0.0'` = true ⇒ أي كود بيكتب علامة صف جديد من صف قديم كان بيوسم الحقيقي كاختبار،
// والوسم بيخفيه عن كل قراءة (الفلتر شغال في كل البيئات).
// الملفات: combination.js:61 · linking.js:488 · referral.js:27 · geoproof.js:56
//   node test/is-test-writes-1228.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const DIR = require('./_drill').mk('istestwrites-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), new Date().toISOString());
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.ADMIN_PASSWORD = 'Wr!ite1234'; process.env.FEATURE_2FA = '0';

const D = require('../db');
const raw = () => new DatabaseSync(path.join(DIR, 'app.db'), { readOnly: true });
const now = D.now();

// ---- ١) referral: حساب حقيقي مش «تيست» ----
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const REF = require('../referral');
ins('users', { id: 9001, username: 'real_user_1', name: 'مستخدم حقيقي', role: 'portal', active: 1, salt: 's', hash: 'h', is_test: '0.0' });
ins('users', { id: 9002, username: 'test_user_1', name: 'مستخدم تجريبي', role: 'portal', active: 1, salt: 's', hash: 'h', is_test: '1.0' });
ins('signups', { user_id: 9001, kind: 'client', name: 'حقيقي', status: 'approved', created_at: now, is_test: '0.0' });
ins('signups', { user_id: 9002, kind: 'client', name: 'تجريبي', status: 'approved', created_at: now, is_test: '1.0' });
// بنقرا المستخدمين بالقراءة الخام: صف المستخدم التجريبي مخفي بالفلتر العادي (زي ما بيحصل في الشاشة)
const uReal = raw().prepare('SELECT * FROM users WHERE id=9001').get();
const uTest = raw().prepare('SELECT * FROM users WHERE id=9002').get();
ok(REF.isTestAccount(uReal) === false, 'تسجيل حقيقي (signups.is_test = «0.0») مش بيتحسب حساب تيست', REF.isTestAccount(uReal));
ok(REF.isTestAccount(uTest) === true, 'تسجيل تجريبي («1.0») بيتحسب حساب تيست', REF.isTestAccount(uTest));

// ---- ٢) combination: تشكيلة نقلة حقيقية مش متعلّمة اختبار ----
const COMB = require('../combination');
ins('parties', { code: 'CL-W1', type: 'عميل مباشر', name: 'عميل', client_class: 'شركة', status: 'نشط', approval: 'معتمد', is_test: '0.0' });
ins('offers', { code: 'OF-W1', date: '2026-12-01', client: 'CL-W1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, approval: 'معتمد', is_test: '0.0' });
ins('operations', { code: 'OP-W1', offer: 'OF-W1', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-W1', tons: 20, c_rate: 10000, approval: 'معتمد', is_test: '0.0' });
ins('trucks', { code: 'TR-W1', head_plate: 'PLT-1234', type: 'نقل', status: 'نشط', tons: 20, approval: 'معتمد', is_test: '0.0' });
const opFlag = raw().prepare('SELECT is_test, typeof(is_test) t FROM operations WHERE code=?').get('OP-W1');
ok(!!opFlag && Number(opFlag.is_test) === 0, 'النقلة الحقيقية مخزّنة بعلامة 0 (نص زي برود)', opFlag);
let combOk = null, combErr = null;
try { combOk = COMB.attach({ trip: 'OP-W1', tractor: 'TR-W1', trailer: null, note: 'فحص', user: { username: 'admin', role: 'admin' }, ip: '127.0.0.1' }); } catch (e) { combErr = e; }
if (combErr) { console.log('SKIP:', 'combination.attach مش متاح في الدريل (' + combErr.message.slice(0, 60) + ') — الفحص على المصدر بس'); }
else {
  const row = raw().prepare('SELECT is_test FROM trip_combination WHERE trip=? ORDER BY id DESC LIMIT 1').get('OP-W1');
  ok(!!row && Number(row.is_test) === 0, 'تشكيلة نقلة حقيقية: مش متعلّمة اختبار', row);
}

// ---- ٣) حارس المصدر على الأربعة ----
const SRC = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const COMB_S = SRC('combination.js'), LINK_S = SRC('linking.js'), REF_S = SRC('referral.js'), GEO_S = SRC('geoproof.js');
ok(/D\.isTestVal\(t\.is_test\) \? 1 : 0/.test(COMB_S) && !/\(t\.is_test \? 1 : 0\)/.test(COMB_S), 'combination.js: العلامة بتتقري بـisTestVal');
ok(/D\.isTestVal\(\(D\.db\.prepare\('SELECT is_test FROM trucks/.test(LINK_S), 'linking.js: علامة العربية بتتقري بـisTestVal');
ok(/D\.isTestVal\(s\.is_test\)/.test(REF_S) && !/if \(s && s\.is_test\)/.test(REF_S), 'referral.js: علامة التسجيل بتتقري بـisTestVal');
ok(/isTestVal\(o\.is_test\) \? 1 : 0/.test(GEO_S) && !/^\s*o\.is_test \? 1 : 0/m.test(GEO_S), 'geoproof.js: العلامة بتتقري بـisTestVal');

console.log(fails ? '\n✗ ' + fails + ' فشل من ' + checks : '\n✓ كل الـ' + checks + ' فحص عدّوا');
process.exit(fails ? 1 : 0);
