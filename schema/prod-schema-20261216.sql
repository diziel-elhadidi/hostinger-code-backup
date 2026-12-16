-- ============================================================
-- Diziel — شكل قاعدة البيانات الكامل (لقطة برود)
-- الإصدار: 2026-12-16.1
-- المصدر: dashboard.diziel.app/ops-data/app.db — قراءة فقط
-- الاستخدام: قاعدة فاضية → نفس الشكل بالظبط. آمن يتشغّل أكتر من مرة.
-- 399 جدول · 4857 عمود · 189 فهرس · 78 مشغّل · 2 view
-- زيادة عن اللقطة (قرارات محمد 2026-12-16): auth_tokens.replaced_by و last_used، trucks.license_exp،
--   external_trips: ١٨ عمود (from_place, to_place, trip_scope, tons + ١٤) → 4878 عمود
-- الفروق المعروفة بين التيست وبرود: KNOWN-DELTA-test-vs-prod-20261216.md
-- ============================================================
PRAGMA foreign_keys=OFF;
BEGIN;
CREATE TABLE IF NOT EXISTS schema_version (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  version    TEXT NOT NULL,
  applied_at TEXT NOT NULL,
  source     TEXT
);
INSERT OR IGNORE INTO schema_version (id, version, applied_at, source)
  VALUES (1, '2026-12-16.1', datetime('now'), 'prod snapshot');
PRAGMA foreign_keys=OFF;
-- table: _ctx
CREATE TABLE IF NOT EXISTS _ctx (id INTEGER PRIMARY KEY CHECK (id=1), user_code TEXT, at TEXT);
-- table: account_delete_requests
CREATE TABLE IF NOT EXISTS account_delete_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, party TEXT, status TEXT, note TEXT, at TEXT, source TEXT, contact TEXT, due_at TEXT, verified_at TEXT, appr1 TEXT, appr1_at TEXT, appr2 TEXT, appr2_at TEXT, executed_at TEXT, backup_path TEXT, warned_at TEXT, err TEXT);
-- table: account_register
CREATE TABLE IF NOT EXISTS account_register (
  user_id INTEGER PRIMARY KEY, username TEXT, name TEXT, role TEXT, active INTEGER,
  company TEXT, job_title TEXT, kind TEXT, basis TEXT, updated_at TEXT);
-- table: action_geo
CREATE TABLE IF NOT EXISTS action_geo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    request_id TEXT,
    user_id INTEGER, username TEXT, role TEXT,
    entity TEXT, entity_id TEXT, action TEXT,
    lat REAL, lng REAL, acc REAL, ts_ms INTEGER, ts_skew_ms INTEGER,
    ip TEXT, ua TEXT, is_test INTEGER NOT NULL DEFAULT 0
  );
-- table: action_log
CREATE TABLE IF NOT EXISTS action_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    at          TEXT NOT NULL,
    user_id     INTEGER,
    username    TEXT,
    role        TEXT,
    ip          TEXT,
    surface     TEXT NOT NULL,
    action      TEXT NOT NULL,
    entity      TEXT,
    entity_id   TEXT,
    item_code   TEXT,
    output_ref  TEXT,
    before_json TEXT,
    after_json  TEXT,
    detail      TEXT,
    request_id  TEXT,
    ok          INTEGER NOT NULL DEFAULT 1,
    err         TEXT
  );
-- table: activities
CREATE TABLE IF NOT EXISTS activities (id INTEGER PRIMARY KEY AUTOINCREMENT, ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT, note TEXT, remind_at TEXT, remind_to INTEGER, done INTEGER NOT NULL DEFAULT 0, done_at TEXT, done_by TEXT, notified_at TEXT, created_at TEXT, created_by_id INTEGER, created_by TEXT);
-- table: admin_grants
CREATE TABLE IF NOT EXISTS admin_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  section TEXT NOT NULL,
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  revoked_by TEXT,
  UNIQUE(username, section, granted_at)
);
-- table: admin_login_log
CREATE TABLE IF NOT EXISTS admin_login_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, at TEXT, ip TEXT, ua TEXT, did TEXT, seq_in_hour INTEGER, alerted INTEGER DEFAULT 0);
-- table: advisor_deadlines
CREATE TABLE IF NOT EXISTS "advisor_deadlines" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "item_name" TEXT,"category" TEXT,"due_date" TEXT,"notes" TEXT,"status" TEXT,"notified_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);
-- table: advisor_warnings
CREATE TABLE IF NOT EXISTS advisor_warnings (id INTEGER PRIMARY KEY AUTOINCREMENT, advisor_code TEXT, kind TEXT, text TEXT, where_at TEXT, action TEXT, status TEXT, decision_id INTEGER, created_at TEXT);
-- table: advisors
CREATE TABLE IF NOT EXISTS advisors(
  code TEXT PRIMARY KEY,         -- AD-01
  name TEXT NOT NULL,
  specialty TEXT,                -- قانوني | ضرائب | IT | تأمين | ...
  kind TEXT,                     -- شخص | مكتب | داخلي
  contact TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  note TEXT, created_at TEXT
, real_name TEXT);
-- table: agent_alias
CREATE TABLE IF NOT EXISTS agent_alias(
    agent_key TEXT PRIMARY KEY,
    layout_id TEXT NOT NULL,
    note TEXT,
    created_at TEXT,
    created_by TEXT
  );
-- table: agent_changes
CREATE TABLE IF NOT EXISTS agent_changes (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, party TEXT, from_agent TEXT, to_agent TEXT, reason TEXT, status TEXT, created_at TEXT, agent_reason TEXT, agent_at TEXT, admin_reason TEXT, decided_at TEXT, decided_by TEXT);
-- table: agent_notifications
CREATE TABLE IF NOT EXISTS agent_notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, agent_code TEXT, task_id TEXT, type TEXT, text TEXT, read_at TEXT, created_at TEXT);
-- table: agent_owner_links
CREATE TABLE IF NOT EXISTS agent_owner_links (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, party TEXT, initiated_by TEXT, status TEXT, note TEXT, created_at TEXT, decided_at TEXT, decided_by TEXT);
-- table: agent_payouts
CREATE TABLE IF NOT EXISTS agent_payouts (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, amount REAL NOT NULL, date TEXT NOT NULL, note TEXT, by TEXT, by_name TEXT, at TEXT);
-- table: agent_status
CREATE TABLE IF NOT EXISTS agent_status(
    agent_key TEXT PRIMARY KEY,
    name_ar TEXT,
    role TEXT,
    state TEXT,
    current_task TEXT,
    last_heartbeat TEXT,
    updated_by TEXT,
    updated_at TEXT
  , state_label TEXT);
-- table: agent_todos
CREATE TABLE IF NOT EXISTS agent_todos(
    agent_key TEXT,
    todo_id TEXT,
    title TEXT,
    status TEXT,
    owner TEXT,
    updated_at TEXT
  );
-- table: agent_truck_requests
CREATE TABLE IF NOT EXISTS agent_truck_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, party TEXT, data TEXT, status TEXT, truck TEXT, reason TEXT, created_at TEXT, decided_at TEXT);
-- table: agents
CREATE TABLE IF NOT EXISTS agents (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, user_id INTEGER, name TEXT NOT NULL, phone TEXT, area TEXT, track TEXT, status TEXT NOT NULL, reg_fee REAL, trip_pct REAL, join_date TEXT, notes TEXT, created_at TEXT, created_by TEXT, "license_no" TEXT, "license_issue" TEXT, "license_exp" TEXT, "own_party" TEXT, name_ar TEXT, name_en TEXT, is_test INTEGER);
-- table: alert_seen
CREATE TABLE IF NOT EXISTS alert_seen (user_id INTEGER NOT NULL, key TEXT NOT NULL, seen_at TEXT, PRIMARY KEY (user_id, key));
-- table: alerts
CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, kind TEXT, entity TEXT, code TEXT, field TEXT, before TEXT, after TEXT, task_ref TEXT, reason TEXT, actor TEXT, executor TEXT, sent INTEGER DEFAULT 0, sent_at TEXT);
-- table: alog_failures
CREATE TABLE IF NOT EXISTS alog_failures (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, action TEXT, entity TEXT, entity_id TEXT, err TEXT);
-- table: api_audit
CREATE TABLE IF NOT EXISTS api_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, key_id INTEGER, key_name TEXT, endpoint TEXT, method TEXT, status INTEGER, latency_ms INTEGER, ip TEXT, request_id TEXT, detail TEXT);
-- table: api_hook_log
CREATE TABLE IF NOT EXISTS api_hook_log (id INTEGER PRIMARY KEY AUTOINCREMENT, hook INTEGER NOT NULL, event TEXT, at TEXT, status INTEGER, attempts INTEGER, error TEXT, duration_ms INTEGER);
-- table: api_hooks
CREATE TABLE IF NOT EXISTS api_hooks (id INTEGER PRIMARY KEY AUTOINCREMENT, key_id INTEGER NOT NULL, url TEXT NOT NULL, secret TEXT NOT NULL, events TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, created_by TEXT, last_at TEXT, last_status INTEGER, last_error TEXT, fails INTEGER NOT NULL DEFAULT 0);
-- table: api_idem
CREATE TABLE IF NOT EXISTS api_idem (key_id INTEGER NOT NULL, idem_key TEXT NOT NULL, endpoint TEXT, response TEXT, at TEXT, PRIMARY KEY (key_id, idem_key));
-- table: api_keys
CREATE TABLE IF NOT EXISTS api_keys (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, prefix TEXT NOT NULL, hash TEXT UNIQUE NOT NULL, side TEXT NOT NULL DEFAULT 'client', party TEXT NOT NULL, scopes TEXT NOT NULL DEFAULT '[]', rate_limit INTEGER, ip_allow TEXT, status TEXT NOT NULL DEFAULT 'active', approved_by TEXT, approved_at TEXT, expires_at TEXT, revoked_at TEXT, revoked_by TEXT, created_at TEXT NOT NULL, created_by TEXT, last_used_at TEXT, use_count INTEGER NOT NULL DEFAULT 0);
-- table: app_builds
CREATE TABLE IF NOT EXISTS app_builds (id INTEGER PRIMARY KEY AUTOINCREMENT, app_key TEXT NOT NULL, name TEXT NOT NULL, version TEXT NOT NULL, build_number INTEGER, file_path TEXT NOT NULL, size_bytes INTEGER, sha256 TEXT, built_at TEXT, notes TEXT, created_at TEXT, created_by TEXT, is_test INTEGER DEFAULT 0);
-- table: app_items
CREATE TABLE IF NOT EXISTS app_items(id INTEGER PRIMARY KEY AUTOINCREMENT, app_key TEXT NOT NULL, src TEXT NOT NULL, ref TEXT NOT NULL, note TEXT, added_by TEXT, added_at TEXT, UNIQUE(app_key,src,ref));
-- table: app_stages
CREATE TABLE IF NOT EXISTS app_stages(id INTEGER PRIMARY KEY AUTOINCREMENT, app TEXT NOT NULL, stage_no INTEGER NOT NULL, stage_name TEXT NOT NULL, status TEXT, note TEXT, updated_at TEXT, UNIQUE(app,stage_no));
-- table: apps
CREATE TABLE IF NOT EXISTS apps(key TEXT PRIMARY KEY, name TEXT NOT NULL, owner_agent TEXT, owner_human TEXT, project_code TEXT, status TEXT DEFAULT 'نشط', created_at TEXT, updated_at TEXT);
-- table: archive_log
CREATE TABLE IF NOT EXISTS archive_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tbl TEXT NOT NULL,
  row_code TEXT,
  row_id INTEGER,
  action TEXT NOT NULL CHECK (action IN ('archive','unarchive')),
  by TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  note TEXT
);
-- table: archived
CREATE TABLE IF NOT EXISTS archived (ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, at TEXT, by TEXT, PRIMARY KEY (ref_e, ref_code));
-- table: assist_use_log
CREATE TABLE IF NOT EXISTS assist_use_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, kind TEXT, day TEXT, created_at INTEGER);
-- table: attachments
CREATE TABLE IF NOT EXISTS attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT, expiry TEXT, review TEXT, review_by TEXT, review_at TEXT, review_note TEXT, source TEXT, shot_at TEXT, lat REAL, lng REAL, sha256 TEXT);
-- table: audit
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT, ip TEXT);
-- table: auth_tokens
-- 2026-12-16 (قرار محمد، الخيار ١): replaced_by و last_used زيادة عن لقطة برود — الكود (authtok.js) بيكتب فيهم.
-- على قاعدة موجودة الجدول مش بيتعدّل من هنا: العمودين بيتضافوا بـ schema/migrations/2026-12-16-auth_tokens-columns.sql
CREATE TABLE IF NOT EXISTS auth_tokens(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, hash TEXT, kind TEXT, expires TEXT, revoked_at TEXT, device TEXT, created_at TEXT, replaced_by TEXT, last_used TEXT);
-- table: auto_log
CREATE TABLE IF NOT EXISTS auto_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, rule TEXT NOT NULL, ok INTEGER, sent INTEGER DEFAULT 0, detail TEXT, test INTEGER DEFAULT 0);
-- table: auto_rules
CREATE TABLE IF NOT EXISTS auto_rules (key TEXT PRIMARY KEY, cfg TEXT, last_slot TEXT, last_run TEXT, last_ok INTEGER, last_msg TEXT);
-- table: auto_sent
CREATE TABLE IF NOT EXISTS auto_sent (rule TEXT NOT NULL, ref TEXT NOT NULL, at TEXT, PRIMARY KEY(rule, ref));
-- table: axle_configs
CREATE TABLE IF NOT EXISTS axle_configs (code TEXT PRIMARY KEY, seq INTEGER NOT NULL, title TEXT NOT NULL, vehicle TEXT, axles_json TEXT NOT NULL, axle_count INTEGER NOT NULL, printed_tons REAL NOT NULL, axle_sum REAL NOT NULL, verified INTEGER NOT NULL DEFAULT 1, note TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT, updated_at TEXT, name_ar TEXT, name_en TEXT);
-- table: backup_auto
CREATE TABLE IF NOT EXISTS backup_auto (id INTEGER PRIMARY KEY CHECK (id=1), enabled INTEGER NOT NULL DEFAULT 0, pw_enc TEXT, set_by TEXT, set_at TEXT, last_day TEXT, last_at TEXT, last_ok INTEGER, last_note TEXT, verify_ok INTEGER, verify_at TEXT, verify_note TEXT, last_success_at TEXT, last_tick_at TEXT, last_attempt_at TEXT);
-- table: backup_last_saved
CREATE TABLE IF NOT EXISTS backup_last_saved (id INTEGER PRIMARY KEY CHECK (id=1), name TEXT, folder TEXT, bytes INTEGER, sha TEXT, verified INTEGER, at TEXT, by TEXT);
-- table: backup_log
CREATE TABLE IF NOT EXISTS backup_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, user TEXT, dest TEXT NOT NULL, bytes INTEGER, sha TEXT, ok INTEGER NOT NULL, note TEXT, name TEXT, counts TEXT, place TEXT, fp TEXT);
-- table: bank_accounts
CREATE TABLE IF NOT EXISTS bank_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, label TEXT, bank TEXT, account_no TEXT, iban TEXT, currency TEXT, gl_account TEXT, opening_balance REAL DEFAULT 0, opening_date TEXT, transfer_account_id INTEGER, active INTEGER NOT NULL DEFAULT 1, is_test INTEGER NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT);
-- table: bank_statement_lines
CREATE TABLE IF NOT EXISTS bank_statement_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, statement_id INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0, value_date TEXT, description TEXT, ref TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, balance REAL, match_status TEXT NOT NULL DEFAULT 'unmatched', match_type TEXT, matched_kind TEXT, matched_ref TEXT, matched_amount REAL, matched_by TEXT, matched_at TEXT, note TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: bank_statements
CREATE TABLE IF NOT EXISTS bank_statements (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, period_from TEXT, period_to TEXT, opening REAL DEFAULT 0, closing REAL DEFAULT 0, file_name TEXT, status TEXT NOT NULL DEFAULT 'open', imported_by TEXT, imported_at TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: blocked_devices
CREATE TABLE IF NOT EXISTS blocked_devices (user_id INTEGER NOT NULL, did TEXT NOT NULL, label TEXT, blocked_at INTEGER NOT NULL, blocked_by TEXT, PRIMARY KEY(user_id, did));
-- table: bol_confirms
CREATE TABLE IF NOT EXISTS bol_confirms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL REFERENCES bols(id),
    version INTEGER NOT NULL,
    role TEXT NOT NULL,                   -- driver | client | staff
    username TEXT NOT NULL,
    signer_name TEXT NOT NULL,
    action TEXT NOT NULL,
    confirmed_at TEXT NOT NULL,
    UNIQUE(bol_id, version, username)
  );
-- table: bol_counters
CREATE TABLE IF NOT EXISTS bol_counters (
    key TEXT PRIMARY KEY,                 -- bol:YYYY | seal
    val INTEGER NOT NULL
  );
-- table: bol_decisions
CREATE TABLE IF NOT EXISTS bol_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT NOT NULL, version INTEGER NOT NULL, decision TEXT NOT NULL, reason TEXT, user_id INTEGER, username TEXT, party TEXT, at TEXT NOT NULL, UNIQUE(bol_no, version));
-- table: bol_pay_links
CREATE TABLE IF NOT EXISTS bol_pay_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL,
    bol_no TEXT,
    milestone TEXT NOT NULL,
    amount REAL NOT NULL,
    cur TEXT NOT NULL DEFAULT 'EGP',
    product_code TEXT,
    redirect_url TEXT,
    status TEXT NOT NULL DEFAULT 'created',
    provider TEXT NOT NULL DEFAULT 'easykash',
    created_by TEXT,
    created_at TEXT NOT NULL,
    checked_at TEXT,
    raw TEXT, pay_token TEXT,
    UNIQUE (product_code));
-- table: bol_payments
CREATE TABLE IF NOT EXISTS bol_payments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  bol_id         INTEGER,            -- بوليصة (لو الدفعة على بوليصة)
  operation      TEXT,               -- كود العملية
  amount         REAL NOT NULL CHECK (amount >= 0),
  cur            TEXT NOT NULL,
  paid_at        TEXT NOT NULL,      -- التاريخ والوقت (حقل تفاعلي، فلترة عليه)
  ref            TEXT,               -- الرقم المرجعي (بحث عليه)
  status         TEXT NOT NULL DEFAULT 'مدفوعة' CHECK (status IN ('مدفوعة','معلقة','مرفوضة')),
  payer          TEXT,               -- مين اللي دفع
  in_channel_id  INTEGER REFERENCES pay_channels(id),
  out_channel_id INTEGER REFERENCES pay_channels(id),
  note           TEXT,
  created_by     TEXT NOT NULL,
  created_at     TEXT NOT NULL
, fee REAL);
-- table: bol_signatures
CREATE TABLE IF NOT EXISTS bol_signatures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL REFERENCES bols(id),
    version INTEGER NOT NULL,             -- التوقيع على إصدار بعينه
    role TEXT NOT NULL,                   -- shipper | driver | receiver
    signer_name TEXT NOT NULL,
    method TEXT NOT NULL,                 -- email_code | driver_app
    signed_at TEXT NOT NULL, driver_code TEXT,
    UNIQUE(bol_id, version, role)
  );
-- table: bol_versions
CREATE TABLE IF NOT EXISTS bol_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL REFERENCES bols(id),
    version INTEGER NOT NULL,
    change_note TEXT NOT NULL,            -- وصف التغيير: «تصاريح 0 ← 500»
    changed_by TEXT NOT NULL,
    changed_at TEXT NOT NULL
  );
-- table: bols
CREATE TABLE IF NOT EXISTS bols (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_no TEXT UNIQUE NOT NULL,          -- DZL-YYYY-NNNNNN
    seal_no TEXT UNIQUE NOT NULL,         -- S-NNNNNN
    verify_code TEXT UNIQUE NOT NULL,     -- XXXX-XXXX
    op_code TEXT NOT NULL,                -- كود النقلة OP-...
    wo_code TEXT,                         -- أمر الشغل WO-...
    version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'valid', -- valid | superseded | canceled
    snapshot TEXT NOT NULL,               -- JSON: كل حقول البوليصة وقت الإصدار (٧ أقسام)
    lawyer_draft INTEGER NOT NULL DEFAULT 1, -- بانر مسودة المحامي: 1 ظاهر
    issued_by TEXT NOT NULL,
    issued_at TEXT NOT NULL,
    is_test INTEGER NOT NULL DEFAULT 0
  );
-- table: campaigns
CREATE TABLE IF NOT EXISTS campaigns (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT,
  name       TEXT,
  audience   TEXT,
  channel    TEXT,
  start_date TEXT,
  end_date   TEXT,
  notes      TEXT,
  active     INTEGER DEFAULT 1,
  created_by TEXT,
  created_at TEXT
, is_test INTEGER NOT NULL DEFAULT 0);
-- table: caps
CREATE TABLE IF NOT EXISTS caps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject TEXT NOT NULL,            -- اسم المستخدم
  cap TEXT NOT NULL,                -- screen:<key>:view|edit|approve · it:<section> · fin:<capability> · portal:<perm>
  granted_by TEXT,
  granted_at TEXT NOT NULL,
  expires_at TEXT,                  -- NULL = مفتوح
  revoked_at TEXT,
  revoked_by TEXT,
  note TEXT
);
-- table: car_entries
CREATE TABLE IF NOT EXISTS car_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, kind TEXT NOT NULL, category TEXT, amount REAL, date TEXT, note TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT);
-- table: cargo_safety
CREATE TABLE IF NOT EXISTS cargo_safety (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name_ar TEXT NOT NULL, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0);
-- table: cargo_trailers
CREATE TABLE IF NOT EXISTS cargo_trailers (cargo TEXT NOT NULL, trailer TEXT NOT NULL, PRIMARY KEY (cargo, trailer));
-- table: cargo_trucks
CREATE TABLE IF NOT EXISTS cargo_trucks (cargo TEXT NOT NULL, truck TEXT NOT NULL, PRIMARY KEY(cargo,truck));
-- table: cargo_types
CREATE TABLE IF NOT EXISTS cargo_types (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name_ar TEXT NOT NULL, name_en TEXT, descr TEXT, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT, ins_rate REAL);
-- table: cash_plan_items
CREATE TABLE IF NOT EXISTS cash_plan_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  bucket TEXT NOT NULL DEFAULT 'operating',
  title TEXT NOT NULL,
  party TEXT,
  amount REAL NOT NULL,
  cur TEXT,
  freq TEXT NOT NULL DEFAULT 'monthly',
  start_month TEXT NOT NULL,
  end_month TEXT,
  day INTEGER,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT
);
-- table: cash_plan_scenarios
CREATE TABLE IF NOT EXISTS cash_plan_scenarios (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, params TEXT, created_at TEXT, created_by TEXT);
-- table: cash_plan_snapshots
CREATE TABLE IF NOT EXISTS cash_plan_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT, payload TEXT, created_at TEXT, created_by TEXT);
-- table: chain_log
CREATE TABLE IF NOT EXISTS chain_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, kind TEXT NOT NULL, truck TEXT, trailer TEXT, driver TEXT, agent TEXT, from_value TEXT, to_value TEXT, reason TEXT, decided_by TEXT, decision_role TEXT, note TEXT, created_at TEXT);
-- table: chat_history
CREATE TABLE IF NOT EXISTS chat_history (id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, text TEXT NOT NULL, at TEXT);
-- table: check_rules
CREATE TABLE IF NOT EXISTS check_rules (rule_key TEXT PRIMARY KEY, name TEXT NOT NULL, cond TEXT NOT NULL, tbl TEXT, field TEXT, reason TEXT NOT NULL, severity TEXT NOT NULL DEFAULT 'red', active INTEGER NOT NULL DEFAULT 1, updated_at TEXT);
-- table: chg_tmp
CREATE TABLE IF NOT EXISTS chg_tmp(id integer primary key, username text, old_role text, new_role text);
-- table: client_addresses
CREATE TABLE IF NOT EXISTS client_addresses (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, label TEXT, line TEXT NOT NULL, city TEXT, notes TEXT, is_default INTEGER DEFAULT 0, created_at TEXT NOT NULL);
-- table: client_cargo_types
CREATE TABLE IF NOT EXISTS client_cargo_types (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(party_code, name));
-- table: client_contracts
CREATE TABLE IF NOT EXISTS client_contracts (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, kind TEXT NOT NULL, trucks_count INTEGER, truck_type TEXT, duration TEXT, from_place TEXT, to_place TEXT, cargo TEXT, quantities TEXT, company TEXT, notes TEXT, status TEXT NOT NULL, price REAL, price_cur TEXT, price_note TEXT, price_by TEXT, price_at TEXT, created_at TEXT NOT NULL, qty_type TEXT, qty_value REAL, qty_unit TEXT, start_date TEXT, end_date TEXT, terms_json TEXT, terms_text TEXT, pay_method TEXT, pay_days INTEGER, price_basis TEXT, price_total REAL, valid_until TEXT, ops_terms TEXT, contract_no TEXT, template_id INTEGER, clause_votes TEXT, clause_at TEXT, ins_type TEXT, cargo_value REAL, ins_rate REAL, ins_premium REAL, total_price REAL, veh_body TEXT, veh_tons REAL, veh_axles INTEGER, veh_dims TEXT, veh_reqs TEXT, late_fee_pct REAL DEFAULT 1, decided_at TEXT);
-- table: client_credit_limits
CREATE TABLE IF NOT EXISTS client_credit_limits (
  party_code TEXT PRIMARY KEY,
  limit_amount REAL NOT NULL DEFAULT 0,
  currency TEXT DEFAULT 'جنيه',
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  set_by TEXT,
  set_at TEXT
);
-- table: client_credits
CREATE TABLE IF NOT EXISTS client_credits (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, amount REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP', bol_id INTEGER, bol_no TEXT, ref TEXT, source TEXT, created_at TEXT NOT NULL);
-- table: client_pay_methods
CREATE TABLE IF NOT EXISTS client_pay_methods (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, kind TEXT NOT NULL, label TEXT, details TEXT, is_default INTEGER DEFAULT 0, created_at TEXT NOT NULL);
-- table: client_places
CREATE TABLE IF NOT EXISTS client_places (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, label TEXT, name TEXT, addr TEXT, lat REAL, lng REAL, uses INTEGER DEFAULT 1, created_at TEXT NOT NULL, last_used TEXT NOT NULL, pinned INTEGER DEFAULT 0, city TEXT, notes TEXT, is_default INTEGER DEFAULT 0, name_ar TEXT, name_en TEXT);
-- table: client_social_checks
CREATE TABLE IF NOT EXISTS client_social_checks (party_code TEXT NOT NULL, network TEXT NOT NULL, url TEXT NOT NULL, status TEXT NOT NULL, note TEXT, checked_at TEXT NOT NULL, PRIMARY KEY(party_code, network));
-- table: client_transfers
CREATE TABLE IF NOT EXISTS client_transfers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, party TEXT NOT NULL, amount REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP',
    channel TEXT NOT NULL, ref_no TEXT NOT NULL, transfer_ref TEXT NOT NULL, status TEXT NOT NULL, note TEXT,
    receipt_name TEXT, receipt_mime TEXT, receipt_size INTEGER, receipt_stored TEXT,
    created_by TEXT, created_at TEXT NOT NULL,
    decided_by TEXT, decided_at TEXT, decision_note TEXT, ledger_code TEXT, pay_number_id INTEGER, pay_number TEXT);
