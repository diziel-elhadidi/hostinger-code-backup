'use strict';
// test/partyroles.test.cjs — WP-01: مصفوفة صلاحيات الأدوار + عمولة الوكيل على طلبه
// بيشتغل على قاعدة فاضية في .testdata (زي money-gates) — مش على test ولا prod.
const path = require('node:path');
const fs = require('node:fs');

const DIR = process.env.PARTYROLES_TEST_DIR || path.join(__dirname, '..', '.testdata-pr');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) },
};

const PR = require('../partyroles');
const AC = require('../agentcomm');
let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); } };

// ---- ١) مصفوفة الأدوار: كل دور بياخد اللي يخصه بس ----
// ٢١ ديسمبر (UJ-SEC-PARTYROLES): التست ده كان بيثبت قرار قديم اتغيّر — UJ-OWNER-14 (٢٠ ديسمبر) خلّى المالك
// يطلب شحنة من حسابه (partyroles.js:14 «كان ممنوع في المصفوفة»)، فبقى request=true. الاعتماد على العربية
// مش في المصفوفة: مربوط بالعربية في opsaccept.approveAuthority (test/uj-sec-partyroles).
const owner = PR.permsFor('owner', {});
// ٢٥ ديسمبر ٢٠٢٦: fleet بقى **منح صريح** بقرار محمد ٢٢ ديسمبر (partyroles.js:52 EXPLICIT_GRANT) —
// المصفوفة بتقول مسموح، لكن من غير منحة صريحة الناتج false. التيست كان بيقيس سلوك ما قبل القرار.
ok(owner.fleet === false && owner.request === true && owner.approve_truck === false, 'المالك: أسطول بمنحة صريحة بس، وطلب نقل بدون موافقة عربية', owner);
ok(PR.permsFor('owner', { fleet: true }).fleet === true, 'المالك بمنحة أسطول صريحة بياخدها');
const client = PR.permsFor('client', {});
ok(client.request === true && client.approve_truck === true && client.fleet === false && client.quote === false, 'العميل: طلب وموافقة عربية بدون أسطول', client);
const agent = PR.permsFor('agent', {});
ok(agent.request === true && agent.fleet === false && agent.approve_truck === false, 'الوكيل: طلب نقل بدون موافقة عربية، وأسطول بمنحة صريحة بس', agent);
ok(PR.permsFor('agent', { fleet: true }).fleet === true, 'الوكيل بمنحة أسطول صريحة بياخدها');
const drv = PR.permsFor('driver', {});
ok(drv.request === false && drv.accounts === false, 'السائق: مفيش طلبات ولا فلوس', drv);
// ---- ١ب) المورد (مالك أسطول) — UJ-SEC-PARTYROLES: كان ساقط من المصفوفة فبيرجع لمصفوفة العميل وfleet=false ----
const sup = PR.permsFor('supplier', {});
ok(sup.fleet === false && sup.quote === true && sup.request === true, 'المورد: رد على عروض وطلب — والأسطول بمنحة صريحة بس', sup);
ok(sup.approve_truck === false && sup.offers === false, 'المورد ماياخدش صلاحيات العميل (موافقة عربية / اختيار عرض)', sup);
ok(PR.permsFor('supplier', { member: true }).fleet === false, 'عضو فريق المورد ماياخدش الأسطول من غير منحة', PR.permsFor('supplier', { member: true }));
ok(PR.permsFor('supplier', { member: true, fleet: true }).fleet === true, 'منحة الأسطول لعضو المورد بتتنفذ', PR.permsFor('supplier', { member: true, fleet: true }));

// ---- ٢) ملف الحساب بيقفل/يفتح في حدود الدور ----
ok(PR.permsFor('client', { request: false }).request === false, 'إقفال صريح للطلب على العميل بيتنفذ');
// نفس UJ-OWNER-14: «مالك بطلب نقل» بقى مسموح. الحد اللي لسه قايم: صلاحية برّه الدور (موافقة العربية للعميل بس).
ok(PR.permsFor('owner', { approve_truck: true }).approve_truck === false, 'صاحب الحساب ماياخدش صلاحية برّه دوره (مالك بموافقة عربية)');
ok(PR.permsFor('client', { fleet: true }).fleet === false, 'صلاحية برّه الدور مرفوضة (عميل بأسطول)');
ok(PR.permsFor('client', { accounts: true }).accounts === true, 'الفلوس (accounts) صريحة: مكتوبة = مسموح');
// ٢ يناير ٢٠٢٧ — CLIENT-OWNER-SEES-OWN-DUES: صاحب حساب العميل بيشوف مستحقاته **دايمًا** (accounts = true)،
//   والصلاحية بتحكم بيانات غيره/موظفيه. الموظف (member) لسه محتاج منح صريح، والسواق ممنوع دايمًا.
ok(PR.permsFor('client', {}).accounts === true, 'الفلوس: صاحب حساب العميل بيشوف مستحقاته دايمًا (غايبة = مسموح له هو)', PR.permsFor('client', {}).accounts);
ok(PR.permsFor('client', { member: true }).accounts === false, 'الفلوس: الموظف (member) من غير منح صريح = ممنوع', PR.permsFor('client', { member: true }).accounts);
ok(PR.permsFor('client', { member: true, accounts: true }).accounts === true, 'الفلوس: الموظف بمنح صريح = مسموح', PR.permsFor('client', { member: true, accounts: true }).accounts);
ok(PR.permsFor('driver', {}).accounts === false, 'الفلوس: السواق ممنوع دايمًا حتى لو المفتاح غايب', PR.permsFor('driver', {}).accounts);
ok(PR.permsFor('owner', { trusted: true }).trusted === false, 'الآجل للعميل بس مش للمالك');
ok(PR.permsFor('client', { trusted: 'نعم' }).trusted === true, 'الآجل للعميل المعتمد');

// ---- ٣) العضو مش أكتر من دوره ----
const mem = PR.permsFor('client', { member: true, request: true, fleet: true });
ok(mem.request === true && mem.fleet === false && mem.owner === false, 'العضو: اللي المفوَّض فعّله له وفي حدود الدور', mem);

// ---- ٤) عمولة الوكيل على طلبه (قرار محمد 2026-12-20) ----
const offer = { code: 'ORD-1', agent_code: 'AG-001', agent_pct: 2 };
const op = { code: 'OP-1', offer: 'ORD-1', supplier_price: 10000, s_cur: 'EGP' };
const c1 = AC.ofOperation(op, offer);
ok(c1 && c1.amount === 200 && c1.base === 10000 && c1.agent === 'AG-001', 'عمولة ٢٪ على تكلفة ١٠٠٠٠ = ٢٠٠', c1);
ok(AC.ofOperation({ code: 'OP-2', offer: 'ORD-2', supplier_price: 5000 }, { code: 'ORD-2' }) === null, 'طلب مش بتاع وكيل: مفيش عمولة');
ok(AC.ofOperation(op, { code: 'ORD-1', agent_code: 'AG-001', agent_pct: 0 }) === null, 'نسبة صفر: مفيش عمولة');
ok(AC.ofOperation({ code: 'OP-3', offer: 'ORD-1', sinv: 4000 }, offer).amount === 80, 'لو التكلفة مش متسعّرة بتيجي من فاتورة المورد (sinv)');

console.log('\nنجح ' + pass + ' · فشل ' + fail);
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
