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
ok(PR.permsFor('client', { accounts: false, member: false }).accounts === false, '١) صاحب الحساب + accounts=false ⇒ مفيش accounts (منح صريح)');
// ٢) صاحب الحساب — الحقل فاضي
ok(PR.permsFor('client', { member: false }).accounts === false, '٢) صاحب الحساب + الحقل فاضي ⇒ مفيش accounts (منح صريح)');
ok(PR.permsFor('client', { member: false }).owner === true, '٢ب) صاحب الحساب ⇒ owner=true (بيشوف مستحقاته من own-scope)');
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

// ٩) CLIENT-OWNER-FLAG-FALSE-DENIES-OWNER — صاحب الحساب صاحب دايمًا حتى لو الحقل false
ok(PR.permsFor('client', { member: false, owner: false }).owner === true, '٩) صاحب الحساب + owner=false ⇒ لسه صاحب');
ok(PR.permsFor('client', { member: false }).owner === true, '٩ب) صاحب الحساب + الحقل فاضي ⇒ صاحب');
// ١٠) الموظف مش صاحب — حتى لو الحقل true
ok(PR.permsFor('client', { member: true, owner: true }).owner === false, '١٠) موظف + owner=true ⇒ مش صاحب');
ok(PR.permsFor('client', { member: true }).owner === false, '١٠ب) موظف بلا تحديد ⇒ مش صاحب');
// ١١) ملاحظة مقيسة (مش عيب من الإصلاح ده): السواق **كان** owner=true قبل الإصلاح كمان
//     لأن الشرط الأصلي `!member && p.owner !== false` بيدّي true لأي حد مش عضو فريق.
//     مسجّل كبند منفصل (DRIVER-PERMS-OWNER-TRUE) — ما اتغيّرش هنا عشان مفيش سلوك بيتغيّر بلا قرار.
ok(PR.permsFor('driver', {}).owner === false, '١١) السواق ⇒ owner=false');
ok(PR.permsFor('driver', { owner: true }).owner === false, '١١ب) السواق + الحقل true ⇒ لسه false');
ok(PR.permsFor('client', { member: false }).owner === true, '١١ج) المالك ⇒ owner=true');
ok(PR.permsFor('client', { member: true }).owner === false, '١١د) الموظف بلا منح ⇒ owner=false');
// ١٢) isAccountHolder بيعتمد على owner && !member — السواق مش صاحب حساب
ok(!(PR.permsFor('driver', {}).owner === true && PR.permsFor('driver', {}).member !== true), '١٢) السواق مش «صاحب حساب»');

console.log(fail ? ('CLIENT-OWNER-SEES-OWN-DUES: ' + fail + ' فحص فاشل') : 'CLIENT-OWNER-SEES-OWN-DUES PASS');
process.exit(fail ? 1 : 0);