-- table: code_seq
CREATE TABLE IF NOT EXISTS code_seq (kind TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0);
-- table: comments
CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT, created_by_id INTEGER, created_by TEXT);
-- table: company_docs
CREATE TABLE IF NOT EXISTS company_docs(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, number TEXT, extra TEXT, expiry TEXT, state TEXT, sort INTEGER DEFAULT 0);
-- table: content_items
CREATE TABLE IF NOT EXISTS content_items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT,
  channel      TEXT,
  audience     TEXT,
  kind         TEXT,
  status       TEXT,
  scheduled_at TEXT,
  published_at TEXT,
  link         TEXT,
  campaign     TEXT,
  owner        TEXT,
  body         TEXT,
  notes        TEXT,
  views        INTEGER DEFAULT 0,
  clicks       INTEGER DEFAULT 0,
  leads        INTEGER DEFAULT 0,
  created_at   TEXT
, is_test INTEGER NOT NULL DEFAULT 0);
-- table: contract_docs
CREATE TABLE IF NOT EXISTS contract_docs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, kind TEXT NOT NULL DEFAULT 'other',
    title TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
    reviewer TEXT, reviewed_at TEXT, review_note TEXT, effective_from TEXT,
    created_by TEXT, created_at TEXT, updated_by TEXT, updated_at TEXT,
    is_test INTEGER DEFAULT 0, UNIQUE(code, version));
-- table: contract_pay_terms
CREATE TABLE IF NOT EXISTS contract_pay_terms (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, code TEXT, name TEXT, deposit_pct REAL DEFAULT 10, after_load_pct REAL DEFAULT 60, before_unload_pct REAL DEFAULT 30, active INTEGER DEFAULT 1, notes TEXT, created_at TEXT NOT NULL, created_by TEXT, updated_at TEXT);
-- table: contract_review_batch_items
CREATE TABLE IF NOT EXISTS contract_review_batch_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id INTEGER NOT NULL,
    doc_code TEXT NOT NULL, doc_version INTEGER NOT NULL,
    snapshot_body TEXT NOT NULL, status_at_snapshot TEXT);
-- table: contract_review_batches
CREATE TABLE IF NOT EXISTS contract_review_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, note TEXT,
    created_by TEXT, created_at TEXT, sent_at TEXT, sent_to TEXT, closed_at TEXT, is_test INTEGER DEFAULT 0);
-- table: contract_templates
CREATE TABLE IF NOT EXISTS contract_templates (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, terms_json TEXT NOT NULL, is_default INTEGER DEFAULT 0, active INTEGER DEFAULT 1, note TEXT, created_by TEXT, created_at TEXT, updated_at TEXT, "kind" TEXT);
-- table: convo_msg
CREATE TABLE IF NOT EXISTS convo_msg (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    side TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'text',
    body TEXT,
    meta TEXT,
    source TEXT,
    created_at TEXT NOT NULL);
-- table: custody
CREATE TABLE IF NOT EXISTS "custody" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"operation" TEXT,"side" TEXT,"amount" REAL,"method" TEXT,"received_by" TEXT,"doc_no" TEXT,"notes" TEXT,"review" TEXT,"reported_by" TEXT,"review_by" TEXT,"review_at" TEXT,"review_note" TEXT,"void" TEXT,"void_reason" TEXT,"void_by" TEXT,"void_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: dash_ctx
CREATE TABLE IF NOT EXISTS dash_ctx (
  id INTEGER PRIMARY KEY CHECK (id=1),
  actor TEXT NOT NULL DEFAULT 'system'
);
-- table: dash_decisions
CREATE TABLE IF NOT EXISTS dash_decisions(id INTEGER PRIMARY KEY AUTOINCREMENT, section TEXT NOT NULL DEFAULT '', item_code TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, decided_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'قرار', created_at TEXT NOT NULL);
-- table: dash_events
CREATE TABLE IF NOT EXISTS dash_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  item_code TEXT,
  kind TEXT NOT NULL,
  field TEXT,
  from_value TEXT,
  to_value TEXT,
  actor TEXT NOT NULL DEFAULT 'system',
  note TEXT
);
-- table: dash_evidence
CREATE TABLE IF NOT EXISTS dash_evidence (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, type TEXT NOT NULL, ref TEXT, sha256 TEXT, note TEXT, at TEXT, by TEXT);
-- table: dash_gaps
CREATE TABLE IF NOT EXISTS dash_gaps (
  code TEXT PRIMARY KEY,
  gap TEXT NOT NULL,
  prover TEXT NOT NULL DEFAULT '',
  evidence TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);
-- table: dash_items
CREATE TABLE IF NOT EXISTS "dash_items" (
  code TEXT PRIMARY KEY, title TEXT NOT NULL, section TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('شغال','مفتوح','موقوف على طرف خارجي','موقوف على قرار محمد','معتمد','خلص')),
  owner TEXT NOT NULL CHECK (owner IN ('المالك','كلود','وكيل الحسابات والتحصيل','وكيل التطبيق','وكيل النشر والتشغيل','غرفة العمليات','وكيل التوثيق والمعايير','وكيل القانون والعقود','وكيل الأمن والجهات الخارجية')),
  evidence_url TEXT NOT NULL DEFAULT '', evidence_opened TEXT NOT NULL DEFAULT '', standard_code TEXT NOT NULL DEFAULT '',
  source_note TEXT NOT NULL DEFAULT '', needed TEXT NOT NULL DEFAULT '', due_date TEXT NOT NULL DEFAULT '',
  is_external INTEGER NOT NULL DEFAULT 0 CHECK (is_external IN (0,1)), last_update TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT, reviewed_at TEXT, review_evidence TEXT,
  legacy_no_review INTEGER NOT NULL DEFAULT 0 CHECK (legacy_no_review IN (0,1)),
  executor TEXT NOT NULL DEFAULT '',
  has_link INTEGER GENERATED ALWAYS AS (CASE WHEN evidence_url LIKE 'http%' THEN 1 ELSE 0 END) VIRTUAL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, evidence_type TEXT, verification_method TEXT, item_kind TEXT NOT NULL DEFAULT 'شغل' CHECK (item_kind IN ('شغل','مقترح')), evidence_state TEXT, media_url TEXT NOT NULL DEFAULT '', review_link TEXT NOT NULL DEFAULT '',
  CHECK (status <> 'خلص' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND review_evidence IS NOT NULL) OR legacy_no_review = 1)
);
-- table: dash_rules
CREATE TABLE IF NOT EXISTS dash_rules (code TEXT PRIMARY KEY, title TEXT, text TEXT, verify_method TEXT, version TEXT, at TEXT, by TEXT);
-- table: dash_sample
CREATE TABLE IF NOT EXISTS dash_sample (entity TEXT PRIMARY KEY, payload TEXT NOT NULL, at TEXT);
-- table: dash_standards
CREATE TABLE IF NOT EXISTS dash_standards (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0
);
-- table: dash_status_hist
CREATE TABLE IF NOT EXISTS dash_status_hist (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, old_status TEXT, new_status TEXT, owner TEXT, executor TEXT, batch TEXT, at TEXT, by TEXT);
-- table: dec_proofs
CREATE TABLE IF NOT EXISTS dec_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, dec_code TEXT NOT NULL, kind TEXT NOT NULL, title TEXT, url TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, note TEXT, by TEXT, at TEXT);
-- table: dec_tasks
CREATE TABLE IF NOT EXISTS dec_tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, dec_code TEXT NOT NULL, task_code TEXT NOT NULL, at TEXT, by TEXT, UNIQUE(dec_code, task_code));
-- table: decision_opinions
CREATE TABLE IF NOT EXISTS decision_opinions(id INTEGER PRIMARY KEY AUTOINCREMENT, decision_id INTEGER NOT NULL, advisor_code TEXT, opinion TEXT, warning INTEGER DEFAULT 0, created_at TEXT, recommendation TEXT);
-- table: decision_path
CREATE TABLE IF NOT EXISTS decision_path(id INTEGER PRIMARY KEY AUTOINCREMENT, decision_id INTEGER NOT NULL, from_ref TEXT, to_ref TEXT, note TEXT, created_at TEXT);
-- table: decisions
CREATE TABLE IF NOT EXISTS decisions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  decided_by TEXT,
  decided_at TEXT,
  source TEXT,
  dept TEXT,
  task_id INTEGER,
  artifact_url TEXT,
  status TEXT DEFAULT "جديد",
  created_at TEXT
, title TEXT, holder TEXT, from_ref TEXT, to_ref TEXT, waiting_on TEXT, needs_analysis INTEGER DEFAULT 1, analysis TEXT, routing_reason TEXT, analyzed_at TEXT);
-- table: deleted_rows
CREATE TABLE IF NOT EXISTS deleted_rows(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  tbl TEXT NOT NULL,
  code TEXT,
  row_json TEXT,
  src TEXT);
-- table: demo_hidden
CREATE TABLE IF NOT EXISTS demo_hidden (entity TEXT NOT NULL, code TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 1, by TEXT, at TEXT, PRIMARY KEY(entity,code));
-- table: demo_pref
CREATE TABLE IF NOT EXISTS demo_pref (username TEXT PRIMARY KEY, on_ INTEGER NOT NULL DEFAULT 0, at TEXT);
-- table: dept
CREATE TABLE IF NOT EXISTS dept (key TEXT PRIMARY KEY, label TEXT NOT NULL, parent TEXT, active INTEGER DEFAULT 1, created_at TEXT, note TEXT);
-- table: dept_decisions
CREATE TABLE IF NOT EXISTS dept_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, subject TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, details TEXT, status TEXT NOT NULL, decided_on TEXT, by TEXT, updated_at TEXT, created_at TEXT, pct_set INTEGER NOT NULL DEFAULT 0, pct INTEGER NOT NULL DEFAULT 0);
-- table: dept_owners
CREATE TABLE IF NOT EXISTS dept_owners(id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT UNIQUE, owner_code TEXT, status TEXT, note TEXT, updated_at TEXT);
-- table: dept_party
CREATE TABLE IF NOT EXISTS dept_party (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, dept TEXT, note TEXT);
-- table: dept_staff
CREATE TABLE IF NOT EXISTS dept_staff (dept TEXT NOT NULL, username TEXT NOT NULL, level TEXT NOT NULL, p_add INTEGER NOT NULL DEFAULT 0, p_edit INTEGER NOT NULL DEFAULT 0, p_del INTEGER NOT NULL DEFAULT 0, p_dec INTEGER NOT NULL DEFAULT 0, set_by TEXT, set_at TEXT, PRIMARY KEY(dept, username));
-- table: detention_rates
CREATE TABLE IF NOT EXISTS detention_rates(id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, ref TEXT NOT NULL, per_block REAL, block_hours REAL, currency TEXT, free_hours REAL, bearer TEXT, note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT);
-- table: dev_defects
CREATE TABLE IF NOT EXISTS dev_defects (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, details TEXT, severity TEXT NOT NULL, status TEXT NOT NULL, screen TEXT, plan_id INTEGER, resolution TEXT, reported_by TEXT, reported_at TEXT, updated_by TEXT, updated_at TEXT, resolved_at TEXT, kind TEXT, owner TEXT);
-- table: dev_doc_files
CREATE TABLE IF NOT EXISTS dev_doc_files (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id INTEGER NOT NULL, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, by TEXT, at TEXT);
-- table: dev_docs
CREATE TABLE IF NOT EXISTS dev_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, link TEXT, note TEXT, role TEXT NOT NULL DEFAULT 'all', updated_by TEXT, updated_at TEXT, created_at TEXT, pct INTEGER NOT NULL DEFAULT 0, pct_set INTEGER NOT NULL DEFAULT 0);
-- table: dev_plan
CREATE TABLE IF NOT EXISTS dev_plan (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, status TEXT NOT NULL, pct INTEGER NOT NULL DEFAULT 0, pct_set INTEGER NOT NULL DEFAULT 0, owner TEXT, owner_kind TEXT, note TEXT, ref TEXT, updated_by TEXT, updated_at TEXT, created_at TEXT, phase INTEGER NOT NULL DEFAULT 0, deployed_at TEXT, plan_id INTEGER NOT NULL DEFAULT 1, dept TEXT, doc_status TEXT, doc_by TEXT, doc_at TEXT, doc_expert TEXT, doc_note TEXT, depends_on TEXT, due TEXT, gate TEXT, "pr_rev" REAL, "pr_legal" REAL, "pr_dep" REAL, "pr_eff" REAL, "pr_spd" REAL, "pr_total" REAL, "pr_why" TEXT, "pr_at" TEXT, "owner_code" TEXT, "advisor_code" TEXT, "app_key" TEXT, "channel" TEXT, "mkt_msg" TEXT, "landing" INTEGER DEFAULT 0, "p4" INTEGER, "p4_why" TEXT);
-- table: dev_plan_hist
CREATE TABLE IF NOT EXISTS dev_plan_hist (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, at TEXT NOT NULL, by TEXT, action TEXT NOT NULL, field TEXT, before TEXT, after TEXT, decision_id INTEGER, decision_txt TEXT);
-- table: dev_plan_log
CREATE TABLE IF NOT EXISTS dev_plan_log (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER NOT NULL, at TEXT NOT NULL, by TEXT, action TEXT NOT NULL, ver INTEGER, detail TEXT, reason TEXT, decision_id INTEGER, decision_txt TEXT, snapshot TEXT);
-- table: dev_plan_phases
CREATE TABLE IF NOT EXISTS dev_plan_phases (plan_id INTEGER NOT NULL, no INTEGER NOT NULL, name TEXT NOT NULL, PRIMARY KEY(plan_id, no));
-- table: dev_plan_proof
CREATE TABLE IF NOT EXISTS dev_plan_proof (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT, url TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, review_status TEXT NOT NULL DEFAULT 'بانتظار المراجعة', review_by TEXT, review_at TEXT, review_note TEXT, by TEXT, at TEXT, task_code TEXT, item_ref TEXT);
-- table: dev_plans
CREATE TABLE IF NOT EXISTS dev_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT NOT NULL, dept TEXT, note TEXT, created_by TEXT, created_at TEXT, frozen INTEGER NOT NULL DEFAULT 0, frozen_ver TEXT, frozen_at TEXT, frozen_by TEXT, freeze_mode TEXT NOT NULL DEFAULT 'scope', owner TEXT);
-- table: device_locs
CREATE TABLE IF NOT EXISTS device_locs (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  did     TEXT,
  lat     REAL NOT NULL,
  lng     REAL NOT NULL,
  acc     REAL,
  ts      INTEGER NOT NULL,
  ip      TEXT
);
-- table: device_platforms
CREATE TABLE IF NOT EXISTS device_platforms (user_id INTEGER NOT NULL, platform TEXT NOT NULL, did TEXT, ua TEXT, first_seen INTEGER, last_seen INTEGER, n INTEGER DEFAULT 1, PRIMARY KEY(user_id, platform));
-- table: doc_decision
CREATE TABLE IF NOT EXISTS doc_decision (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,          -- رقم القرار (EX أو قرار محمد)
  at TEXT NOT NULL,
  by_who TEXT NOT NULL,
  ar_text TEXT NOT NULL, en_text TEXT NOT NULL,
  changed TEXT,                      -- إيه اللي اتغيّر بسببه
  proof TEXT,                        -- الإثبات (نداء/لقطة/ملف)
  points TEXT NOT NULL DEFAULT '[]'  -- مفاتيح النقاط اللي لمستها
);
-- table: doc_links
CREATE TABLE IF NOT EXISTS doc_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id INTEGER NOT NULL, subject_type TEXT NOT NULL, subject_code TEXT NOT NULL,
    kind TEXT, visible_to TEXT, created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: doc_point
CREATE TABLE IF NOT EXISTS doc_point (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  area TEXT NOT NULL,                -- شاشات | تشغيل | مالية | بوابة | تقنية
  ar_title TEXT NOT NULL, en_title TEXT NOT NULL,
  ar_desc TEXT, en_desc TEXT,
  audience TEXT NOT NULL DEFAULT 'internal',   -- internal | external
  proof TEXT,                        -- وصف الإثبات
  owner TEXT,
  std_ref TEXT,                      -- المعيار ومصدره
  links TEXT NOT NULL DEFAULT '[]',  -- [{kind,label,href,file,line}]
  updated_at TEXT NOT NULL
, doc_status TEXT DEFAULT 'لسه', dept TEXT DEFAULT NULL, documented TEXT DEFAULT 0, reviewed TEXT DEFAULT 0, kind TEXT DEFAULT 'executed');
-- table: doc_text
CREATE TABLE IF NOT EXISTS doc_text(doc_id INTEGER PRIMARY KEY, body TEXT, chars INTEGER, updated_at TEXT);
-- table: docs
CREATE TABLE IF NOT EXISTS docs (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT, category TEXT, content TEXT, version INTEGER DEFAULT 1, status TEXT DEFAULT 'مسودة', created_at TEXT, updated_at TEXT, updated_by TEXT);
-- table: docstore_tokens
CREATE TABLE IF NOT EXISTS docstore_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  sections TEXT NOT NULL DEFAULT 'all',
  created_by TEXT,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  last_ip TEXT,
  uses INTEGER NOT NULL DEFAULT 0,
  revoked_at TEXT
);
-- table: document_access
CREATE TABLE IF NOT EXISTS document_access (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_id INTEGER,
  action TEXT NOT NULL,
  actor TEXT,
  actor_name TEXT,
  actor_kind TEXT NOT NULL DEFAULT 'user',
  ip TEXT,
  detail TEXT,
  at TEXT NOT NULL
);
-- table: document_access_log
CREATE TABLE IF NOT EXISTS document_access_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER, user_id INTEGER NOT NULL, role TEXT NOT NULL,
 attachment_id INTEGER, owner_ref TEXT,
 action TEXT NOT NULL CHECK(action IN ('requested','approved','rejected','viewed','denied','expired','revoked','uploaded','corrupt')),
 platform TEXT, ip TEXT, ts TEXT NOT NULL DEFAULT (datetime('now')));
-- table: document_access_requests
CREATE TABLE IF NOT EXISTS document_access_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT, operation_id INTEGER NOT NULL, attachment_id INTEGER NOT NULL REFERENCES attachments(id),
 doc_kind TEXT NOT NULL, requester_id INTEGER NOT NULL, requester_role TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(length(trim(reason))>0),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','revoked')),
 created_at TEXT NOT NULL DEFAULT (datetime('now')), decided_by INTEGER, decided_at TEXT, decision_note TEXT,
 expires_at TEXT, revoked_by INTEGER, revoked_at TEXT);
-- table: document_favorites
CREATE TABLE IF NOT EXISTS document_favorites (
  doc_id INTEGER NOT NULL,
  username TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (doc_id, username)
);
-- table: document_fields
CREATE TABLE IF NOT EXISTS document_fields (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  value TEXT,
  confidence INTEGER,
  source TEXT NOT NULL DEFAULT 'approved',
  evidence TEXT,
  approved_by TEXT,
  approved_by_name TEXT,
  approved_at TEXT NOT NULL, ocr_conf REAL,
  UNIQUE(doc_id, key)
);
-- table: document_sections
CREATE TABLE IF NOT EXISTS document_sections (
  key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  roles TEXT NOT NULL,
  upload_roles TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 99
);
-- table: document_suggestions
CREATE TABLE IF NOT EXISTS document_suggestions (
  doc_id INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending',
  engine TEXT,
  doc_type TEXT,
  text_len INTEGER NOT NULL DEFAULT 0,
  fields TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  ocr_engine TEXT,
  ocr_conf REAL,
  reviewed_by TEXT,
  reviewed_at TEXT
);
-- table: document_variants
CREATE TABLE IF NOT EXISTS document_variants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_id INTEGER NOT NULL,
  preset TEXT NOT NULL,
  stored TEXT NOT NULL,
  mime TEXT,
  ext TEXT,
  w INTEGER,
  h INTEGER,
  size INTEGER,
  created_by TEXT,
  created_at TEXT,
  UNIQUE(doc_id, preset)
);
-- table: documents
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  mime TEXT,
  ext TEXT,
  kind TEXT,
  size INTEGER NOT NULL DEFAULT 0,
  stored TEXT NOT NULL,
  sha256 TEXT,
  section TEXT NOT NULL DEFAULT 'other',
  section_by TEXT,
  shipment_ref TEXT,
  classify_note TEXT,
  description TEXT,
  tags TEXT,
  visible_roles TEXT,
  uploaded_by TEXT,
  uploaded_by_name TEXT,
  uploaded_at TEXT NOT NULL,
  updated_at TEXT,
  deleted_at TEXT
, orig_stored TEXT, orig_sha256 TEXT, orig_size INTEGER, orig_mime TEXT, orig_ext TEXT, orig_name TEXT, review TEXT, review_by TEXT, review_at TEXT, review_note TEXT);
-- table: domestic_routes
CREATE TABLE IF NOT EXISTS domestic_routes(id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_key TEXT NOT NULL, to_key TEXT NOT NULL, from_place TEXT, to_place TEXT,
    km REAL, price30 REAL NOT NULL, effective_date TEXT, source TEXT, created_at TEXT, created_by TEXT);
-- table: driver_code_seq
CREATE TABLE IF NOT EXISTS driver_code_seq(n INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT);
-- table: driver_contacts
CREATE TABLE IF NOT EXISTS driver_contacts (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, operation TEXT NOT NULL, driver TEXT, driver_code TEXT, party TEXT, user_id INTEGER, username TEXT, channel TEXT NOT NULL, ip TEXT, ua TEXT);
-- table: driver_invites
CREATE TABLE IF NOT EXISTS driver_invites (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT, agent TEXT, driver TEXT NOT NULL, status TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT, decided_at TEXT);
-- table: driver_links
CREATE TABLE IF NOT EXISTS driver_links (id INTEGER PRIMARY KEY AUTOINCREMENT, driver TEXT NOT NULL, truck TEXT NOT NULL, party TEXT, status TEXT NOT NULL, note TEXT, requested_by TEXT, requested_at TEXT, decided_by TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT);
-- table: driver_moves
CREATE TABLE IF NOT EXISTS "driver_moves" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"driver" TEXT,"from_supplier" TEXT,"to_supplier" TEXT,"by" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);
-- table: driver_notes
CREATE TABLE IF NOT EXISTS driver_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, driver TEXT, note TEXT NOT NULL, at TEXT NOT NULL, by TEXT);
-- table: driver_sos
CREATE TABLE IF NOT EXISTS driver_sos(
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, driver TEXT, driver_name TEXT, user_id INTEGER,
    op TEXT, truck TEXT, owner_party TEXT, agent TEXT, lat TEXT, lng TEXT,
    device_at TEXT, arrived_at TEXT, late INTEGER NOT NULL DEFAULT 0, late_by_seconds INTEGER NOT NULL DEFAULT 0,
    note TEXT, status TEXT NOT NULL DEFAULT 'open', incident TEXT, report TEXT,
    ack_by TEXT, ack_at TEXT, escalated_at TEXT, stale_notified_at TEXT,
    closed_by TEXT, closed_at TEXT, close_note TEXT,
    last_lat TEXT, last_lng TEXT, last_point_at TEXT, points_count INTEGER NOT NULL DEFAULT 0,
    is_test INTEGER NOT NULL DEFAULT 0, created_at TEXT, escalated2_at TEXT, escalated2_by TEXT);
-- table: driver_sos_points
CREATE TABLE IF NOT EXISTS driver_sos_points(
    id INTEGER PRIMARY KEY AUTOINCREMENT, sos INTEGER NOT NULL, lat TEXT, lng TEXT, accuracy TEXT,
    device_at TEXT, arrived_at TEXT, source TEXT, created_at TEXT);
