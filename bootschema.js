'use strict';
// bootschema.js — ٢٢ ديسمبر ٢٠٢٦ (أمر main 221762140 + جرد جاهزية الاسترجاع)
// المشكلة: ٤٤ جدول الكود بيستخدمهم مش موجودين على قاعدة فاضية بعد الإقلاع (قياس فعلي: ٠ من ٤٤)،
// لأن كل موديول بيعمل جدوله عند أول استخدام. أي قارئ من موديول تاني بيسبق كاتبه بيرجع فاضي بهدوء
// (try/catch) → تقارير وقيود ناقصة من غير أي خطأ.
// الحل: نفس الـDDL اللي في الموديولات، بيتنفّذ وقت الإقلاع — CREATE TABLE IF NOT EXISTS بس،
// مفيش ALTER ومفيش كتابة صفوف. على برود كلهم موجودين فالحلقة no-op.
// الترتيب: اللي بيتقرا من بره موديولهم الأول (journal.js:175,201-204 · compute.js:169).

const DDL = [
  // credit_notes
  'CREATE TABLE IF NOT EXISTS credit_notes( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, party TEXT NOT NULL, party_name TEXT, currency TEXT, issue_date TEXT NOT NULL, invoice_no TEXT, op_code TEXT, reason TEXT, subtotal REAL NOT NULL DEFAULT 0, vat_rate REAL NOT NULL DEFAULT 0, vat_amount REAL NOT NULL DEFAULT 0, total REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT \'صادرة\', void_reason TEXT, void_by TEXT, void_at TEXT, created_by TEXT, created_at TEXT, is_test INTEGER NOT NULL DEFAULT 0 )',
  // debt_plans
  'CREATE TABLE IF NOT EXISTS debt_plans( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, party TEXT NOT NULL, op_code TEXT, total REAL NOT NULL, count INTEGER NOT NULL, currency TEXT, start_date TEXT, status TEXT NOT NULL DEFAULT \'نشط\', provider TEXT, fee_pct REAL, contract_at TEXT, contract_by TEXT, contract_ref TEXT, note TEXT, created_by TEXT, created_at TEXT )',
  // debt_installments
  'CREATE TABLE IF NOT EXISTS debt_installments( id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT NOT NULL, seq INTEGER NOT NULL, due_date TEXT NOT NULL, amount REAL NOT NULL, status TEXT NOT NULL DEFAULT \'مستحق\', paid_at TEXT, paid_amount REAL, paid_by TEXT, pay_ref TEXT )',
  // debt_invoices
  'CREATE TABLE IF NOT EXISTS debt_invoices( id INTEGER PRIMARY KEY AUTOINCREMENT, contract_ref TEXT NOT NULL, plan TEXT NOT NULL, party TEXT NOT NULL, provider TEXT, kind TEXT NOT NULL, total REAL NOT NULL, currency TEXT, status TEXT NOT NULL DEFAULT \'صادرة\', issued_at TEXT, reason TEXT, created_by TEXT, created_at TEXT )',
  // agent_actions
  'CREATE TABLE IF NOT EXISTS agent_actions (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, agent TEXT, action TEXT NOT NULL, target TEXT, allowed INTEGER NOT NULL DEFAULT 0, reason TEXT, source TEXT)',
  // agent_quote_requests
  'CREATE TABLE IF NOT EXISTS agent_quote_requests( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, offer TEXT NOT NULL, agent TEXT, party TEXT, agent_name TEXT, truck_type TEXT, hours INTEGER, deadline TEXT, note TEXT, status TEXT NOT NULL DEFAULT \'pending\', blocked_why TEXT, wa_id INTEGER, price REAL, basis TEXT, trucks INTEGER, reply_note TEXT, replied_at TEXT, replied_by TEXT, via TEXT, created_at TEXT, created_by TEXT)',
  // agent_referrals
  'CREATE TABLE IF NOT EXISTS agent_referrals ( id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, kind TEXT NOT NULL, ref_code TEXT NOT NULL, by_name TEXT, note TEXT, at TEXT, bonus REAL NOT NULL DEFAULT 0, canceled_at TEXT, canceled_by TEXT, cancel_reason TEXT, UNIQUE(agent, kind, ref_code))',
  // agent_targets
  'CREATE TABLE IF NOT EXISTS agent_targets ( id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, period TEXT NOT NULL, target_value REAL NOT NULL DEFAULT 0, bonus_pct REAL NOT NULL DEFAULT 0, note TEXT, set_by TEXT, set_at TEXT, UNIQUE(agent, period))',
  // backup_otp
  'CREATE TABLE IF NOT EXISTS backup_otp( user_id INTEGER NOT NULL, purpose TEXT NOT NULL, hash TEXT NOT NULL, csalt TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL, PRIMARY KEY(user_id, purpose))',
  // bk_confirm_code
  'CREATE TABLE IF NOT EXISTS bk_confirm_code ( id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, action TEXT NOT NULL, code TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT )',
  // campaign_views
  'CREATE TABLE IF NOT EXISTS campaign_views ( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, at TEXT NOT NULL, ref TEXT, ua TEXT)',
  // client_truck_asks
  'CREATE TABLE IF NOT EXISTS client_truck_asks( id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, client TEXT, truck TEXT, driver TEXT, at TEXT NOT NULL, by TEXT, users INTEGER NOT NULL DEFAULT 0, sent_at TEXT, note TEXT, is_test INTEGER NOT NULL DEFAULT 0, UNIQUE(op, truck, driver))',
  // collect_log
  'CREATE TABLE IF NOT EXISTS collect_log (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT, invoice TEXT, cur TEXT, stage TEXT, due TEXT, days_late INTEGER, at TEXT, by_user TEXT, note TEXT)',
  // contract_archive
  'CREATE TABLE IF NOT EXISTS contract_archive ( id INTEGER PRIMARY KEY AUTOINCREMENT, contract_id INTEGER NOT NULL, contract_no TEXT, party_code TEXT, signature_id INTEGER NOT NULL UNIQUE, snapshot_hash TEXT NOT NULL, doc_version TEXT, signer_name TEXT, signer_user TEXT, signed_at TEXT, file_name TEXT NOT NULL, file_sha256 TEXT NOT NULL, file_size INTEGER, created_at TEXT, created_by TEXT, verified_at TEXT, verify_status TEXT)',
  // deposit_receipts
  'CREATE TABLE IF NOT EXISTS deposit_receipts( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, ledger_code TEXT NOT NULL UNIQUE, party TEXT NOT NULL, party_name TEXT, operation TEXT, currency TEXT, amount REAL NOT NULL DEFAULT 0, method TEXT, received_at TEXT NOT NULL, received_by TEXT, ref_no TEXT, note TEXT, status TEXT NOT NULL DEFAULT \'صادرة\', void_reason TEXT, void_by TEXT, void_at TEXT, created_by TEXT, created_at TEXT, is_test INTEGER NOT NULL DEFAULT 0 )',
  // dz_coord
  'CREATE TABLE IF NOT EXISTS dz_coord ( id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, sender TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, ref TEXT, to_agent TEXT NOT NULL)',
  // dz_customer_owner
  'CREATE TABLE IF NOT EXISTS dz_customer_owner (customer TEXT PRIMARY KEY, owner TEXT NOT NULL, at TEXT, by TEXT)',
  // dz_payplan_warn
  'CREATE TABLE IF NOT EXISTS dz_payplan_warn ( id INTEGER PRIMARY KEY AUTOINCREMENT, op_code TEXT NOT NULL, party TEXT, deposit_amount REAL, paid_amount REAL, trip_status TEXT, at TEXT)',
  // followup_log
  'CREATE TABLE IF NOT EXISTS followup_log (id INTEGER PRIMARY KEY AUTOINCREMENT, followup_id INTEGER NOT NULL, at TEXT NOT NULL, by_user TEXT, kind TEXT NOT NULL, result TEXT, note TEXT, next_at TEXT, next_step TEXT)',
  // idem_keys
  'CREATE TABLE IF NOT EXISTS idem_keys (k TEXT PRIMARY KEY, at TEXT NOT NULL, scope TEXT)',
  // ins_claims
  'CREATE TABLE IF NOT EXISTS ins_claims (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, op_code TEXT, claim_no TEXT, company TEXT, amount REAL, cur TEXT, status TEXT, deadline TEXT, docs_required TEXT, docs TEXT, note TEXT, opened_at TEXT, opened_by TEXT, closed_at TEXT, closed_by TEXT, history TEXT)',
  // ka_credit_reviews
  'CREATE TABLE IF NOT EXISTS ka_credit_reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, at TEXT, by TEXT, status TEXT NOT NULL DEFAULT \'بانتظار الاعتماد\', old_limit REAL, new_limit REAL, old_days REAL, new_days REAL, guarantee_kind TEXT, guarantee_amount REAL, guarantee_exp TEXT, guarantee_ref TEXT, note TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT)',
  // ka_manager_log
  'CREATE TABLE IF NOT EXISTS ka_manager_log(id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, at TEXT, by TEXT, manager TEXT, backup TEXT, scope TEXT, action TEXT)',
  // ka_tier_log
  'CREATE TABLE IF NOT EXISTS ka_tier_log(id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, at TEXT, by TEXT, from_tier TEXT, to_tier TEXT, mode TEXT, reason TEXT, metrics TEXT)',
  // money_events
  'CREATE TABLE IF NOT EXISTS money_events( id INTEGER PRIMARY KEY AUTOINCREMENT, op_code TEXT NOT NULL, kind TEXT NOT NULL, amount REAL, actor TEXT, ts TEXT NOT NULL, ref TEXT, note TEXT )',
  // offer_price_approvals
  'CREATE TABLE IF NOT EXISTS offer_price_approvals(id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, price REAL, unit_price REAL, by TEXT, at TEXT, note TEXT, revoked_at TEXT, revoked_by TEXT)',
  // op_issue_alerts
  'CREATE TABLE IF NOT EXISTS op_issue_alerts (sig TEXT PRIMARY KEY, at TEXT, code TEXT, sent INTEGER)',
  // owner_incentive_awards
  'CREATE TABLE IF NOT EXISTS owner_incentive_awards ( id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT NOT NULL, party TEXT NOT NULL, rule_id INTEGER NOT NULL, amount REAL NOT NULL DEFAULT 0, basis INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT \'مستحق\', created_at TEXT NOT NULL )',
  // owner_incentive_rules
  'CREATE TABLE IF NOT EXISTS owner_incentive_rules ( id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL DEFAULT \'trips\', threshold INTEGER NOT NULL DEFAULT 1, amount REAL NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, note TEXT, created_at TEXT NOT NULL, created_by TEXT )',
  // owner_refresh
  'CREATE TABLE IF NOT EXISTS owner_refresh ( id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, at TEXT NOT NULL, by_user TEXT, status_snapshot TEXT, trucks_snapshot INTEGER, note TEXT )',
  // part_items_new
  'CREATE TABLE part_items_new( id INTEGER PRIMARY KEY AUTOINCREMENT, warehouse_id INTEGER NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, name_en TEXT, category TEXT, unit TEXT, min_qty REAL, reorder_qty REAL, location TEXT, supplier TEXT, last_cost REAL, active INTEGER NOT NULL DEFAULT 1, note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, UNIQUE(warehouse_id, code))',
  // payment_demands
  'CREATE TABLE IF NOT EXISTS payment_demands( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, party TEXT NOT NULL, amount REAL NOT NULL, currency TEXT, due_date TEXT, status TEXT NOT NULL DEFAULT \'مفتوحة\', opened_at TEXT, opened_by TEXT, closed_at TEXT, closed_by TEXT, close_ref TEXT, note TEXT )',
  // plan_decisions
  'CREATE TABLE IF NOT EXISTS plan_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, item_id INTEGER, at TEXT NOT NULL, source TEXT, msg_id TEXT, text TEXT, logged_at TEXT NOT NULL)',
  // plan_proofs
  'CREATE TABLE IF NOT EXISTS plan_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, added_by TEXT, added_at TEXT NOT NULL, decision TEXT, reason TEXT, reviewed_by TEXT, reviewed_at TEXT)',
  // plan_upload
  'CREATE TABLE IF NOT EXISTS plan_upload (item_id INTEGER PRIMARY KEY, state TEXT NOT NULL, updated_at TEXT NOT NULL, uploaded_at TEXT, fail_reason TEXT)',
  // push_delivery
  'CREATE TABLE IF NOT EXISTS push_delivery(id INTEGER PRIMARY KEY AUTOINCREMENT, nid INTEGER, sub_id INTEGER, ok INTEGER NOT NULL, err TEXT, at TEXT)',
  // push_retry
  'CREATE TABLE IF NOT EXISTS push_retry(id INTEGER PRIMARY KEY AUTOINCREMENT, sub_id INTEGER NOT NULL, payload TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, next_at TEXT NOT NULL, last_err TEXT, created_at TEXT)',
  // roadmap_imports
  'CREATE TABLE IF NOT EXISTS roadmap_imports (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, by TEXT, file TEXT, rows INTEGER, matched INTEGER, updated INTEGER, phase_changed INTEGER, added INTEGER, note TEXT)',
  // seo_speed
  'CREATE TABLE IF NOT EXISTS seo_speed ( id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, path TEXT NOT NULL, status INTEGER, ms REAL, bytes INTEGER, ok INTEGER NOT NULL DEFAULT 0, note TEXT)',
  // task_edits
  'CREATE TABLE IF NOT EXISTS task_edits (id INTEGER PRIMARY KEY AUTOINCREMENT, task_code TEXT NOT NULL, field TEXT NOT NULL, old_value TEXT, new_value TEXT, by TEXT, at TEXT)',
  // task_notes
  'CREATE TABLE IF NOT EXISTS task_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, task_code TEXT NOT NULL, body TEXT NOT NULL, by TEXT, at TEXT)',
  // trip_call_signals
  'CREATE TABLE IF NOT EXISTS trip_call_signals (id INTEGER PRIMARY KEY AUTOINCREMENT, call_id INTEGER NOT NULL, from_user INTEGER NOT NULL, kind TEXT NOT NULL, payload TEXT, created_at TEXT NOT NULL)',
  // trip_calls
  'CREATE TABLE IF NOT EXISTS trip_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, gid INTEGER NOT NULL DEFAULT 0, from_user INTEGER NOT NULL, from_role TEXT, to_user INTEGER, state TEXT NOT NULL DEFAULT \'ringing\', created_at TEXT NOT NULL, answered_at TEXT, ended_at TEXT, ended_by INTEGER)',
  // truck_plate_ops
  'CREATE TABLE IF NOT EXISTS truck_plate_ops (operator TEXT NOT NULL, plate_key TEXT NOT NULL, truck TEXT NOT NULL, UNIQUE(operator, plate_key))',
];

let _done = null;
function ensure(db) {
  if (_done) return _done;
  const d = db || require('./db').db;
  const failed = [];
  for (const sql of DDL) { try { d.exec(sql); } catch (e) { failed.push(String((e && e.message) || e) + ' | ' + sql.slice(0, 60)); } }
  if (failed.length) { try { console.error('[bootschema] ' + failed.join(' ; ')); } catch (e) { } }
  _done = { tables: DDL.length, failed };
  return _done;
}
function reset() { _done = null; }
module.exports = { ensure, reset, DDL };
