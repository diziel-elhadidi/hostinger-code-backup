process.env.DZ_TEST_PINNED_DATA_DIR = '1';
if (!process.env.DZ_FINCONTROLS_DATA) {
  const _os = require('os'), _fs = require('fs');
  const _d = _os.tmpdir() + '/fin-controls-' + process.pid;
  try { _fs.mkdirSync(_d, { recursive: true }); } catch (e) {}
  process.env.DZ_FINCONTROLS_DATA = _d;
  process.env.DATA_DIR = _d;
}
"use strict";
/* 2026-12-18 — قفل الثغرات المالية/الأمنية الستة (قرار محمد: «أي ثغرة متستناش قرار، تتقفل فورًا»).
   الاختبارات دي بتفشل لو أي ثغرة رجعت:
   ١) اعتماد الإدارة العليا لسجل أنشأته (scope.canApprove)
   ٢) التوقيع المزدوج مطفّي افتراضيًا (spendgate.on)
   ٣) شرائح الاعتماد بالمبلغ (moneytiers)
   ٤) جدول التدقيق محصّن في السكيما (audit_no_update / audit_no_delete)
   ٥) الإقفال الشهري بيشترط مطابقة بنكية (bankrecon + periodlock)
   ٦) مراجعة صلاحيات دورية (accessreview)
   ما بتحتاجش قاعدة بيانات ولا بوابة بيئة: الموديولات بتُحقن بمحاكيات، والسكيما بتتنفذ على قاعدة في الذاكرة. */
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n); } };
const ROOT = path.join(__dirname, '..');

// ---------- محاكيات ----------
const FAKE = {
  './meta': { LEAD: {}, MANAGERS: ['admin', 'executive'], ALL: ['admin', 'executive', 'accountant', 'acc_mgr', 'operations', 'ops_mgr', 'sales', 'sales_mgr', 'data', 'fleet_mgr', 'fin_mgr'], FINANCE: [], entities: {} },
  './compute': { computeAll: () => ({ R: {}, maps: {} }) },
  './roles': { view: (u) => u, isUnknown: () => false, isReviewer: () => false },
  './db': { db: { prepare: () => ({ get: () => null, all: () => [] }) }, getSettings: () => ({}), now: () => new Date().toISOString(), audit: () => {}, bump: () => {} },
  './ownerconfirm': () => ({ evaluate: () => ({ needed: false }), request: () => ({}), isConfirmed: () => false, notice: () => ({}) }),
};
const origLoad = Module._load;
function loadWith(file, stubs) {
  Module._load = function (request, parent) {
    if (parent && String(parent.filename || '').endsWith(path.basename(file)) && Object.prototype.hasOwnProperty.call(stubs, request)) return stubs[request];
    return origLoad.apply(this, arguments);
  };
  try { delete require.cache[require.resolve(path.join(ROOT, file))]; return require(path.join(ROOT, file)); }
  finally { Module._load = origLoad; }
}

// ---------- ١) اعتماد الذات ----------
const SC = loadWith('scope.js', FAKE);
const admin = { id: 1, role: 'admin', username: 'elhadidi', name: 'محمد', lead: false };
const exec = { id: 2, role: 'executive', username: 'exec', name: 'تنفيذي', lead: false };
const opsLead = { id: 3, role: 'operations', username: 'ops1', name: 'مدير تشغيل', lead: true };
ok('١أ الأدمن مايعتمدش سجل أنشأه (بالـusername)', SC.canApprove(admin, 'parties', { created_by: 'elhadidi' }) === false);
ok('١ب الأدمن مايعتمدش سجل أنشأه (بالاسم)', SC.canApprove(admin, 'parties', { created_by: 'محمد' }) === false);
ok('١ج الأدمن يعتمد سجل حد تاني', SC.canApprove(admin, 'parties', { created_by: 'sales1' }) === true);
ok('١د التنفيذي مايعتمدش سجل أنشأه', SC.canApprove(exec, 'offers', { created_by: 'exec' }) === false);
ok('١هـ مدير التشغيل مايعتمدش عمليته', SC.canApprove(opsLead, 'operations', { created_by: 'ops1' }) === false);
ok('١و مدير التشغيل يعتمد عملية غيره', SC.canApprove(opsLead, 'operations', { created_by: 'ops2' }) === true);
const scopeSrc = fs.readFileSync(path.join(ROOT, 'scope.js'), 'utf8');
const iCan = scopeSrc.indexOf('function canApprove(');
const iCanEnd = scopeSrc.indexOf('const approves =', iCan);
const canSrc = iCan < 0 ? '' : scopeSrc.slice(iCan, iCanEnd > iCan ? iCanEnd : iCan + 1200);
const iSelf = canSrc.indexOf("if (row && row.created_by) { const cb = String(row.created_by);");
const iTop = canSrc.indexOf('if (top(u)) return true;');
ok('١ز الفحص مكتوب قبل استثناء الإدارة العليا جوه canApprove', iCan > 0 && iSelf > 0 && iTop > iSelf);