-- table: driver_stage_events
CREATE TABLE IF NOT EXISTS driver_stage_events (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  client_event_id TEXT    NOT NULL UNIQUE,          -- مفتاح منع التكرار (من الموبايل)
  trip_code       TEXT    NOT NULL,
  stage           TEXT    NOT NULL,                 -- arrive_load | load_start | load_end | arrive_drop | unload_start | unload_end
  kind            TEXT    NOT NULL DEFAULT 'stage', -- stage | problem | note | photo | pod
  action          TEXT    NOT NULL,                 -- tap | ok | problem
  captured_at     TEXT    NOT NULL,                 -- ساعة الموبايل لحظة الضغط (ISO)
  received_at     TEXT    NOT NULL,                 -- ساعة السيرفر لما استلم (ISO)
  skew_s          INTEGER,                          -- فرق ساعة الموبايل عن السيرفر بالثواني
  actor           TEXT,                             -- مستخدم السواق اللي سجّل الحدث
  device_id       TEXT,
  payload_json    TEXT,                              -- للصورة: slot (cargo|bol) + name + mime + size + sha256 + الملف على السيرفر
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- table: driver_unlinks
CREATE TABLE IF NOT EXISTS driver_unlinks (id INTEGER PRIMARY KEY AUTOINCREMENT, link INTEGER NOT NULL, by_side TEXT NOT NULL, by_user TEXT, reason TEXT, status TEXT NOT NULL, admin_needed INTEGER NOT NULL DEFAULT 0, decided_by TEXT, decided_at TEXT, decision_note TEXT, created_at TEXT);
-- table: driver_verify_log
CREATE TABLE IF NOT EXISTS driver_verify_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, driver TEXT, at TEXT NOT NULL,
    lat REAL, lon REAL, selfie_doc TEXT, face_ref_doc TEXT, matched TEXT, by_user TEXT, note TEXT);
-- table: drivers
CREATE TABLE IF NOT EXISTS "drivers" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"national_id" TEXT,"phone" TEXT,"phone2" TEXT,"license_no" TEXT,"license_class" TEXT,"license_exp" TEXT,"supplier" TEXT,"agent" TEXT,"status" TEXT,"join_date" TEXT,"address" TEXT,"notes" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, user_id INTEGER, driver_code TEXT, display_handle TEXT, "is_archived" INTEGER DEFAULT 0, "face_ref_doc" TEXT, "face_ref_approved" TEXT, "face_ref_note" TEXT, "acquired_by" TEXT, "acquired_source" TEXT, "acquired_at" TEXT, "acquired_by_user" TEXT, "id_is_placeholder" INTEGER DEFAULT 0, "name_ar" TEXT, "name_en" TEXT, "national_id_suggested" TEXT);
-- table: drv_session_alerts
CREATE TABLE IF NOT EXISTS drv_session_alerts(id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL, level INTEGER NOT NULL, at TEXT NOT NULL, moving_sec INTEGER,
    user_id INTEGER, driver TEXT, op TEXT, gap_sec INTEGER DEFAULT 0, notified INTEGER DEFAULT 0, UNIQUE(session_id, level));
-- table: drv_sessions
CREATE TABLE IF NOT EXISTS drv_sessions(id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL, username TEXT, driver TEXT, op TEXT,
    started_at TEXT, ended_at TEXT, last_ts INTEGER, last_lat REAL, last_lng REAL,
    moving_sec INTEGER NOT NULL DEFAULT 0, unknown_gap_minutes INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open', end_reason TEXT, created_at TEXT);
-- table: dz_exec_tasks
CREATE TABLE IF NOT EXISTS dz_exec_tasks(
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    task_date TEXT,
    request TEXT NOT NULL DEFAULT '',
    plan TEXT NOT NULL DEFAULT '',
    steps TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL DEFAULT 'agent',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
-- table: dz_installment_intents
CREATE TABLE IF NOT EXISTS dz_installment_intents(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ref TEXT NOT NULL UNIQUE,
    party_id INTEGER,
    party_label TEXT NOT NULL DEFAULT '',
    request_ref TEXT NOT NULL DEFAULT '',
    provider TEXT NOT NULL DEFAULT '',
    rate_pct REAL NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    plan_id INTEGER,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
-- table: dz_installment_lines
CREATE TABLE IF NOT EXISTS dz_installment_lines(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL REFERENCES dz_installments(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    amount REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'due',
    paid_at TEXT, method TEXT, reference TEXT,
    UNIQUE(plan_id, seq)
  );
-- table: dz_installments
CREATE TABLE IF NOT EXISTS dz_installments(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ref TEXT NOT NULL UNIQUE,
    party_id INTEGER,
    party_label TEXT NOT NULL DEFAULT '',
    total REAL NOT NULL,
    down_payment REAL NOT NULL DEFAULT 0,
    n INTEGER NOT NULL,
    interval_days INTEGER NOT NULL DEFAULT 30,
    first_due TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'EGP',
    status TEXT NOT NULL DEFAULT 'draft',
    note TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  , operation_id INTEGER, invoice_ref TEXT NOT NULL DEFAULT '', rate_pct REAL NOT NULL DEFAULT 0, provider TEXT NOT NULL DEFAULT '', financed_amount REAL NOT NULL DEFAULT 0, interest_amount REAL NOT NULL DEFAULT 0, total_payable REAL NOT NULL DEFAULT 0, activated_at TEXT, activated_by TEXT, down_paid_at TEXT, cancelled_at TEXT, cancelled_by TEXT, late_rate_pct REAL NOT NULL DEFAULT 2, late_grace_days INTEGER NOT NULL DEFAULT 5);
-- table: dz_request_events
CREATE TABLE IF NOT EXISTS dz_request_events(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES dz_requests(id) ON DELETE CASCADE,
      at TEXT NOT NULL,
      actor TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'note',
      from_status TEXT,
      to_status TEXT,
      note TEXT NOT NULL DEFAULT ''
    );
-- table: dz_requests
CREATE TABLE IF NOT EXISTS dz_requests(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ref TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'system' CHECK(source IN ('telegram','system','agent')),
      source_ref TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','working','waiting','done')),
      owner_label TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      done_at TEXT
    , plan_lines TEXT NOT NULL DEFAULT "[]");
-- table: dz_social_links
CREATE TABLE IF NOT EXISTS dz_social_links(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_key TEXT NOT NULL,
      platform TEXT NOT NULL CHECK(platform IN ('facebook','instagram','tiktok','linkedin','whatsapp','website')),
      url TEXT NOT NULL,
      code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'unverified' CHECK(status IN ('unverified','verified')),
      method TEXT NOT NULL DEFAULT '',
      fail_reason TEXT NOT NULL DEFAULT '',
      verified_at TEXT,
      verified_by TEXT NOT NULL DEFAULT '',
      last_check_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_key, platform)
    );
-- table: edit_approvals
CREATE TABLE IF NOT EXISTS edit_approvals(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, entity TEXT, code TEXT, user TEXT, task_ref TEXT, patch_json TEXT, fields TEXT, status TEXT, approved_by TEXT, approved_at TEXT, reason TEXT);
-- table: email_log
CREATE TABLE IF NOT EXISTS email_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  by_user   TEXT,
  to_addr   TEXT,
  subject   TEXT,
  entity    TEXT,
  ref       TEXT,
  marketing INTEGER DEFAULT 0,
  status    TEXT,
  error     TEXT,
  at        TEXT
);
-- table: employees
CREATE TABLE IF NOT EXISTS "employees" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"role" TEXT,"phone" TEXT,"status" TEXT,"notes" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, manager_code TEXT, dept TEXT, "national_id" TEXT, "id_is_placeholder" INTEGER DEFAULT 0, name_ar TEXT, name_en TEXT);
-- table: entry_permits
CREATE TABLE IF NOT EXISTS entry_permits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, op_code TEXT, driver TEXT, truck TEXT,
    site_name TEXT, site_place TEXT,
    permit_no TEXT, issued_at TEXT, issued_by TEXT, issued_role TEXT,
    valid_from TEXT, valid_until TEXT, status TEXT DEFAULT 'active',
    cancelled_at TEXT, cancelled_by TEXT, cancelled_role TEXT, cancel_reason TEXT,
    notes TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0, warnings TEXT);
-- table: expenses
CREATE TABLE IF NOT EXISTS "expenses" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"category" TEXT,"amount" REAL,"method" TEXT,"payee" TEXT,"truck" TEXT,"details" TEXT,"status" TEXT,"requested_by" TEXT,"decided_by" TEXT,"decided_at" TEXT,"decision_note" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "ref_no" TEXT, "pay_proof" TEXT, "pay_by" TEXT, "pay_at" TEXT);
-- table: external_trips
-- 2026-12-16 (قرار محمد): ١٨ عمود زيادة عن لقطة برود (الأماكن والحمولة + ١٤ عمود بيكتبهم تسجيل الرحلة والموافقة) — كلهم بيكتبهم external.js. القواعد الموجودة: migrations/2026-12-16-external_trips-columns.sql
CREATE TABLE IF NOT EXISTS external_trips (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, by_party TEXT, start_date TEXT, price REAL, status TEXT, created_at TEXT, from_place TEXT, to_place TEXT, trip_scope TEXT, tons REAL, code TEXT, plate TEXT, driver_name TEXT, driver_phone TEXT, cargo TEXT, cargo_type TEXT, currency TEXT, ack_text TEXT, ack_at TEXT, notes TEXT, approved_by TEXT, approved_at TEXT, reject_reason TEXT, done_at TEXT);
-- table: feature_advisor
CREATE TABLE IF NOT EXISTS feature_advisor(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  feature_code TEXT NOT NULL,
  advisor_code TEXT NOT NULL,
  stance TEXT, opinion TEXT, source TEXT, at TEXT, by TEXT
);
-- table: feature_proofs
CREATE TABLE IF NOT EXISTS feature_proofs(id INTEGER PRIMARY KEY AUTOINCREMENT, feature_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT, url TEXT, note TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, by TEXT, at TEXT);
-- table: features
CREATE TABLE IF NOT EXISTS features(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT NOT NULL, area TEXT, status TEXT, audience TEXT, pain TEXT, benefit TEXT, pitch TEXT, edge TEXT, screen_url TEXT, sort INTEGER DEFAULT 100, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, rival TEXT, rival_note TEXT, decision_id TEXT, task_id TEXT, item_code TEXT, title_en TEXT);
-- table: file_entries
CREATE TABLE IF NOT EXISTS file_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, name TEXT NOT NULL, kind TEXT, status TEXT, version TEXT, note TEXT, created_by TEXT, updated_at TEXT);
-- table: file_groups
CREATE TABLE IF NOT EXISTS file_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, label TEXT NOT NULL, descr TEXT, sort INTEGER DEFAULT 100, auto INTEGER DEFAULT 0, created_by TEXT, updated_at TEXT);
-- table: fin_audit
CREATE TABLE IF NOT EXISTS fin_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, tbl TEXT NOT NULL, op TEXT NOT NULL, ref TEXT, amount REAL, party TEXT, review TEXT, extra TEXT);
-- table: fin_decisions
CREATE TABLE IF NOT EXISTS fin_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  decided_by TEXT NOT NULL,
  decided_at TEXT NOT NULL,
  scope TEXT NOT NULL,
  decision TEXT NOT NULL,
  applied_by TEXT,
  applied_at TEXT,
  note TEXT
);
-- table: fin_permits
CREATE TABLE IF NOT EXISTS fin_permits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    capability TEXT NOT NULL,
    granted_by TEXT,
    granted_at TEXT NOT NULL,
    reason TEXT,
    revoked_by TEXT,
    revoked_at TEXT,
    revoke_reason TEXT,
    active INTEGER NOT NULL DEFAULT 1);
-- table: followups
CREATE TABLE IF NOT EXISTS followups (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, party TEXT, owner TEXT, last_action TEXT, last_action_at TEXT, next_step TEXT, due_date TEXT, status TEXT NOT NULL DEFAULT 'مفتوح', evidence TEXT, created_at TEXT, updated_at TEXT);
-- table: fuel_alerts
CREATE TABLE IF NOT EXISTS fuel_alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, akey TEXT UNIQUE, truck TEXT, type TEXT NOT NULL, reason TEXT, value REAL, threshold REAL, state TEXT NOT NULL DEFAULT 'مفتوح', seen_by TEXT, seen_at TEXT, created_at TEXT);
-- table: fuel_allocations
CREATE TABLE IF NOT EXISTS fuel_allocations (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, month TEXT NOT NULL, amount REAL, liters REAL, consumed REAL, created_at TEXT);
-- table: fuel_cards
CREATE TABLE IF NOT EXISTS fuel_cards (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL UNIQUE, nfc_serial TEXT, install_code TEXT, status TEXT, tank_l REAL, l_per_100 REAL, created_at TEXT, updated_at TEXT);
-- table: fuel_fills
CREATE TABLE IF NOT EXISTS fuel_fills (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT NOT NULL, truck TEXT NOT NULL, driver TEXT, operation TEXT, station TEXT, station_lat REAL, station_lng REAL, liters REAL NOT NULL, price REAL NOT NULL, total REAL NOT NULL, odometer REAL, off_network INTEGER NOT NULL DEFAULT 0, petro_ref TEXT, source TEXT NOT NULL DEFAULT 'يدوي', match_state TEXT, expense_code TEXT, photo_id INTEGER, note TEXT, created_by TEXT, created_at TEXT);
-- table: fuel_limits
CREATE TABLE IF NOT EXISTS fuel_limits (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL UNIQUE, period TEXT, amount_limit REAL, liter_limit REAL, per_fill_limit REAL, fills_per_day REAL, work_days TEXT, carry_over INTEGER, created_at TEXT, updated_at TEXT);
-- table: fuel_statements
CREATE TABLE IF NOT EXISTS fuel_statements (id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT NOT NULL, truck TEXT NOT NULL, driver TEXT, liters REAL, egp REAL, km REAL, l_per_100 REAL, prev_egp REAL, created_at TEXT);
-- table: fuel_topups
CREATE TABLE IF NOT EXISTS fuel_topups (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT NOT NULL, amount REAL NOT NULL, method TEXT, transfer_ref TEXT, bank_confirmed_by TEXT, confirmed_at TEXT, note TEXT, created_by TEXT, created_at TEXT, state TEXT);
-- table: fuel_wallets
CREATE TABLE IF NOT EXISTS fuel_wallets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, balance REAL NOT NULL DEFAULT 0, balance_at TEXT, total_topup REAL NOT NULL DEFAULT 0, total_spend REAL NOT NULL DEFAULT 0, alert_min REAL, price REAL, note TEXT, created_at TEXT, updated_at TEXT);
-- table: fx_exchanges
CREATE TABLE IF NOT EXISTS fx_exchanges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT,
  from_treasury TEXT,
  to_treasury TEXT,
  amount_out REAL,
  cur_out TEXT,
  amount_in REAL,
  cur_in TEXT,
  rate REAL,
  ref_no TEXT,
  evidence TEXT,
  note TEXT,
  by_user TEXT,
  at TEXT,
  void INTEGER DEFAULT 0,
  void_reason TEXT,
  void_by TEXT,
  void_at TEXT
);
-- table: fx_rates
CREATE TABLE IF NOT EXISTS fx_rates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  currency TEXT NOT NULL,
  rate_date TEXT NOT NULL,
  rate_to_egp REAL NOT NULL CHECK (rate_to_egp > 0),
  set_by TEXT NOT NULL,
  set_at TEXT NOT NULL DEFAULT (datetime('now')),
  note TEXT,
  is_test INTEGER NOT NULL DEFAULT 1,
  UNIQUE(currency, rate_date),
  CHECK (UPPER(currency) <> 'EGP' AND currency <> 'جنيه')
);
-- table: geo_alias
CREATE TABLE IF NOT EXISTS geo_alias (alias_norm TEXT PRIMARY KEY, code TEXT NOT NULL);
-- table: geo_cache
CREATE TABLE IF NOT EXISTS geo_cache (key TEXT PRIMARY KEY, at INTEGER, payload TEXT);
-- table: geo_city
CREATE TABLE IF NOT EXISTS geo_city (code TEXT PRIMARY KEY, name TEXT NOT NULL, name_norm TEXT NOT NULL, name_en TEXT, slug TEXT, gov TEXT, lat REAL, lng REAL, source TEXT, confidence TEXT, flags TEXT, gov_ar TEXT);
-- table: geo_crossing
CREATE TABLE IF NOT EXISTS geo_crossing (code TEXT PRIMARY KEY, name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, source TEXT, note TEXT, name_ar TEXT, name_en TEXT);
-- table: geo_nocoords
CREATE TABLE IF NOT EXISTS geo_nocoords (name TEXT PRIMARY KEY, name_norm TEXT, reason TEXT, source TEXT);
-- table: geo_places
CREATE TABLE IF NOT EXISTS geo_places (id INTEGER PRIMARY KEY AUTOINCREMENT, name_ar TEXT, name_en TEXT, kind TEXT, lat REAL, lng REAL, region TEXT);
-- table: gl_accounts
CREATE TABLE IF NOT EXISTS gl_accounts (code TEXT PRIMARY KEY, name TEXT NOT NULL, name_en TEXT, type TEXT NOT NULL DEFAULT 'asset', grp TEXT, parent_code TEXT, currency TEXT, is_bank INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 100, note TEXT, created_at TEXT);
-- table: gl_entries
CREATE TABLE IF NOT EXISTS gl_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, no TEXT UNIQUE, entry_date TEXT NOT NULL, memo TEXT, ref TEXT, source TEXT NOT NULL DEFAULT 'manual', status TEXT NOT NULL DEFAULT 'draft', reversal_of INTEGER, period TEXT, currency TEXT, total REAL NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT, posted_by TEXT, posted_at TEXT, approved_by TEXT, approved_at TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: gl_lines
CREATE TABLE IF NOT EXISTS gl_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0, account_code TEXT NOT NULL, party_code TEXT, op_code TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, note TEXT);
-- table: guide_events
CREATE TABLE IF NOT EXISTS guide_events (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, event TEXT NOT NULL, step_id TEXT, role TEXT, ts TEXT NOT NULL);
-- table: guide_steps
CREATE TABLE IF NOT EXISTS guide_steps (id TEXT PRIMARY KEY, role TEXT NOT NULL, stage TEXT, ord INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, media_id TEXT, action_url TEXT, completion_event TEXT, title_en TEXT);
-- table: hq_grants
CREATE TABLE IF NOT EXISTS hq_grants(id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, granted_by TEXT, granted_at TEXT, expires_at TEXT, revoked_at TEXT, revoked_by TEXT, note TEXT);
-- table: hr_adjust
CREATE TABLE IF NOT EXISTS hr_adjust (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, month TEXT NOT NULL, date TEXT, kind TEXT NOT NULL, amount REAL NOT NULL, note TEXT, payroll INTEGER, created_at TEXT, created_by TEXT);
-- table: hr_assign
CREATE TABLE IF NOT EXISTS hr_assign (emp TEXT PRIMARY KEY, shift_id INTEGER, site_ids TEXT);
-- table: hr_attendance
CREATE TABLE IF NOT EXISTS hr_attendance (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, username TEXT, day TEXT NOT NULL, in_at TEXT NOT NULL, in_lat REAL, in_lng REAL, in_acc REAL, out_at TEXT, out_lat REAL, out_lng REAL, out_acc REAL, note TEXT, site_id INTEGER, site_name TEXT, shift_id INTEGER, shift_name TEXT, late_min INTEGER, in_dist INTEGER, early_min INTEGER);
-- table: hr_leaves
CREATE TABLE IF NOT EXISTS hr_leaves (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, kind TEXT NOT NULL, from_date TEXT NOT NULL, to_date TEXT NOT NULL, days REAL NOT NULL, reason TEXT, status TEXT NOT NULL, requested_by TEXT, created_at TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT);
-- table: hr_pay
CREATE TABLE IF NOT EXISTS hr_pay (emp TEXT PRIMARY KEY, salary REAL, comm_basis TEXT, comm_pct REAL, comm_fixed REAL, leave_days REAL, hire_date TEXT, updated_at TEXT, updated_by TEXT);
-- table: hr_payroll
CREATE TABLE IF NOT EXISTS hr_payroll (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, month TEXT NOT NULL, salary REAL, commission REAL, bonus REAL, deductions REAL, advances REAL, unpaid_days REAL, unpaid_amt REAL, net REAL, detail TEXT, status TEXT NOT NULL, posted_by TEXT, posted_at TEXT, void_by TEXT, void_at TEXT, void_note TEXT, expense TEXT);
-- table: hr_shifts
CREATE TABLE IF NOT EXISTS hr_shifts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, start_t TEXT NOT NULL, end_t TEXT NOT NULL, grace INTEGER NOT NULL DEFAULT 15, active INTEGER NOT NULL DEFAULT 1);
-- table: hr_sites
CREATE TABLE IF NOT EXISTS hr_sites (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, radius INTEGER NOT NULL DEFAULT 150, active INTEGER NOT NULL DEFAULT 1);
-- table: idem_internal
CREATE TABLE IF NOT EXISTS idem_internal (user_id INTEGER NOT NULL, endpoint TEXT NOT NULL, idem_key TEXT NOT NULL, response TEXT, at TEXT, PRIMARY KEY (user_id, endpoint, idem_key));
-- table: img_hashes
CREATE TABLE IF NOT EXISTS img_hashes (phash TEXT NOT NULL, kind TEXT, owner TEXT, attachment_id INTEGER, at TEXT NOT NULL, PRIMARY KEY(phash, owner));
-- table: incidents
CREATE TABLE IF NOT EXISTS "incidents" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"type" TEXT,"severity" TEXT,"status" TEXT,"title" TEXT,"operation" TEXT,"party" TEXT,"details" TEXT,"claim" REAL,"owner" TEXT,"resolution" TEXT,"reported_by" TEXT,"closed_by" TEXT,"closed_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, "lat" TEXT, "lng" TEXT);
-- table: incomplete_followups
CREATE TABLE IF NOT EXISTS incomplete_followups(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, code TEXT, note TEXT, at TEXT, by_user TEXT);
-- table: incomplete_resumed
CREATE TABLE IF NOT EXISTS incomplete_resumed(kind TEXT, code TEXT, at TEXT, by_user TEXT, PRIMARY KEY(kind, code));
-- table: info_class
CREATE TABLE IF NOT EXISTS info_class(        -- تصنيف خريطة المعلومات
  type_key TEXT PRIMARY KEY,     -- مفتاح النوع من infoMap
  cls TEXT NOT NULL DEFAULT 'داخلي',  -- عام | داخلي | سري
  roles TEXT,                    -- JSON array للأدوار المسموح لها
  updated_at TEXT, updated_by TEXT
);
-- table: installment_offers
CREATE TABLE IF NOT EXISTS "installment_offers" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "provider" TEXT,"method" TEXT,"tenor_months" REAL,"fee_pct" REAL,"calc_method" TEXT,"late_fee_pct" REAL,"late_fee_grace" REAL,"active" TEXT,"source_note" TEXT,"valid_from" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);
-- table: installment_plans
CREATE TABLE IF NOT EXISTS "installment_plans" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "customer" TEXT,"customer_name" TEXT,"offer" TEXT,"provider" TEXT,"method" TEXT,"tenor_months" REAL,"fee_pct" REAL,"calc_method" TEXT,"late_fee_pct" REAL,"late_fee_grace" REAL,"cash_amount" REAL,"deposit_amount" REAL,"deposit_at" TEXT,"deposit_by" TEXT,"financed_amount" REAL,"financed_total" REAL,"monthly_amount" REAL,"due_day" REAL,"first_due" TEXT,"operation" TEXT,"invoice_no" TEXT,"status" TEXT,"activated_by" TEXT,"activated_at" TEXT,"cancel_reason" TEXT,"cancelled_by" TEXT,"cancelled_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);
-- table: installment_schedule
CREATE TABLE IF NOT EXISTS installment_schedule (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan TEXT NOT NULL, seq INTEGER NOT NULL, due_date TEXT NOT NULL,
    amount REAL NOT NULL, paid_at TEXT, paid_amount REAL,
    late_fee REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'مستحق', method TEXT, reference TEXT,
    UNIQUE (plan, seq));
-- table: instinct_files
CREATE TABLE IF NOT EXISTS instinct_files(
      id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER, name TEXT NOT NULL, mime TEXT,
      size INTEGER NOT NULL DEFAULT 0, stored TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT);
-- table: intake_requests
CREATE TABLE IF NOT EXISTS intake_requests(id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT, telegram_message_id TEXT, chat_id TEXT, sender TEXT, text TEXT, sent_at TEXT, kind TEXT, status TEXT, task_code TEXT, missing TEXT, link TEXT, created_at TEXT, created_by TEXT);
-- table: interactions
CREATE TABLE IF NOT EXISTS "interactions" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"party" TEXT,"lead" TEXT,"type" TEXT,"topic" TEXT,"outcome" TEXT,"summary" TEXT,"next_action" TEXT,"next_date" TEXT,"by" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: intl_detention
CREATE TABLE IF NOT EXISTS intl_detention(id INTEGER PRIMARY KEY AUTOINCREMENT,
    dest_key TEXT NOT NULL, destination TEXT, free_days REAL, free_days_by_origin TEXT,
    amount REAL, currency TEXT, effective_date TEXT, source TEXT, note TEXT, created_at TEXT, created_by TEXT);
