'use strict';
// DRILL-MIGRATIONS-COMPLETE (٢٦ ديسمبر ٢٠٢٦ — قرار محمد ٢:٤٦ص):
//   قايمة الترحيلات اللي القالب بيتبنى بيها = **ملفات النشرة بالظبط**، مش «الملف اللي افتكرناه».
//   العيب اللي الملف ده بيمنعه: القايمة كانت مكتوبة بالاسم (mig-schema بس)، فـowner_pay_accounts.approved_by2
//   — اللي في ملف منفصل — فات من القالب، والقالب اتبنى على سكيما ناقصة عمود. و`buildFromSchema` كان
//   **بيسكت** لو الملف مش موجود (`continue`) واللوج بيطبع اسمه كأنه اتطبّق.
//   node test/drill-migrations-complete-1226.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); };

const seed = require('./_drillseed');
const MIG_DIR = path.join(__dirname, '..', 'migrations');
const SRC = fs.readFileSync(path.join(__dirname, '_drillseed.js'), 'utf8');

// ===== ١) القايمة بالحرف = ملفات النشرة بالترتيب =====
const EXPECTED = [
  'mig-op-split-1226.sql',
  'mig-schema-1226.sql',
  'mig-ratios-cases-1226.sql',
  'mig-snapshot-trip-rates-1226.sql',
  '2026-12-25-owner-accounts-approved-by2.sql',
];
ok(JSON.stringify(seed.MIGRATIONS) === JSON.stringify(EXPECTED), 'قايمة MIGRATIONS = ملفات النشرة بالترتيب (لا ناقص ولا زايد)', seed.MIGRATIONS);
ok(seed.MIGRATIONS.length === 5, 'عدد ملفات النشرة = ٥', seed.MIGRATIONS.length);

// ===== ٢) كل ملف في القايمة موجود على القرص =====
for (const m of seed.MIGRATIONS) {
  ok(fs.existsSync(path.join(MIG_DIR, m)), 'الملف موجود: ' + m);
}

// ===== ٣) اللي بره القايمة بقصد =====
ok(!seed.MIGRATIONS.includes('20261225-gl-fin-audit-triggers.sql'), 'triggers الـGL مش في القايمة (خارج النشرة — موافقة لوحدها)');
ok(!seed.MIGRATIONS.includes('20261225-snapshot-trip-rates.sql'), 'snapshot-trip-rates القديم مش في القايمة (متجاوَز: بيعمل INSERT في op_split)');
ok(!seed.MIGRATIONS.includes('20261224-agent-comm-2pct.sql'), 'agent-comm-2pct مش في القايمة (UPDATE إعدادات ميتة — مالوش أثر على قالب فاضي)');

// ===== ٤) ملف ترحيل ناقص ⇒ MIGRATION_MISSING ومفيش قالب =====
{
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-migmiss-'));
  const tTest = path.join(T, 'test'); const tMig = path.join(T, 'migrations');
  fs.mkdirSync(tTest, { recursive: true }); fs.mkdirSync(tMig, { recursive: true });
  fs.copyFileSync(path.join(__dirname, '_drillseed.js'), path.join(tTest, '_drillseed.js'));
  fs.copyFileSync(path.join(__dirname, 'prod-schema-1226.sql'), path.join(tTest, 'prod-schema-1226.sql'));
  const missing = seed.MIGRATIONS[seed.MIGRATIONS.length - 1];
  for (const m of seed.MIGRATIONS) if (m !== missing) fs.copyFileSync(path.join(MIG_DIR, m), path.join(tMig, m));
  const mod = require(path.join(tTest, '_drillseed.js'));
  const out = path.join(T, 'tpl.db');
  const r = mod.buildFromSchema(out);
  ok(r.ok === false && /MIGRATION_MISSING/.test(String(r.reason)) && String(r.reason).includes(missing),
    'ملف ترحيل ناقص ⇒ فشل صريح MIGRATION_MISSING <file> (مش سكوت)', r);
  ok(!fs.existsSync(out), 'مفيش قالب اتبنى من ترحيل ناقص', fs.existsSync(out));
  try { fs.rmSync(T, { recursive: true, force: true }); } catch (e) {}
}

// ===== ٥) القالب الكامل: الأعمدة/الجداول/indexes + صفر صفوف =====
{
  const T = path.join(os.tmpdir(), 'dz-tpl-mig-' + process.pid + '.db');
  try { fs.rmSync(T, { force: true }); } catch (e) {}
  const r = seed.buildFromSchema(T);
  ok(r.ok === true, 'بناء القالب نجح', r.reason || 'ok');
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(T, { readOnly: true });
  const has = (type, name) => db.prepare("SELECT count(*) c FROM sqlite_master WHERE type=? AND name=?").get(type, name).c === 1;
  const col = (t, c) => db.prepare("SELECT count(*) c FROM pragma_table_info(?) WHERE name=?").get(t, c).c === 1;
  for (const t of ['payment_receipts', 'payment_receipt_counters', 'share_links', 'client_employees', 'op_split', 'docs_gate_approved', 'license_alert_log', 'comp_approvers', 'comp_caps', 'comp_policy', 'conflict_declarations', 'dash_stall_alerts', 'gov_meetings', 'gov_meeting_decisions', 'inv_prospects', 'investor_access', 'partner_share_history', 'profit_distributions', 'quote_price_approvals']) ok(has('table', t), 'جدول موجود: ' + t);
  for (const i of ['payment_receipts_client', 'payment_receipts_status', 'ix_share_links_op', 'ix_client_employees_client']) ok(has('index', i), 'index موجود: ' + i);
  for (const c of ['dwell_system', 'dwell_fee_review', 'dwell_fee_approved_egp', 'dwell_fee_approved_by', 'dwell_fee_approved_at']) ok(col('operations', c), 'عمود موجود: operations.' + c);
  ok(col('supplier_change_requests', 'decision_note'), 'عمود موجود: supplier_change_requests.decision_note');
  ok(col('trucks', 'trailer_plate'), 'عمود موجود: trucks.trailer_plate');
  ok(col('trucks', 'trailer_exp'), 'عمود موجود: trucks.trailer_exp');
  ok(col('owner_pay_accounts', 'approved_by2'), 'عمود موجود: owner_pay_accounts.approved_by2 (التاسع — ملف الترحيل المنفصل)');
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((x) => x.name);
  let total = 0, nonzero = [];
  for (const t of tables) { let c = -1; try { c = db.prepare('SELECT count(*) c FROM "' + String(t).replace(/"/g, '""') + '"').get().c; } catch (e) { c = -1; } if (c > 0) { nonzero.push(t + '=' + c); total += c; } }
  db.close();
  ok(total === 0, 'إجمالي الصفوف = صفر (كل الجداول)', { total, nonzero: nonzero.slice(0, 5) });
  try { fs.rmSync(T, { force: true }); } catch (e) {}
}
console.log(fails ? '\nFAILED MIGS — ' + fails + '/' + checks : '\nOK MIGS — ' + checks + '/' + checks);
process.exit(fails ? 1 : 0);