// ---------- ٢) التوقيع المزدوج مفعّل افتراضيًا ----------
const SG = loadWith('spendgate.js', FAKE);
ok('٢أ الغياب = مفعّل', SG.on({}) === true && SG.on(undefined) === true);
ok('٢ب القيمة 1 = مفعّل', SG.on({ money_owner_confirm: 1 }) === true);
ok('٢ج الإقفال الصريح بس', SG.on({ money_owner_confirm: false }) === false && SG.on({ money_owner_confirm: '0' }) === false && SG.on({ money_owner_confirm: 'off' }) === false);
const MC = require(path.join(ROOT, 'moneyconfirm.js'));
ok('٢د السقف الافتراضي ٥٠٠٠٠', MC.thresholdOf({}) === 50000);
// ٢هـ/٢و: التأكيد المزدوج على ما يتجاوز سقف الشريحة العليا فقط (قرار محمد بعد التيست الأحمر)
const OCF = require(path.join(ROOT, 'ownerconfirm.js'));
const mkGate = (settings) => OCF({ db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} }, audit: () => {}, roles: ['admin', 'acc_mgr', 'fin_mgr'], settings: () => settings || {}, now: () => '2026-12-18T00:00:00Z' });
ok('٢هـ ٦٠ ألف بلا تأكيد مزدوج', mkGate({}).evaluate({ entity: 'expenses', amount: 60000, requester: 'acc1' }).needed === false);
ok('٢و ١٥٠ ألف يحتاج تأكيدًا ثانيًا', mkGate({}).evaluate({ entity: 'expenses', amount: 150000, requester: 'acc1' }).needed === true);
ok('٢ز ٣ آلاف بلا تأكيد', mkGate({}).evaluate({ entity: 'custody', amount: 3000, requester: 'acc1' }).needed === false);
ok('٢ح المفتاح money_owner_confirm_above=0 يوقف التأكيد المزدوج', mkGate({ money_owner_confirm_above: 0 }).evaluate({ entity: 'expenses', amount: 500000, requester: 'acc1' }).needed === false);