-- table: intl_goods_adj
CREATE TABLE IF NOT EXISTS intl_goods_adj(id INTEGER PRIMARY KEY AUTOINCREMENT,
    goods_class TEXT NOT NULL UNIQUE, adj_min_pct REAL NOT NULL, adj_max_pct REAL NOT NULL,
    note TEXT, created_at TEXT, created_by TEXT);
-- table: intl_rates
CREATE TABLE IF NOT EXISTS intl_rates(id INTEGER PRIMARY KEY AUTOINCREMENT,
    destination TEXT NOT NULL, country TEXT NOT NULL, dest_key TEXT NOT NULL,
    amount REAL NOT NULL, currency TEXT NOT NULL,
    goods_class TEXT NOT NULL DEFAULT 'normal',
    effective_date TEXT NOT NULL, superseded_by INTEGER,
    source TEXT, note TEXT, created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "amount_min" REAL, "amount_max" REAL, "detention_per_day_amount" REAL, "detention_per_day_currency" TEXT);
-- table: invite_campaigns
CREATE TABLE IF NOT EXISTS invite_campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, kind TEXT, count INTEGER, created_by TEXT, created_at TEXT);
-- table: invite_links
CREATE TABLE IF NOT EXISTS invite_links (code TEXT PRIMARY KEY, campaign_id INTEGER, kind TEXT, created_at TEXT, signup_id INTEGER, user_id INTEGER, phone TEXT, signup_at TEXT, recipient TEXT);
-- table: invite_sends
CREATE TABLE IF NOT EXISTS invite_sends (id INTEGER PRIMARY KEY AUTOINCREMENT, link_code TEXT, campaign_id INTEGER, day TEXT, marked_by TEXT, marked_at TEXT);
-- table: invoice_counters
CREATE TABLE IF NOT EXISTS invoice_counters (
  scope TEXT PRIMARY KEY,
  last_no INTEGER NOT NULL DEFAULT 0
);
-- table: invoice_lines
CREATE TABLE IF NOT EXISTS invoice_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  description TEXT NOT NULL,
  qty REAL,
  unit TEXT,
  unit_price REAL,
  line_total REAL NOT NULL
);
-- table: invoice_payments
CREATE TABLE IF NOT EXISTS invoice_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL,
  at TEXT NOT NULL,
  amount REAL NOT NULL,
  currency TEXT DEFAULT 'جنيه',
  method TEXT,
  reference TEXT,
  note TEXT,
  received_by TEXT
);
-- table: invoices
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL UNIQUE,
  op_code TEXT,
  party_code TEXT,
  party_name TEXT,
  issue_date TEXT NOT NULL,
  due_date TEXT,
  currency TEXT DEFAULT 'جنيه',
  subtotal REAL NOT NULL DEFAULT 0,
  vat_rate REAL NOT NULL DEFAULT 0,
  vat_amount REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'صادرة',
  notes TEXT,
  is_test INTEGER DEFAULT 1,
  eta_status TEXT DEFAULT 'not_sent',
  eta_uuid TEXT,
  service_code TEXT,
  vat_base TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
, method TEXT, pay_terms TEXT, credit_days INTEGER);
-- table: it_assets
CREATE TABLE IF NOT EXISTS it_assets (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT,
  name          TEXT,
  kind          TEXT,
  serial        TEXT,
  assigned_to   TEXT,
  location      TEXT,
  purchase_date TEXT,
  cost          REAL,
  warranty_end  TEXT,
  status        TEXT,
  contract      TEXT,
  notes         TEXT,
  created_by    TEXT,
  created_at    TEXT,
  updated_at    TEXT
);
-- table: it_comments
CREATE TABLE IF NOT EXISTS it_comments (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket  TEXT,
  by_user TEXT,
  text    TEXT,
  at      TEXT
);
-- table: it_tickets
CREATE TABLE IF NOT EXISTS it_tickets (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT,
  title         TEXT,
  body          TEXT,
  category      TEXT,
  priority      TEXT,
  status        TEXT,
  reporter      TEXT,
  reporter_name TEXT,
  assignee      TEXT,
  assignee_name TEXT,
  resolution    TEXT,
  created_at    TEXT,
  updated_at    TEXT,
  resolved_at   TEXT
);
-- table: landing_files
CREATE TABLE IF NOT EXISTS landing_files (snap_id INTEGER NOT NULL, name TEXT NOT NULL, size INTEGER, sha TEXT, mtime TEXT);
-- table: landing_snaps
CREATE TABLE IF NOT EXISTS landing_snaps (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, by TEXT, kind TEXT NOT NULL, files INTEGER, bytes INTEGER, sha TEXT, name TEXT, note TEXT, psha TEXT);
-- table: leads
CREATE TABLE IF NOT EXISTS "leads" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"contact" TEXT,"phone" TEXT,"email" TEXT,"stage" TEXT,"source" TEXT,"tag" TEXT,"expected_trucks" REAL,"expected_value" REAL,"sales_emp" TEXT,"address" TEXT,"reason" TEXT,"client" TEXT,"notes" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, "is_archived" INTEGER DEFAULT 0, is_dup INTEGER DEFAULT 0, dup_of TEXT);
-- table: ledger
CREATE TABLE IF NOT EXISTS "ledger" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"type" TEXT,"party" TEXT,"operation" TEXT,"offer" TEXT,"doc_no" TEXT,"net" REAL,"currency" TEXT,"vat_rate" REAL,"wht_base" REAL,"wht_rate" REAL,"method" TEXT,"ref_no" TEXT,"merged" TEXT,"notes" TEXT,"void" TEXT,"void_reason" TEXT,"void_by" TEXT,"void_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "pay_proof" TEXT, "pay_by" TEXT, "pay_at" TEXT, "review" TEXT, "review_by" TEXT, "review_at" TEXT, "review_note" TEXT);
-- table: legal_accept
CREATE TABLE IF NOT EXISTS legal_accept (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id  INTEGER,
  username TEXT,
  doc_id   INTEGER,
  kind     TEXT,
  version  INTEGER,
  at       TEXT,
  ip       TEXT,
  via      TEXT
);
-- table: legal_docs
CREATE TABLE IF NOT EXISTS legal_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, audience TEXT NOT NULL DEFAULT 'all', version INTEGER NOT NULL DEFAULT 1, title TEXT, body TEXT, status TEXT NOT NULL DEFAULT 'draft', required INTEGER NOT NULL DEFAULT 1, note TEXT, created_by TEXT, created_at TEXT, published_by TEXT, published_at TEXT);
-- table: lic_alert_log
CREATE TABLE IF NOT EXISTS lic_alert_log(sig TEXT PRIMARY KEY, at TEXT);
-- table: lic_services
CREATE TABLE IF NOT EXISTS lic_services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT,
  fee REAL NOT NULL DEFAULT 0,
  note TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT
, name_ar TEXT, name_en TEXT);
-- table: lic_settings
CREATE TABLE IF NOT EXISTS lic_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0,
  margin_type TEXT NOT NULL DEFAULT 'pct',
  margin_value REAL NOT NULL DEFAULT 0,
  finish_fees REAL NOT NULL DEFAULT 0,
  confirmed INTEGER NOT NULL DEFAULT 0,
  confirmed_note TEXT,
  updated_by TEXT,
  updated_at TEXT
);
-- table: license_alert_log
CREATE TABLE IF NOT EXISTS license_alert_log (
    day TEXT NOT NULL, kind TEXT NOT NULL, code TEXT NOT NULL, field TEXT, days INTEGER, exp TEXT, level TEXT, at TEXT NOT NULL,
    PRIMARY KEY (day, kind, code, field));
-- table: license_docs_map
CREATE TABLE IF NOT EXISTS license_docs_map (drive_file_id TEXT PRIMARY KEY, truck TEXT, attachment_id INTEGER, at TEXT, by TEXT);
-- table: link_requests
CREATE TABLE IF NOT EXISTS link_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, kind TEXT NOT NULL, truck TEXT, driver TEXT,
    from_party TEXT, to_party TEXT, side TEXT, status TEXT NOT NULL DEFAULT 'مطلوب',
    reason TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT, link_table TEXT, link_id INTEGER,
    created_at TEXT, created_by TEXT, request_id TEXT, is_test INTEGER NOT NULL DEFAULT 0, requested_by_name TEXT, requested_by_type TEXT);
-- table: login_otp
CREATE TABLE IF NOT EXISTS login_otp (user_id INTEGER PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL, "csalt" TEXT, "nonce" TEXT);
-- table: mcp_used_codes
CREATE TABLE IF NOT EXISTS mcp_used_codes (nonce TEXT PRIMARY KEY, at INTEGER NOT NULL);
-- table: nlog
CREATE TABLE IF NOT EXISTS nlog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  ref_kind TEXT,
  ref_no TEXT,
  actor TEXT,
  at TEXT NOT NULL
);
-- table: notif_prefs
CREATE TABLE IF NOT EXISTS notif_prefs (user_id INTEGER NOT NULL, type TEXT NOT NULL, on_ INTEGER NOT NULL DEFAULT 1, updated_at TEXT, PRIMARY KEY(user_id,type));
-- table: notifications
CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT, url TEXT, tag TEXT, at TEXT NOT NULL, read_at TEXT, kind TEXT, ref_type TEXT, ref_code TEXT, title_en TEXT NOT NULL DEFAULT '', body_en TEXT NOT NULL DEFAULT '');
-- table: offer_override_requests
CREATE TABLE IF NOT EXISTS offer_override_requests (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  offer          TEXT NOT NULL,
  requested_by   TEXT NOT NULL,
  requested_role TEXT,
  reason         TEXT NOT NULL,
  detail         TEXT,
  status         TEXT NOT NULL DEFAULT 'pending',
  decided_by     TEXT,
  decided_at     TEXT,
  decide_note    TEXT,
  created_at     TEXT
);
-- table: offer_prices
CREATE TABLE IF NOT EXISTS offer_prices (id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, price REAL NOT NULL, side TEXT NOT NULL, channel TEXT, reason TEXT, final INTEGER DEFAULT 0, by TEXT, by_name TEXT, at TEXT);
-- table: offers
CREATE TABLE IF NOT EXISTS "offers" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"client" TEXT,"lead" TEXT,"from_place" TEXT,"to_place" TEXT,"cargo" TEXT,"tons" REAL,"trucks_needed" REAL,"calc" TEXT,"qty_plan" REAL,"unit_price" REAL,"bill_cycle" TEXT,"price" REAL,"price_reason" TEXT,"price_channel" TEXT,"quote_commission" REAL,"market" TEXT,"market_at" TEXT,"currency" TEXT,"s_currency" TEXT,"comm_currency" TEXT,"deal" TEXT,"det_on" TEXT,"det_free_load" REAL,"det_free_unload" REAL,"det_rate" REAL,"det_rate_s" REAL,"det_free_load_s" REAL,"det_free_unload_s" REAL,"has_custody" TEXT,"custody_hint" REAL,"need_waybill" TEXT,"status" TEXT,"reason" TEXT,"notes" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "truck_type" TEXT, "sales_quote" TEXT, pay_method TEXT, pickup_mode TEXT, pickup_at TEXT, max_load REAL, project TEXT, country TEXT, customs_port TEXT, from_lat REAL, from_lng REAL, to_lat REAL, to_lng REAL, truck_desc TEXT, cargo_codes TEXT, cargo_safety TEXT, trip_days REAL, permit_req TEXT, permit_type TEXT, permit_no TEXT, permit_exp TEXT, safety_tools TEXT, pricing_state TEXT, counter_price REAL, price_hint REAL, permit_cargo_auth TEXT, channel TEXT, from_desc TEXT, to_desc TEXT, distance_km REAL, distance_kind TEXT, temp_req TEXT, trailer_len REAL, ins_type TEXT, cargo_value REAL, pay_terms TEXT, advance_pct REAL, credit_days REAL, "weight_kg" TEXT, "pieces" TEXT, "pallets" TEXT, "price_basis" TEXT, "special_terms" TEXT, "excl_items" TEXT, "missing_data" TEXT, "unit" TEXT, "cargo_l" TEXT, "cargo_w" TEXT, "cargo_h" TEXT, "cargo_overhang" TEXT, "custody_amount" REAL, "settle_amount" REAL, "pay_notes" TEXT, "pay_due_date" TEXT, "credit_kind" TEXT, "expense_bearer" TEXT, "det_bearer" TEXT, "unload_papers" TEXT, "unload_papers_addr" TEXT, "unload_papers_cost" REAL, "is_archived" INTEGER DEFAULT 0, "weigh_tol" REAL, "ops_owner" TEXT, "exec_code" TEXT, open_contract TEXT, cargo_type_other TEXT, receiver_name TEXT, receiver_phone TEXT, receiver_note TEXT, parcels TEXT, return_leg TEXT, installment_count INTEGER, pickup_from TEXT, pickup_to TEXT, client_ref TEXT, deliver_by TEXT, notify_name TEXT, notify_phone TEXT, "trip_type" TEXT, track_no TEXT, "load_limit_ton" REAL, "load_over_pct" REAL, "load_confirm_by" TEXT, "load_confirm_at" TEXT, "load_gross_ton" REAL, "load_tare_ton" REAL, ops_claimed_at TEXT, "stops" TEXT, "container_no" TEXT, "container_type" TEXT, "container_weight" REAL, cargo_pack TEXT, ins_premium REAL, liability_cap REAL);
-- table: op_agent
CREATE TABLE IF NOT EXISTS op_agent (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE, agent TEXT, party TEXT, pct REAL, status TEXT, reason TEXT, created_at TEXT, decided_at TEXT, set_by TEXT);
-- table: op_stage_events
CREATE TABLE IF NOT EXISTS op_stage_events(id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, stage INTEGER NOT NULL, event_at TEXT NOT NULL, recorded_at TEXT NOT NULL, by_user TEXT, by_role TEXT, reason TEXT, approx INTEGER DEFAULT 0, lat REAL, lng REAL, void INTEGER DEFAULT 0);
-- table: open_contract_rates
CREATE TABLE IF NOT EXISTS open_contract_rates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract TEXT NOT NULL, from_place TEXT, to_place TEXT, truck_type TEXT,
    unit TEXT DEFAULT 'ton', price REAL, from_date TEXT, notes TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0);
-- table: open_contract_requests
CREATE TABLE IF NOT EXISTS open_contract_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, client TEXT NOT NULL,
    cargo TEXT, from_place TEXT, to_place TEXT,
    trips_month INTEGER, notice_days INTEGER, notes TEXT,
    status TEXT DEFAULT 'new',
    contract TEXT, price REAL, unit TEXT, truck_type TEXT,
    review_by TEXT, review_at TEXT, convert_by TEXT, convert_at TEXT, reject_reason TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0);
-- table: open_contracts
CREATE TABLE IF NOT EXISTS open_contracts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, client TEXT, start_date TEXT, end_date TEXT,
    notice_days INTEGER, status TEXT DEFAULT 'ساري', notes TEXT,
    pricing_basis TEXT,
    notice_date TEXT, notice_reason TEXT, notice_by TEXT, closed_at TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0);
-- table: open_decisions
CREATE TABLE IF NOT EXISTS open_decisions (id TEXT PRIMARY KEY, answer TEXT, note TEXT, decided_at TEXT, decided_by TEXT);
-- table: open_items
CREATE TABLE IF NOT EXISTS open_items (id INTEGER PRIMARY KEY, payload TEXT, updated_at TEXT, updated_by TEXT, dept TEXT, owner TEXT, due_date TEXT, decision_id TEXT);
-- table: operations
CREATE TABLE IF NOT EXISTS "operations" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "offer" TEXT,"start_date" TEXT,"driver" TEXT,"truck" TEXT,"broker" TEXT,"calc" TEXT,"qty_plan" REAL,"tons" REAL,"bill_cycle" TEXT,"s_calc" TEXT,"qty_review" TEXT,"qty_by" TEXT,"qty_at" TEXT,"qty_review_by" TEXT,"qty_review_at" TEXT,"qty_review_note" TEXT,"cargo" TEXT,"trailer_code" TEXT,"company_permit" TEXT,"contractor_permit" TEXT,"c_cur" TEXT,"k_cur" TEXT,"c_rate" REAL,"c_overnight" REAL,"c_det_rate" REAL,"c_road" REAL,"commission" REAL,"commission_pct" REAL,"c_class" TEXT,"c_vat_rate" REAL,"c_vat" TEXT,"c_vat_by" TEXT,"c_vat_at" TEXT,"c_office" REAL,"s_cur" TEXT,"s_rate" REAL,"s_overnight" REAL,"s_det_rate" REAL,"s_road" REAL,"s_tip" REAL,"s_office" REAL,"det_on" TEXT,"det_free_load" REAL,"det_free_unload" REAL,"det_free_load_s" REAL,"det_free_unload_s" REAL,"det_load_days" REAL,"det_unload_days" REAL,"det_note" TEXT,"det_review" TEXT,"det_by" TEXT,"det_at" TEXT,"det_review_by" TEXT,"det_review_at" TEXT,"det_review_note" TEXT,"other_costs" REAL,"status" TEXT,"delivery_date" TEXT,"client_ok" TEXT,"client_ok_at" TEXT,"client_ok_note" TEXT,"on_time" TEXT,"issue" TEXT,"cancel_reason" TEXT,"settled" TEXT,"settled_by" TEXT,"settled_at" TEXT,"defer_reason" TEXT,"defer_at" TEXT,"defer_by" TEXT,"spay_defer_reason" TEXT,"spay_defer_at" TEXT,"spay_defer_by" TEXT,"has_custody" TEXT,"custody_hint" REAL,"custody_confirms" TEXT,"need_waybill" TEXT,"waybill_status" TEXT,"load_weight" REAL,"unload_weight" REAL,"notes" TEXT,"supplier_snap" TEXT,"owner1_snap" TEXT,"owner2_snap" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "ins_company" TEXT, "ins_price" REAL, "ins_cost" REAL, "from_place_id" TEXT, "to_place_id" TEXT, "det_kind" TEXT, "det_kind_reason" TEXT, "det_load_hours" REAL, "det_unload_hours" REAL, "det_hours_amt" REAL, "det_hours_c_amt" REAL, "det_hours_nights" REAL, "det_hours_cfg" TEXT, "det_hours_s_cur" TEXT, "det_hours_c_cur" TEXT, "det_client" TEXT, "det_client_by" TEXT, "det_client_at" TEXT, "det_client_note" TEXT, channel TEXT, receiver_name TEXT, receiver_phone TEXT, receiver_contact TEXT, "owner_ok" TEXT, "owner_ok_at" TEXT, "owner_ok_by" TEXT, "owner_ok_note" TEXT, "driver_ok" TEXT, "driver_ok_at" TEXT, "driver_ok_by" TEXT, "driver_ok_note" TEXT, "client_ok_by" TEXT, "is_archived" INTEGER DEFAULT 0, "weigh_tol" REAL, "weigh_client_at" TEXT, "weigh_client_by" TEXT, "weigh_client_note" TEXT, "weigh_ops_at" TEXT, "weigh_ops_by" TEXT, "weigh_ops_note" TEXT, "weigh_requested_at" TEXT, "weigh_auto_at" TEXT, "weigh_skip" TEXT, "weigh_skip_at" TEXT, "weigh_skip_by" TEXT, "weigh_verify_open" REAL, "weigh_state" TEXT, "weigh_client" TEXT, "weigh_ops" TEXT, settle_client_ok TEXT, settle_client_at TEXT, settle_client_by TEXT, settle_client_note TEXT, "weigh_on" INTEGER, "weigh_on_at" TEXT, "weigh_on_by" TEXT, "weigh_on_note" TEXT, "load_units" INTEGER, "unload_units" INTEGER, "weigh_basis" TEXT, "assigned_at" TEXT, "assigned_by" TEXT, "km_loaded" REAL, "km_empty" REAL, "paper_waybill_status" TEXT, "distance_km" REAL, "trip_hours" REAL, "cancel_fee" REAL, "load_arrived_at" TEXT, "load_arrived_lat" REAL, "load_arrived_lng" REAL, "load_done_at" TEXT, "agreed_price" REAL, "agreed_reason" TEXT, "agreed_note" TEXT, "assigned_source" TEXT, "trip_scope" TEXT, "price_mode" TEXT, "client_bol_no" TEXT, vat_base_mode TEXT DEFAULT 'value', closed_by TEXT, closed_at TEXT, proof_doc_id INTEGER, proof_by_role TEXT, proof_at TEXT, proof_source TEXT, dispute_open INTEGER DEFAULT 0, dispute_deadline TEXT, priced_by TEXT, agreed_rate_id INTEGER, stops TEXT, container_no TEXT, container_type TEXT, container_weight REAL, dwell_json TEXT, dwell_state TEXT, dwell_delta_min REAL, dwell_flagged TEXT, dwell_fee REAL, dwell_calc TEXT, dwell_discount_egp REAL, dwell_discount_pct REAL, dwell_discount_reason TEXT, dwell_discount_by TEXT, dwell_discount_at TEXT, declared_value REAL, insurance TEXT, waiver_signed TEXT, waiver_by TEXT, waiver_doc TEXT, cargo_condition_loading TEXT, cargo_condition_loading_note TEXT, cargo_condition_loading_at TEXT, cargo_condition_loading_by TEXT, cargo_condition_delivery TEXT, cargo_condition_delivery_note TEXT, cargo_condition_delivery_at TEXT, cargo_condition_delivery_by TEXT, receiver_address TEXT, waiver_approved_by TEXT, waiver_note TEXT, stage_events_on INTEGER DEFAULT 0, stage_review_reason TEXT, stage_review_at TEXT, stage_review_notified_at TEXT, "weigh_tol_frozen_at" TEXT, "weigh_tol_frozen_by" TEXT, "weigh_tol_started_by" TEXT, stage_review_stage TEXT, stage_override_stages TEXT, stage_override_at TEXT);
-- table: owner_accounts
CREATE TABLE IF NOT EXISTS owner_accounts (username TEXT PRIMARY KEY, decision_txt TEXT, set_by TEXT, at TEXT);
-- table: owner_pay_accounts
CREATE TABLE IF NOT EXISTS owner_pay_accounts(id INTEGER PRIMARY KEY AUTOINCREMENT, owner_code TEXT, label TEXT, bank TEXT, account_no TEXT, iban TEXT, active INTEGER DEFAULT 1, approved_by TEXT, approved_at TEXT, created_by TEXT, created_at TEXT, changed_by TEXT, changed_at TEXT);
-- table: owner_pay_accounts_log
CREATE TABLE IF NOT EXISTS owner_pay_accounts_log(id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER, owner_code TEXT, action TEXT, by_user TEXT, at TEXT, detail TEXT);
-- table: parties
CREATE TABLE IF NOT EXISTS "parties" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"type" TEXT,"phone" TEXT,"phone2" TEXT,"address" TEXT,"national_id" TEXT,"tax_no" TEXT,"contact" TEXT,"reg_date" TEXT,"status" TEXT,"sales_emp" TEXT,"tax_class" TEXT,"credit_limit" REAL,"credit_days" REAL,"patience" REAL,"tier" TEXT,"notes" TEXT,"agent" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "det_profile_c" TEXT, supplier_class TEXT, transport_license TEXT, commercial_reg TEXT, social TEXT, "trusted" TEXT, "telegram_chat_id" TEXT, "is_archived" INTEGER DEFAULT 0, "acquired_by" TEXT, "acquired_source" TEXT, "acquired_at" TEXT, "acquired_by_user" TEXT, "transport_license_exp" TEXT, "name_ar" TEXT, "name_en" TEXT, "owner_class" TEXT, "needs_review" INTEGER DEFAULT 0);
-- table: partner_grants
CREATE TABLE IF NOT EXISTS partner_grants (
  user_id INTEGER PRIMARY KEY,
  sections TEXT NOT NULL DEFAULT '{}',
  sensitive TEXT NOT NULL DEFAULT '{}',
  fin_manage INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  suspended INTEGER NOT NULL DEFAULT 0,
  granted_by TEXT,
  updated_at INTEGER
);
-- table: pay_channels
CREATE TABLE IF NOT EXISTS pay_channels (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('bank','wallet','cash','other')),
  label         TEXT,                -- اسم المحفظة/الحساب
  number        TEXT,                -- الرقم
  holder        TEXT,                -- المالك (اسم صاحب المحفظة/الحساب)
  active        INTEGER NOT NULL DEFAULT 1,
  created_by    TEXT NOT NULL,       -- مين أدخل الرقم (audit)
  created_at    TEXT NOT NULL,
  updated_by    TEXT,
  updated_at    TEXT
, "note" TEXT);
-- table: pay_sched_history
CREATE TABLE IF NOT EXISTS pay_sched_history (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, by_user TEXT, deposit REAL, after_load REAL, before_unload REAL, note TEXT);
-- table: pay_transfer_accounts
CREATE TABLE IF NOT EXISTS pay_transfer_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel TEXT NOT NULL, holder TEXT, bank TEXT, account_no TEXT, iban TEXT, address TEXT, note TEXT,
    active INTEGER NOT NULL DEFAULT 1, updated_by TEXT, updated_at TEXT, daily_limit REAL, monthly_limit REAL, used_today REAL, used_today_date TEXT, used_month REAL, used_month_key TEXT);
