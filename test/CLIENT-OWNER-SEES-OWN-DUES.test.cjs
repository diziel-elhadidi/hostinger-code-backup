'use strict';
// CLIENT-OWNER-SEES-OWN-DUES — صاحب الحساب بيشوف مستحقاته دايمًا، والموظف من غير الصلاحية لأ
// (١ يناير ٢٠٢٧: شاشة «الدفع» كانت بتقول لصاحب المؤسسة «كلّم الشخص المفوَّض في مؤسستك» — وهو هو)
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdatapd');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const PR = require('../partyroles');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

// ١) صاحب الحساب — حتى لو الحقل مكتوب false، بيشوف مستحقاته
ok(PR.permsFor('client', { accounts: false, member: false }).accounts === true, '١) صاحب الحساب + accounts=false ⇒ بيدخل');
// ٢) صاحب الحساب — الحقل فاضي
ok(PR.permsFor('client', { member: false }).accounts === true, '٢) صاحب الحساب + الحقل فاضي ⇒ بيدخل');
// ٣) موظف من غير الصلاحية ⇒ ممنوع (ده اللي البوابة اتعملت عشانه)
ok(PR.permsFor('client', { accounts: false, member: true }).accounts === false, '٣) موظف بلا صلاحية ⇒ ممنوع');
// ٤) موظف بالصلاحية ⇒ بيدخل
ok(PR.permsFor('client', { accounts: true, member: true }).accounts === true, '٤) موظف بصلاحية ⇒ بيدخل');
// ٥) موظف والحقل فاضي ⇒ ممنوع (fail-closed للموظف)
ok(PR.permsFor('client', { member: true }).accounts === false, '٥) موظف بلا تحديد ⇒ ممنوع');
// ٦) السواق ممنوع في كل الأحوال
ok(PR.permsFor('driver', { accounts: true }).accounts === false, '٦) السواق ⇒ ممنوع');
// ٧) المورد لسه محتاج منح صريح
ok(PR.permsFor('supplier', {}).accounts === false, '٧) المورد بلا منح ⇒ ممنوع');
ok(PR.permsFor('supplier', { accounts: true }).accounts === true, '٧ب) المورد بمنح ⇒ بيدخل');
// ٨) باقي صلاحيات صاحب الحساب ما اتغيّرتش: offers وfleet لسه منح صريح
{ const p = PR.permsFor('client', { member: false });
  ok(p.offers === false && p.fleet === false, '٨) offers/fleet لسه منح صريح لصاحب الحساب', { offers: p.offers, fleet: p.fleet });
  ok(p.owner === true, '٨ب) owner لسه true لصاحب الحساب'); }

console.log(fail ? ('CLIENT-OWNER-SEES-OWN-DUES: ' + fail + ' فحص فاشل') : 'CLIENT-OWNER-SEES-OWN-DUES PASS');
process.exit(fail ? 1 : 0);
