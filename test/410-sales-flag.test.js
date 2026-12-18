'use strict';
// ============================================================================
// فلاج فتح دور المبيعات (أمر محمد ١٨ ديسمبر)
//   node test/410-sales-flag.test.js
// المطلوب: الدورين sales و sales_mgr موجودين بصلاحياتهم، بس مقفولين بمفتاح
// sales_enabled: وهما مقفولين مش بيظهروا في اختيار الأدوار ومش بياخدوا ليد،
// والليدز تروح للأدمن. ولما المفتاح يتفتح (أدمن + تدقيق) الليدز تروح للمبيعات.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, '.testdata_salesflag');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
const egPath = require.resolve('../envguard');
require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, DRILL_ROOT: '/x', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }) },
};

const D = require('../db');
const db = D.db;
try {
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema-cols.json'), 'utf8'));
  const have = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
  for (const [t, defs] of Object.entries(man.tables || {})) {
    if (!have.has(t)) continue;
    const cols = new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
    for (const c of defs) { if (cols.has(c.name)) continue; try { db.exec('ALTER TABLE "' + t + '" ADD COLUMN "' + c.name + '" ' + (c.type || 'TEXT')); } catch (e) {} }
  }
  db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
} catch (e) { console.log('✗ بناء المخطط فشل — ' + e.message); process.exit(1); }

const SF = require('../salesflag');
const M = require('../meta');
const ROLES = require('../roles');

// ---------- الحسابات: أدمن + سيلز + مدير مبيعات ----------
const mkUser = (username, role, employee) => db.prepare('INSERT INTO users(username,name,role,active,employee,created_at) VALUES(?,?,?,1,?,?)').run(username, username, role, employee, new Date().toISOString());
mkUser('boss', 'admin', 'EMP-ADMIN');
mkUser('rep1', 'sales', 'EMP-SALES');
mkUser('mgr1', 'sales_mgr', 'EMP-SALESMGR');

// ---------- ١) الأدوار موجودة بصلاحياتها ----------
ok(!!M.ROLES.sales && !!M.ROLES.sales_mgr, 'الدورين sales و sales_mgr موجودين في قايمة الأدوار', Object.keys(M.ROLES).join(','));
ok(ROLES.isKnown('sales') && ROLES.isKnown('sales_mgr'), 'الدورين معروفين للنظام (مش صفر صلاحية)');
ok(ROLES.normalizeRole('سيلز').role === 'sales', 'الأسماء العربية بتتطبع لـ sales');
ok(ROLES.normalizeRole('مدير مبيعات').lead === true && ROLES.normalizeRole('مدير مبيعات').role === 'sales', 'مدير مبيعات = sales_mgr (دور قائد أساسه sales)');

// ---------- ٢) الفلاج مقفول افتراضيًا ----------
ok(SF.enabled() === false, 'الفلاج مقفول افتراضيًا (مفيش صف في settings)');
ok(JSON.stringify(SF.hiddenRoles()) === JSON.stringify(['sales', 'sales_mgr']), 'الدورين مخفيين من اختيار الأدوار', JSON.stringify(SF.hiddenRoles()));
ok(SF.disabledRoles().includes('sales') && SF.disabledRoles().includes('sales_mgr'), 'الدورين معطّلين في شاشة المستخدمين');
ok(SF.blocks('sales') && SF.blocks('sales_mgr'), 'ممنوع إسناد الدورين لحساب');
ok(!SF.blocks('accountant'), 'باقي الأدوار ما اتغطّتش بالفلاج');
ok(SF.leadOwner() === 'EMP-ADMIN', 'صاحب الليد الجديدة = الأدمن', SF.leadOwner());
ok(SF.leadNotifyRoles().indexOf('sales') < 0, 'إشعار الليد مش بيروح للمبيعات وهي مقفولة');