-- table: pay_transfer_cfg
CREATE TABLE IF NOT EXISTS pay_transfer_cfg (k TEXT PRIMARY KEY, v TEXT);
-- table: period_locks
CREATE TABLE IF NOT EXISTS period_locks(month TEXT PRIMARY KEY, locked_by TEXT, locked_at TEXT, note TEXT);
-- table: perm_grant
CREATE TABLE IF NOT EXISTS perm_grant (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,              -- owner | delegate
    username TEXT NOT NULL,
    screen TEXT NOT NULL,
    action TEXT NOT NULL,            -- view | edit | approve | *
    from_at TEXT,
    to_at TEXT,                      -- NULL = مفتوح
    granted_by TEXT,
    granted_at TEXT,
    revoked_at TEXT,
    reason TEXT
  );
-- table: perm_shadow
CREATE TABLE IF NOT EXISTS perm_shadow (
    route TEXT, screen TEXT, action TEXT, username TEXT, role TEXT, granted INTEGER,
    hits INTEGER DEFAULT 0, first_at TEXT, last_at TEXT,
    PRIMARY KEY(route, screen, action, username, granted));
-- table: person_links
CREATE TABLE IF NOT EXISTS person_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        person_code TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_code TEXT NOT NULL,
        role TEXT,
        created_at TEXT NOT NULL,
        UNIQUE(entity_type, entity_code)
    );
-- table: persons
CREATE TABLE IF NOT EXISTS persons (
        code TEXT PRIMARY KEY,
        kind TEXT NOT NULL DEFAULT 'فرد',
        name TEXT NOT NULL,
        national_id TEXT,
        phone TEXT,
        email TEXT,
        address TEXT,
        commercial_reg TEXT,
        tax_no TEXT,
        responsible_person_code TEXT,
        missing_national_id INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT
    , "id_is_placeholder" INTEGER DEFAULT 0);
-- table: phone_verify
CREATE TABLE IF NOT EXISTS phone_verify (user_id INTEGER PRIMARY KEY, phone TEXT NOT NULL, hash TEXT, expires INTEGER, attempts INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'requested', req_count INTEGER NOT NULL DEFAULT 1, req_window INTEGER NOT NULL, requested_at INTEGER NOT NULL, generated_at INTEGER, generated_by TEXT, sent_at INTEGER, sent_by TEXT, used_at INTEGER);
-- table: place_distances
CREATE TABLE IF NOT EXISTS place_distances (a_code TEXT NOT NULL, b_code TEXT NOT NULL, km REAL NOT NULL, minutes REAL, source TEXT, computed_at TEXT, duration_min REAL, truck_duration_min REAL, truck_empty_min REAL, truck_loaded_min REAL, PRIMARY KEY (a_code,b_code));
-- table: place_docs
CREATE TABLE IF NOT EXISTS place_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, place TEXT NOT NULL, kind TEXT, number TEXT, issuer TEXT, issued_at TEXT, expires_at TEXT, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT);
-- table: place_geo
CREATE TABLE IF NOT EXISTS place_geo (code TEXT PRIMARY KEY, name TEXT, lat REAL, lng REAL, geocode_source TEXT, confidence TEXT, provider TEXT, computed_at TEXT, name_ar TEXT, name_en TEXT);
-- table: places
CREATE TABLE IF NOT EXISTS places (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, kind TEXT, lat REAL, lng REAL, addr_desc TEXT, contact_name TEXT, contact_phone TEXT, work_hours TEXT, notes TEXT, active INTEGER DEFAULT 1, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, det_profile TEXT, "site_type" TEXT, "region" TEXT, "country" TEXT DEFAULT 'EG', is_test INTEGER NOT NULL DEFAULT 0, name_en TEXT);
-- table: plan_advisor
CREATE TABLE IF NOT EXISTS plan_advisor(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  advisor_code TEXT NOT NULL,
  stance TEXT,                   -- موافق | تحفظ | مرفوض | بانتظار
  opinion TEXT,
  source TEXT,                   -- ملف أو رقم رسالة
  at TEXT, by TEXT
);
-- table: plan_feature
CREATE TABLE IF NOT EXISTS plan_feature(
  item_id INTEGER NOT NULL,
  feature_code TEXT NOT NULL,    -- features.code (FM-xx)
  link_state TEXT NOT NULL DEFAULT 'مؤكد', -- مؤكد | مقترح
  created_at TEXT, created_by TEXT,
  PRIMARY KEY(item_id,feature_code)
);
-- table: plan_reviews
CREATE TABLE IF NOT EXISTS plan_reviews(       -- مراجعة البوست/القناة على 3 مراحل
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  stage TEXT NOT NULL,           -- pre (قبل الصياغة) | post (بعد الصياغة) | pub (بعد النشر)
  status TEXT NOT NULL DEFAULT 'لسه',  -- لسه | شغال | معتمد | مرفوض
  by TEXT, at TEXT, note TEXT,
  UNIQUE(item_id,stage)
);
-- table: plan_steps
CREATE TABLE IF NOT EXISTS plan_steps(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,      -- dev_plan.id
  no INTEGER NOT NULL,
  text TEXT NOT NULL,
  owner_code TEXT,               -- employees.code
  status TEXT NOT NULL DEFAULT 'لسه',   -- لسه | شغال | خلص
  due TEXT,
  proof_id INTEGER,              -- dev_plan_proof.id
  note TEXT,
  created_at TEXT, updated_at TEXT,
  UNIQUE(item_id,no)
);
-- table: plan_weights
CREATE TABLE IF NOT EXISTS plan_weights(
  k TEXT PRIMARY KEY,            -- revenue | legal | deps | effort | speed
  w REAL NOT NULL,               -- الوزن من 10
  label TEXT,
  updated_at TEXT, updated_by TEXT
);
-- table: pod_codes
CREATE TABLE IF NOT EXISTS pod_codes(op_code TEXT PRIMARY KEY, hash TEXT NOT NULL, salt TEXT NOT NULL, issued_at TEXT NOT NULL, expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used_at TEXT, issued_by TEXT);
-- table: pod_exceptions
CREATE TABLE IF NOT EXISTS pod_exceptions(op_code TEXT PRIMARY KEY, reason TEXT NOT NULL, granted_by TEXT NOT NULL, granted_at TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'المالك');
-- table: pod_holds
CREATE TABLE IF NOT EXISTS pod_holds (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  op           TEXT,
  attachment_id INTEGER,
  kind         TEXT NOT NULL,
  authority    TEXT,
  ref_no       TEXT,
  reason       TEXT,
  at           TEXT NOT NULL,
  by           TEXT,
  released_at  TEXT,
  released_by  TEXT
);
-- table: prayer_sent
CREATE TABLE IF NOT EXISTS prayer_sent (user_id INTEGER NOT NULL, day TEXT NOT NULL, ev TEXT NOT NULL, at TEXT, PRIMARY KEY(user_id, day, ev));
-- table: price_calibration
CREATE TABLE IF NOT EXISTS price_calibration (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, factor REAL, sinai_surcharge REAL, sample_routes INTEGER, median_before REAL, median_after REAL, within15_before INTEGER, within15_after INTEGER, note TEXT);
-- table: price_list_items
CREATE TABLE IF NOT EXISTS price_list_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES price_lists(id),
  source_seq INTEGER NOT NULL,
  destination TEXT NOT NULL,
  destination_place TEXT,
  category TEXT,
  size_condition TEXT,
  price REAL NOT NULL,
  currency TEXT,
  unit TEXT,
  unit_basis TEXT,
  unit_source TEXT,
  unit_conflict TEXT,
  needs_confirm INTEGER NOT NULL DEFAULT 0,
  confirm_reason TEXT,
  terms TEXT,
  source_image TEXT,
  source_sheet TEXT,
  dedupe_key TEXT UNIQUE NOT NULL,
  import_batch TEXT,
  created_at TEXT
, source_raw TEXT, origin TEXT);
-- table: price_lists
CREATE TABLE IF NOT EXISTS price_lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  company TEXT,
  list_date TEXT,
  origin TEXT,
  currency TEXT,
  pricing_basis TEXT,
  source_doc TEXT,
  source_sheet TEXT,
  import_batch TEXT,
  superseded_by TEXT,
  created_at TEXT
, type TEXT, fuel_indexed INTEGER DEFAULT 1);
-- table: price_log
CREATE TABLE IF NOT EXISTS price_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, side TEXT NOT NULL, kind TEXT NOT NULL, party TEXT, party_name TEXT, offer TEXT, ref TEXT, from_place TEXT, to_place TEXT, cargo TEXT, tons REAL, trucks INTEGER, price REAL NOT NULL, basis TEXT, per_truck REAL, per_ton REAL, via TEXT, by TEXT, final INTEGER DEFAULT 0, currency TEXT, truck TEXT);
-- table: price_suggestions
CREATE TABLE IF NOT EXISTS price_suggestions (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, ref TEXT, from_code TEXT, to_code TEXT, km_road REAL, tons REAL, suggested_price REAL, actual_price REAL, ratio REAL, note TEXT, engine TEXT, computed_at TEXT);
-- table: proj_tasks
CREATE TABLE IF NOT EXISTS proj_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL, area TEXT NOT NULL, status TEXT NOT NULL, owner TEXT NOT NULL,
  note TEXT, created_at TEXT, updated_at TEXT);
-- table: projects
CREATE TABLE IF NOT EXISTS "projects" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"manager" TEXT,"status" TEXT,"due" TEXT,"details" TEXT,"created_by_name" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, client TEXT);
-- table: public_reports
CREATE TABLE IF NOT EXISTS public_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT, name TEXT, phone TEXT, type TEXT, operation TEXT, place TEXT, details TEXT, status TEXT, note TEXT, incident_code TEXT, ip TEXT, ua TEXT, created_at TEXT, reviewed_by TEXT, reviewed_at TEXT);
-- table: push_keys
CREATE TABLE IF NOT EXISTS push_keys (id INTEGER PRIMARY KEY, public TEXT NOT NULL, private TEXT NOT NULL, created_at TEXT);
-- table: push_subs
CREATE TABLE IF NOT EXISTS push_subs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, endpoint TEXT UNIQUE NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, ua TEXT, created_at TEXT, last_ok TEXT, last_err TEXT, fails INTEGER DEFAULT 0);
-- table: push_tokens
CREATE TABLE IF NOT EXISTS push_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token TEXT UNIQUE NOT NULL, platform TEXT, ua TEXT, created_at TEXT, last_ok TEXT, last_err TEXT, fails INTEGER DEFAULT 0);
-- table: pw_audit
CREATE TABLE IF NOT EXISTS pw_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, pid INTEGER, ip TEXT, user_id INTEGER, username TEXT, old_prefix TEXT, new_prefix TEXT, salt_changed INTEGER, src TEXT);
-- table: pw_email_req
CREATE TABLE IF NOT EXISTS pw_email_req (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, email TEXT NOT NULL, phone TEXT, ip TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', decided_by TEXT, decided_at TEXT);
-- table: pw_reset
CREATE TABLE IF NOT EXISTS pw_reset (user_id INTEGER PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL, req_count INTEGER NOT NULL DEFAULT 1, req_window INTEGER NOT NULL, verified INTEGER NOT NULL DEFAULT 0, rtoken TEXT, csalt TEXT);
-- table: rate_hits
CREATE TABLE IF NOT EXISTS rate_hits(bucket TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
-- table: rate_rfq_log
CREATE TABLE IF NOT EXISTS rate_rfq_log (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, ip TEXT, phone TEXT, ref TEXT, created_at INTEGER NOT NULL, lead_code TEXT);
-- table: rec_requests
CREATE TABLE IF NOT EXISTS rec_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, asked_by TEXT, client TEXT, cargo TEXT, tons REAL, from_place TEXT, to_place TEXT, trucks_count INTEGER, no_result_reason TEXT, chosen TEXT, no_choice_reason TEXT, decided_at TEXT, note TEXT);
-- table: recovery_locks
CREATE TABLE IF NOT EXISTS recovery_locks (user_id INTEGER PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, lock_until INTEGER, last_at TEXT);
-- table: ref_price_items
CREATE TABLE IF NOT EXISTS ref_price_items (
  ref_id        INTEGER PRIMARY KEY,
  src_item_id   INTEGER NOT NULL UNIQUE,
  src_list_id   INTEGER NOT NULL,
  src_list_code TEXT    NOT NULL,
  src_list_name TEXT    NOT NULL,
  source_seq    INTEGER,
  destination   TEXT    NOT NULL,
  destination_place TEXT,
  category      TEXT,
  size_condition TEXT,
  price         REAL    NOT NULL,
  currency      TEXT,
  unit          TEXT,
  unit_basis    TEXT,
  unit_source   TEXT,
  unit_conflict TEXT,
  needs_confirm INTEGER,
  confirm_reason TEXT,
  terms         TEXT,
  source_image  TEXT,
  source_sheet  TEXT,
  dedupe_key    TEXT,
  import_batch  TEXT,
  created_at    TEXT,
  origin        TEXT,
  source_raw    TEXT,
  reason        TEXT    NOT NULL,
  marked_at     TEXT    NOT NULL,
  marked_by     TEXT    NOT NULL,
  decision_ref  TEXT    NOT NULL
);
-- table: ref_prices
CREATE TABLE IF NOT EXISTS ref_prices (
  ref_id        INTEGER PRIMARY KEY,
  src_log_id    INTEGER NOT NULL UNIQUE,
  client        TEXT    NOT NULL,
  quote_ref     TEXT,
  quote_date    TEXT,
  from_place    TEXT,
  to_place      TEXT,
  truck         TEXT,
  price         REAL    NOT NULL,
  unit          TEXT,
  currency      TEXT,
  currency_source TEXT,
  source_doc    TEXT,
  note          TEXT    NOT NULL,
  created_at    TEXT    NOT NULL
);
-- table: ref_seq
CREATE TABLE IF NOT EXISTS ref_seq (kind TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0);
-- table: referral_codes
CREATE TABLE IF NOT EXISTS referral_codes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, phone TEXT, agent TEXT, status TEXT NOT NULL DEFAULT 'issued', issued_by TEXT, issued_at TEXT, expires_at TEXT, used_at TEXT, used_phone TEXT, note TEXT);
-- table: referral_log
CREATE TABLE IF NOT EXISTS referral_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, action TEXT, code TEXT, user_id INTEGER, referrer_user INTEGER, detail TEXT);
-- table: registered_devices
CREATE TABLE IF NOT EXISTS registered_devices (user_id INTEGER NOT NULL, did TEXT NOT NULL, label TEXT, ua TEXT, ip TEXT, first_seen INTEGER, last_seen INTEGER, status TEXT NOT NULL DEFAULT 'approved', approved_by TEXT, approved_at INTEGER, confirmed INTEGER NOT NULL DEFAULT 0, confirmed_at INTEGER, attempts INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(user_id, did));
-- table: rent_bills
CREATE TABLE IF NOT EXISTS "rent_bills" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"operation" TEXT,"from_date" TEXT,"to_date" TEXT,"qty" REAL,"c_rate" REAL,"vat" TEXT,"vat_by" TEXT,"vat_at" TEXT,"s_rate" REAL,"doc_no" TEXT,"notes" TEXT,"review" TEXT,"reported_by" TEXT,"review_by" TEXT,"review_at" TEXT,"review_note" TEXT,"void" TEXT,"void_reason" TEXT,"void_by" TEXT,"void_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "vat_base_mode" TEXT);
-- table: repair_payments
CREATE TABLE IF NOT EXISTS repair_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, driver_code TEXT, truck_code TEXT, date TEXT, workshop TEXT, description TEXT, amount REAL, status TEXT, created_at TEXT, paid_amount REAL DEFAULT 0, "truck" TEXT, "by_kind" TEXT, "by_code" TEXT, "void" INTEGER DEFAULT 0);
-- table: request_expenses
CREATE TABLE IF NOT EXISTS request_expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, offer_code TEXT, kind TEXT, bearer TEXT, amount REAL, created_at TEXT);
-- table: rewards
CREATE TABLE IF NOT EXISTS rewards (id INTEGER PRIMARY KEY AUTOINCREMENT, referrer_user INTEGER NOT NULL, referrer_name TEXT, code TEXT, referred_user INTEGER NOT NULL, referred_kind TEXT, referred_code TEXT, trip TEXT, amount REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'eligible', note TEXT, created_at TEXT, decided_at TEXT, decided_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: room_files
CREATE TABLE IF NOT EXISTS room_files(
      id INTEGER PRIMARY KEY AUTOINCREMENT, folder INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL,
      mime TEXT, size INTEGER NOT NULL DEFAULT 0, stored TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, created_by TEXT);
-- table: room_folders
CREATE TABLE IF NOT EXISTS room_folders(
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, parent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, created_by TEXT);
-- table: room_grants
CREATE TABLE IF NOT EXISTS room_grants(
      username TEXT PRIMARY KEY, user_id INTEGER, granted_by TEXT, at TEXT NOT NULL);
-- table: room_log
CREATE TABLE IF NOT EXISTS room_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL, target TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '', ip TEXT);
-- table: room_notes
CREATE TABLE IF NOT EXISTS room_notes(
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT);
-- table: sales_places
CREATE TABLE IF NOT EXISTS sales_places (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT, created_by TEXT, UNIQUE(kind, name));
-- table: sales_quotes
CREATE TABLE IF NOT EXISTS sales_quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, no TEXT UNIQUE, brand TEXT NOT NULL, status TEXT NOT NULL, client TEXT, client_name TEXT NOT NULL, client_en TEXT, attn TEXT, date TEXT, validity INTEGER, cover1 TEXT, cover2 TEXT, lead_text TEXT, letter TEXT, terms TEXT, note TEXT, subtitle TEXT, lines TEXT NOT NULL, reason TEXT,
      created_at TEXT, created_by TEXT, created_name TEXT, updated_at TEXT, issued_at TEXT, issued_by TEXT, decided_at TEXT, decided_by TEXT, lead TEXT, info TEXT, offers TEXT, converted_at TEXT, converted_by TEXT, archived_at TEXT, archived_by TEXT);
-- table: saved_filters
CREATE TABLE IF NOT EXISTS saved_filters (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, entity TEXT NOT NULL, name TEXT NOT NULL, query TEXT NOT NULL, created_at TEXT, "shared_role" TEXT, "owner_name" TEXT);
-- table: screen_log
CREATE TABLE IF NOT EXISTS screen_log (id INTEGER PRIMARY KEY AUTOINCREMENT, screen TEXT, at TEXT, ex TEXT, change TEXT, by_who TEXT);
-- table: sec_confirm
CREATE TABLE IF NOT EXISTS sec_confirm (k TEXT PRIMARY KEY, by TEXT, at TEXT, note TEXT);
-- table: sec_platforms
CREATE TABLE IF NOT EXISTS sec_platforms (id TEXT PRIMARY KEY, label TEXT NOT NULL, required INTEGER NOT NULL DEFAULT 1, sort INTEGER DEFAULT 100, hint TEXT);
-- table: secret_access_log
CREATE TABLE IF NOT EXISTS secret_access_log(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, by TEXT, at TEXT, action TEXT, note TEXT);
-- table: secrets_registry
CREATE TABLE IF NOT EXISTS secrets_registry(name TEXT PRIMARY KEY, kind TEXT, present INTEGER DEFAULT 0, where_stored TEXT, last_used_by TEXT, last_used_at TEXT, note TEXT, updated_at TEXT, cls TEXT DEFAULT 'سري', enc INTEGER DEFAULT 0);
-- table: seq
CREATE TABLE IF NOT EXISTS seq (prefix TEXT PRIMARY KEY, n INTEGER);
-- table: sessions
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL, did TEXT, ua TEXT, ip TEXT, created INTEGER, last_seen INTEGER, demo INTEGER DEFAULT 0, active_party TEXT, active_role TEXT);
-- table: settings
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
-- table: settlement_signs
CREATE TABLE IF NOT EXISTS settlement_signs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, settlement INTEGER NOT NULL, side TEXT NOT NULL,
    user_id INTEGER, username TEXT, at TEXT, amount REAL, ip TEXT, note TEXT);
-- table: settlements
CREATE TABLE IF NOT EXISTS settlements (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, truck TEXT, owner_party TEXT, agent_party TEXT,
    amount REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'EGP',
    status TEXT NOT NULL DEFAULT 'بانتظار الطرفين',
    owner_signed_by TEXT, owner_signed_at TEXT, agent_signed_by TEXT, agent_signed_at TEXT,
    net_snapshot TEXT, agent_change_id INTEGER, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: share_sessions
CREATE TABLE IF NOT EXISTS share_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, user_id INTEGER, username TEXT, role TEXT, op TEXT,
    audience TEXT, status TEXT, started_at TEXT, last_ping_at TEXT,
    last_lat TEXT, last_lng TEXT, last_acc TEXT, pings INTEGER DEFAULT 0,
    stopped_at TEXT, stop_reason TEXT, is_test INTEGER DEFAULT 0);
-- table: share_views
CREATE TABLE IF NOT EXISTS share_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    share INTEGER NOT NULL, user_id INTEGER, at TEXT, lat TEXT, lng TEXT, acc TEXT, source TEXT);
-- table: shipment_events
CREATE TABLE IF NOT EXISTS shipment_events(id INTEGER PRIMARY KEY AUTOINCREMENT, op_code TEXT, at TEXT, kind TEXT, by_role TEXT, by_user TEXT, doc_id INTEGER, note TEXT, source TEXT, truck TEXT, driver TEXT);
-- table: shortages
CREATE TABLE IF NOT EXISTS "shortages" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"status" TEXT,"operation" TEXT,"qty" REAL,"details" TEXT,"claim" REAL,"c_amount" REAL,"s_amount" REAL,"requested_by" TEXT,"decided_by" TEXT,"decided_at" TEXT,"decision_note" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);
-- table: signup_docs
CREATE TABLE IF NOT EXISTS signup_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, signup_id INTEGER NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL, note TEXT, stored TEXT, name TEXT, mime TEXT, size INTEGER, uploaded_at TEXT, decided_by TEXT, decided_at TEXT, requested_by TEXT, requested_at TEXT, optional INTEGER);
-- table: signup_requests
CREATE TABLE IF NOT EXISTS signup_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, signup_id INTEGER NOT NULL, from_place TEXT NOT NULL, to_place TEXT NOT NULL, cargo TEXT, tons REAL, trucks_needed INTEGER, notes TEXT, created_at TEXT, offer TEXT, status TEXT);
-- table: signups
CREATE TABLE IF NOT EXISTS signups (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, phone TEXT, contact TEXT, address TEXT, note TEXT, trucks_count INTEGER, status TEXT NOT NULL, created_at TEXT, decided_by TEXT, decided_at TEXT, reason TEXT, ref TEXT, ip TEXT, agent TEXT, is_test INTEGER NOT NULL DEFAULT 0, marketing_ok INTEGER DEFAULT 0, marketing_at TEXT, client_class TEXT, src_channel TEXT, referrer TEXT, utm TEXT, heard_from TEXT, "supplier_class" TEXT, "email" TEXT, "no_account" INTEGER);
-- table: site_events
CREATE TABLE IF NOT EXISTS site_events (day TEXT NOT NULL, ev TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, ev));
-- table: sso_used
CREATE TABLE IF NOT EXISTS sso_used(jti TEXT PRIMARY KEY, at INTEGER);
-- table: stage_overrides
CREATE TABLE IF NOT EXISTS stage_overrides (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_code TEXT NOT NULL, stage TEXT NOT NULL, reason TEXT NOT NULL,
    by_user TEXT, role TEXT, at TEXT NOT NULL, created_at TEXT NOT NULL);
-- table: suggestions
CREATE TABLE IF NOT EXISTS suggestions (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT, party TEXT, party_name TEXT,
  kind TEXT, title TEXT, details TEXT, status TEXT, owner TEXT, response TEXT, responded_at TEXT, created_by TEXT, created_at TEXT, updated_at TEXT);
-- table: supplier_change_requests
CREATE TABLE IF NOT EXISTS "supplier_change_requests" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "truck" TEXT,"new_supplier" TEXT,"reason" TEXT,"old_supplier" TEXT,"status" TEXT,"decided_by" TEXT,"decided_at" TEXT,"requested_by" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, settle_required INTEGER, settle_snapshot TEXT, settle_id INTEGER, settled_at TEXT);
-- table: supplier_quotes
CREATE TABLE IF NOT EXISTS supplier_quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, offer TEXT NOT NULL, supplier TEXT NOT NULL, status TEXT NOT NULL, note_out TEXT, deadline TEXT, requested_by TEXT, requested_name TEXT, requested_at TEXT, reminders INTEGER DEFAULT 0, reminded_at TEXT, seen_at TEXT,
      price REAL, basis TEXT, trucks INTEGER, available_date TEXT, note TEXT, replied_at TEXT, updated_at TEXT, replied_by TEXT, via TEXT, rounds INTEGER DEFAULT 0, history TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT, client_price REAL, commission_pct REAL, take INTEGER, accepted_at TEXT, accepted_via TEXT, cancel_until TEXT, withdrawn_at TEXT, withdraw_note TEXT, client_notified_at TEXT, client_notified_by TEXT, target REAL, target_at TEXT, target_by TEXT, agreed INTEGER DEFAULT 0, confirm_at TEXT, confirm_by TEXT, lapsed_at TEXT, valid_until TEXT, client_counter REAL, counter_at TEXT, "client_remind_at" TEXT);