// ---------- ٣) شرائح الاعتماد ----------
const MT = require(path.join(ROOT, 'moneytiers.js'));
const noOwner = { isOwner: () => false };
const owner = { isOwner: () => true };
ok('٣أ مدير التشغيل ٥٠٠٠', MT.capOf({ role: 'operations', lead: true }, noOwner) === 5000);
ok('٣ب مدير الحسابات ٢٠٠٠٠', MT.capOf({ role: 'accountant', lead: true }, noOwner) === 20000);
ok('٣ج مدير النظام ١٠٠٠٠٠', MT.capOf({ role: 'admin' }, noOwner) === 100000);
ok('٣د المدير المالي ١٠٠٠٠٠', MT.capOf({ role: 'fin_mgr' }, noOwner) === 100000);
ok('٣هـ المالك بلا سقف', MT.capOf({ role: 'admin', username: 'elhadidi' }, owner) === null);
ok('٣و المحاسب العادي سقفه ٢٠٠٠٠ ويدخل مراجعة المدير', MT.capOf({ role: 'accountant', lead: false }, noOwner) === 20000 && require(path.join(ROOT, 'moneyreview.js')).needsReview({ role: 'accountant', lead: false }) === true);
ok('٣و٢ مدير الحسابات لا يدخل مراجعة لاحقة', require(path.join(ROOT, 'moneyreview.js')).needsReview({ role: 'accountant', lead: true }) === false);
ok('٣ز مدير التشغيل يرفض ٦٠٠٠', MT.check({ role: 'operations', lead: true }, 6000, noOwner).ok === false);
ok('٣ح مدير الحسابات يعدّي ١٥٠٠٠ ويرفض ٢٥٠٠٠', MT.check({ role: 'accountant', lead: true }, 15000, noOwner).ok === true && MT.check({ role: 'accountant', lead: true }, 25000, noOwner).ok === false);
ok('٣ط فوق ١٠٠ ألف يرفض حتى الأدمن ويوجّه للمالك', (() => { const r = MT.check({ role: 'admin' }, 150000, noOwner); return r.ok === false && /محمد/.test(r.msg); })());
ok('٣ي المالك يعدّي أي مبلغ', MT.check({ role: 'admin', username: 'elhadidi' }, 900000, owner).ok === true);
const extrasSrc = fs.readFileSync(path.join(ROOT, 'extras.js'), 'utf8');
const serverSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const claimsSrc = fs.readFileSync(path.join(ROOT, 'claims.js'), 'utf8');
ok('٣ك الشريحة مربوطة باعتماد المصروف', /moneytiers'\)\.check\(u, x\.amount\)/.test(extrasSrc));
ok('٣ل الشريحة مربوطة باعتماد القيد', /moneytiers'\)\.check\(u, \(r\.net != null \? r\.net : r\.total\)\)/.test(serverSrc));
ok('٣م الشريحة مربوطة باعتماد العهدة', /moneytiers'\)\.check\(u, x\.amount\)/.test(claimsSrc));

// ---------- ٤) التدقيق محصّن ----------
const schema = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
ok('٤أ السكيما فيها audit_no_update', /CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit/.test(schema));
ok('٤ب السكيما فيها audit_no_delete', /CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit/.test(schema));
const dbSrc = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
ok('٤ج الإقلاع بينشئ المحفزين للقواعد الموجودة', dbSrc.includes('CREATE TRIGGER IF NOT EXISTS audit_no_update') && dbSrc.includes('CREATE TRIGGER IF NOT EXISTS audit_no_delete'));
let sqliteOk = false, sqliteWhy = '';
try {
  const { DatabaseSync } = require('node:sqlite');
  const mem = new DatabaseSync(':memory:');
  let applied = 'full';
  try { mem.exec(schema); } catch (e) { applied = 'partial'; mem.exec("CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT, ip TEXT)"); }
  const trig = schema.match(/CREATE TRIGGER IF NOT EXISTS audit_no_(update|delete)[\s\S]*?END;/g) || [];
  ok('٤د السكيما بتنفذ على قاعدة حقيقية (' + applied + ') وفيها المحفزين', trig.length === 2);
  for (const t of trig) { try { mem.exec(t); } catch (e) { /* موجود بالفعل */ } }
  mem.exec("INSERT INTO audit(at,user,action,entity,code) VALUES('2026-12-18T00:00:00Z','t','create','x','1')");
  let updBlocked = false, delBlocked = false;
  try { mem.exec("UPDATE audit SET user='hacker' WHERE id=1"); } catch (e) { updBlocked = true; }
  try { mem.exec('DELETE FROM audit'); } catch (e) { delBlocked = true; }
  ok('٤هـ التعديل على التدقيق مرفوض', updBlocked);
  ok('٤و الحذف من التدقيق مرفوض', delBlocked);
  sqliteOk = updBlocked && delBlocked;
} catch (e) { sqliteWhy = e.message; }
if (!sqliteOk) { fail++; console.log('✗ ٤ز فحص قاعدة حقيقية ما اشتغلش: ' + sqliteWhy); } else { pass++; console.log('✓ ٤ز فحص قاعدة حقيقية اشتغل'); }

// ---------- ٥) الإقفال يشترط مطابقة بنكية ----------
const BR = require(path.join(ROOT, 'bankrecon.js'));
const accounts = [{ id: 1, code: 'BK1', label: 'بنك مصر', active: 1 }];
ok('٥أ مفيش كشف = مفيش إقفال', BR.problems({ accounts, statements: [], lines: [], month: '2026-11' }).some((x) => x.kind === 'no_statement'));
ok('٥ب كشف فيه سطر غير مطابق = مفيش إقفال', BR.problems({ accounts, statements: [{ id: 7, account_id: 1, period_from: '2026-11-01', period_to: '2026-11-30' }], lines: [{ statement_id: 7, match_status: 'unmatched' }], month: '2026-11' }).some((x) => x.kind === 'unmatched'));
ok('٥ج كشف كله مطابق = الإقفال يعدّي', BR.problems({ accounts, statements: [{ id: 7, account_id: 1, period_from: '2026-11-01', period_to: '2026-11-30' }], lines: [{ statement_id: 7, match_status: 'matched' }, { statement_id: 7, match_status: 'ignored' }], month: '2026-11' }).length === 0);
ok('٥د حساب متوقف مش بيوقف الإقفال', BR.problems({ accounts: [{ id: 2, code: 'BK2', label: 'قديم', active: 0 }], statements: [], lines: [], month: '2026-11' }).length === 0);
const plSrc = fs.readFileSync(path.join(ROOT, 'periodlock.js'), 'utf8');
ok('٥هـ periodlock بينادي المطابقة قبل القفل', plSrc.includes("require('./bank').reconProblems(month)") && plSrc.indexOf('reconProblems') < plSrc.indexOf("INSERT INTO period_locks"));

// ---------- ٦) مراجعة الصلاحيات ----------
const AR = require(path.join(ROOT, 'accessreview.js'));
const rep = AR.build({
  users: [{ username: 'a', role: 'accountant', active: 1 }, { username: 'b', role: 'admin', active: 0 }],
  caps: [{ subject: 'a', cap: 'screen:ledger:edit', granted_by: 'elhadidi', granted_at: '2026-01-01' }, { subject: 'b', cap: 'screen:expenses:approve', granted_by: 'x', granted_at: '2026-01-01' }],
  lastSeen: { a: '2026-12-17T00:00:00Z' },
  now: '2026-12-18T00:00:00Z',
});
ok('٦أ التقرير بيرجّع صف لكل حساب عليه قدرات', rep.rows.length === 2 && rep.users_with_caps === 2);
ok('٦ب حساب متوقف وعليه صلاحية = ملاحظة', rep.rows.some((r) => r.username === 'b' && r.flags.some((f) => /متوقف/.test(f))));
ok('٦ج منحة مش مستخدمة ٩٠ يوم = ملاحظة', (() => { const r = AR.build({ users: [{ username: 'c', role: 'admin', active: 1 }], caps: [{ subject: 'c', cap: 'fin:payments', granted_by: 'o', granted_at: '2026-01-01' }], lastSeen: { c: '2026-06-01T00:00:00Z' }, now: '2026-12-18T00:00:00Z' }); return r.rows[0].flags.some((f) => /غير مستخدمة/.test(f)); })());
ok('٦د ربع السنة محسوب صح', AR.quarterOf('2026-12-18T00:00:00Z') === '2026-Q4' && AR.quarterOf('2026-04-02T00:00:00Z') === '2026-Q2');
const rrSrc = fs.readFileSync(path.join(ROOT, 'ops', 'roster_roles.js'), 'utf8');
ok('٦هـ دور المراجعة مسجل على الموزّع', rrSrc.includes("code: 'access_review'") && rrSrc.includes('AR.quarterly()'));

console.log('');
console.log(pass + ' عدّوا · ' + fail + ' فشلوا');
process.exit(fail ? 1 : 0);