// ---------- ٣) ليد من فورم الموقع وهي مقفولة → الأدمن ----------
async function quoteLead(ip, name) {
  const LF = require('../leadform');
  let body = null;
  const send = (res, code, b) => { body = b; return true; };
  const readBody = async () => ({ name, phone: '01000000001', from: 'العاشر', to: 'القاهرة', cargo: 'حديد', c: '' });
  await LF.route({ req: { headers: { 'x-requested-with': 'app' } }, res: {}, p: ['quote-request'], method: 'POST', send, readBody, bad: (m) => { throw new Error(m); }, forbid: (m) => { throw new Error(m); }, ip });
  return body;
}
(async () => {
  await quoteLead('10.0.0.1', 'شركة أولى');
  const l1 = db.prepare('SELECT code, name, sales_emp FROM leads ORDER BY id DESC LIMIT 1').get();
  ok(!!l1 && l1.sales_emp === 'EMP-ADMIN', 'الليد وهي مقفولة راحت للأدمن', l1 ? String(l1.sales_emp) : 'مفيش ليد');
  ok(SF.leadOwner() === 'EMP-ADMIN', 'المالك لسه الأدمن بعد الليد');

  // ---------- ٤) فتح الفلاج ----------
  const r1 = SF.set(true, 'boss');
  ok(r1.before === false && r1.after === true, 'الفلاج اتفتح (قبل/بعد مسجلين)', JSON.stringify(r1));
  ok(SF.enabled() === true, 'الفلاج بقى مفتوح');
  ok(SF.hiddenRoles().length === 0, 'الدورين رجعوا يظهروا في اختيار الأدوار');
  ok(!SF.blocks('sales') && !SF.blocks('sales_mgr'), 'الإسناد بقى مسموح');
  ok(SF.disabledRoles().indexOf('sales_mgr') < 0, 'sales_mgr خرج من المعطّلين (كان معطّل ببند ٣١٠)');
  ok(SF.leadOwner() === 'EMP-SALESMGR', 'صاحب الليد الجديدة = مدير المبيعات', SF.leadOwner());
  ok(SF.leadNotifyRoles().indexOf('sales') >= 0, 'إشعار الليد بقى بيروح للمبيعات');

  // ---------- ٥) ليد بعد الفتح → المبيعات ----------
  await quoteLead('10.0.0.2', 'شركة تانية');
  const l2 = db.prepare('SELECT code, name, sales_emp FROM leads ORDER BY id DESC LIMIT 1').get();
  ok(!!l2 && l2.sales_emp === 'EMP-SALESMGR', 'الليد بعد الفتح راحت للمبيعات', l2 ? String(l2.sales_emp) : 'مفيش ليد');

  // ---------- ٦) التدقيق: مين فتح وامتى ----------
  const aud = db.prepare("SELECT user AS actor, action, at FROM audit WHERE action IN ('sales_flag_on','sales_flag_off') ORDER BY id DESC LIMIT 5").all();
  ok(aud.length >= 1 && aud.some((x) => x.action === 'sales_flag_on' && x.actor === 'boss'), 'الفتح متسجل في التدقيق باسم الأدمن', JSON.stringify(aud.slice(0, 2)));
  const settingAud = db.prepare("SELECT COUNT(*) n FROM audit WHERE entity='settings' AND code='sales_enabled'").get().n;
  ok(settingAud >= 1, 'كتابة الإعداد نفسها متسجلة في التدقيق', String(settingAud));

  // ---------- ٧) الإغلاق تاني ----------
  SF.set(false, 'boss');
  ok(SF.enabled() === false && SF.leadOwner() === 'EMP-ADMIN', 'الإغلاق رجّع الليدز للأدمن');
  const off = db.prepare("SELECT COUNT(*) n FROM audit WHERE action='sales_flag_off'").get().n;
  ok(off >= 1, 'الإغلاق متسجل في التدقيق');

  // ---------- ٨) القفل في السيرفر والواجهة ----------
  const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(/sales_enabled/.test(SRV) && /salesflag'\)\.blocks/.test(SRV), 'السيرفر بيرفض إسناد دور المبيعات وهي مقفولة');
  ok(/roles_hidden: require\('\.\/salesflag'\)\.hiddenRoles\(\)/.test(SRV), 'السيرفر بيبعت قايمة الأدوار المخفية للواجهة');
  ok(/u\.role !== 'admin'/.test(SRV.split("'sales_enabled' in b")[1] || ''), 'الفتح للأدمن بس (فحص في مسار الإعدادات)');
  const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  ok(/roles_hidden/.test(APP), 'شاشة المستخدمين بتشيل الأدوار المخفية من الاختيار');
  ok(/salesOn/.test(APP) && /sales_enabled: salesOn\.checked/.test(APP), 'شاشة الإعدادات فيها مفتاح دور المبيعات');

  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED 410 — ' + fails + '/' + checks : '\nOK 410 — ' + checks + '/' + checks + ' فحص: الدورين موجودين ومقفولين بالفلاج، الليد للأدمن وهي مقفولة وللمبيعات لما تتفتح، والفتح أدمن بس ومسجّل في التدقيق');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + e.stack); process.exit(1); });