-- table: sys_decisions
CREATE TABLE IF NOT EXISTS sys_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, decided_on TEXT NOT NULL, msg_no TEXT, source TEXT NOT NULL, title TEXT NOT NULL UNIQUE, details TEXT, area TEXT, patch TEXT, status TEXT NOT NULL DEFAULT 'ساري', superseded_by INTEGER, created_by TEXT, created_at TEXT, code TEXT, decider TEXT, impact TEXT, lifecycle TEXT, parent_code TEXT, entry_type TEXT DEFAULT 'قرار جديد', amend_reason TEXT);
-- table: sys_flags
CREATE TABLE IF NOT EXISTS sys_flags (k TEXT PRIMARY KEY, v TEXT, by_user TEXT, at TEXT, note TEXT);
-- table: task
CREATE TABLE IF NOT EXISTS task (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT NOT NULL, dept TEXT,
    status TEXT DEFAULT 'مخطط', owner TEXT DEFAULT 'مش متحدد', priority INTEGER DEFAULT 5,
    decision TEXT, proof TEXT, phase INTEGER DEFAULT 1, docs INTEGER DEFAULT 0, docs_at TEXT,
    created_at TEXT, updated_at TEXT);
-- table: task_assign
CREATE TABLE IF NOT EXISTS task_assign (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, task TEXT, who TEXT, by_who TEXT,
    at TEXT, until TEXT, ended_at TEXT, note TEXT);
-- table: task_handoffs
CREATE TABLE IF NOT EXISTS task_handoffs(id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL, from_dept TEXT, to_dept TEXT, from_party TEXT, to_party TEXT, state TEXT NOT NULL, reason TEXT, at TEXT, created_at TEXT);
-- table: task_log
CREATE TABLE IF NOT EXISTS task_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, task TEXT NOT NULL, at TEXT, by_who TEXT,
    kind TEXT, before TEXT, after TEXT, note TEXT, needs_review INTEGER DEFAULT 0);
-- table: task_review
CREATE TABLE IF NOT EXISTS task_review (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, task_id INTEGER, task_code TEXT, reviewer TEXT, checklist_result TEXT, note TEXT, by_user TEXT);
-- table: tasks
CREATE TABLE IF NOT EXISTS "tasks" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "title" TEXT,"project" TEXT,"assignee" TEXT,"due" TEXT,"priority" TEXT,"status" TEXT,"needs_approval" TEXT,"related" TEXT,"details" TEXT,"result" TEXT,"requested_by" TEXT,"done_at" TEXT,"approved_by" TEXT,"approved_at" TEXT,"approval_note" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, kind TEXT, plan_item TEXT, plan_label TEXT, link_state TEXT, "place_id" TEXT, pct INTEGER DEFAULT 0, dept TEXT, handoff_dept TEXT, handoff_state TEXT, decision_id INTEGER, proof_url TEXT, proof_at TEXT, late_at TEXT, "scope" TEXT, "operation" TEXT, "party" TEXT, reject_reason TEXT, "auto_key" TEXT, "req_text" TEXT, "sec_audience" TEXT, "sec_sensitive" TEXT, "sec_level" TEXT, "close_criteria" TEXT, "origin_source" TEXT, "origin_ref" TEXT, "target_output" TEXT, "target_receiver" TEXT, "proof_kind" TEXT, "reviewer_name" TEXT, "reviewed_at" TEXT, "checklist_result" TEXT, "review_note" TEXT, "review_state" TEXT);
-- table: tax_payments
CREATE TABLE IF NOT EXISTS "tax_payments" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"kind" TEXT,"period" TEXT,"amount" REAL,"currency" TEXT,"method" TEXT,"ref_no" TEXT,"notes" TEXT,"void" TEXT,"void_reason" TEXT,"void_by" TEXT,"void_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, review TEXT, review_by TEXT, review_at TEXT, review_note TEXT);
-- table: test_creds
CREATE TABLE IF NOT EXISTS test_creds (username TEXT PRIMARY KEY, password TEXT, role TEXT, name TEXT, note TEXT, status TEXT NOT NULL DEFAULT 'active', updated_by TEXT, updated_at INTEGER);
-- table: test_row_marks
CREATE TABLE IF NOT EXISTS test_row_marks (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,   -- رقم العلامة
  tbl       TEXT    NOT NULL,                    -- اسم الجدول اللي فيه الصف
  row_id    INTEGER NOT NULL,                    -- رقم الصف (عمود id)
  row_code  TEXT,                                -- كود الصف وقت التعليم (للقراءة بس، مش مفتاح)
  marked_by TEXT    NOT NULL,                    -- مين علّم
  marked_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),  -- إمتى
  reason    TEXT    NOT NULL,                    -- السبب
  UNIQUE (tbl, row_id)                           -- الصف يتعلّم مرة واحدة
);
-- table: tg_link_code
CREATE TABLE IF NOT EXISTS tg_link_code (chat_id TEXT PRIMARY KEY, phone TEXT NOT NULL, party_code TEXT NOT NULL, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, gens INTEGER NOT NULL DEFAULT 1, window_start INTEGER NOT NULL, created_at INTEGER NOT NULL);
-- table: track_links
CREATE TABLE IF NOT EXISTS track_links (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, operation TEXT NOT NULL, created_at TEXT, created_by TEXT, revoked INTEGER DEFAULT 0, first_at TEXT, last_at TEXT, wtoken TEXT);
-- table: track_points
CREATE TABLE IF NOT EXISTS track_points (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, acc REAL, speed REAL, ts INTEGER NOT NULL, unverified INTEGER DEFAULT 0);
-- table: trailer_types
CREATE TABLE IF NOT EXISTS trailer_types (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name_ar TEXT NOT NULL, name_en TEXT, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT, "descr" TEXT);
-- table: trailers
CREATE TABLE IF NOT EXISTS "trailers" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "plate" TEXT,"type" TEXT,"status" TEXT,"supplier" TEXT,"owner" TEXT,"tons" REAL,"axles" REAL,"chassis" TEXT,"year" REAL,"len_m" REAL,"width_m" REAL,"height_m" REAL,"license_exp" TEXT,"insurance_exp" TEXT,"notes" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER DEFAULT NULL);
-- table: translit_cache
CREATE TABLE IF NOT EXISTS translit_cache (ar TEXT PRIMARY KEY, en TEXT NOT NULL, source TEXT, hits INTEGER NOT NULL DEFAULT 0, created_at TEXT);
-- table: treasuries
CREATE TABLE IF NOT EXISTS treasuries (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  code            TEXT,
  name            TEXT,
  kind            TEXT,
  currency        TEXT,
  active          TEXT DEFAULT 'نعم',
  opening_balance REAL DEFAULT 0
);
-- table: trip_chat
CREATE TABLE IF NOT EXISTS trip_chat (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    username TEXT NOT NULL,
    role TEXT NOT NULL,
    body TEXT NOT NULL,
    redacted INTEGER NOT NULL DEFAULT 0,
    quick INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'msg', group_id INTEGER NOT NULL DEFAULT 0);
-- table: trip_chat_files
CREATE TABLE IF NOT EXISTS trip_chat_files (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, op TEXT NOT NULL, stored TEXT NOT NULL, thumb TEXT, mime TEXT, size INTEGER, created_at TEXT NOT NULL, source TEXT, shot_at TEXT, lat REAL, lng REAL, sha256 TEXT);
-- table: trip_chat_grants
CREATE TABLE IF NOT EXISTS trip_chat_grants (op TEXT NOT NULL, user_id INTEGER NOT NULL, by_user TEXT, at TEXT, PRIMARY KEY(op, user_id));
-- table: trip_chat_group_members
CREATE TABLE IF NOT EXISTS trip_chat_group_members (group_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role TEXT NOT NULL, added_at TEXT NOT NULL, PRIMARY KEY(group_id, user_id));
-- table: trip_chat_groups
CREATE TABLE IF NOT EXISTS trip_chat_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, name TEXT NOT NULL, created_by INTEGER NOT NULL, created_at TEXT NOT NULL, closed_at TEXT, kind TEXT NOT NULL DEFAULT 'custom');
-- table: trip_chat_read
CREATE TABLE IF NOT EXISTS trip_chat_read (op TEXT NOT NULL, user_id INTEGER NOT NULL, last_id INTEGER NOT NULL DEFAULT 0, at TEXT, PRIMARY KEY(op, user_id));
-- table: trip_chat_seen
CREATE TABLE IF NOT EXISTS trip_chat_seen (chat_id INTEGER NOT NULL, op TEXT NOT NULL, user_id INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY(chat_id, user_id));
-- table: trip_combination
CREATE TABLE IF NOT EXISTS trip_combination (
    id INTEGER PRIMARY KEY AUTOINCREMENT, trip TEXT NOT NULL, tractor TEXT NOT NULL, trailer TEXT,
    attached_at TEXT, detached_at TEXT, attached_by TEXT, detached_by TEXT, detach_reason TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: trip_ratings
CREATE TABLE IF NOT EXISTS trip_ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    side TEXT NOT NULL,
    rater_code TEXT NOT NULL,
    ratee_side TEXT NOT NULL,
    ratee_code TEXT NOT NULL,
    stars INTEGER NOT NULL,
    tags TEXT,
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT,
    edits INTEGER NOT NULL DEFAULT 0,
    user_id INTEGER,
    username TEXT,
    ip TEXT,
    ua TEXT,
    case_code TEXT,
    hidden INTEGER NOT NULL DEFAULT 0,
    UNIQUE(operation, side)
  );
-- table: truck_agent_links
CREATE TABLE IF NOT EXISTS truck_agent_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, agent_party TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'ملك غيره', status TEXT NOT NULL DEFAULT 'مطلوب',
    requested_by_side TEXT, requested_by_user TEXT, requested_at TEXT,
    decided_by_user TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: truck_agents
CREATE TABLE IF NOT EXISTS truck_agents (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, agent TEXT, party TEXT, status TEXT, created_at TEXT, decided_at TEXT);
-- table: truck_authority
CREATE TABLE IF NOT EXISTS truck_authority (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    truck TEXT NOT NULL UNIQUE,
    managed_by_user INTEGER,
    managed_since TEXT,
    basis TEXT DEFAULT 'none',
    verified INTEGER DEFAULT 0,
    state TEXT DEFAULT 'unverified',
    verified_by TEXT,
    verified_at TEXT,
    account_name TEXT,
    licence_name TEXT,
    name_state TEXT,
    poa_doc_id INTEGER,
    poa_notary TEXT,
    poa_scope TEXT,
    poa_number TEXT,
    poa_agent_code TEXT,
    note TEXT,
    updated_at TEXT);
-- table: truck_doc_status
CREATE TABLE IF NOT EXISTS truck_doc_status (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    truck TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL,
    doc_id INTEGER, reason TEXT, reviewed_by TEXT, reviewed_at TEXT,
    UNIQUE(truck, kind));
-- table: truck_licences
CREATE TABLE IF NOT EXISTS truck_licences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    truck TEXT NOT NULL,
    number TEXT, issued_at TEXT, expires_at TEXT,
    gvw_kg INTEGER, payload_kg INTEGER, tare_tons REAL,
    axle_config TEXT,
    doc_id INTEGER,
    status TEXT NOT NULL DEFAULT 'none',
    reject_reason TEXT,
    uploaded_by TEXT, uploaded_at TEXT,
    reviewed_by TEXT, reviewed_at TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    is_test INTEGER DEFAULT 0,
    created_at TEXT, updated_at TEXT, gvw_diff_kg INTEGER, gvw_warning TEXT);
-- table: truck_manager_links
CREATE TABLE IF NOT EXISTS truck_manager_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, manager_party TEXT, manager_user_id INTEGER,
    manager_name TEXT, scope TEXT NOT NULL DEFAULT 'both', status TEXT NOT NULL DEFAULT 'نشط',
    granted_by TEXT, granted_at TEXT, revoked_by TEXT, revoked_at TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: truck_managers
CREATE TABLE IF NOT EXISTS truck_managers(truck_code TEXT NOT NULL, kind TEXT NOT NULL, party TEXT NOT NULL, added_by TEXT, added_at TEXT);
-- table: truck_owner_links
CREATE TABLE IF NOT EXISTS truck_owner_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, owner_party TEXT NOT NULL,
    share_pct REAL NOT NULL DEFAULT 100, status TEXT NOT NULL DEFAULT 'مطلوب',
    requested_by_side TEXT, requested_by_user TEXT, requested_at TEXT,
    decided_by_user TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- table: truck_poa
CREATE TABLE IF NOT EXISTS truck_poa (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    truck TEXT NOT NULL,
    doc_id INTEGER,
    notary TEXT,
    scope TEXT NOT NULL,
    number TEXT,
    granted_by TEXT,
    agent_code TEXT,
    note TEXT,
    created_at TEXT,
    created_by TEXT);
-- table: trucks
-- 2026-12-16 (قرار محمد): "license_exp" زيادة عن لقطة برود — بتكتبه شاشة رفع الرخصة (licinput.js). القواعد الموجودة: migrations/2026-12-16-trucks-license_exp.sql
CREATE TABLE IF NOT EXISTS "trucks" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "head_plate" TEXT,"trailer" TEXT,"type" TEXT,"status" TEXT,"brand" TEXT,"model" TEXT,"year" REAL,"color" TEXT,"chassis" TEXT,"motor" TEXT,"tons" REAL,"axles" REAL,"len_m" REAL,"width_m" REAL,"height_m" REAL,"owner1" TEXT,"owner2" TEXT,"supplier" TEXT,"ops_emp" TEXT,"license_unit" TEXT,"head_exp" TEXT,"insurance_exp" TEXT,"gps" TEXT,"gps_no" TEXT,"join_date" TEXT,"notes" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "eq_salab" REAL, "eq_tarp" REAL, "eq_chains" REAL, "agent" TEXT, "body_type" TEXT, "base_place" TEXT, "owner_phone" TEXT, "owner_name" TEXT, "traffic_dept" TEXT, "license_start" TEXT, "license_owner_name" TEXT, "poa_state" TEXT, "cool_brand" TEXT, "cool_no" TEXT, "work_areas" TEXT, "safety" TEXT, "expense_cap" REAL, "is_archived" INTEGER DEFAULT 0, plate_needs_review TEXT, axle_config TEXT, "tare_tons" REAL, "payload_tons" REAL, "body_other" TEXT, empty_weight_ton REAL, "empty_kg" REAL, "gross_kg" REAL, "rated_capacity_ton" REAL, "needs_review" INTEGER DEFAULT 0, "head_exp_source" TEXT, "license_entered_by" TEXT, "license_entered_at" TEXT, "license_source" TEXT, "license_approved_by" TEXT, "license_approved_at" TEXT, "license_drive_file_id" TEXT, license_exp TEXT);
-- table: trusted_devices
CREATE TABLE IF NOT EXISTS trusted_devices (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, fp TEXT NOT NULL, expires INTEGER NOT NULL);
-- table: ui_lists
CREATE TABLE IF NOT EXISTS ui_lists (key TEXT PRIMARY KEY, title TEXT, items TEXT NOT NULL, updated_at TEXT);
-- table: upload_hashes
CREATE TABLE IF NOT EXISTS upload_hashes (sha256 TEXT NOT NULL, owner TEXT NOT NULL, entity TEXT, ref_code TEXT, attachment_id INTEGER, at TEXT NOT NULL, PRIMARY KEY(sha256, owner));
-- table: user_guide_state
CREATE TABLE IF NOT EXISTS user_guide_state (user_id INTEGER NOT NULL, role TEXT NOT NULL, step_id TEXT NOT NULL, status TEXT NOT NULL, updated_at TEXT, PRIMARY KEY (user_id, role, step_id));
-- table: user_recovery_codes
CREATE TABLE IF NOT EXISTS user_recovery_codes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, hash TEXT NOT NULL, salt TEXT NOT NULL, batch TEXT NOT NULL, created_at TEXT NOT NULL, used_at TEXT, used_ip TEXT);
-- table: users
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, name TEXT, role TEXT NOT NULL, salt TEXT, hash TEXT, active INTEGER DEFAULT 1, employee TEXT, created_at TEXT, totp_secret TEXT, totp_enabled INTEGER DEFAULT 0, totp_recovery TEXT, totp_last INTEGER, party TEXT, perms TEXT, must_change INTEGER DEFAULT 0, last_login TEXT, phone TEXT, email TEXT, google_sub TEXT, prefs TEXT, hr_officer INTEGER DEFAULT 0, twofa_grace TEXT, review_account INTEGER DEFAULT 0, twofa_off_at TEXT, twofa_off_by TEXT, twofa_off_reason TEXT, phone_verified INTEGER NOT NULL DEFAULT 0, pv_grace TEXT, person_code TEXT, extra_roles TEXT, email_verified INTEGER DEFAULT 0, "twofa_grace_by" TEXT, "is_archived" INTEGER DEFAULT 0, "closed_at" TEXT, "anonymized_at" TEXT, "is_super" INTEGER DEFAULT 0, "my_code" TEXT, "ref_code" TEXT, "referrer_user" INTEGER, updated_at TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, twofa_enroll_required INTEGER DEFAULT 0, twofa_enroll_set_at TEXT);
-- table: vault_gate_audit
CREATE TABLE IF NOT EXISTS vault_gate_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, username TEXT, ip TEXT, action TEXT, note TEXT);
-- table: vault_gate_fails
CREATE TABLE IF NOT EXISTS vault_gate_fails(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, ip TEXT, username TEXT, kind TEXT);
-- table: vault_gate_sessions
CREATE TABLE IF NOT EXISTS vault_gate_sessions(token TEXT PRIMARY KEY, user_id INTEGER, created_at TEXT, expires_at TEXT);
-- table: webauthn_chal
CREATE TABLE IF NOT EXISTS webauthn_chal (
    key TEXT PRIMARY KEY,
    user_id INTEGER,
    challenge TEXT NOT NULL,
    expires INTEGER NOT NULL,
    kind TEXT NOT NULL
  );
-- table: webauthn_creds
CREATE TABLE IF NOT EXISTS webauthn_creds (
    credential_id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    public_key BLOB NOT NULL,
    sign_count INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    device_label TEXT,
    created_at TEXT NOT NULL,
    last_used TEXT
  );
-- table: weigh_parts
CREATE TABLE IF NOT EXISTS weigh_parts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, side TEXT NOT NULL, seq INTEGER,
    gross REAL, tare REAL, net REAL, photo INTEGER, at TEXT, by TEXT, created_at TEXT, "mode" TEXT, "units" INTEGER);
-- table: weigh_tickets
CREATE TABLE IF NOT EXISTS weigh_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL UNIQUE, offer TEXT, client TEXT, driver TEXT,
    tol REAL, load_weight REAL, unload_weight REAL, weight_diff REAL, allowed REAL,
    load_photo INTEGER, unload_photo INTEGER, load_at TEXT, unload_at TEXT, load_by TEXT, unload_by TEXT,
    state TEXT NOT NULL DEFAULT '', requested_at TEXT,
    client_decision TEXT, client_at TEXT, client_by TEXT, client_note TEXT,
    ops_decision TEXT, ops_at TEXT, ops_by TEXT, ops_note TEXT, auto_at TEXT,
    created_at TEXT, updated_at TEXT, scale_ticket_no TEXT, scale_at TEXT, scale_place TEXT, scale_photo TEXT, scale_proposed_net_kg REAL, scale_proposed_by TEXT, scale_proposed_reason TEXT, scale_proposed_photo TEXT, scale_dispute_state TEXT, scale_driver_note TEXT, scale_driver_at TEXT, scale_driver_by TEXT);
-- table: weigh_verify
CREATE TABLE IF NOT EXISTS weigh_verify (
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL,
    note TEXT, status TEXT NOT NULL DEFAULT 'مفتوح', by TEXT, at TEXT,
    decision TEXT, decision_note TEXT, decided_by TEXT, decided_at TEXT);
