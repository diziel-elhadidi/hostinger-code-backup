'use strict';
// ============================================================================
// test/is-test-qa-prefix.test.js — IS-TEST-QA-PREFIX
// العيب: ١٩ حساب فحص على برود (QA-ADMIN · qa.sales · QA-PROV-*) اتعملوا is_test=0،
// فقاعدة TEST-STAMP-ACTOR-1227 عمرها ما اشتغلت، وكل صف عملوه (٢١ طرف · ٢ ليد · موظف) اتوسم 0
// وظل ظاهر في الشاشات الحقيقية.
// الإصلاح: الصف اللي بيعمله حساب اسمه بيبدأ بـQA- / qa. / qa_ / qa- بيتوسم is_test=1،
// حتى لو الحساب نفسه لسه is_test=0. استثناء ضيق لقرار ٢٨ ديسمبر («الوسم من الزارع بس»):
// اسم العميل الحقيقي مابيبدأش بـQA-، فالباب اللي فتحه القرار ما بيتفتحش تاني.
//   node test/is-test-qa-prefix.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const DIR = require('./_drill').mk('qaprefix-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), new Date().toISOString());
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.ADMIN_PASSWORD = 'Is!test1234'; process.env.FEATURE_2FA = '0';

const D = require('../db');
const raw = () => new DatabaseSync(path.join(DIR, 'app.db'), { readOnly: true });
const flag = (code) => { try { const r = raw().prepare('SELECT is_test FROM parties WHERE code=?').get(code); return r ? Number(r.is_test) : null; } catch (e) { return null; } };

// ---- ١) القاعدة نفسها ----
ok(D.isQaAccountName('QA-ADMIN') === true, 'QA-ADMIN');
ok(D.isQaAccountName('QA-CLIENT-IND') === true, 'QA-CLIENT-IND');
ok(D.isQaAccountName('qa.sales') === true, 'qa.sales');
ok(D.isQaAccountName('qa_trucks') === true, 'qa_trucks');
ok(D.isQaAccountName('qa7') === true, 'qa7');
ok(D.isQaAccountName('mona.hassan') === false, 'اسم موظف حقيقي');
ok(D.isQaAccountName('qa') === false, 'qa لوحدها مش حساب فحص');
ok(D.isQaAccountName('QASM') === false, 'QASM مش بادئة فحص');
ok(D.isQaAccountName(null) === false, 'null');

// ---- ٢) الواقع على برود: حساب QA موجود بـis_test=0 ----
raw(); // افتح القاعدة مرة عشان الجداول تكون اتعملت
const dbw = new DatabaseSync(path.join(DIR, 'app.db'));
const cols = dbw.prepare("PRAGMA table_info(users)").all().map(c => c.name);
const mkUser = (username, isTest) => {
  const row = { username, name: 'حساب فحص', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, created_at: D.now(), is_test: isTest };
  const keys = Object.keys(row).filter(k => cols.includes(k));
  dbw.prepare('INSERT INTO users (' + keys.map(k => '"' + k + '"').join(',') + ') VALUES (' + keys.map(() => '?').join(',') + ')').run(...keys.map(k => row[k]));
};
mkUser('QA-PREFIX-T1', 0);
mkUser('normal.user', 0);
const uf = (u) => Number(dbw.prepare('SELECT is_test FROM users WHERE username=?').get(u).is_test);
ok(uf('QA-PREFIX-T1') === 0, 'الحساب نفسه لسه is_test=0 (زي برود بالظبط)', uf('QA-PREFIX-T1'));

// ---- ٣) الصف اللي بيعمله حساب QA بيتوسم ----
const pQa = D.insert('parties', { name: 'طرف من حساب فحص', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط' }, 'QA-PREFIX-T1');
ok(flag(pQa) === 1, 'طرف اتعمل من QA-PREFIX-T1 ⇒ is_test=1', flag(pQa));
const pQa2 = D.insert('parties', { name: 'طرف من حساب فحص ٢', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط' }, 'qa.sales');
ok(flag(pQa2) === 1, 'طرف اتعمل من qa.sales ⇒ is_test=1', flag(pQa2));

// ---- ٤) مفيش كسر لقرار ٢٨ ديسمبر: الحساب الحقيقي بيفضل 0 ----
const pReal = D.insert('parties', { name: 'طرف من حساب حقيقي', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط' }, 'normal.user');
ok(flag(pReal) === 0, 'طرف اتعمل من حساب عادي ⇒ is_test=0', flag(pReal));
const pAdmin = D.insert('parties', { name: 'طرف من أدمن', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط' }, 'admin');
ok(flag(pAdmin) === 0, 'صف من حساب أدمن حقيقي ⇒ 0', flag(pAdmin));

console.log(fails ? '\n✗ ' + fails + ' فشل من ' + checks : '\n✓ كل الـ' + checks + ' فحص عدّوا');
process.exit(fails ? 1 : 0);