-- index: action_geo_ent
CREATE INDEX IF NOT EXISTS action_geo_ent ON action_geo(entity, entity_id);
-- index: action_geo_rid
CREATE INDEX IF NOT EXISTS action_geo_rid ON action_geo(request_id);
-- index: action_geo_user
CREATE INDEX IF NOT EXISTS action_geo_user ON action_geo(user_id, at DESC);
-- index: action_log_at
CREATE INDEX IF NOT EXISTS action_log_at ON action_log(at DESC);
-- index: action_log_entity
CREATE INDEX IF NOT EXISTS action_log_entity ON action_log(entity, entity_id, at DESC);
-- index: action_log_item
CREATE INDEX IF NOT EXISTS action_log_item ON action_log(item_code, at DESC);
-- index: action_log_user
CREATE INDEX IF NOT EXISTS action_log_user ON action_log(username, at DESC);
-- index: activities_due
CREATE INDEX IF NOT EXISTS activities_due ON activities(notified_at, remind_at);
-- index: activities_ref
CREATE INDEX IF NOT EXISTS activities_ref ON activities(ref_e, ref_code);
-- index: admin_login_at
CREATE INDEX IF NOT EXISTS admin_login_at ON admin_login_log(at);
-- index: agent_notifs_uniq
CREATE UNIQUE INDEX IF NOT EXISTS agent_notifs_uniq ON agent_notifications(agent_code, task_id, type);
-- index: agent_payouts_a
CREATE INDEX IF NOT EXISTS agent_payouts_a ON agent_payouts(agent);
-- index: agent_todos_key
CREATE INDEX IF NOT EXISTS agent_todos_key ON agent_todos(agent_key);
-- index: alog_failures_at
CREATE INDEX IF NOT EXISTS alog_failures_at ON alog_failures(at DESC);
-- index: api_audit_k
CREATE INDEX IF NOT EXISTS api_audit_k ON api_audit(key_id, id);
-- index: api_hook_log_h
CREATE INDEX IF NOT EXISTS api_hook_log_h ON api_hook_log(hook, id);
-- index: archive_log_tbl
CREATE INDEX IF NOT EXISTS archive_log_tbl ON archive_log(tbl, at);
-- index: assist_use_day
CREATE INDEX IF NOT EXISTS assist_use_day ON assist_use_log(day, kind, user_id);
-- index: att_ref
CREATE INDEX IF NOT EXISTS att_ref ON attachments(entity, ref_code);
-- index: audit_ix
CREATE INDEX IF NOT EXISTS audit_ix ON audit(entity, code);
-- index: auth_tokens_user
CREATE INDEX IF NOT EXISTS auth_tokens_user ON auth_tokens(user_id, kind);
-- index: bol_pay_links_token
CREATE UNIQUE INDEX IF NOT EXISTS bol_pay_links_token ON bol_pay_links(pay_token);
-- index: bol_payments_bol
CREATE INDEX IF NOT EXISTS bol_payments_bol  ON bol_payments(bol_id, paid_at);
-- index: bol_payments_op
CREATE INDEX IF NOT EXISTS bol_payments_op   ON bol_payments(operation, paid_at);
-- index: bol_payments_ref
CREATE INDEX IF NOT EXISTS bol_payments_ref  ON bol_payments(ref);
-- index: bsl_stmt
CREATE INDEX IF NOT EXISTS bsl_stmt ON bank_statement_lines(statement_id);
-- index: caps_subject
CREATE INDEX IF NOT EXISTS caps_subject ON caps(subject, cap);
-- index: car_entries_truck
CREATE INDEX IF NOT EXISTS car_entries_truck ON car_entries(truck, date);
-- index: cash_plan_items_month
CREATE INDEX IF NOT EXISTS cash_plan_items_month ON cash_plan_items(start_month);
-- index: chain_log_truck
CREATE INDEX IF NOT EXISTS chain_log_truck ON chain_log(truck);
-- index: client_credits_party
CREATE INDEX IF NOT EXISTS client_credits_party ON client_credits(party_code);
-- index: client_credits_ref
CREATE UNIQUE INDEX IF NOT EXISTS client_credits_ref ON client_credits(ref) WHERE ref IS NOT NULL;
-- index: comments_ref
CREATE INDEX IF NOT EXISTS comments_ref ON comments(ref_e, ref_code);
-- index: convo_msg_u
CREATE INDEX IF NOT EXISTS convo_msg_u ON convo_msg(username, id);
-- index: dec_proofs_code
CREATE INDEX IF NOT EXISTS dec_proofs_code ON dec_proofs(dec_code);
-- index: deleted_rows_tbl
CREATE INDEX IF NOT EXISTS deleted_rows_tbl ON deleted_rows(tbl, code);
-- index: dev_doc_files_doc
CREATE INDEX IF NOT EXISTS dev_doc_files_doc ON dev_doc_files(doc_id);
-- index: dev_plan_hist_item
CREATE INDEX IF NOT EXISTS dev_plan_hist_item ON dev_plan_hist(item_id, id);
-- index: dev_plan_proof_plan
CREATE INDEX IF NOT EXISTS dev_plan_proof_plan ON dev_plan_proof(plan_id);
-- index: device_locs_did
CREATE INDEX IF NOT EXISTS device_locs_did ON device_locs(did, ts);
-- index: device_locs_usr
CREATE INDEX IF NOT EXISTS device_locs_usr ON device_locs(user_id, ts);
-- index: docl_subject
CREATE INDEX IF NOT EXISTS docl_subject ON doc_links(subject_type, subject_code);
-- index: document_access_at
CREATE INDEX IF NOT EXISTS document_access_at ON document_access(at);
-- index: document_access_doc
CREATE INDEX IF NOT EXISTS document_access_doc ON document_access(doc_id, id);
-- index: document_favorites_user
CREATE INDEX IF NOT EXISTS document_favorites_user ON document_favorites(username, doc_id);
-- index: documents_at
CREATE INDEX IF NOT EXISTS documents_at ON documents(uploaded_at);
-- index: documents_hash
CREATE INDEX IF NOT EXISTS documents_hash ON documents(sha256);
-- index: documents_section
CREATE INDEX IF NOT EXISTS documents_section ON documents(section, id);
-- index: domestic_routes_key
CREATE INDEX IF NOT EXISTS domestic_routes_key ON domestic_routes(from_key, to_key);
-- index: dr_code
CREATE INDEX IF NOT EXISTS dr_code ON deleted_rows(tbl, code);
-- index: dr_tbl
CREATE INDEX IF NOT EXISTS dr_tbl ON deleted_rows(tbl, at);
-- index: driver_invites_d
CREATE INDEX IF NOT EXISTS driver_invites_d ON driver_invites(driver, status);
-- index: driver_links_d
CREATE INDEX IF NOT EXISTS driver_links_d ON driver_links(driver, status);
-- index: driver_links_one_active_truck
CREATE UNIQUE INDEX IF NOT EXISTS driver_links_one_active_truck ON driver_links(truck) WHERE status='active';
-- index: driver_links_t
CREATE INDEX IF NOT EXISTS driver_links_t ON driver_links(truck, status);
-- index: driver_sos_open
CREATE INDEX IF NOT EXISTS driver_sos_open ON driver_sos(status);
-- index: driver_sos_points_sos
CREATE INDEX IF NOT EXISTS driver_sos_points_sos ON driver_sos_points(sos);
-- index: driver_unlinks_l
CREATE INDEX IF NOT EXISTS driver_unlinks_l ON driver_unlinks(link, status);
-- index: drivers_user_uq
CREATE UNIQUE INDEX IF NOT EXISTS drivers_user_uq ON drivers(user_id) WHERE user_id IS NOT NULL;
-- index: drv_sessions_op
CREATE INDEX IF NOT EXISTS drv_sessions_op ON drv_sessions(op);
-- index: drv_sessions_open
CREATE INDEX IF NOT EXISTS drv_sessions_open ON drv_sessions(user_id, status);
-- index: feature_proofs_f
CREATE INDEX IF NOT EXISTS feature_proofs_f ON feature_proofs(feature_id);
-- index: fin_permits_u
CREATE INDEX IF NOT EXISTS fin_permits_u ON fin_permits(username, capability, active);
-- index: geo_city_norm2
CREATE INDEX IF NOT EXISTS geo_city_norm2 ON geo_city(name_norm);
-- index: gl_entries_date
CREATE INDEX IF NOT EXISTS gl_entries_date ON gl_entries(entry_date);
-- index: gl_lines_entry
CREATE INDEX IF NOT EXISTS gl_lines_entry ON gl_lines(entry_id);
-- index: guide_events_u
CREATE INDEX IF NOT EXISTS guide_events_u ON guide_events(user_id, id);
-- index: guide_steps_r
CREATE INDEX IF NOT EXISTS guide_steps_r ON guide_steps(role, ord);
-- index: hr_adjust_em
CREATE INDEX IF NOT EXISTS hr_adjust_em ON hr_adjust(emp, month);
-- index: hr_att_em
CREATE INDEX IF NOT EXISTS hr_att_em ON hr_attendance(emp, day);
-- index: hr_leaves_em
CREATE INDEX IF NOT EXISTS hr_leaves_em ON hr_leaves(emp);
-- index: hr_payroll_em
CREATE INDEX IF NOT EXISTS hr_payroll_em ON hr_payroll(emp, month);
-- index: idx_aol_agent
CREATE INDEX IF NOT EXISTS idx_aol_agent ON agent_owner_links(agent, status);
-- index: idx_aol_party
CREATE INDEX IF NOT EXISTS idx_aol_party ON agent_owner_links(party, status);
-- index: idx_app_builds_key
CREATE INDEX IF NOT EXISTS idx_app_builds_key ON app_builds(app_key, id DESC);
-- index: idx_bol_payments_easykash_ref
CREATE UNIQUE INDEX IF NOT EXISTS idx_bol_payments_easykash_ref ON bol_payments(ref) WHERE created_by='easykash';
-- index: idx_car_truck
CREATE INDEX IF NOT EXISTS idx_car_truck ON car_entries(truck, void);
-- index: idx_decopin
CREATE INDEX IF NOT EXISTS idx_decopin ON decision_opinions(decision_id);
-- index: idx_decpath
CREATE INDEX IF NOT EXISTS idx_decpath ON decision_path(decision_id);
-- index: idx_dz_exec_tasks_date
CREATE INDEX IF NOT EXISTS idx_dz_exec_tasks_date ON dz_exec_tasks(task_date DESC);
-- index: idx_dz_exec_tasks_status
CREATE INDEX IF NOT EXISTS idx_dz_exec_tasks_status ON dz_exec_tasks(status);
-- index: idx_dz_installment_lines_plan
CREATE INDEX IF NOT EXISTS idx_dz_installment_lines_plan ON dz_installment_lines(plan_id, seq);
-- index: idx_dz_installments_status
CREATE INDEX IF NOT EXISTS idx_dz_installments_status ON dz_installments(status);
-- index: idx_dz_request_events_req
CREATE INDEX IF NOT EXISTS idx_dz_request_events_req ON dz_request_events(request_id, id);
-- index: idx_dz_requests_status
CREATE INDEX IF NOT EXISTS idx_dz_requests_status ON dz_requests(status);
-- index: idx_dz_requests_updated
CREATE INDEX IF NOT EXISTS idx_dz_requests_updated ON dz_requests(updated_at DESC);
-- index: idx_dz_social_user
CREATE INDEX IF NOT EXISTS idx_dz_social_user ON dz_social_links(user_key, status);
-- index: idx_rep_truck
CREATE INDEX IF NOT EXISTS idx_rep_truck ON repair_payments(truck, void);
-- index: idx_ta_agent
CREATE INDEX IF NOT EXISTS idx_ta_agent ON truck_agents(agent, status);
-- index: idx_ta_party
CREATE INDEX IF NOT EXISTS idx_ta_party ON truck_agents(party, status);
-- index: idx_ta_truck
CREATE INDEX IF NOT EXISTS idx_ta_truck ON truck_agents(truck, status);
-- index: installment_schedule_due
CREATE INDEX IF NOT EXISTS installment_schedule_due ON installment_schedule(due_date, status);
-- index: installment_schedule_plan
CREATE INDEX IF NOT EXISTS installment_schedule_plan ON installment_schedule(plan, seq);
-- index: intl_detention_key
CREATE INDEX IF NOT EXISTS intl_detention_key ON intl_detention(dest_key);
-- index: intl_rates_key
CREATE INDEX IF NOT EXISTS intl_rates_key ON intl_rates(dest_key, effective_date);
-- index: ix_audit_action_at
CREATE INDEX IF NOT EXISTS ix_audit_action_at         ON audit(action, at);
-- index: ix_audit_user_action
CREATE INDEX IF NOT EXISTS ix_audit_user_action       ON audit(user, action);
-- index: ix_client_transfers_op
CREATE INDEX IF NOT EXISTS ix_client_transfers_op ON client_transfers(operation);
-- index: ix_client_transfers_status
CREATE INDEX IF NOT EXISTS ix_client_transfers_status ON client_transfers(status);
-- index: ix_dar_status
CREATE INDEX IF NOT EXISTS ix_dar_status ON document_access_requests(status, expires_at);
-- index: ix_dev_plan_plan_id
CREATE INDEX IF NOT EXISTS ix_dev_plan_plan_id        ON dev_plan(plan_id);
-- index: ix_driver_contacts_op
CREATE INDEX IF NOT EXISTS ix_driver_contacts_op ON driver_contacts(operation);
-- index: ix_dse_received
CREATE INDEX IF NOT EXISTS ix_dse_received   ON driver_stage_events(received_at);
-- index: ix_dse_trip_stage
CREATE INDEX IF NOT EXISTS ix_dse_trip_stage ON driver_stage_events(trip_code, stage, captured_at);
-- index: ix_followups_party
CREATE INDEX IF NOT EXISTS ix_followups_party ON followups(party);
-- index: ix_followups_status
CREATE INDEX IF NOT EXISTS ix_followups_status ON followups(status);
-- index: ix_fuel_alerts_state
CREATE INDEX IF NOT EXISTS ix_fuel_alerts_state ON fuel_alerts(state);
-- index: ix_fuel_fills_truck_date
CREATE INDEX IF NOT EXISTS ix_fuel_fills_truck_date ON fuel_fills(truck, date);
-- index: ix_inv_op
CREATE INDEX IF NOT EXISTS ix_inv_op ON invoices(op_code);
-- index: ix_inv_party
CREATE INDEX IF NOT EXISTS ix_inv_party ON invoices(party_code);
-- index: ix_invpay_no
CREATE INDEX IF NOT EXISTS ix_invpay_no ON invoice_payments(invoice_no);
-- index: ix_offers_client
CREATE INDEX IF NOT EXISTS ix_offers_client           ON offers(client);
-- index: ix_offers_status
CREATE INDEX IF NOT EXISTS ix_offers_status           ON offers(status);
-- index: ix_operations_offer
CREATE INDEX IF NOT EXISTS ix_operations_offer        ON operations(offer);
-- index: ix_person_links_person
CREATE INDEX IF NOT EXISTS ix_person_links_person ON person_links(person_code);
-- index: ix_persons_phone
CREATE INDEX IF NOT EXISTS ix_persons_phone ON persons(phone);
-- index: ix_sessions_user
CREATE INDEX IF NOT EXISTS ix_sessions_user           ON sessions(user_id);
-- index: ix_supplier_quotes_status
CREATE INDEX IF NOT EXISTS ix_supplier_quotes_status  ON supplier_quotes(status);
-- index: ix_track_links_wtoken
CREATE INDEX IF NOT EXISTS ix_track_links_wtoken      ON track_links(wtoken);
-- index: ix_trip_chat_files_chat
CREATE INDEX IF NOT EXISTS ix_trip_chat_files_chat ON trip_chat_files(chat_id);
-- index: ix_trip_chat_op
CREATE INDEX IF NOT EXISTS ix_trip_chat_op ON trip_chat(op, id);
-- index: ix_trip_chat_seen_op
CREATE INDEX IF NOT EXISTS ix_trip_chat_seen_op ON trip_chat_seen(op, user_id);
-- index: ix_trip_ratings_op
CREATE INDEX IF NOT EXISTS ix_trip_ratings_op ON trip_ratings(operation);
-- index: ix_trip_ratings_ratee
CREATE INDEX IF NOT EXISTS ix_trip_ratings_ratee ON trip_ratings(ratee_side, ratee_code);
-- index: ix_truck_licences_truck
CREATE INDEX IF NOT EXISTS ix_truck_licences_truck ON truck_licences(truck, version DESC);
-- index: ix_truck_poa_truck
CREATE INDEX IF NOT EXISTS ix_truck_poa_truck ON truck_poa(truck, id DESC);
-- index: ix_users_party
CREATE INDEX IF NOT EXISTS ix_users_party             ON users(party);
-- index: ix_users_phone
CREATE INDEX IF NOT EXISTS ix_users_phone             ON users(phone);
-- index: ix_users_role_active
CREATE INDEX IF NOT EXISTS ix_users_role_active       ON users(role, active);
-- index: landing_files_snap
CREATE INDEX IF NOT EXISTS landing_files_snap ON landing_files(snap_id);
-- index: ledger_party
CREATE INDEX IF NOT EXISTS ledger_party ON ledger(party);
-- index: lr_status
CREATE INDEX IF NOT EXISTS lr_status ON link_requests(status, kind);
-- index: notifications_u
CREATE INDEX IF NOT EXISTS notifications_u ON notifications(user_id, id);
-- index: notifications_u_read
CREATE INDEX IF NOT EXISTS notifications_u_read ON notifications(user_id, read_at);
-- index: notifications_unread
CREATE INDEX IF NOT EXISTS notifications_unread ON notifications(user_id, read_at);
-- index: offer_prices_o
CREATE INDEX IF NOT EXISTS offer_prices_o ON offer_prices(offer);
-- index: op_stage_events_op
CREATE INDEX IF NOT EXISTS op_stage_events_op ON op_stage_events(op, stage);
-- index: ops_start_date
CREATE INDEX IF NOT EXISTS ops_start_date ON operations(start_date);
-- index: ops_status
CREATE INDEX IF NOT EXISTS ops_status ON operations(status);
-- index: ops_truck
CREATE INDEX IF NOT EXISTS ops_truck ON operations(truck);
-- index: pay_channels_owner
CREATE INDEX IF NOT EXISTS pay_channels_owner ON pay_channels(owner_user_id, active);
-- index: pay_channels_uniq
CREATE UNIQUE INDEX IF NOT EXISTS pay_channels_uniq ON pay_channels(owner_user_id, kind, number) WHERE number IS NOT NULL;
-- index: perm_grant_u
CREATE UNIQUE INDEX IF NOT EXISTS perm_grant_u ON perm_grant(kind, username, screen, action) WHERE revoked_at IS NULL;
-- index: place_docs_p
CREATE INDEX IF NOT EXISTS place_docs_p ON place_docs(place);
-- index: pod_holds_op
CREATE INDEX IF NOT EXISTS pod_holds_op ON pod_holds(op, released_at);
-- index: price_log_side
CREATE INDEX IF NOT EXISTS price_log_side ON price_log(side, id);
-- index: proj_tasks_title_uq
CREATE UNIQUE INDEX IF NOT EXISTS proj_tasks_title_uq ON proj_tasks(title);
-- index: push_subs_u
CREATE INDEX IF NOT EXISTS push_subs_u ON push_subs(user_id);
-- index: rate_rfq_day
CREATE INDEX IF NOT EXISTS rate_rfq_day ON rate_rfq_log(day);
-- index: rate_rfq_phone
CREATE INDEX IF NOT EXISTS rate_rfq_phone ON rate_rfq_log(phone, created_at);
-- index: referral_codes_phone
CREATE INDEX IF NOT EXISTS referral_codes_phone ON referral_codes(phone);
-- index: repair_payments_drv
CREATE INDEX IF NOT EXISTS repair_payments_drv ON repair_payments(driver_code, truck_code);
-- index: rewards_ref
CREATE INDEX IF NOT EXISTS rewards_ref ON rewards(referrer_user);
-- index: rewards_referred
CREATE INDEX IF NOT EXISTS rewards_referred ON rewards(referred_user);
-- index: rewards_trip
CREATE UNIQUE INDEX IF NOT EXISTS rewards_trip ON rewards(trip) WHERE trip IS NOT NULL;
-- index: room_files_folder
CREATE INDEX IF NOT EXISTS room_files_folder ON room_files(folder);
-- index: room_log_at
CREATE INDEX IF NOT EXISTS room_log_at ON room_log(at DESC);
-- index: saved_filters_u
CREATE UNIQUE INDEX IF NOT EXISTS saved_filters_u ON saved_filters(user_id, entity, name);
-- index: share_views_s
CREATE INDEX IF NOT EXISTS share_views_s ON share_views(share, id);
-- index: signup_docs_s
CREATE INDEX IF NOT EXISTS signup_docs_s ON signup_docs(signup_id);
-- index: signup_requests_s
CREATE INDEX IF NOT EXISTS signup_requests_s ON signup_requests(signup_id);
-- index: signups_user
CREATE INDEX IF NOT EXISTS signups_user ON signups(user_id);
-- index: stage_overrides_uniq
CREATE UNIQUE INDEX IF NOT EXISTS stage_overrides_uniq ON stage_overrides(trip_code, stage);
-- index: supplier_quotes_o
CREATE INDEX IF NOT EXISTS supplier_quotes_o ON supplier_quotes(offer);
-- index: supplier_quotes_s
CREATE INDEX IF NOT EXISTS supplier_quotes_s ON supplier_quotes(supplier);
-- index: tal_active
CREATE UNIQUE INDEX IF NOT EXISTS tal_active ON truck_agent_links(truck, agent_party) WHERE status IN ('مطلوب','نشط');
-- index: tasks_auto_key
CREATE UNIQUE INDEX IF NOT EXISTS tasks_auto_key ON tasks(auto_key) WHERE auto_key IS NOT NULL;
-- index: tc_open
CREATE UNIQUE INDEX IF NOT EXISTS tc_open ON trip_combination(trip) WHERE detached_at IS NULL;
-- index: tc_tractor
CREATE INDEX IF NOT EXISTS tc_tractor ON trip_combination(tractor, detached_at);
-- index: tc_trailer
CREATE INDEX IF NOT EXISTS tc_trailer ON trip_combination(trailer, detached_at);
-- index: tc_trip
CREATE INDEX IF NOT EXISTS tc_trip ON trip_combination(trip, detached_at);
-- index: tml_active
CREATE UNIQUE INDEX IF NOT EXISTS tml_active ON truck_manager_links(truck, COALESCE(manager_party,''), scope) WHERE status='نشط';
-- index: tol_active
CREATE UNIQUE INDEX IF NOT EXISTS tol_active ON truck_owner_links(truck, owner_party) WHERE status IN ('مطلوب','نشط');
-- index: track_links_op
CREATE INDEX IF NOT EXISTS track_links_op ON track_links(operation);
-- index: track_points_op
CREATE INDEX IF NOT EXISTS track_points_op ON track_points(operation, ts);
-- index: track_points_ts
CREATE INDEX IF NOT EXISTS track_points_ts ON track_points(ts);
-- index: uq_dar_open
CREATE UNIQUE INDEX IF NOT EXISTS uq_dar_open ON document_access_requests(requester_id, attachment_id) WHERE status IN ('pending','approved');
-- index: uq_trucks_chassis
CREATE UNIQUE INDEX IF NOT EXISTS uq_trucks_chassis ON trucks(chassis) WHERE chassis IS NOT NULL AND chassis <> '';
-- index: uq_trucks_motor
CREATE UNIQUE INDEX IF NOT EXISTS uq_trucks_motor ON trucks(motor) WHERE motor IS NOT NULL AND motor <> '';
-- index: urc_user
CREATE INDEX IF NOT EXISTS urc_user ON user_recovery_codes(user_id, used_at);
-- index: users_my_code
CREATE UNIQUE INDEX IF NOT EXISTS users_my_code ON users(my_code) WHERE my_code IS NOT NULL;
-- index: users_referrer
CREATE INDEX IF NOT EXISTS users_referrer ON users(referrer_user);
-- index: ux_bols_op_valid
CREATE UNIQUE INDEX IF NOT EXISTS ux_bols_op_valid ON bols(op_code) WHERE status='valid';
-- index: ux_det_rates
CREATE UNIQUE INDEX IF NOT EXISTS ux_det_rates ON detention_rates(scope, ref);
-- index: ux_drivers_display_handle
CREATE UNIQUE INDEX IF NOT EXISTS ux_drivers_display_handle ON drivers(display_handle);
-- index: ux_drivers_driver_code
CREATE UNIQUE INDEX IF NOT EXISTS ux_drivers_driver_code ON drivers(driver_code);
-- index: ux_persons_national_id
CREATE UNIQUE INDEX IF NOT EXISTS ux_persons_national_id
        ON persons(national_id) WHERE national_id IS NOT NULL AND national_id <> '';
-- index: ux_truck_managers
CREATE UNIQUE INDEX IF NOT EXISTS ux_truck_managers ON truck_managers(truck_code, party);
-- index: weigh_parts_op
CREATE INDEX IF NOT EXISTS weigh_parts_op ON weigh_parts(operation, side);
-- view: deletes_unlogged
CREATE VIEW IF NOT EXISTS deletes_unlogged AS
SELECT d.id, d.at, d.tbl, d.code, d.row_json FROM deleted_rows d
WHERE NOT EXISTS (
  SELECT 1 FROM action_log a
  WHERE a.action='delete' AND a.entity=d.tbl AND a.entity_id=d.code
    AND a.at >= strftime('%Y-%m-%dT%H:%M:%SZ', d.at, '-15 seconds')
    AND a.at <= strftime('%Y-%m-%dT%H:%M:%SZ', d.at, '+15 seconds'));
-- view: driver_stage_times
CREATE VIEW IF NOT EXISTS driver_stage_times AS
SELECT trip_code,
       MIN(CASE WHEN stage='arrive_load'  AND action='tap' THEN captured_at END) AS arrive_load_at,
       MIN(CASE WHEN stage='load_start'   AND action='tap' THEN captured_at END) AS load_start_at,
       MIN(CASE WHEN stage='load_end'     AND action='tap' THEN captured_at END) AS load_end_at,
       MIN(CASE WHEN stage='arrive_drop'  AND action='tap' THEN captured_at END) AS arrive_drop_at,
       MIN(CASE WHEN stage='unload_start' AND action='tap' THEN captured_at END) AS unload_start_at,
       MIN(CASE WHEN stage='unload_end'   AND action='tap' THEN captured_at END) AS unload_end_at,
       COUNT(*) AS events
FROM driver_stage_events
GROUP BY trip_code;
-- trigger: action_log_no_del
CREATE TRIGGER IF NOT EXISTS action_log_no_del BEFORE DELETE ON action_log BEGIN SELECT RAISE(ABORT,'action_log is append-only'); END;
-- trigger: action_log_no_upd
CREATE TRIGGER IF NOT EXISTS action_log_no_upd BEFORE UPDATE ON action_log BEGIN SELECT RAISE(ABORT,'action_log is append-only'); END;
-- trigger: cargo_other_keep
CREATE TRIGGER IF NOT EXISTS cargo_other_keep BEFORE UPDATE ON cargo_types WHEN OLD.code='other' AND (NEW.code<>'other' OR NEW.active<>1) BEGIN SELECT RAISE(ABORT,'«أخرى» بند ثابت — الكود والحالة مايتغيروش'); END;
-- trigger: cargo_other_no_del
CREATE TRIGGER IF NOT EXISTS cargo_other_no_del BEFORE DELETE ON cargo_types WHEN OLD.code='other' BEGIN SELECT RAISE(ABORT,'«أخرى» بند ثابت في القايمة — مينفعش يتمسح'); END;
-- trigger: dal_no_delete
CREATE TRIGGER IF NOT EXISTS dal_no_delete BEFORE DELETE ON document_access_log BEGIN SELECT RAISE(ABORT,'append only'); END;
-- trigger: dal_no_update
CREATE TRIGGER IF NOT EXISTS dal_no_update BEFORE UPDATE ON document_access_log BEGIN SELECT RAISE(ABORT,'append only'); END;
-- trigger: del_audit_account_delete_requests
CREATE TRIGGER IF NOT EXISTS del_audit_account_delete_requests AFTER DELETE ON account_delete_requests BEGIN INSERT INTO deleted_rows(at, tbl, code, row_json, src) VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'account_delete_requests', CAST(OLD.id AS TEXT), json_object('id',OLD."id",'user_id',OLD."user_id",'username',OLD."username",'party',OLD."party",'status',OLD."status",'note',OLD."note",'at',OLD."at",'source',OLD."source",'contact',OLD."contact",'due_at',OLD."due_at",'verified_at',OLD."verified_at",'appr1',OLD."appr1",'appr2',OLD."appr2",'executed_at',OLD."executed_at",'backup_path',OLD."backup_path"), 'sql'); END;
-- trigger: del_audit_custody
CREATE TRIGGER IF NOT EXISTS del_audit_custody AFTER DELETE ON custody BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'custody', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'date',OLD."date",'operation',OLD."operation",'side',OLD."side",'amount',OLD."amount",'method',OLD."method",'received_by',OLD."received_by",'doc_no',OLD."doc_no",'notes',OLD."notes",'review',OLD."review",'reported_by',OLD."reported_by",'review_by',OLD."review_by",'review_at',OLD."review_at",'review_note',OLD."review_note",'void',OLD."void",'void_reason',OLD."void_reason",'void_by',OLD."void_by",'void_at',OLD."void_at",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test"), 'sql');
END;
-- trigger: del_audit_drivers
CREATE TRIGGER IF NOT EXISTS del_audit_drivers AFTER DELETE ON drivers BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'drivers', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'name',OLD."name",'national_id',OLD."national_id",'phone',OLD."phone",'phone2',OLD."phone2",'license_no',OLD."license_no",'license_class',OLD."license_class",'license_exp',OLD."license_exp",'supplier',OLD."supplier",'agent',OLD."agent",'status',OLD."status",'join_date',OLD."join_date",'address',OLD."address",'notes',OLD."notes",'approval',OLD."approval",'approval_by',OLD."approval_by",'approval_at',OLD."approval_at",'approval_note',OLD."approval_note",'source',OLD."source",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test",'user_id',OLD."user_id",'driver_code',OLD."driver_code",'display_handle',OLD."display_handle",'is_archived',OLD."is_archived",'face_ref_doc',OLD."face_ref_doc",'face_ref_approved',OLD."face_ref_approved",'face_ref_note',OLD."face_ref_note",'acquired_by',OLD."acquired_by",'acquired_source',OLD."acquired_source",'acquired_at',OLD."acquired_at",'acquired_by_user',OLD."acquired_by_user",'id_is_placeholder',OLD."id_is_placeholder",'name_ar',OLD."name_ar",'name_en',OLD."name_en"), 'sql');
END;
-- trigger: del_audit_expenses
CREATE TRIGGER IF NOT EXISTS del_audit_expenses AFTER DELETE ON expenses BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'expenses', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'date',OLD."date",'category',OLD."category",'amount',OLD."amount",'method',OLD."method",'payee',OLD."payee",'truck',OLD."truck",'details',OLD."details",'status',OLD."status",'requested_by',OLD."requested_by",'decided_by',OLD."decided_by",'decided_at',OLD."decided_at",'decision_note',OLD."decision_note",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test",'ref_no',OLD."ref_no",'pay_proof',OLD."pay_proof",'pay_by',OLD."pay_by",'pay_at',OLD."pay_at"), 'sql');
END;
-- trigger: del_audit_ledger
CREATE TRIGGER IF NOT EXISTS del_audit_ledger AFTER DELETE ON ledger BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'ledger', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'date',OLD."date",'type',OLD."type",'party',OLD."party",'operation',OLD."operation",'offer',OLD."offer",'doc_no',OLD."doc_no",'net',OLD."net",'currency',OLD."currency",'vat_rate',OLD."vat_rate",'wht_base',OLD."wht_base",'wht_rate',OLD."wht_rate",'method',OLD."method",'ref_no',OLD."ref_no",'merged',OLD."merged",'notes',OLD."notes",'void',OLD."void",'void_reason',OLD."void_reason",'void_by',OLD."void_by",'void_at',OLD."void_at",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test",'pay_proof',OLD."pay_proof",'pay_by',OLD."pay_by",'pay_at',OLD."pay_at",'review',OLD."review",'review_by',OLD."review_by",'review_at',OLD."review_at",'review_note',OLD."review_note"), 'sql');
END;
-- trigger: del_audit_offers
CREATE TRIGGER IF NOT EXISTS del_audit_offers AFTER DELETE ON offers BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'offers', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'client',OLD."client",'status',OLD."status",'approval',OLD."approval",'date',OLD."date",'from_place',OLD."from_place",'to_place',OLD."to_place",'cargo',OLD."cargo",'tons',OLD."tons",'price',OLD."price",'notes',OLD."notes",'created_at',OLD."created_at",'created_by',OLD."created_by",'is_test',OLD."is_test"), 'sql');
END;
-- trigger: del_audit_op_stage_events
CREATE TRIGGER IF NOT EXISTS del_audit_op_stage_events AFTER DELETE ON op_stage_events BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'op_stage_events', CAST(OLD.op AS TEXT), json_object('id',OLD."id",'op',OLD."op",'stage',OLD."stage",'event_at',OLD."event_at",'recorded_at',OLD."recorded_at",'by_user',OLD."by_user",'by_role',OLD."by_role",'reason',OLD."reason",'approx',OLD."approx",'lat',OLD."lat",'lng',OLD."lng",'void',OLD."void"), 'sql');
END;
-- trigger: del_audit_operations
CREATE TRIGGER IF NOT EXISTS del_audit_operations AFTER DELETE ON operations BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'operations', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'offer',OLD."offer",'status',OLD."status",'start_date',OLD."start_date",'delivery_date',OLD."delivery_date",'driver',OLD."driver",'truck',OLD."truck",'client_ok',OLD."client_ok",'approval',OLD."approval",'tons',OLD."tons",'c_rate',OLD."c_rate",'s_rate',OLD."s_rate",'notes',OLD."notes",'created_at',OLD."created_at",'created_by',OLD."created_by",'is_test',OLD."is_test",'settled',OLD."settled",'cancel_reason',OLD."cancel_reason"), 'sql');
END;
-- trigger: del_audit_parties
CREATE TRIGGER IF NOT EXISTS del_audit_parties AFTER DELETE ON parties BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'parties', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'name',OLD."name",'type',OLD."type",'phone',OLD."phone",'phone2',OLD."phone2",'address',OLD."address",'national_id',OLD."national_id",'tax_no',OLD."tax_no",'contact',OLD."contact",'reg_date',OLD."reg_date",'status',OLD."status",'sales_emp',OLD."sales_emp",'tax_class',OLD."tax_class",'credit_limit',OLD."credit_limit",'credit_days',OLD."credit_days",'patience',OLD."patience",'tier',OLD."tier",'notes',OLD."notes",'agent',OLD."agent",'approval',OLD."approval",'approval_by',OLD."approval_by",'approval_at',OLD."approval_at",'approval_note',OLD."approval_note",'source',OLD."source",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test",'det_profile_c',OLD."det_profile_c",'supplier_class',OLD."supplier_class",'transport_license',OLD."transport_license",'commercial_reg',OLD."commercial_reg",'social',OLD."social",'trusted',OLD."trusted",'telegram_chat_id',OLD."telegram_chat_id",'is_archived',OLD."is_archived",'acquired_by',OLD."acquired_by",'acquired_source',OLD."acquired_source",'acquired_at',OLD."acquired_at",'acquired_by_user',OLD."acquired_by_user",'transport_license_exp',OLD."transport_license_exp",'name_ar',OLD."name_ar",'name_en',OLD."name_en"), 'sql');
END;
-- trigger: del_audit_trucks
CREATE TRIGGER IF NOT EXISTS del_audit_trucks AFTER DELETE ON trucks BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'trucks', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'head_plate',OLD."head_plate",'trailer',OLD."trailer",'type',OLD."type",'status',OLD."status",'brand',OLD."brand",'model',OLD."model",'year',OLD."year",'color',OLD."color",'chassis',OLD."chassis",'motor',OLD."motor",'tons',OLD."tons",'axles',OLD."axles",'len_m',OLD."len_m",'width_m',OLD."width_m",'height_m',OLD."height_m",'owner1',OLD."owner1",'owner2',OLD."owner2",'supplier',OLD."supplier",'ops_emp',OLD."ops_emp",'license_unit',OLD."license_unit",'head_exp',OLD."head_exp",'insurance_exp',OLD."insurance_exp",'gps',OLD."gps",'gps_no',OLD."gps_no",'join_date',OLD."join_date",'notes',OLD."notes",'approval',OLD."approval",'approval_by',OLD."approval_by",'approval_at',OLD."approval_at",'approval_note',OLD."approval_note",'source',OLD."source",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test",'eq_salab',OLD."eq_salab",'eq_tarp',OLD."eq_tarp",'eq_chains',OLD."eq_chains",'agent',OLD."agent",'body_type',OLD."body_type",'base_place',OLD."base_place",'owner_phone',OLD."owner_phone",'owner_name',OLD."owner_name",'traffic_dept',OLD."traffic_dept",'license_start',OLD."license_start",'license_owner_name',OLD."license_owner_name",'poa_state',OLD."poa_state",'cool_brand',OLD."cool_brand",'cool_no',OLD."cool_no",'work_areas',OLD."work_areas",'safety',OLD."safety",'expense_cap',OLD."expense_cap",'is_archived',OLD."is_archived",'plate_needs_review',OLD."plate_needs_review",'axle_config',OLD."axle_config",'tare_tons',OLD."tare_tons",'payload_tons',OLD."payload_tons"), 'sql');
END;
-- trigger: fin_audit_agent_payouts_d
CREATE TRIGGER IF NOT EXISTS fin_audit_agent_payouts_d AFTER DELETE ON agent_payouts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'agent_payouts','delete',OLD.id,OLD.amount,NULL,NULL,'deleted'); END;
-- trigger: fin_audit_agent_payouts_i
CREATE TRIGGER IF NOT EXISTS fin_audit_agent_payouts_i AFTER INSERT ON agent_payouts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'agent_payouts','insert',NEW.id,NEW.amount,NULL,NULL,'insert'); END;
-- trigger: fin_audit_agent_payouts_u
CREATE TRIGGER IF NOT EXISTS fin_audit_agent_payouts_u AFTER UPDATE ON agent_payouts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'agent_payouts','update',NEW.id,NEW.amount,NULL,NULL,'update'||''); END;
-- trigger: fin_audit_append_only_d
CREATE TRIGGER IF NOT EXISTS fin_audit_append_only_d BEFORE DELETE ON fin_audit BEGIN SELECT RAISE(ABORT,'fin_audit سجل تدقيق: مينفعش يتمسح'); END;
-- trigger: fin_audit_append_only_u
CREATE TRIGGER IF NOT EXISTS fin_audit_append_only_u BEFORE UPDATE ON fin_audit BEGIN SELECT RAISE(ABORT,'fin_audit سجل تدقيق: مينفعش يتعدل'); END;
-- trigger: fin_audit_bol_payments_d
CREATE TRIGGER IF NOT EXISTS fin_audit_bol_payments_d AFTER DELETE ON bol_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'bol_payments','delete',OLD.id,OLD.amount,NULL,OLD.status,'deleted'); END;
-- trigger: fin_audit_bol_payments_i
CREATE TRIGGER IF NOT EXISTS fin_audit_bol_payments_i AFTER INSERT ON bol_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'bol_payments','insert',NEW.id,NEW.amount,NULL,NEW.status,'created_by='||COALESCE(NEW.created_by,'')); END;
-- trigger: fin_audit_bol_payments_u
CREATE TRIGGER IF NOT EXISTS fin_audit_bol_payments_u AFTER UPDATE ON bol_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'bol_payments','update',NEW.id,NEW.amount,NULL,NEW.status,'amt:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||''); END;
-- trigger: fin_audit_cash_plan_items_d
CREATE TRIGGER IF NOT EXISTS fin_audit_cash_plan_items_d AFTER DELETE ON cash_plan_items BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'cash_plan_items','delete',OLD.id,OLD.amount,OLD.party,NULL,'deleted'); END;
-- trigger: fin_audit_cash_plan_items_i
CREATE TRIGGER IF NOT EXISTS fin_audit_cash_plan_items_i AFTER INSERT ON cash_plan_items BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'cash_plan_items','insert',NEW.id,NEW.amount,NEW.party,NULL,'created_by='||COALESCE(NEW.created_by,'')); END;
-- trigger: fin_audit_cash_plan_items_u
CREATE TRIGGER IF NOT EXISTS fin_audit_cash_plan_items_u AFTER UPDATE ON cash_plan_items BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'cash_plan_items','update',NEW.id,NEW.amount,NEW.party,NULL,'update'||'; by='||COALESCE(NEW.updated_by,'')); END;
-- trigger: fin_audit_custody_d
CREATE TRIGGER IF NOT EXISTS fin_audit_custody_d AFTER DELETE ON custody BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'custody','delete',OLD.code,OLD.amount,OLD.side,OLD.review,'was received_by='||COALESCE(OLD.received_by,''));
END;
-- trigger: fin_audit_custody_i
CREATE TRIGGER IF NOT EXISTS fin_audit_custody_i AFTER INSERT ON custody BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'custody','insert',NEW.code,NEW.amount,NEW.side,NEW.review,'received_by='||COALESCE(NEW.received_by,''));
END;
-- trigger: fin_audit_custody_u
CREATE TRIGGER IF NOT EXISTS fin_audit_custody_u AFTER UPDATE ON custody BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'custody','update',NEW.code,NEW.amount,NEW.side,NEW.review,
    'amount:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; review:'||COALESCE(OLD.review,'')||'>'||COALESCE(NEW.review,'')||'; void:'||COALESCE(OLD.void,'')||'>'||COALESCE(NEW.void,'')||'; by='||COALESCE(NEW.updated_by,''));
END;
-- trigger: fin_audit_expenses_d
CREATE TRIGGER IF NOT EXISTS fin_audit_expenses_d AFTER DELETE ON expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'expenses','delete',OLD.code,OLD.amount,OLD.payee,OLD.status,'was created_by='||COALESCE(OLD.created_by,''));
END;
-- trigger: fin_audit_expenses_i
CREATE TRIGGER IF NOT EXISTS fin_audit_expenses_i AFTER INSERT ON expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'expenses','insert',NEW.code,NEW.amount,NEW.payee,NEW.status,'created_by='||COALESCE(NEW.created_by,''));
END;
-- trigger: fin_audit_expenses_u
CREATE TRIGGER IF NOT EXISTS fin_audit_expenses_u AFTER UPDATE ON expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'expenses','update',NEW.code,NEW.amount,NEW.payee,NEW.status,
    'amount:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; payee:'||COALESCE(OLD.payee,'')||'>'||COALESCE(NEW.payee,'')||'; status:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||'; by='||COALESCE(NEW.updated_by,''));
END;
-- trigger: fin_audit_fin_permits_d
CREATE TRIGGER IF NOT EXISTS fin_audit_fin_permits_d AFTER DELETE ON fin_permits BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'fin_permits','delete',OLD.id,NULL,NULL,NULL,'deleted'); END;
-- trigger: fin_audit_fin_permits_i
CREATE TRIGGER IF NOT EXISTS fin_audit_fin_permits_i AFTER INSERT ON fin_permits BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'fin_permits','insert',NEW.id,NULL,NULL,NULL,'insert'); END;
-- trigger: fin_audit_fin_permits_u
CREATE TRIGGER IF NOT EXISTS fin_audit_fin_permits_u AFTER UPDATE ON fin_permits BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'fin_permits','update',NEW.id,NULL,NULL,NULL,'update'||''); END;
-- trigger: fin_audit_hr_pay_d
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_pay_d AFTER DELETE ON hr_pay BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_pay','delete',NULL,OLD.salary,NULL,NULL,'deleted'); END;
-- trigger: fin_audit_hr_pay_i
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_pay_i AFTER INSERT ON hr_pay BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_pay','insert',NULL,NEW.salary,NULL,NULL,'insert'); END;
-- trigger: fin_audit_hr_pay_u
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_pay_u AFTER UPDATE ON hr_pay BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_pay','update',NULL,NEW.salary,NULL,NULL,'update'||'; by='||COALESCE(NEW.updated_by,'')); END;
-- trigger: fin_audit_hr_payroll_d
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_payroll_d AFTER DELETE ON hr_payroll BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_payroll','delete',OLD.id,OLD.net,NULL,OLD.status,'deleted'); END;
-- trigger: fin_audit_hr_payroll_i
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_payroll_i AFTER INSERT ON hr_payroll BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_payroll','insert',NEW.id,NEW.net,NULL,NEW.status,'insert'); END;
-- trigger: fin_audit_hr_payroll_u
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_payroll_u AFTER UPDATE ON hr_payroll BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_payroll','update',NEW.id,NEW.net,NULL,NEW.status,'amt:'||COALESCE(OLD.net,'')||'>'||COALESCE(NEW.net,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||''); END;
-- trigger: fin_audit_ledger_d
CREATE TRIGGER IF NOT EXISTS fin_audit_ledger_d AFTER DELETE ON ledger BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'ledger','delete',OLD.code,OLD.net,OLD.party,OLD.review,'was created_by='||COALESCE(OLD.created_by,''));
END;
-- trigger: fin_audit_ledger_i
CREATE TRIGGER IF NOT EXISTS fin_audit_ledger_i AFTER INSERT ON ledger BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'ledger','insert',NEW.code,NEW.net,NEW.party,NEW.review,'created_by='||COALESCE(NEW.created_by,''));
END;
-- trigger: fin_audit_ledger_u
CREATE TRIGGER IF NOT EXISTS fin_audit_ledger_u AFTER UPDATE ON ledger BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'ledger','update',NEW.code,NEW.net,NEW.party,NEW.review,
    'net:'||COALESCE(OLD.net,'')||'>'||COALESCE(NEW.net,'')||'; party:'||COALESCE(OLD.party,'')||'>'||COALESCE(NEW.party,'')||'; date:'||COALESCE(OLD.date,'')||'>'||COALESCE(NEW.date,'')||'; review:'||COALESCE(OLD.review,'')||'>'||COALESCE(NEW.review,'')||'; void:'||COALESCE(OLD.void,'')||'>'||COALESCE(NEW.void,'')||'; by='||COALESCE(NEW.updated_by,''));
END;
-- trigger: fin_audit_offers_d
CREATE TRIGGER IF NOT EXISTS fin_audit_offers_d AFTER DELETE ON offers BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra)
  VALUES(datetime('now'),'offers','delete',OLD.code,OLD.price,OLD.client,OLD.status,
         'was created_by='||COALESCE(OLD.created_by,'')||' was updated_by='||COALESCE(OLD.updated_by,''));
END;
-- trigger: fin_audit_operations_d
CREATE TRIGGER IF NOT EXISTS fin_audit_operations_d AFTER DELETE ON operations BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra)
  VALUES(datetime('now'),'operations','delete',OLD.code,OLD.agreed_price,OLD.driver,OLD.status,
         'was created_by='||COALESCE(OLD.created_by,'')||' was updated_by='||COALESCE(OLD.updated_by,''));
END;
-- trigger: fin_audit_owner_pay_accounts_d
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_d AFTER DELETE ON owner_pay_accounts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts','delete',OLD.id,NULL,NULL,NULL,'deleted'); END;
-- trigger: fin_audit_owner_pay_accounts_i
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_i AFTER INSERT ON owner_pay_accounts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts','insert',NEW.id,NULL,NULL,NULL,'created_by='||COALESCE(NEW.created_by,'')); END;
-- trigger: fin_audit_owner_pay_accounts_log_d
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_log_d AFTER DELETE ON owner_pay_accounts_log BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts_log','delete',OLD.id,NULL,NULL,NULL,'deleted'); END;
-- trigger: fin_audit_owner_pay_accounts_log_i
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_log_i AFTER INSERT ON owner_pay_accounts_log BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts_log','insert',NEW.id,NULL,NULL,NULL,'insert'); END;
-- trigger: fin_audit_owner_pay_accounts_log_u
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_log_u AFTER UPDATE ON owner_pay_accounts_log BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts_log','update',NEW.id,NULL,NULL,NULL,'update'||''); END;
-- trigger: fin_audit_owner_pay_accounts_u
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_u AFTER UPDATE ON owner_pay_accounts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts','update',NEW.id,NULL,NULL,NULL,'update'||''); END;
-- trigger: fin_audit_repair_payments_d
CREATE TRIGGER IF NOT EXISTS fin_audit_repair_payments_d AFTER DELETE ON repair_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'repair_payments','delete',OLD.id,OLD.amount,NULL,OLD.status,'deleted'); END;
-- trigger: fin_audit_repair_payments_i
CREATE TRIGGER IF NOT EXISTS fin_audit_repair_payments_i AFTER INSERT ON repair_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'repair_payments','insert',NEW.id,NEW.amount,NULL,NEW.status,'insert'); END;
-- trigger: fin_audit_repair_payments_u
CREATE TRIGGER IF NOT EXISTS fin_audit_repair_payments_u AFTER UPDATE ON repair_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'repair_payments','update',NEW.id,NEW.amount,NULL,NEW.status,'amt:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||''); END;
-- trigger: fin_audit_request_expenses_d
CREATE TRIGGER IF NOT EXISTS fin_audit_request_expenses_d AFTER DELETE ON request_expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'request_expenses','delete',OLD.id,OLD.amount,NULL,NULL,'deleted'); END;
-- trigger: fin_audit_request_expenses_i
CREATE TRIGGER IF NOT EXISTS fin_audit_request_expenses_i AFTER INSERT ON request_expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'request_expenses','insert',NEW.id,NEW.amount,NULL,NULL,'insert'); END;
-- trigger: fin_audit_request_expenses_u
CREATE TRIGGER IF NOT EXISTS fin_audit_request_expenses_u AFTER UPDATE ON request_expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'request_expenses','update',NEW.id,NEW.amount,NULL,NULL,'update'||''); END;
-- trigger: fin_audit_shortages_d
CREATE TRIGGER IF NOT EXISTS fin_audit_shortages_d AFTER DELETE ON shortages BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'shortages','delete',OLD.code,OLD.c_amount,NULL,OLD.status,'deleted'); END;
-- trigger: fin_audit_shortages_i
CREATE TRIGGER IF NOT EXISTS fin_audit_shortages_i AFTER INSERT ON shortages BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'shortages','insert',NEW.code,NEW.c_amount,NULL,NEW.status,'created_by='||COALESCE(NEW.created_by,'')); END;
-- trigger: fin_audit_shortages_u
CREATE TRIGGER IF NOT EXISTS fin_audit_shortages_u AFTER UPDATE ON shortages BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'shortages','update',NEW.code,NEW.c_amount,NULL,NEW.status,'amt:'||COALESCE(OLD.c_amount,'')||'>'||COALESCE(NEW.c_amount,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||'; by='||COALESCE(NEW.updated_by,'')); END;
-- trigger: fin_audit_tax_payments_d
CREATE TRIGGER IF NOT EXISTS fin_audit_tax_payments_d AFTER DELETE ON tax_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'tax_payments','delete',OLD.code,OLD.amount,NULL,OLD.review,'deleted'); END;
-- trigger: fin_audit_tax_payments_i
CREATE TRIGGER IF NOT EXISTS fin_audit_tax_payments_i AFTER INSERT ON tax_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'tax_payments','insert',NEW.code,NEW.amount,NULL,NEW.review,'created_by='||COALESCE(NEW.created_by,'')); END;
-- trigger: fin_audit_tax_payments_u
CREATE TRIGGER IF NOT EXISTS fin_audit_tax_payments_u AFTER UPDATE ON tax_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'tax_payments','update',NEW.code,NEW.amount,NULL,NEW.review,'amt:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; rev:'||COALESCE(OLD.review,'')||'>'||COALESCE(NEW.review,'')||'; by='||COALESCE(NEW.updated_by,'')); END;
-- trigger: price_log_no_delete
CREATE TRIGGER IF NOT EXISTS price_log_no_delete BEFORE DELETE ON price_log BEGIN SELECT RAISE(ABORT, 'price log is append-only'); END;
-- trigger: price_log_no_update
CREATE TRIGGER IF NOT EXISTS price_log_no_update BEFORE UPDATE ON price_log BEGIN SELECT RAISE(ABORT, 'price log is append-only'); END;
-- trigger: tr_trip_chat_files_no_delete
CREATE TRIGGER IF NOT EXISTS tr_trip_chat_files_no_delete BEFORE DELETE ON trip_chat_files BEGIN SELECT RAISE(ABORT, 'trip chat file is immutable'); END;
-- trigger: tr_trip_chat_files_no_update
CREATE TRIGGER IF NOT EXISTS tr_trip_chat_files_no_update BEFORE UPDATE ON trip_chat_files BEGIN SELECT RAISE(ABORT, 'trip chat file is immutable'); END;
-- trigger: tr_trip_chat_no_delete
CREATE TRIGGER IF NOT EXISTS tr_trip_chat_no_delete BEFORE DELETE ON trip_chat BEGIN SELECT RAISE(ABORT, 'trip chat is immutable'); END;
-- trigger: tr_trip_chat_no_update
CREATE TRIGGER IF NOT EXISTS tr_trip_chat_no_update BEFORE UPDATE ON trip_chat BEGIN SELECT RAISE(ABORT, 'trip chat is immutable'); END;
-- trigger: trg_drivers_code_ai
CREATE TRIGGER IF NOT EXISTS trg_drivers_code_ai AFTER INSERT ON drivers
WHEN NEW.driver_code IS NULL OR TRIM(COALESCE(NEW.driver_code,''))=''
BEGIN
  UPDATE drivers SET
    driver_code = NEW.code,
    display_handle = 'كابتن ' || (CASE WHEN TRIM(COALESCE(NEW.name,''))='' THEN 'سواق' ELSE substr(TRIM(NEW.name),1,instr(TRIM(NEW.name)||' ',' ')-1) END) || ' · ' || NEW.code
  WHERE id = NEW.id;
END;
-- trigger: trg_drivers_code_immutable
CREATE TRIGGER IF NOT EXISTS trg_drivers_code_immutable BEFORE UPDATE OF driver_code ON drivers
WHEN OLD.driver_code IS NOT NULL AND NEW.driver_code IS NOT OLD.driver_code
BEGIN SELECT RAISE(ABORT,'driver_code immutable'); END;
-- trigger: trg_drivers_code_req
CREATE TRIGGER IF NOT EXISTS trg_drivers_code_req BEFORE UPDATE OF driver_code ON drivers
WHEN NEW.driver_code IS NULL OR TRIM(NEW.driver_code)=''
BEGIN SELECT RAISE(ABORT,'driver_code required'); END;
-- trigger: trg_drivers_name_au
CREATE TRIGGER IF NOT EXISTS trg_drivers_name_au AFTER UPDATE OF name ON drivers
WHEN TRIM(COALESCE(NEW.name,'')) <> TRIM(COALESCE(OLD.name,''))
BEGIN
  UPDATE drivers SET
    display_handle = 'كابتن ' || (CASE WHEN TRIM(COALESCE(NEW.name,''))='' THEN 'سواق' ELSE substr(TRIM(NEW.name),1,instr(TRIM(NEW.name)||' ',' ')-1) END) || ' · ' || COALESCE(NULLIF(TRIM(NEW.driver_code),''), NEW.code)
  WHERE id = NEW.id;
END;
-- trigger: trg_owner_no_deactivate
CREATE TRIGGER IF NOT EXISTS trg_owner_no_deactivate BEFORE UPDATE OF active ON users WHEN NEW.active=0 AND OLD.active<>0 AND EXISTS (SELECT 1 FROM owner_accounts WHERE LOWER(username)=LOWER(OLD.username)) BEGIN SELECT RAISE(ABORT,'حساب المالك لا يُعطَّل من قاعدة البيانات'); END;
-- trigger: trg_owner_no_delete
CREATE TRIGGER IF NOT EXISTS trg_owner_no_delete BEFORE DELETE ON users WHEN EXISTS (SELECT 1 FROM owner_accounts WHERE LOWER(username)=LOWER(OLD.username)) BEGIN SELECT RAISE(ABORT,'حساب المالك لا يُحذف من قاعدة البيانات'); END;
-- trigger: users_closed_at
CREATE TRIGGER IF NOT EXISTS users_closed_at AFTER UPDATE OF active ON users WHEN NEW.active=0 AND OLD.active=1 AND (NEW.closed_at IS NULL OR NEW.closed_at='') BEGIN UPDATE users SET closed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id; END;
COMMIT;
