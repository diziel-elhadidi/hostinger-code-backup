-- Diziel canonical schema (generated read-only from prod)
-- source: ~/domains/dashboard.diziel.app/ops-data/app.db
-- tables=409 views=2 indexes=195 triggers=78 virtual=0
-- every statement is IF NOT EXISTS: safe to run at boot on any environment


-- ==== table ====
CREATE TABLE IF NOT EXISTS _ctx (id INTEGER PRIMARY KEY CHECK (id=1), user_code TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS account_delete_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  username TEXT,
  party TEXT,
  status TEXT,
  note TEXT,
  at TEXT,
  source TEXT,
  contact TEXT,
  due_at TEXT,
  verified_at TEXT,
  appr1 TEXT,
  appr1_at TEXT,
  appr2 TEXT,
  appr2_at TEXT,
  executed_at TEXT,
  backup_path TEXT,
  warned_at TEXT,
  err TEXT,
  "owner_appr" TEXT,
  "owner_appr_at" TEXT
);
CREATE TABLE IF NOT EXISTS account_register (
  user_id INTEGER PRIMARY KEY, username TEXT, name TEXT, role TEXT, active INTEGER,
  company TEXT, job_title TEXT, kind TEXT, basis TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS action_geo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    request_id TEXT,
    user_id INTEGER, username TEXT, role TEXT,
    entity TEXT, entity_id TEXT, action TEXT,
    lat REAL, lng REAL, acc REAL, ts_ms INTEGER, ts_skew_ms INTEGER,
    ip TEXT, ua TEXT, is_test INTEGER NOT NULL DEFAULT 0
  );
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
CREATE TABLE IF NOT EXISTS activities (id INTEGER PRIMARY KEY AUTOINCREMENT, ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT, note TEXT, remind_at TEXT, remind_to INTEGER, done INTEGER NOT NULL DEFAULT 0, done_at TEXT, done_by TEXT, notified_at TEXT, created_at TEXT, created_by_id INTEGER, created_by TEXT);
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
CREATE TABLE IF NOT EXISTS admin_login_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, at TEXT, ip TEXT, ua TEXT, did TEXT, seq_in_hour INTEGER, alerted INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS "advisor_deadlines" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "item_name" TEXT,"category" TEXT,"due_date" TEXT,"notes" TEXT,"status" TEXT,"notified_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);
CREATE TABLE IF NOT EXISTS advisor_warnings (id INTEGER PRIMARY KEY AUTOINCREMENT, advisor_code TEXT, kind TEXT, text TEXT, where_at TEXT, action TEXT, status TEXT, decision_id INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS advisors(
  code TEXT PRIMARY KEY,         -- AD-01
  name TEXT NOT NULL,
  specialty TEXT,                -- قانوني | ضرائب | IT | تأمين | ...
  kind TEXT,                     -- شخص | مكتب | داخلي
  contact TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  note TEXT, created_at TEXT
, real_name TEXT);
CREATE TABLE IF NOT EXISTS agent_alias(
    agent_key TEXT PRIMARY KEY,
    layout_id TEXT NOT NULL,
    note TEXT,
    created_at TEXT,
    created_by TEXT
  );
CREATE TABLE IF NOT EXISTS agent_changes (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, party TEXT, from_agent TEXT, to_agent TEXT, reason TEXT, status TEXT, created_at TEXT, agent_reason TEXT, agent_at TEXT, admin_reason TEXT, decided_at TEXT, decided_by TEXT);
CREATE TABLE IF NOT EXISTS agent_notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, agent_code TEXT, task_id TEXT, type TEXT, text TEXT, read_at TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS agent_owner_links (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, party TEXT, initiated_by TEXT, status TEXT, note TEXT, created_at TEXT, decided_at TEXT, decided_by TEXT);
CREATE TABLE IF NOT EXISTS agent_payouts (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, amount REAL NOT NULL, date TEXT NOT NULL, note TEXT, by TEXT, by_name TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS agent_status(
    agent_key TEXT PRIMARY KEY,
    name_ar TEXT,
    name_en TEXT,
    role TEXT,
    state TEXT,
    current_task TEXT,
    last_heartbeat TEXT,
    updated_by TEXT,
    updated_at TEXT
  , state_label TEXT);
CREATE TABLE IF NOT EXISTS agent_todos(
    agent_key TEXT,
    todo_id TEXT,
    title TEXT,
    status TEXT,
    owner TEXT,
    updated_at TEXT
  );
CREATE TABLE IF NOT EXISTS agent_truck_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, party TEXT, data TEXT, status TEXT, truck TEXT, reason TEXT, created_at TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS agents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  user_id INTEGER,
  name TEXT NOT NULL,
  phone TEXT,
  area TEXT,
  track TEXT,
  status TEXT NOT NULL,
  reg_fee REAL,
  trip_pct REAL,
  join_date TEXT,
  notes TEXT,
  created_at TEXT,
  created_by TEXT,
  "license_no" TEXT,
  "license_issue" TEXT,
  "license_exp" TEXT,
  "own_party" TEXT,
  name_ar TEXT,
  name_en TEXT,
  is_test INTEGER,
  "national_id" TEXT
);
CREATE TABLE IF NOT EXISTS alert_seen (user_id INTEGER NOT NULL, key TEXT NOT NULL, seen_at TEXT, PRIMARY KEY (user_id, key));
CREATE TABLE IF NOT EXISTS alerts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT,
  kind TEXT,
  entity TEXT,
  code TEXT,
  field TEXT,
  before TEXT,
  after TEXT,
  task_ref TEXT,
  reason TEXT,
  actor TEXT,
  executor TEXT,
  sent INTEGER DEFAULT 0,
  sent_at TEXT,
  "client_name" TEXT,
  "fields" TEXT,
  "summary" TEXT,
  "task_title" TEXT
);
CREATE TABLE IF NOT EXISTS alog_failures (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, action TEXT, entity TEXT, entity_id TEXT, err TEXT);
CREATE TABLE IF NOT EXISTS api_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, key_id INTEGER, key_name TEXT, endpoint TEXT, method TEXT, status INTEGER, latency_ms INTEGER, ip TEXT, request_id TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS api_hook_log (id INTEGER PRIMARY KEY AUTOINCREMENT, hook INTEGER NOT NULL, event TEXT, at TEXT, status INTEGER, attempts INTEGER, error TEXT, duration_ms INTEGER);
CREATE TABLE IF NOT EXISTS api_hooks (id INTEGER PRIMARY KEY AUTOINCREMENT, key_id INTEGER NOT NULL, url TEXT NOT NULL, secret TEXT NOT NULL, events TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, created_by TEXT, last_at TEXT, last_status INTEGER, last_error TEXT, fails INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS api_idem (key_id INTEGER NOT NULL, idem_key TEXT NOT NULL, endpoint TEXT, response TEXT, at TEXT, PRIMARY KEY (key_id, idem_key));
CREATE TABLE IF NOT EXISTS api_keys (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, prefix TEXT NOT NULL, hash TEXT UNIQUE NOT NULL, side TEXT NOT NULL DEFAULT 'client', party TEXT NOT NULL, scopes TEXT NOT NULL DEFAULT '[]', rate_limit INTEGER, ip_allow TEXT, status TEXT NOT NULL DEFAULT 'active', approved_by TEXT, approved_at TEXT, expires_at TEXT, revoked_at TEXT, revoked_by TEXT, created_at TEXT NOT NULL, created_by TEXT, last_used_at TEXT, use_count INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS app_builds (id INTEGER PRIMARY KEY AUTOINCREMENT, app_key TEXT NOT NULL, name TEXT NOT NULL, version TEXT NOT NULL, build_number INTEGER, file_path TEXT NOT NULL, size_bytes INTEGER, sha256 TEXT, built_at TEXT, notes TEXT, created_at TEXT, created_by TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS app_items(id INTEGER PRIMARY KEY AUTOINCREMENT, app_key TEXT NOT NULL, src TEXT NOT NULL, ref TEXT NOT NULL, note TEXT, added_by TEXT, added_at TEXT, UNIQUE(app_key,src,ref));
CREATE TABLE IF NOT EXISTS app_stages(id INTEGER PRIMARY KEY AUTOINCREMENT, app TEXT NOT NULL, stage_no INTEGER NOT NULL, stage_name TEXT NOT NULL, status TEXT, note TEXT, updated_at TEXT, UNIQUE(app,stage_no));
CREATE TABLE IF NOT EXISTS apps(key TEXT PRIMARY KEY, name TEXT NOT NULL, owner_agent TEXT, owner_human TEXT, project_code TEXT, status TEXT DEFAULT 'نشط', created_at TEXT, updated_at TEXT);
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
CREATE TABLE IF NOT EXISTS archived (ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, at TEXT, by TEXT, PRIMARY KEY (ref_e, ref_code));
CREATE TABLE IF NOT EXISTS assist_use_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, kind TEXT, day TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT, expiry TEXT, review TEXT, review_by TEXT, review_at TEXT, review_note TEXT, source TEXT, shot_at TEXT, lat REAL, lng REAL, sha256 TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT,
  user TEXT,
  action TEXT,
  entity TEXT,
  code TEXT,
  detail TEXT,
  ip TEXT,
  "executor" TEXT,
  "task_ref" TEXT
);
CREATE TABLE IF NOT EXISTS audit_sync(id INTEGER PRIMARY KEY CHECK(id=1), last_ok_at TEXT, last_fail_at TEXT, last_error TEXT, rows INTEGER, source TEXT);
CREATE TABLE IF NOT EXISTS audit_verdicts(item_no TEXT PRIMARY KEY, verdict TEXT, evidence TEXT, path TEXT, checked_at TEXT, updated_at TEXT, shot_ref TEXT);
CREATE TABLE IF NOT EXISTS auth_tokens(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, hash TEXT, kind TEXT, expires TEXT, revoked_at TEXT, device TEXT, created_at TEXT, replaced_by TEXT, last_used TEXT);
CREATE TABLE IF NOT EXISTS auto_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, rule TEXT NOT NULL, ok INTEGER, sent INTEGER DEFAULT 0, detail TEXT, test INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS auto_rules (key TEXT PRIMARY KEY, cfg TEXT, last_slot TEXT, last_run TEXT, last_ok INTEGER, last_msg TEXT);
CREATE TABLE IF NOT EXISTS auto_sent (rule TEXT NOT NULL, ref TEXT NOT NULL, at TEXT, PRIMARY KEY(rule, ref));
CREATE TABLE IF NOT EXISTS axle_configs (code TEXT PRIMARY KEY, seq INTEGER NOT NULL, title TEXT NOT NULL, vehicle TEXT, axles_json TEXT NOT NULL, axle_count INTEGER NOT NULL, printed_tons REAL NOT NULL, axle_sum REAL NOT NULL, verified INTEGER NOT NULL DEFAULT 1, note TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT, updated_at TEXT, name_ar TEXT, name_en TEXT);
CREATE TABLE IF NOT EXISTS backup_auto (id INTEGER PRIMARY KEY CHECK (id=1), enabled INTEGER NOT NULL DEFAULT 0, pw_enc TEXT, set_by TEXT, set_at TEXT, last_day TEXT, last_at TEXT, last_ok INTEGER, last_note TEXT, verify_ok INTEGER, verify_at TEXT, verify_note TEXT, last_success_at TEXT, last_tick_at TEXT, last_attempt_at TEXT);
CREATE TABLE IF NOT EXISTS backup_last_saved (id INTEGER PRIMARY KEY CHECK (id=1), name TEXT, folder TEXT, bytes INTEGER, sha TEXT, verified INTEGER, at TEXT, by TEXT);
CREATE TABLE IF NOT EXISTS backup_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, user TEXT, dest TEXT NOT NULL, bytes INTEGER, sha TEXT, ok INTEGER NOT NULL, note TEXT, name TEXT, counts TEXT, place TEXT, fp TEXT);
CREATE TABLE IF NOT EXISTS bank_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, label TEXT, bank TEXT, account_no TEXT, iban TEXT, currency TEXT, gl_account TEXT, opening_balance REAL DEFAULT 0, opening_date TEXT, transfer_account_id INTEGER, active INTEGER NOT NULL DEFAULT 1, is_test INTEGER NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS bank_statement_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, statement_id INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0, value_date TEXT, description TEXT, ref TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, balance REAL, match_status TEXT NOT NULL DEFAULT 'unmatched', match_type TEXT, matched_kind TEXT, matched_ref TEXT, matched_amount REAL, matched_by TEXT, matched_at TEXT, note TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS bank_statements (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, period_from TEXT, period_to TEXT, opening REAL DEFAULT 0, closing REAL DEFAULT 0, file_name TEXT, status TEXT NOT NULL DEFAULT 'open', imported_by TEXT, imported_at TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS blocked_devices (user_id INTEGER NOT NULL, did TEXT NOT NULL, label TEXT, blocked_at INTEGER NOT NULL, blocked_by TEXT, PRIMARY KEY(user_id, did));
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
CREATE TABLE IF NOT EXISTS bol_counters (
    key TEXT PRIMARY KEY,                 -- bol:YYYY | seal
    val INTEGER NOT NULL
  );
CREATE TABLE IF NOT EXISTS bol_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT NOT NULL, version INTEGER NOT NULL, decision TEXT NOT NULL, reason TEXT, user_id INTEGER, username TEXT, party TEXT, at TEXT NOT NULL, UNIQUE(bol_no, version));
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
CREATE TABLE IF NOT EXISTS bol_signatures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bol_id INTEGER NOT NULL REFERENCES bols(id),
  version INTEGER NOT NULL,
  -- التوقيع على إصدار بعينه
    role TEXT NOT NULL,
  -- shipper | driver | receiver
    signer_name TEXT NOT NULL,
  method TEXT NOT NULL,
  -- email_code | driver_app
    signed_at TEXT NOT NULL,
  driver_code TEXT,
  "signed_by" TEXT,
  UNIQUE(bol_id, version, role)
);
CREATE TABLE IF NOT EXISTS bol_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL REFERENCES bols(id),
    version INTEGER NOT NULL,
    change_note TEXT NOT NULL,            -- وصف التغيير: «تصاريح 0 ← 500»
    changed_by TEXT NOT NULL,
    changed_at TEXT NOT NULL
  );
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
    is_test INTEGER NOT NULL DEFAULT 0,
    valid_until TEXT,
    issue_mode TEXT,
    stall_stage TEXT,
    stall_reason TEXT
  );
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
CREATE TABLE IF NOT EXISTS car_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, kind TEXT NOT NULL, category TEXT, amount REAL, date TEXT, note TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT);
CREATE TABLE IF NOT EXISTS cargo_safety (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name_ar TEXT NOT NULL, name_en TEXT, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS cargo_trailers (cargo TEXT NOT NULL, trailer TEXT NOT NULL, PRIMARY KEY (cargo, trailer));
CREATE TABLE IF NOT EXISTS cargo_trucks (cargo TEXT NOT NULL, truck TEXT NOT NULL, PRIMARY KEY(cargo,truck));
CREATE TABLE IF NOT EXISTS cargo_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT,
  descr TEXT,
  active INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0,
  created_at TEXT,
  updated_at TEXT,
  ins_rate REAL,
  "safety_rules" TEXT
);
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
CREATE TABLE IF NOT EXISTS cash_plan_scenarios (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, params TEXT, created_at TEXT, created_by TEXT);
CREATE TABLE IF NOT EXISTS cash_plan_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT, payload TEXT, created_at TEXT, created_by TEXT);
CREATE TABLE IF NOT EXISTS chain_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, kind TEXT NOT NULL, truck TEXT, trailer TEXT, driver TEXT, agent TEXT, from_value TEXT, to_value TEXT, reason TEXT, decided_by TEXT, decision_role TEXT, note TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS chat_history (id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, text TEXT NOT NULL, at TEXT);
CREATE TABLE IF NOT EXISTS check_rules (rule_key TEXT PRIMARY KEY, name TEXT NOT NULL, cond TEXT NOT NULL, tbl TEXT, field TEXT, reason TEXT NOT NULL, severity TEXT NOT NULL DEFAULT 'red', active INTEGER NOT NULL DEFAULT 1, updated_at TEXT);
CREATE TABLE IF NOT EXISTS chg_tmp(id integer primary key, username text, old_role text, new_role text);
CREATE TABLE IF NOT EXISTS client_addresses (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, label TEXT, line TEXT NOT NULL, city TEXT, notes TEXT, is_default INTEGER DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS client_cargo_types (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(party_code, name));
CREATE TABLE IF NOT EXISTS client_contracts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_code TEXT NOT NULL,
  kind TEXT NOT NULL,
  trucks_count INTEGER,
  truck_type TEXT,
  duration TEXT,
  from_place TEXT,
  to_place TEXT,
  cargo TEXT,
  quantities TEXT,
  company TEXT,
  notes TEXT,
  status TEXT NOT NULL,
  price REAL,
  price_cur TEXT,
  price_note TEXT,
  price_by TEXT,
  price_at TEXT,
  created_at TEXT NOT NULL,
  qty_type TEXT,
  qty_value REAL,
  qty_unit TEXT,
  start_date TEXT,
  end_date TEXT,
  terms_json TEXT,
  terms_text TEXT,
  pay_method TEXT,
  pay_days INTEGER,
  price_basis TEXT,
  price_total REAL,
  valid_until TEXT,
  ops_terms TEXT,
  contract_no TEXT,
  template_id INTEGER,
  clause_votes TEXT,
  clause_at TEXT,
  ins_type TEXT,
  cargo_value REAL,
  ins_rate REAL,
  ins_premium REAL,
  total_price REAL,
  veh_body TEXT,
  veh_tons REAL,
  veh_axles INTEGER,
  veh_dims TEXT,
  veh_reqs TEXT,
  late_fee_pct REAL DEFAULT 1,
  decided_at TEXT,
  "advance_pct" REAL,
  "pay_terms" TEXT,
  "signature_id" INTEGER,
  "signed_at" TEXT,
  "signed_by" TEXT,
  "signed_hash" TEXT
);
CREATE TABLE IF NOT EXISTS client_credit_limits (
  party_code TEXT PRIMARY KEY,
  limit_amount REAL NOT NULL DEFAULT 0,
  currency TEXT DEFAULT 'جنيه',
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  set_by TEXT,
  set_at TEXT
);
CREATE TABLE IF NOT EXISTS client_credits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_code TEXT NOT NULL,
  amount REAL NOT NULL,
  -- ٢٨ ديسمبر ٢٠٢٦ (UJ-MONEY-02): تعريف واحد للجدول. المخطط ده كان أشد من تعريف invoices.js
  -- (cur NOT NULL · created_at NOT NULL)، فأي كتابة بالمخطط الجديد (currency/remaining/at) كانت هتفشل على قاعدة جديدة.
  -- الأعمدة القديمة بتفضل موجودة بقيم افتراضية، ومش إجبارية.
  cur TEXT DEFAULT 'EGP',
  bol_id INTEGER,
  bol_no TEXT,
  ref TEXT,
  source TEXT,
  created_at TEXT,
  "at" TEXT,
  "created_by" TEXT,
  "currency" TEXT NOT NULL DEFAULT 'جنيه',
  "note" TEXT,
  "refund_state" TEXT DEFAULT 'رصيد',
  "remaining" REAL NOT NULL DEFAULT 0,
  "source_ref" TEXT
);
CREATE TABLE IF NOT EXISTS client_pay_methods (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, kind TEXT NOT NULL, label TEXT, details TEXT, is_default INTEGER DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS client_places (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, label TEXT, name TEXT, addr TEXT, lat REAL, lng REAL, uses INTEGER DEFAULT 1, created_at TEXT NOT NULL, last_used TEXT NOT NULL, pinned INTEGER DEFAULT 0, city TEXT, notes TEXT, is_default INTEGER DEFAULT 0, name_ar TEXT, name_en TEXT);
CREATE TABLE IF NOT EXISTS client_social_checks (party_code TEXT NOT NULL, network TEXT NOT NULL, url TEXT NOT NULL, status TEXT NOT NULL, note TEXT, checked_at TEXT NOT NULL, PRIMARY KEY(party_code, network));
CREATE TABLE IF NOT EXISTS client_transfers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, party TEXT NOT NULL, amount REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP',
    channel TEXT NOT NULL, ref_no TEXT NOT NULL, transfer_ref TEXT NOT NULL, status TEXT NOT NULL, note TEXT,
    receipt_name TEXT, receipt_mime TEXT, receipt_size INTEGER, receipt_stored TEXT,
    created_by TEXT, created_at TEXT NOT NULL,
    decided_by TEXT, decided_at TEXT, decision_note TEXT, ledger_code TEXT, pay_number_id INTEGER, pay_number TEXT);
CREATE TABLE IF NOT EXISTS code_seq (kind TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT, created_by_id INTEGER, created_by TEXT);
CREATE TABLE IF NOT EXISTS company_docs(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, number TEXT, extra TEXT, expiry TEXT, state TEXT, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS consistency_findings(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,tab TEXT,row_ref TEXT,item_no TEXT,problem TEXT,evidence TEXT,verdict TEXT,fix TEXT,unverified TEXT,status TEXT DEFAULT 'مفتوح',updated_at TEXT);
CREATE TABLE IF NOT EXISTS consistency_sync(id INTEGER PRIMARY KEY CHECK(id=1),last_ok_at TEXT,last_fail_at TEXT,last_error TEXT,rows INTEGER,source TEXT);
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
CREATE TABLE IF NOT EXISTS contract_docs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, kind TEXT NOT NULL DEFAULT 'other',
    title TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
    reviewer TEXT, reviewed_at TEXT, review_note TEXT, effective_from TEXT,
    created_by TEXT, created_at TEXT, updated_by TEXT, updated_at TEXT,
    is_test INTEGER DEFAULT 0, UNIQUE(code, version));
CREATE TABLE IF NOT EXISTS contract_pay_terms (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, code TEXT, name TEXT, deposit_pct REAL DEFAULT 10, after_load_pct REAL DEFAULT 60, before_unload_pct REAL DEFAULT 30, active INTEGER DEFAULT 1, notes TEXT, created_at TEXT NOT NULL, created_by TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS contract_review_batch_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id INTEGER NOT NULL,
    doc_code TEXT NOT NULL, doc_version INTEGER NOT NULL,
    snapshot_body TEXT NOT NULL, status_at_snapshot TEXT);
CREATE TABLE IF NOT EXISTS contract_review_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, note TEXT,
    created_by TEXT, created_at TEXT, sent_at TEXT, sent_to TEXT, closed_at TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS contract_templates (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, terms_json TEXT NOT NULL, is_default INTEGER DEFAULT 0, active INTEGER DEFAULT 1, note TEXT, created_by TEXT, created_at TEXT, updated_at TEXT, "kind" TEXT);
CREATE TABLE IF NOT EXISTS convo_msg (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    side TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'text',
    body TEXT,
    meta TEXT,
    source TEXT,
    created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS "custody" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "date" TEXT,
  "operation" TEXT,
  "side" TEXT,
  "amount" REAL,
  "method" TEXT,
  "received_by" TEXT,
  "doc_no" TEXT,
  "notes" TEXT,
  "review" TEXT,
  "reported_by" TEXT,
  "review_by" TEXT,
  "review_at" TEXT,
  "review_note" TEXT,
  "void" TEXT,
  "void_reason" TEXT,
  "void_by" TEXT,
  "void_at" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  "custody_at" TEXT,
  "custody_place" TEXT,
  "custody_place_source" TEXT,
  "delegate_at" TEXT,
  "delegate_by" TEXT,
  "delegate_doc" TEXT,
  "delegate_name" TEXT,
  "delegate_role" TEXT
);
CREATE TABLE IF NOT EXISTS dash_ctx (
  id INTEGER PRIMARY KEY CHECK (id=1),
  actor TEXT NOT NULL DEFAULT 'system'
);
CREATE TABLE IF NOT EXISTS dash_decisions(id INTEGER PRIMARY KEY AUTOINCREMENT, section TEXT NOT NULL DEFAULT '', item_code TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, decided_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'قرار', created_at TEXT NOT NULL);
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
CREATE TABLE IF NOT EXISTS dash_evidence (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, type TEXT NOT NULL, ref TEXT, sha256 TEXT, note TEXT, at TEXT, by TEXT);
CREATE TABLE IF NOT EXISTS dash_gaps (
  code TEXT PRIMARY KEY,
  gap TEXT NOT NULL,
  prover TEXT NOT NULL DEFAULT '',
  evidence TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);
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
CREATE TABLE IF NOT EXISTS dash_rules (code TEXT PRIMARY KEY, title TEXT, text TEXT, verify_method TEXT, version TEXT, at TEXT, by TEXT);
CREATE TABLE IF NOT EXISTS dash_sample (entity TEXT PRIMARY KEY, payload TEXT NOT NULL, at TEXT);
-- 2026-12-27: كان في الترحيلات بس (migrations/mig-schema-1226.sql) ومش في الـschema — قاعدة جديدة من schema.sql
-- كانت تطلع ناقصة جدول موجود على برود. نفس الـDDL بالحرف عشان المسارين يطلعوا نفس القاعدة.
CREATE TABLE IF NOT EXISTS dash_stall_alerts ( code TEXT NOT NULL, reason TEXT NOT NULL, bucket TEXT NOT NULL, sent_at TEXT, tried_at TEXT, last_error TEXT, PRIMARY KEY (code, reason, bucket));
CREATE TABLE IF NOT EXISTS dash_standards (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS dash_status_hist (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, old_status TEXT, new_status TEXT, owner TEXT, executor TEXT, batch TEXT, at TEXT, by TEXT);
CREATE TABLE IF NOT EXISTS dec_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, dec_code TEXT NOT NULL, kind TEXT NOT NULL, title TEXT, url TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, note TEXT, by TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS dec_tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, dec_code TEXT NOT NULL, task_code TEXT NOT NULL, at TEXT, by TEXT, UNIQUE(dec_code, task_code));
CREATE TABLE IF NOT EXISTS decision_opinions(id INTEGER PRIMARY KEY AUTOINCREMENT, decision_id INTEGER NOT NULL, advisor_code TEXT, opinion TEXT, warning INTEGER DEFAULT 0, created_at TEXT, recommendation TEXT);
CREATE TABLE IF NOT EXISTS decision_path(id INTEGER PRIMARY KEY AUTOINCREMENT, decision_id INTEGER NOT NULL, from_ref TEXT, to_ref TEXT, note TEXT, created_at TEXT);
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
CREATE TABLE IF NOT EXISTS deleted_rows(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  tbl TEXT NOT NULL,
  code TEXT,
  row_json TEXT,
  src TEXT);
CREATE TABLE IF NOT EXISTS demo_hidden (entity TEXT NOT NULL, code TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 1, by TEXT, at TEXT, PRIMARY KEY(entity,code));
CREATE TABLE IF NOT EXISTS demo_pref (username TEXT PRIMARY KEY, on_ INTEGER NOT NULL DEFAULT 0, at TEXT);
CREATE TABLE IF NOT EXISTS dept (key TEXT PRIMARY KEY, label TEXT NOT NULL, parent TEXT, active INTEGER DEFAULT 1, created_at TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS dept_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dept TEXT NOT NULL,
  subject TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL,
  decided_on TEXT,
  by TEXT,
  updated_at TEXT,
  created_at TEXT,
  pct_set INTEGER NOT NULL DEFAULT 0,
  pct INTEGER NOT NULL DEFAULT 0,
  "due_on" TEXT,
  "owner" TEXT
);
CREATE TABLE IF NOT EXISTS dept_owners(id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT UNIQUE, owner_code TEXT, status TEXT, note TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS dept_party (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, dept TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS dept_staff (dept TEXT NOT NULL, username TEXT NOT NULL, level TEXT NOT NULL, p_add INTEGER NOT NULL DEFAULT 0, p_edit INTEGER NOT NULL DEFAULT 0, p_del INTEGER NOT NULL DEFAULT 0, p_dec INTEGER NOT NULL DEFAULT 0, set_by TEXT, set_at TEXT, PRIMARY KEY(dept, username));
CREATE TABLE IF NOT EXISTS detention_rates(id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, ref TEXT NOT NULL, per_block REAL, block_hours REAL, currency TEXT, free_hours REAL, bearer TEXT, note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT);
CREATE TABLE IF NOT EXISTS dev_defects (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, details TEXT, severity TEXT NOT NULL, status TEXT NOT NULL, screen TEXT, plan_id INTEGER, resolution TEXT, reported_by TEXT, reported_at TEXT, updated_by TEXT, updated_at TEXT, resolved_at TEXT, kind TEXT, owner TEXT);
CREATE TABLE IF NOT EXISTS dev_doc_files (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id INTEGER NOT NULL, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, by TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS dev_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, link TEXT, note TEXT, role TEXT NOT NULL DEFAULT 'all', updated_by TEXT, updated_at TEXT, created_at TEXT, pct INTEGER NOT NULL DEFAULT 0, pct_set INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS dev_plan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  pct INTEGER NOT NULL DEFAULT 0,
  pct_set INTEGER NOT NULL DEFAULT 0,
  owner TEXT,
  owner_kind TEXT,
  note TEXT,
  ref TEXT,
  updated_by TEXT,
  updated_at TEXT,
  created_at TEXT,
  phase INTEGER NOT NULL DEFAULT 0,
  deployed_at TEXT,
  plan_id INTEGER NOT NULL DEFAULT 1,
  dept TEXT,
  doc_status TEXT,
  doc_by TEXT,
  doc_at TEXT,
  doc_expert TEXT,
  doc_note TEXT,
  depends_on TEXT,
  due TEXT,
  gate TEXT,
  "pr_rev" REAL,
  "pr_legal" REAL,
  "pr_dep" REAL,
  "pr_eff" REAL,
  "pr_spd" REAL,
  "pr_total" REAL,
  "pr_why" TEXT,
  "pr_at" TEXT,
  "owner_code" TEXT,
  "advisor_code" TEXT,
  "app_key" TEXT,
  "channel" TEXT,
  "mkt_msg" TEXT,
  "landing" INTEGER DEFAULT 0,
  "p4" INTEGER,
  "p4_why" TEXT,
  "evidence" TEXT,
  "evidence_state" TEXT,
  "group_name" TEXT,
  "order_no" TEXT,
  "prev_ref" TEXT,
  "source" TEXT
);
CREATE TABLE IF NOT EXISTS dev_plan_hist (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, at TEXT NOT NULL, by TEXT, action TEXT NOT NULL, field TEXT, before TEXT, after TEXT, decision_id INTEGER, decision_txt TEXT);
CREATE TABLE IF NOT EXISTS dev_plan_log (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER NOT NULL, at TEXT NOT NULL, by TEXT, action TEXT NOT NULL, ver INTEGER, detail TEXT, reason TEXT, decision_id INTEGER, decision_txt TEXT, snapshot TEXT);
CREATE TABLE IF NOT EXISTS dev_plan_phases (plan_id INTEGER NOT NULL, no INTEGER NOT NULL, name TEXT NOT NULL, PRIMARY KEY(plan_id, no));
CREATE TABLE IF NOT EXISTS dev_plan_proof (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT, url TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, review_status TEXT NOT NULL DEFAULT 'بانتظار المراجعة', review_by TEXT, review_at TEXT, review_note TEXT, by TEXT, at TEXT, task_code TEXT, item_ref TEXT);
CREATE TABLE IF NOT EXISTS dev_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT NOT NULL, dept TEXT, note TEXT, created_by TEXT, created_at TEXT, frozen INTEGER NOT NULL DEFAULT 0, frozen_ver TEXT, frozen_at TEXT, frozen_by TEXT, freeze_mode TEXT NOT NULL DEFAULT 'scope', owner TEXT);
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
CREATE TABLE IF NOT EXISTS device_platforms (user_id INTEGER NOT NULL, platform TEXT NOT NULL, did TEXT, ua TEXT, first_seen INTEGER, last_seen INTEGER, n INTEGER DEFAULT 1, PRIMARY KEY(user_id, platform));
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
CREATE TABLE IF NOT EXISTS doc_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id INTEGER NOT NULL, subject_type TEXT NOT NULL, subject_code TEXT NOT NULL,
    kind TEXT, visible_to TEXT, created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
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
CREATE TABLE IF NOT EXISTS doc_text(doc_id INTEGER PRIMARY KEY, body TEXT, chars INTEGER, updated_at TEXT);
CREATE TABLE IF NOT EXISTS docs (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT, category TEXT, content TEXT, version INTEGER DEFAULT 1, status TEXT DEFAULT 'مسودة', created_at TEXT, updated_at TEXT, updated_by TEXT);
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
CREATE TABLE IF NOT EXISTS document_access_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER, user_id INTEGER NOT NULL, role TEXT NOT NULL,
 attachment_id INTEGER, owner_ref TEXT,
 action TEXT NOT NULL CHECK(action IN ('requested','approved','rejected','viewed','denied','expired','revoked','uploaded','corrupt')),
 platform TEXT, ip TEXT, ts TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS document_access_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT, operation_id INTEGER NOT NULL, attachment_id INTEGER NOT NULL REFERENCES attachments(id),
 doc_kind TEXT NOT NULL, requester_id INTEGER NOT NULL, requester_role TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(length(trim(reason))>0),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','revoked')),
 created_at TEXT NOT NULL DEFAULT (datetime('now')), decided_by INTEGER, decided_at TEXT, decision_note TEXT,
 expires_at TEXT, revoked_by INTEGER, revoked_at TEXT);
CREATE TABLE IF NOT EXISTS document_favorites (
  doc_id INTEGER NOT NULL,
  username TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (doc_id, username)
);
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
CREATE TABLE IF NOT EXISTS document_sections (
  key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  roles TEXT NOT NULL,
  upload_roles TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 99
);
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
CREATE TABLE IF NOT EXISTS domestic_routes(id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_key TEXT NOT NULL, to_key TEXT NOT NULL, from_place TEXT, to_place TEXT,
    km REAL, price30 REAL NOT NULL, effective_date TEXT, source TEXT, created_at TEXT, created_by TEXT);
CREATE TABLE IF NOT EXISTS driver_code_seq(n INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT);
CREATE TABLE IF NOT EXISTS driver_contacts (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, operation TEXT NOT NULL, driver TEXT, driver_code TEXT, party TEXT, user_id INTEGER, username TEXT, channel TEXT NOT NULL, ip TEXT, ua TEXT);
CREATE TABLE IF NOT EXISTS driver_invites (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT, agent TEXT, driver TEXT NOT NULL, status TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS driver_links (id INTEGER PRIMARY KEY AUTOINCREMENT, driver TEXT NOT NULL, truck TEXT NOT NULL, party TEXT, status TEXT NOT NULL, note TEXT, requested_by TEXT, requested_at TEXT, decided_by TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT);
CREATE TABLE IF NOT EXISTS "driver_moves" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"driver" TEXT,"from_supplier" TEXT,"to_supplier" TEXT,"by" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);
CREATE TABLE IF NOT EXISTS driver_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, driver TEXT, note TEXT NOT NULL, at TEXT NOT NULL, by TEXT);
CREATE TABLE IF NOT EXISTS driver_sos(
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, driver TEXT, driver_name TEXT, user_id INTEGER,
    op TEXT, truck TEXT, owner_party TEXT, agent TEXT, lat TEXT, lng TEXT,
    device_at TEXT, arrived_at TEXT, late INTEGER NOT NULL DEFAULT 0, late_by_seconds INTEGER NOT NULL DEFAULT 0,
    note TEXT, status TEXT NOT NULL DEFAULT 'open', incident TEXT, report TEXT,
    ack_by TEXT, ack_at TEXT, escalated_at TEXT, stale_notified_at TEXT,
    closed_by TEXT, closed_at TEXT, close_note TEXT,
    last_lat TEXT, last_lng TEXT, last_point_at TEXT, points_count INTEGER NOT NULL DEFAULT 0,
    is_test INTEGER NOT NULL DEFAULT 0, created_at TEXT, escalated2_at TEXT, escalated2_by TEXT);
CREATE TABLE IF NOT EXISTS driver_sos_points(
    id INTEGER PRIMARY KEY AUTOINCREMENT, sos INTEGER NOT NULL, lat TEXT, lng TEXT, accuracy TEXT,
    device_at TEXT, arrived_at TEXT, source TEXT, created_at TEXT);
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
CREATE TABLE IF NOT EXISTS driver_unlinks (id INTEGER PRIMARY KEY AUTOINCREMENT, link INTEGER NOT NULL, by_side TEXT NOT NULL, by_user TEXT, reason TEXT, status TEXT NOT NULL, admin_needed INTEGER NOT NULL DEFAULT 0, decided_by TEXT, decided_at TEXT, decision_note TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS driver_verify_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, driver TEXT, at TEXT NOT NULL,
    lat REAL, lon REAL, selfie_doc TEXT, face_ref_doc TEXT, matched TEXT, by_user TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS "drivers" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "name" TEXT,
  "national_id" TEXT,
  "phone" TEXT,
  "phone2" TEXT,
  "license_no" TEXT,
  "license_class" TEXT,
  "license_exp" TEXT,
  "supplier" TEXT,
  "agent" TEXT,
  "status" TEXT,
  "join_date" TEXT,
  "address" TEXT,
  "notes" TEXT,
  "approval" TEXT,
  "approval_by" TEXT,
  "approval_at" TEXT,
  "approval_note" TEXT,
  "source" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER,
  driver_code TEXT,
  display_handle TEXT,
  "is_archived" INTEGER DEFAULT 0,
  "face_ref_doc" TEXT,
  "face_ref_approved" TEXT,
  "face_ref_note" TEXT,
  "acquired_by" TEXT,
  "acquired_source" TEXT,
  "acquired_at" TEXT,
  "acquired_by_user" TEXT,
  "id_is_placeholder" INTEGER DEFAULT 0,
  "name_ar" TEXT,
  "name_en" TEXT,
  "national_id_suggested" TEXT,
  "training_at" TEXT,
  "training_score" INTEGER,
  "training_state" TEXT
);
CREATE TABLE IF NOT EXISTS drv_session_alerts(id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL, level INTEGER NOT NULL, at TEXT NOT NULL, moving_sec INTEGER,
    user_id INTEGER, driver TEXT, op TEXT, gap_sec INTEGER DEFAULT 0, notified INTEGER DEFAULT 0, UNIQUE(session_id, level));
CREATE TABLE IF NOT EXISTS drv_sessions(id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL, username TEXT, driver TEXT, op TEXT,
    started_at TEXT, ended_at TEXT, last_ts INTEGER, last_lat REAL, last_lng REAL,
    moving_sec INTEGER NOT NULL DEFAULT 0, unknown_gap_minutes INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open', end_reason TEXT, created_at TEXT);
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
CREATE TABLE IF NOT EXISTS edit_approvals(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, entity TEXT, code TEXT, user TEXT, task_ref TEXT, patch_json TEXT, fields TEXT, status TEXT, approved_by TEXT, approved_at TEXT, reason TEXT);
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
CREATE TABLE IF NOT EXISTS "employees" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "name" TEXT,
  "role" TEXT,
  "phone" TEXT,
  "status" TEXT,
  "notes" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  manager_code TEXT,
  dept TEXT,
  "national_id" TEXT,
  "id_is_placeholder" INTEGER DEFAULT 0,
  name_ar TEXT,
  name_en TEXT,
  "scope" TEXT
);
CREATE TABLE IF NOT EXISTS entry_permits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, op_code TEXT, driver TEXT, truck TEXT,
    site_name TEXT, site_place TEXT,
    permit_no TEXT, issued_at TEXT, issued_by TEXT, issued_role TEXT,
    valid_from TEXT, valid_until TEXT, status TEXT DEFAULT 'active',
    cancelled_at TEXT, cancelled_by TEXT, cancelled_role TEXT, cancel_reason TEXT,
    notes TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0, warnings TEXT);
CREATE TABLE IF NOT EXISTS "expenses" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "date" TEXT,
  "category" TEXT,
  "amount" REAL,
  "method" TEXT,
  "payee" TEXT,
  "truck" TEXT,
  "details" TEXT,
  "status" TEXT,
  "requested_by" TEXT,
  "decided_by" TEXT,
  "decided_at" TEXT,
  "decision_note" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  "ref_no" TEXT,
  "pay_proof" TEXT,
  "pay_by" TEXT,
  "pay_at" TEXT,
  "stage" INTEGER,
  "bearer" TEXT,
  "operation" TEXT
);
CREATE TABLE IF NOT EXISTS external_trips (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, by_party TEXT, start_date TEXT, price REAL, status TEXT, created_at TEXT, from_place TEXT, to_place TEXT, trip_scope TEXT, tons REAL, code TEXT, plate TEXT, driver_name TEXT, driver_phone TEXT, cargo TEXT, cargo_type TEXT, currency TEXT, ack_text TEXT, ack_at TEXT, notes TEXT, approved_by TEXT, approved_at TEXT, reject_reason TEXT, done_at TEXT);
CREATE TABLE IF NOT EXISTS feature_advisor(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  feature_code TEXT NOT NULL,
  advisor_code TEXT NOT NULL,
  stance TEXT, opinion TEXT, source TEXT, at TEXT, by TEXT
);
CREATE TABLE IF NOT EXISTS feature_proofs(id INTEGER PRIMARY KEY AUTOINCREMENT, feature_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT, url TEXT, note TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, by TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS features(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT NOT NULL, area TEXT, status TEXT, audience TEXT, pain TEXT, benefit TEXT, pitch TEXT, edge TEXT, screen_url TEXT, sort INTEGER DEFAULT 100, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, rival TEXT, rival_note TEXT, decision_id TEXT, task_id TEXT, item_code TEXT, title_en TEXT);
CREATE TABLE IF NOT EXISTS file_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, name TEXT NOT NULL, kind TEXT, status TEXT, version TEXT, note TEXT, created_by TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS file_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, label TEXT NOT NULL, descr TEXT, sort INTEGER DEFAULT 100, auto INTEGER DEFAULT 0, created_by TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS fin_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, tbl TEXT NOT NULL, op TEXT NOT NULL, ref TEXT, amount REAL, party TEXT, review TEXT, extra TEXT);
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
CREATE TABLE IF NOT EXISTS followups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  party TEXT,
  owner TEXT,
  last_action TEXT,
  last_action_at TEXT,
  next_step TEXT,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'مفتوح',
  evidence TEXT,
  created_at TEXT,
  updated_at TEXT,
  "channel" TEXT,
  "escalated_at" TEXT,
  "op" TEXT,
  "reminded_at" TEXT
);
CREATE TABLE IF NOT EXISTS fuel_alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, akey TEXT UNIQUE, truck TEXT, type TEXT NOT NULL, reason TEXT, value REAL, threshold REAL, state TEXT NOT NULL DEFAULT 'مفتوح', seen_by TEXT, seen_at TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS fuel_allocations (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, month TEXT NOT NULL, amount REAL, liters REAL, consumed REAL, created_at TEXT);
CREATE TABLE IF NOT EXISTS fuel_cards (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL UNIQUE, nfc_serial TEXT, install_code TEXT, status TEXT, tank_l REAL, l_per_100 REAL, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS fuel_fills (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT NOT NULL, truck TEXT NOT NULL, driver TEXT, operation TEXT, station TEXT, station_lat REAL, station_lng REAL, liters REAL NOT NULL, price REAL NOT NULL, total REAL NOT NULL, odometer REAL, off_network INTEGER NOT NULL DEFAULT 0, petro_ref TEXT, source TEXT NOT NULL DEFAULT 'يدوي', match_state TEXT, expense_code TEXT, photo_id INTEGER, note TEXT, created_by TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS fuel_limits (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL UNIQUE, period TEXT, amount_limit REAL, liter_limit REAL, per_fill_limit REAL, fills_per_day REAL, work_days TEXT, carry_over INTEGER, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS fuel_statements (id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT NOT NULL, truck TEXT NOT NULL, driver TEXT, liters REAL, egp REAL, km REAL, l_per_100 REAL, prev_egp REAL, created_at TEXT);
CREATE TABLE IF NOT EXISTS fuel_topups (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT NOT NULL, amount REAL NOT NULL, method TEXT, transfer_ref TEXT, bank_confirmed_by TEXT, confirmed_at TEXT, note TEXT, created_by TEXT, created_at TEXT, state TEXT);
CREATE TABLE IF NOT EXISTS fuel_wallets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, balance REAL NOT NULL DEFAULT 0, balance_at TEXT, total_topup REAL NOT NULL DEFAULT 0, total_spend REAL NOT NULL DEFAULT 0, alert_min REAL, price REAL, note TEXT, created_at TEXT, updated_at TEXT);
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
CREATE TABLE IF NOT EXISTS fx_rates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  currency TEXT NOT NULL,
  rate_date TEXT NOT NULL,
  rate_to_egp REAL NOT NULL CHECK (rate_to_egp > 0),
  set_by TEXT NOT NULL,
  set_at TEXT NOT NULL DEFAULT (datetime('now')),
  note TEXT,
  -- الافتراضي 0 — الفلتر شغال على برود بقرار محمد 268521746، فأي DEFAULT 1 بيخفي بيانات حقيقية
  is_test INTEGER NOT NULL DEFAULT 0,
  UNIQUE(currency, rate_date),
  CHECK (UPPER(currency) <> 'EGP' AND currency <> 'جنيه')
);
CREATE TABLE IF NOT EXISTS geo_alias (alias_norm TEXT PRIMARY KEY, code TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS geo_cache (key TEXT PRIMARY KEY, at INTEGER, payload TEXT);
CREATE TABLE IF NOT EXISTS geo_city (code TEXT PRIMARY KEY, name TEXT NOT NULL, name_norm TEXT NOT NULL, name_en TEXT, slug TEXT, gov TEXT, lat REAL, lng REAL, source TEXT, confidence TEXT, flags TEXT, gov_ar TEXT);
CREATE TABLE IF NOT EXISTS geo_crossing (code TEXT PRIMARY KEY, name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, source TEXT, note TEXT, name_ar TEXT, name_en TEXT);
CREATE TABLE IF NOT EXISTS geo_nocoords (name TEXT PRIMARY KEY, name_norm TEXT, reason TEXT, source TEXT);
CREATE TABLE IF NOT EXISTS geo_places (id INTEGER PRIMARY KEY AUTOINCREMENT, name_ar TEXT, name_en TEXT, kind TEXT, lat REAL, lng REAL, region TEXT);
CREATE TABLE IF NOT EXISTS gl_accounts (code TEXT PRIMARY KEY, name TEXT NOT NULL, name_en TEXT, type TEXT NOT NULL DEFAULT 'asset', grp TEXT, parent_code TEXT, currency TEXT, is_bank INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 100, note TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS gl_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, no TEXT UNIQUE, entry_date TEXT NOT NULL, memo TEXT, ref TEXT, source TEXT NOT NULL DEFAULT 'manual', status TEXT NOT NULL DEFAULT 'draft', reversal_of INTEGER, period TEXT, currency TEXT, total REAL NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT, posted_by TEXT, posted_at TEXT, approved_by TEXT, approved_at TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS gl_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0, account_code TEXT NOT NULL, party_code TEXT, op_code TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, note TEXT);
CREATE TABLE IF NOT EXISTS guide_events (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, event TEXT NOT NULL, step_id TEXT, role TEXT, ts TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS guide_steps (id TEXT PRIMARY KEY, role TEXT NOT NULL, stage TEXT, ord INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, media_id TEXT, action_url TEXT, completion_event TEXT, title_en TEXT);
CREATE TABLE IF NOT EXISTS hq_grants(id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, granted_by TEXT, granted_at TEXT, expires_at TEXT, revoked_at TEXT, revoked_by TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS hr_adjust (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, month TEXT NOT NULL, date TEXT, kind TEXT NOT NULL, amount REAL NOT NULL, note TEXT, payroll INTEGER, created_at TEXT, created_by TEXT);
CREATE TABLE IF NOT EXISTS hr_assign (emp TEXT PRIMARY KEY, shift_id INTEGER, site_ids TEXT);
CREATE TABLE IF NOT EXISTS hr_attendance (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, username TEXT, day TEXT NOT NULL, in_at TEXT NOT NULL, in_lat REAL, in_lng REAL, in_acc REAL, out_at TEXT, out_lat REAL, out_lng REAL, out_acc REAL, note TEXT, site_id INTEGER, site_name TEXT, shift_id INTEGER, shift_name TEXT, late_min INTEGER, in_dist INTEGER, early_min INTEGER);
CREATE TABLE IF NOT EXISTS hr_leaves (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, kind TEXT NOT NULL, from_date TEXT NOT NULL, to_date TEXT NOT NULL, days REAL NOT NULL, reason TEXT, status TEXT NOT NULL, requested_by TEXT, created_at TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT);
CREATE TABLE IF NOT EXISTS hr_pay (
  emp TEXT PRIMARY KEY,
  salary REAL,
  comm_basis TEXT,
  comm_pct REAL,
  comm_fixed REAL,
  leave_days REAL,
  hire_date TEXT,
  updated_at TEXT,
  updated_by TEXT,
  "allowance" REAL
);
CREATE TABLE IF NOT EXISTS hr_payroll (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  emp TEXT NOT NULL,
  month TEXT NOT NULL,
  salary REAL,
  commission REAL,
  bonus REAL,
  deductions REAL,
  advances REAL,
  unpaid_days REAL,
  unpaid_amt REAL,
  net REAL,
  detail TEXT,
  status TEXT NOT NULL,
  posted_by TEXT,
  posted_at TEXT,
  void_by TEXT,
  void_at TEXT,
  void_note TEXT,
  expense TEXT,
  "allowance" REAL
);
CREATE TABLE IF NOT EXISTS hr_shifts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, start_t TEXT NOT NULL, end_t TEXT NOT NULL, grace INTEGER NOT NULL DEFAULT 15, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS hr_sites (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, radius INTEGER NOT NULL DEFAULT 150, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS idem_internal (user_id INTEGER NOT NULL, endpoint TEXT NOT NULL, idem_key TEXT NOT NULL, response TEXT, at TEXT, PRIMARY KEY (user_id, endpoint, idem_key));
CREATE TABLE IF NOT EXISTS img_hashes (phash TEXT NOT NULL, kind TEXT, owner TEXT, attachment_id INTEGER, at TEXT NOT NULL, PRIMARY KEY(phash, owner));
CREATE TABLE IF NOT EXISTS "incidents" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "date" TEXT,
  "type" TEXT,
  "severity" TEXT,
  "status" TEXT,
  "title" TEXT,
  "operation" TEXT,
  "party" TEXT,
  "details" TEXT,
  "claim" REAL,
  "owner" TEXT,
  "resolution" TEXT,
  "reported_by" TEXT,
  "closed_by" TEXT,
  "closed_at" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  "lat" TEXT,
  "lng" TEXT,
  "claim_amount" REAL,
  "claim_ledger" TEXT,
  "ins_claim_amount" REAL,
  "ins_claim_no" TEXT,
  "ins_claim_status" TEXT,
  "ins_company" TEXT,
  "ins_declared_value" REAL,
  "ins_filed_at" TEXT,
  "ins_note" TEXT,
  "ins_policy_no" TEXT,
  "ins_recovered_amount" REAL,
  "ins_settled_at" TEXT,
  "insurer" TEXT,
  "op_stage" REAL,
  "policy_no" TEXT,
  "sc_det_authority" TEXT,
  "sc_det_days" REAL,
  "sc_det_released_at" TEXT,
  "sc_json" TEXT,
  "sc_police_no" TEXT,
  "sc_saved_at" TEXT,
  "sc_saved_by" TEXT
);
CREATE TABLE IF NOT EXISTS incomplete_followups(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, code TEXT, note TEXT, at TEXT, by_user TEXT);
CREATE TABLE IF NOT EXISTS incomplete_resumed(kind TEXT, code TEXT, at TEXT, by_user TEXT, PRIMARY KEY(kind, code));
CREATE TABLE IF NOT EXISTS info_class(        -- تصنيف خريطة المعلومات
  type_key TEXT PRIMARY KEY,     -- مفتاح النوع من infoMap
  cls TEXT NOT NULL DEFAULT 'داخلي',  -- عام | داخلي | سري
  roles TEXT,                    -- JSON array للأدوار المسموح لها
  updated_at TEXT, updated_by TEXT
);
CREATE TABLE IF NOT EXISTS "installment_offers" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "provider" TEXT,"method" TEXT,"tenor_months" REAL,"fee_pct" REAL,"calc_method" TEXT,"late_fee_pct" REAL,"late_fee_grace" REAL,"active" TEXT,"source_note" TEXT,"valid_from" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);
CREATE TABLE IF NOT EXISTS "installment_plans" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "customer" TEXT,"customer_name" TEXT,"offer" TEXT,"provider" TEXT,"method" TEXT,"tenor_months" REAL,"fee_pct" REAL,"calc_method" TEXT,"late_fee_pct" REAL,"late_fee_grace" REAL,"cash_amount" REAL,"deposit_amount" REAL,"deposit_at" TEXT,"deposit_by" TEXT,"financed_amount" REAL,"financed_total" REAL,"monthly_amount" REAL,"due_day" REAL,"first_due" TEXT,"operation" TEXT,"invoice_no" TEXT,"status" TEXT,"activated_by" TEXT,"activated_at" TEXT,"cancel_reason" TEXT,"cancelled_by" TEXT,"cancelled_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);
CREATE TABLE IF NOT EXISTS installment_schedule (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan TEXT NOT NULL,
  seq INTEGER NOT NULL,
  due_date TEXT NOT NULL,
  amount REAL NOT NULL,
  paid_at TEXT,
  paid_amount REAL,
  late_fee REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'مستحق',
  method TEXT,
  reference TEXT,
  "paid_by" TEXT,
  UNIQUE (plan, seq)
);
CREATE TABLE IF NOT EXISTS instinct_files(
      id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER, name TEXT NOT NULL, mime TEXT,
      size INTEGER NOT NULL DEFAULT 0, stored TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT);
CREATE TABLE IF NOT EXISTS intake_requests(id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT, telegram_message_id TEXT, chat_id TEXT, sender TEXT, text TEXT, sent_at TEXT, kind TEXT, status TEXT, task_code TEXT, missing TEXT, link TEXT, created_at TEXT, created_by TEXT);
CREATE TABLE IF NOT EXISTS "interactions" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"party" TEXT,"lead" TEXT,"type" TEXT,"topic" TEXT,"outcome" TEXT,"summary" TEXT,"next_action" TEXT,"next_date" TEXT,"by" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS intl_detention(id INTEGER PRIMARY KEY AUTOINCREMENT,
    dest_key TEXT NOT NULL, destination TEXT, free_days REAL, free_days_by_origin TEXT,
    amount REAL, currency TEXT, effective_date TEXT, source TEXT, note TEXT, created_at TEXT, created_by TEXT);
CREATE TABLE IF NOT EXISTS intl_goods_adj(id INTEGER PRIMARY KEY AUTOINCREMENT,
    goods_class TEXT NOT NULL UNIQUE, adj_min_pct REAL NOT NULL, adj_max_pct REAL NOT NULL,
    note TEXT, created_at TEXT, created_by TEXT);
CREATE TABLE IF NOT EXISTS intl_rates(id INTEGER PRIMARY KEY AUTOINCREMENT,
    destination TEXT NOT NULL, country TEXT NOT NULL, dest_key TEXT NOT NULL,
    amount REAL NOT NULL, currency TEXT NOT NULL,
    goods_class TEXT NOT NULL DEFAULT 'normal',
    effective_date TEXT NOT NULL, superseded_by INTEGER,
    source TEXT, note TEXT, created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "amount_min" REAL, "amount_max" REAL, "detention_per_day_amount" REAL, "detention_per_day_currency" TEXT);
CREATE TABLE IF NOT EXISTS invite_campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, kind TEXT, count INTEGER, created_by TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS invite_links (code TEXT PRIMARY KEY, campaign_id INTEGER, kind TEXT, created_at TEXT, signup_id INTEGER, user_id INTEGER, phone TEXT, signup_at TEXT, recipient TEXT);
CREATE TABLE IF NOT EXISTS invite_sends (id INTEGER PRIMARY KEY AUTOINCREMENT, link_code TEXT, campaign_id INTEGER, day TEXT, marked_by TEXT, marked_at TEXT);
CREATE TABLE IF NOT EXISTS invoice_counters (
  scope TEXT PRIMARY KEY,
  last_no INTEGER NOT NULL DEFAULT 0
);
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
CREATE TABLE IF NOT EXISTS invoice_payment_voids (id INTEGER PRIMARY KEY AUTOINCREMENT, payment_id INTEGER NOT NULL, invoice_no TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'معلق', requested_by TEXT, requested_at TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT);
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
, voided_at TEXT, voided_by TEXT, void_reason TEXT, idem_key TEXT);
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
  -- الافتراضي 0 — الفلتر شغال على برود بقرار محمد 268521746، فأي DEFAULT 1 بيخفي بيانات حقيقية
  is_test INTEGER DEFAULT 0,
  eta_status TEXT DEFAULT 'not_sent',
  eta_uuid TEXT,
  service_code TEXT,
  vat_base TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  method TEXT,
  pay_terms TEXT,
  credit_days INTEGER,
  "auto_generated" INTEGER DEFAULT 0,
  "eta_document_hash" TEXT,
  "eta_dry_run_at" TEXT,
  "eta_submission_id" TEXT
);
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
CREATE TABLE IF NOT EXISTS it_comments (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket  TEXT,
  by_user TEXT,
  text    TEXT,
  at      TEXT
);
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
CREATE TABLE IF NOT EXISTS landing_files (snap_id INTEGER NOT NULL, name TEXT NOT NULL, size INTEGER, sha TEXT, mtime TEXT);
CREATE TABLE IF NOT EXISTS landing_snaps (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, by TEXT, kind TEXT NOT NULL, files INTEGER, bytes INTEGER, sha TEXT, name TEXT, note TEXT, psha TEXT);
CREATE TABLE IF NOT EXISTS "leads" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"contact" TEXT,"phone" TEXT,"email" TEXT,"stage" TEXT,"source" TEXT,"tag" TEXT,"expected_trucks" REAL,"expected_value" REAL,"sales_emp" TEXT,"address" TEXT,"reason" TEXT,"client" TEXT,"notes" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, "is_archived" INTEGER DEFAULT 0, is_dup INTEGER DEFAULT 0, dup_of TEXT);
CREATE TABLE IF NOT EXISTS "ledger" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "date" TEXT,
  "type" TEXT,
  "party" TEXT,
  "operation" TEXT,
  "offer" TEXT,
  "doc_no" TEXT,
  "net" REAL,
  "currency" TEXT,
  "vat_rate" REAL,
  "wht_base" REAL,
  "wht_rate" REAL,
  "method" TEXT,
  "ref_no" TEXT,
  "merged" TEXT,
  "notes" TEXT,
  "void" TEXT,
  "void_reason" TEXT,
  "void_by" TEXT,
  "void_at" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  "pay_proof" TEXT,
  "pay_by" TEXT,
  "pay_at" TEXT,
  "review" TEXT,
  "review_by" TEXT,
  "review_at" TEXT,
  "review_note" TEXT,
  "stage" INTEGER,
  "correction_note" TEXT,
  "corrects_month" TEXT
);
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
CREATE TABLE IF NOT EXISTS legal_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, audience TEXT NOT NULL DEFAULT 'all', version INTEGER NOT NULL DEFAULT 1, title TEXT, body TEXT, status TEXT NOT NULL DEFAULT 'draft', required INTEGER NOT NULL DEFAULT 1, note TEXT, created_by TEXT, created_at TEXT, published_by TEXT, published_at TEXT, title_ar TEXT, title_en TEXT, body_ar TEXT, body_en TEXT);
CREATE TABLE IF NOT EXISTS lic_alert_log(sig TEXT PRIMARY KEY, at TEXT);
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
CREATE TABLE IF NOT EXISTS license_alert_log (
    day TEXT NOT NULL, kind TEXT NOT NULL, code TEXT NOT NULL, field TEXT, days INTEGER, exp TEXT, level TEXT, at TEXT NOT NULL,
    PRIMARY KEY (day, kind, code, field));
CREATE TABLE IF NOT EXISTS license_docs_map (drive_file_id TEXT PRIMARY KEY, truck TEXT, attachment_id INTEGER, at TEXT, by TEXT);
CREATE TABLE IF NOT EXISTS link_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, kind TEXT NOT NULL, truck TEXT, driver TEXT,
    from_party TEXT, to_party TEXT, side TEXT, status TEXT NOT NULL DEFAULT 'مطلوب',
    reason TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT, link_table TEXT, link_id INTEGER,
    created_at TEXT, created_by TEXT, request_id TEXT, is_test INTEGER NOT NULL DEFAULT 0, requested_by_name TEXT, requested_by_type TEXT);
CREATE TABLE IF NOT EXISTS login_otp (user_id INTEGER PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL, "csalt" TEXT, "nonce" TEXT);
CREATE TABLE IF NOT EXISTS mcp_used_codes (nonce TEXT PRIMARY KEY, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS money_confirms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      amount REAL NOT NULL,
      cur TEXT NOT NULL DEFAULT 'EGP',
      reason TEXT,
      requested_by TEXT,
      requested_at TEXT,
      confirmed_by TEXT,
      confirmed_at TEXT,
      note TEXT,
      is_test INTEGER DEFAULT 0
    );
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
CREATE TABLE IF NOT EXISTS notif_prefs (user_id INTEGER NOT NULL, type TEXT NOT NULL, on_ INTEGER NOT NULL DEFAULT 1, updated_at TEXT, PRIMARY KEY(user_id,type));
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  url TEXT,
  tag TEXT,
  at TEXT NOT NULL,
  read_at TEXT,
  kind TEXT,
  ref_type TEXT,
  ref_code TEXT,
  title_en TEXT NOT NULL DEFAULT '',
  body_en TEXT NOT NULL DEFAULT '',
  "hold_until" TEXT,
  "priority" TEXT
);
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
CREATE TABLE IF NOT EXISTS offer_prices (id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, price REAL NOT NULL, side TEXT NOT NULL, channel TEXT, reason TEXT, final INTEGER DEFAULT 0, by TEXT, by_name TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS "offers" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "date" TEXT,
  "client" TEXT,
  "lead" TEXT,
  "from_place" TEXT,
  "to_place" TEXT,
  "cargo" TEXT,
  "tons" REAL,
  "trucks_needed" REAL,
  "calc" TEXT,
  "qty_plan" REAL,
  "unit_price" REAL,
  "bill_cycle" TEXT,
  "price" REAL,
  "price_reason" TEXT,
  "price_channel" TEXT,
  "quote_commission" REAL,
  "market" TEXT,
  "market_at" TEXT,
  "currency" TEXT,
  "s_currency" TEXT,
  "comm_currency" TEXT,
  "deal" TEXT,
  "det_on" TEXT,
  "det_free_load" REAL,
  "det_free_unload" REAL,
  "det_rate" REAL,
  "det_rate_s" REAL,
  "det_free_load_s" REAL,
  "det_free_unload_s" REAL,
  "has_custody" TEXT,
  "custody_hint" REAL,
  "need_waybill" TEXT,
  "status" TEXT,
  "reason" TEXT,
  "notes" TEXT,
  "approval" TEXT,
  "approval_by" TEXT,
  "approval_at" TEXT,
  "approval_note" TEXT,
  "source" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  "truck_type" TEXT,
  "sales_quote" TEXT,
  pay_method TEXT,
  pickup_mode TEXT,
  pickup_at TEXT,
  max_load REAL,
  project TEXT,
  country TEXT,
  customs_port TEXT,
  from_lat REAL,
  from_lng REAL,
  to_lat REAL,
  to_lng REAL,
  truck_desc TEXT,
  cargo_codes TEXT,
  cargo_safety TEXT,
  trip_days REAL,
  permit_req TEXT,
  permit_type TEXT,
  permit_no TEXT,
  permit_exp TEXT,
  safety_tools TEXT,
  pricing_state TEXT,
  counter_price REAL,
  price_hint REAL,
  permit_cargo_auth TEXT,
  channel TEXT,
  from_desc TEXT,
  to_desc TEXT,
  distance_km REAL,
  distance_kind TEXT,
  temp_req TEXT,
  trailer_len REAL,
  ins_type TEXT,
  "ins_declared_by" TEXT,
  "ins_policy_no" TEXT,
  "ins_no_insurance_ack" INTEGER,
  "ins_declared_at" TEXT,
  cargo_value REAL,
  pay_terms TEXT,
  advance_pct REAL,
  credit_days REAL,
  "weight_kg" TEXT,
  "pieces" TEXT,
  "pallets" TEXT,
  "price_basis" TEXT,
  "special_terms" TEXT,
  "excl_items" TEXT,
  "missing_data" TEXT,
  "unit" TEXT,
  "cargo_l" TEXT,
  "cargo_w" TEXT,
  "cargo_h" TEXT,
  "cargo_overhang" TEXT,
  "custody_amount" REAL,
  "settle_amount" REAL,
  "pay_notes" TEXT,
  "pay_due_date" TEXT,
  "credit_kind" TEXT,
  "expense_bearer" TEXT,
  "det_bearer" TEXT,
  "unload_papers" TEXT,
  "unload_papers_addr" TEXT,
  "unload_papers_cost" REAL,
  "is_archived" INTEGER DEFAULT 0,
  "weigh_tol" REAL,
  "ops_owner" TEXT,
  "exec_code" TEXT,
  open_contract TEXT,
  cargo_type_other TEXT,
  receiver_name TEXT,
  receiver_phone TEXT,
  receiver_note TEXT,
  parcels TEXT,
  return_leg TEXT,
  installment_count INTEGER,
  pickup_from TEXT,
  pickup_to TEXT,
  client_ref TEXT,
  deliver_by TEXT,
  notify_name TEXT,
  notify_phone TEXT,
  "trip_type" TEXT,
  track_no TEXT,
  "load_limit_ton" REAL,
  "load_over_pct" REAL,
  "load_confirm_by" TEXT,
  "load_confirm_at" TEXT,
  "load_gross_ton" REAL,
  "load_tare_ton" REAL,
  ops_claimed_at TEXT,
  "stops" TEXT,
  "container_no" TEXT,
  "container_type" TEXT,
  "container_weight" REAL,
  cargo_pack TEXT,
  ins_premium REAL,
  liability_cap REAL,
  "agent_code" TEXT,
  "agent_pct" REAL,
  "customs_bearer" TEXT,
  "data_confirmed_at" TEXT,
  "data_confirmed_by" TEXT,
  "installment_decided_at" TEXT,
  "installment_decided_by" TEXT,
  "installment_decision" TEXT,
  "installment_request" INTEGER,
  "installment_request_at" TEXT,
  "plan_id" INTEGER,
  "price_confirmed_at" TEXT,
  "price_confirmed_by" TEXT
);
CREATE TABLE IF NOT EXISTS op_agent (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE, agent TEXT, party TEXT, pct REAL, status TEXT, reason TEXT, created_at TEXT, decided_at TEXT, set_by TEXT);
CREATE TABLE IF NOT EXISTS op_stage_events(id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, stage INTEGER NOT NULL, event_at TEXT NOT NULL, recorded_at TEXT NOT NULL, by_user TEXT, by_role TEXT, reason TEXT, approx INTEGER DEFAULT 0, lat REAL, lng REAL, void INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS open_contract_rates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract TEXT NOT NULL, from_place TEXT, to_place TEXT, truck_type TEXT,
    unit TEXT DEFAULT 'ton', price REAL, from_date TEXT, notes TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS open_contract_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, client TEXT NOT NULL,
    cargo TEXT, from_place TEXT, to_place TEXT,
    trips_month INTEGER, notice_days INTEGER, notes TEXT,
    status TEXT DEFAULT 'new',
    contract TEXT, price REAL, unit TEXT, truck_type TEXT,
    review_by TEXT, review_at TEXT, convert_by TEXT, convert_at TEXT, reject_reason TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS open_contracts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, client TEXT, start_date TEXT, end_date TEXT,
    notice_days INTEGER, status TEXT DEFAULT 'ساري', notes TEXT,
    pricing_basis TEXT,
    notice_date TEXT, notice_reason TEXT, notice_by TEXT, closed_at TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS open_decisions (id TEXT PRIMARY KEY, answer TEXT, note TEXT, decided_at TEXT, decided_by TEXT);
CREATE TABLE IF NOT EXISTS open_items (id INTEGER PRIMARY KEY, payload TEXT, updated_at TEXT, updated_by TEXT, dept TEXT, owner TEXT, due_date TEXT, decision_id TEXT);
CREATE TABLE IF NOT EXISTS "operations" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "offer" TEXT,
  "start_date" TEXT,
  "driver" TEXT,
  "truck" TEXT,
  "broker" TEXT,
  "calc" TEXT,
  "qty_plan" REAL,
  "tons" REAL,
  "bill_cycle" TEXT,
  "s_calc" TEXT,
  "qty_review" TEXT,
  "qty_by" TEXT,
  "qty_at" TEXT,
  "qty_review_by" TEXT,
  "qty_review_at" TEXT,
  "qty_review_note" TEXT,
  "cargo" TEXT,
  "trailer_code" TEXT,
  "company_permit" TEXT,
  "contractor_permit" TEXT,
  "c_cur" TEXT,
  "k_cur" TEXT,
  "c_rate" REAL,
  "c_overnight" REAL,
  "c_det_rate" REAL,
  "c_road" REAL,
  "commission" REAL,
  "commission_pct" REAL,
  "driver_wage" REAL,   -- أجرة السواق: المالك بيكتبها بنفسه (قرار محمد ٢٤ ديسمبر) — مابتغيّرش سعر العميل ولا نصيب ديزل
  "loading_fee" REAL,
  "unloading_fee" REAL,
  "loading_detention" REAL,
  "unloading_detention" REAL,
  "component_bearers" TEXT,
  "loading_fee_bearer" TEXT,
  "unloading_fee_bearer" TEXT,
  "loading_detention_bearer" TEXT,
  "unloading_detention_bearer" TEXT,
  "c_class" TEXT,
  "c_vat_rate" REAL,
  "c_vat" TEXT,
  "c_vat_by" TEXT,
  "c_vat_at" TEXT,
  "c_office" REAL,
  "s_cur" TEXT,
  "s_rate" REAL,
  "s_overnight" REAL,
  "s_det_rate" REAL,
  "s_road" REAL,
  "s_tip" REAL,
  "s_office" REAL,
  "det_on" TEXT,
  "det_free_load" REAL,
  "det_free_unload" REAL,
  "det_free_load_s" REAL,
  "det_free_unload_s" REAL,
  "det_load_days" REAL,
  "det_unload_days" REAL,
  "det_note" TEXT,
  "det_review" TEXT,
  "det_by" TEXT,
  "det_at" TEXT,
  "det_review_by" TEXT,
  "det_review_at" TEXT,
  "det_review_note" TEXT,
  "other_costs" REAL,
  "status" TEXT,
  "delivery_date" TEXT,
  "client_ok" TEXT,
  "client_ok_at" TEXT,
  "client_ok_note" TEXT,
  "on_time" TEXT,
  "issue" TEXT,
  "cancel_reason" TEXT,
  "settled" TEXT,
  "settled_by" TEXT,
  "settled_at" TEXT,
  "defer_reason" TEXT,
  "defer_at" TEXT,
  "defer_by" TEXT,
  "spay_defer_reason" TEXT,
  "spay_defer_at" TEXT,
  "spay_defer_by" TEXT,
  "has_custody" TEXT,
  "custody_hint" REAL,
  "custody_confirms" TEXT,
  "need_waybill" TEXT,
  "waybill_status" TEXT,
  "load_weight" REAL,
  "unload_weight" REAL,
  "notes" TEXT,
  "supplier_snap" TEXT,
  "owner1_snap" TEXT,
  "owner2_snap" TEXT,
  "approval" TEXT,
  "approval_by" TEXT,
  "approval_at" TEXT,
  "approval_note" TEXT,
  "source" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  "ins_company" TEXT,
  "ins_price" REAL,
  "ins_cost" REAL,
  "from_place_id" TEXT,
  "to_place_id" TEXT,
  "det_kind" TEXT,
  "det_kind_reason" TEXT,
  "det_load_hours" REAL,
  "det_unload_hours" REAL,
  "det_hours_amt" REAL,
  "det_hours_c_amt" REAL,
  "det_hours_nights" REAL,
  "det_hours_cfg" TEXT,
  "det_hours_s_cur" TEXT,
  "det_hours_c_cur" TEXT,
  "det_client" TEXT,
  "det_client_by" TEXT,
  "det_client_at" TEXT,
  "det_client_note" TEXT,
  channel TEXT,
  receiver_name TEXT,
  receiver_phone TEXT,
  receiver_contact TEXT,
  "owner_ok" TEXT,
  "owner_ok_at" TEXT,
  "owner_ok_by" TEXT,
  "owner_ok_note" TEXT,
  "driver_ok" TEXT,
  "driver_ok_at" TEXT,
  "driver_ok_by" TEXT,
  "driver_ok_note" TEXT,
  "client_ok_by" TEXT,
  "is_archived" INTEGER DEFAULT 0,
  "weigh_tol" REAL,
  "weigh_client_at" TEXT,
  "weigh_client_by" TEXT,
  "weigh_client_note" TEXT,
  "weigh_ops_at" TEXT,
  "weigh_ops_by" TEXT,
  "weigh_ops_note" TEXT,
  "weigh_requested_at" TEXT,
  "weigh_auto_at" TEXT,
  "weigh_skip" TEXT,
  "weigh_skip_at" TEXT,
  "weigh_skip_by" TEXT,
  "weigh_verify_open" REAL,
  "weigh_state" TEXT,
  "weigh_client" TEXT,
  "weigh_ops" TEXT,
  settle_client_ok TEXT,
  settle_client_at TEXT,
  settle_client_by TEXT,
  settle_client_note TEXT,
  "weigh_on" INTEGER,
  "weigh_on_at" TEXT,
  "weigh_on_by" TEXT,
  "weigh_on_note" TEXT,
  "load_units" INTEGER,
  "unload_units" INTEGER,
  "weigh_basis" TEXT,
  "assigned_at" TEXT,
  "assigned_by" TEXT,
  "km_loaded" REAL,
  "km_empty" REAL,
  "paper_waybill_status" TEXT,
  "distance_km" REAL,
  "trip_hours" REAL,
  "cancel_fee" REAL,
  "cancel_fee_basis" TEXT,
  "cancel_fee_state" TEXT,
  "load_arrived_at" TEXT,
  "load_started_at" TEXT,
  "unload_arrived_at" TEXT,
  "unload_started_at" TEXT,
  "unload_done_at" TEXT,
  "load_arrived_lat" REAL,
  "load_arrived_lng" REAL,
  "load_done_at" TEXT,
  "agreed_price" REAL,
  "agreed_reason" TEXT,
  "agreed_note" TEXT,
  "assigned_source" TEXT,
  "trip_scope" TEXT,
  "price_mode" TEXT,
  "client_bol_no" TEXT,
  "contractor_name" TEXT,
  "contractor_bol_no" TEXT,
  vat_base_mode TEXT DEFAULT 'value',
  closed_by TEXT,
  closed_at TEXT,
  proof_doc_id INTEGER,
  proof_by_role TEXT,
  proof_at TEXT,
  proof_source TEXT,
  dispute_open INTEGER DEFAULT 0,
  dispute_deadline TEXT,
  priced_by TEXT,
  agreed_rate_id INTEGER,
  stops TEXT,
  container_no TEXT,
  container_type TEXT,
  container_weight REAL,
  dwell_json TEXT,
  dwell_state TEXT,
  dwell_delta_min REAL,
  dwell_flagged TEXT,
  dwell_fee REAL,
  dwell_calc TEXT,
  dwell_discount_egp REAL,
  dwell_discount_pct REAL,
  dwell_discount_reason TEXT,
  dwell_discount_by TEXT,
  dwell_discount_at TEXT,
  declared_value REAL,
  insurance TEXT,
  waiver_signed TEXT,
  waiver_by TEXT,
  waiver_doc TEXT,
  cargo_condition_loading TEXT,
  cargo_condition_loading_note TEXT,
  cargo_condition_loading_at TEXT,
  cargo_condition_loading_by TEXT,
  cargo_condition_delivery TEXT,
  cargo_condition_delivery_note TEXT,
  cargo_condition_delivery_at TEXT,
  cargo_condition_delivery_by TEXT,
  receiver_address TEXT,
  waiver_approved_by TEXT,
  waiver_note TEXT,
  stage_events_on INTEGER DEFAULT 0,
  stage_review_reason TEXT,
  stage_review_at TEXT,
  stage_review_notified_at TEXT,
  "weigh_tol_frozen_at" TEXT,
  "weigh_tol_frozen_by" TEXT,
  "weigh_tol_started_by" TEXT,
  stage_review_stage TEXT,
  stage_override_stages TEXT,
  stage_override_at TEXT,
  moving_to_load_at TEXT,
  odo_start REAL,
  odo_end REAL,
  "c_div" REAL,
  "c_docs_fee" REAL,
  "custody_client_ack" TEXT,
  "custody_delegations" TEXT,
  "custody_driver_ack" TEXT,
  "driver_name" TEXT,
  "gps_km" REAL,
  "odo_flag" TEXT,
  "odo_km" REAL,
  "odocs_at" TEXT,
  "odocs_history" TEXT,
  "odocs_holder" TEXT,
  "odocs_method" TEXT,
  "odocs_ref" TEXT,
  "odocs_state" TEXT,
  "plate" TEXT,
  "project" TEXT,
  "provider_amt" REAL,
  "provider_party" TEXT,
  "provider_pct" REAL,
  "reopen_count" INTEGER DEFAULT 0,
  "reopen_reason" TEXT,
  "reopened_at" TEXT,
  "reopened_by" TEXT,
  "s_div" REAL,
  "s_vat" TEXT,
  "track_no" TEXT
);
CREATE TABLE IF NOT EXISTS owner_accounts (username TEXT PRIMARY KEY, decision_txt TEXT, set_by TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS owner_pay_accounts(id INTEGER PRIMARY KEY AUTOINCREMENT, owner_code TEXT, label TEXT, bank TEXT, account_no TEXT, iban TEXT, active INTEGER DEFAULT 1, approved_by TEXT, approved_at TEXT, created_by TEXT, created_at TEXT, changed_by TEXT, changed_at TEXT);
CREATE TABLE IF NOT EXISTS owner_pay_accounts_log(id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER, owner_code TEXT, action TEXT, by_user TEXT, at TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS "parties" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "name" TEXT,
  "type" TEXT,
  "phone" TEXT,
  "phone2" TEXT,
  "address" TEXT,
  "national_id" TEXT,
  "tax_no" TEXT,
  "contact" TEXT,
  "reg_date" TEXT,
  "status" TEXT,
  "sales_emp" TEXT,
  "tax_class" TEXT,
  "credit_limit" REAL,
  "credit_days" REAL,
  "patience" REAL,
  "tier" TEXT,
  "notes" TEXT,
  "agent" TEXT,
  "approval" TEXT,
  "approval_by" TEXT,
  "approval_at" TEXT,
  "approval_note" TEXT,
  "source" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  "det_profile_c" TEXT,
  supplier_class TEXT,
  transport_license TEXT,
  commercial_reg TEXT,
  social TEXT,
  "trusted" TEXT,
  "telegram_chat_id" TEXT,
  "is_archived" INTEGER DEFAULT 0,
  "acquired_by" TEXT,
  "acquired_source" TEXT,
  "acquired_at" TEXT,
  "acquired_by_user" TEXT,
  "transport_license_exp" TEXT,
  "name_ar" TEXT,
  "name_en" TEXT,
  "owner_class" TEXT,
  "needs_review" INTEGER DEFAULT 0,
  "account_manager" TEXT,
  "account_manager_backup" TEXT,
  "email" TEXT,
  "guarantee_amount" REAL,
  "guarantee_exp" TEXT,
  "guarantee_kind" TEXT,
  "guarantee_ref" TEXT,
  "manager_scope" TEXT,
  "provider_specialty" TEXT,
  "tier_mode" TEXT
);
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
CREATE TABLE IF NOT EXISTS pay_sched_history (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, by_user TEXT, deposit REAL, after_load REAL, before_unload REAL, new_deposit REAL, new_after_load REAL, new_before_unload REAL, note TEXT);
CREATE TABLE IF NOT EXISTS pay_transfer_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel TEXT NOT NULL, holder TEXT, bank TEXT, account_no TEXT, iban TEXT, address TEXT, note TEXT,
    active INTEGER NOT NULL DEFAULT 1, updated_by TEXT, updated_at TEXT, daily_limit REAL, monthly_limit REAL, used_today REAL, used_today_date TEXT, used_month REAL, used_month_key TEXT, account_changed_at TEXT, account_no_prev TEXT);
CREATE TABLE IF NOT EXISTS pay_transfer_cfg (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS period_locks(month TEXT PRIMARY KEY, locked_by TEXT, locked_at TEXT, note TEXT);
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
CREATE TABLE IF NOT EXISTS perm_shadow (
    route TEXT, screen TEXT, action TEXT, username TEXT, role TEXT, granted INTEGER,
    hits INTEGER DEFAULT 0, first_at TEXT, last_at TEXT,
    PRIMARY KEY(route, screen, action, username, granted));
CREATE TABLE IF NOT EXISTS person_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        person_code TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_code TEXT NOT NULL,
        role TEXT,
        created_at TEXT NOT NULL,
        UNIQUE(entity_type, entity_code)
    );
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
CREATE TABLE IF NOT EXISTS phone_verify (user_id INTEGER PRIMARY KEY, phone TEXT NOT NULL, hash TEXT, expires INTEGER, attempts INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'requested', req_count INTEGER NOT NULL DEFAULT 1, req_window INTEGER NOT NULL, requested_at INTEGER NOT NULL, generated_at INTEGER, generated_by TEXT, sent_at INTEGER, sent_by TEXT, used_at INTEGER);
CREATE TABLE IF NOT EXISTS place_distances (a_code TEXT NOT NULL, b_code TEXT NOT NULL, km REAL NOT NULL, minutes REAL, source TEXT, computed_at TEXT, duration_min REAL, truck_duration_min REAL, truck_empty_min REAL, truck_loaded_min REAL, PRIMARY KEY (a_code,b_code));
CREATE TABLE IF NOT EXISTS place_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, place TEXT NOT NULL, kind TEXT, number TEXT, issuer TEXT, issued_at TEXT, expires_at TEXT, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT);
CREATE TABLE IF NOT EXISTS place_geo (code TEXT PRIMARY KEY, name TEXT, lat REAL, lng REAL, geocode_source TEXT, confidence TEXT, provider TEXT, computed_at TEXT, name_ar TEXT, name_en TEXT);
CREATE TABLE IF NOT EXISTS places (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, kind TEXT, lat REAL, lng REAL, addr_desc TEXT, contact_name TEXT, contact_phone TEXT, work_hours TEXT, notes TEXT, active INTEGER DEFAULT 1, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, det_profile TEXT, "site_type" TEXT, "region" TEXT, "country" TEXT DEFAULT 'EG', is_test INTEGER NOT NULL DEFAULT 0, name_en TEXT);
CREATE TABLE IF NOT EXISTS plan_advisor(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  advisor_code TEXT NOT NULL,
  stance TEXT,                   -- موافق | تحفظ | مرفوض | بانتظار
  opinion TEXT,
  source TEXT,                   -- ملف أو رقم رسالة
  at TEXT, by TEXT
);
CREATE TABLE IF NOT EXISTS plan_feature(
  item_id INTEGER NOT NULL,
  feature_code TEXT NOT NULL,    -- features.code (FM-xx)
  link_state TEXT NOT NULL DEFAULT 'مؤكد', -- مؤكد | مقترح
  created_at TEXT, created_by TEXT,
  PRIMARY KEY(item_id,feature_code)
);
CREATE TABLE IF NOT EXISTS plan_reviews(       -- مراجعة البوست/القناة على 3 مراحل
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  stage TEXT NOT NULL,           -- pre (قبل الصياغة) | post (بعد الصياغة) | pub (بعد النشر)
  status TEXT NOT NULL DEFAULT 'لسه',  -- لسه | شغال | معتمد | مرفوض
  by TEXT, at TEXT, note TEXT,
  UNIQUE(item_id,stage)
);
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
CREATE TABLE IF NOT EXISTS plan_weights(
  k TEXT PRIMARY KEY,            -- revenue | legal | deps | effort | speed
  w REAL NOT NULL,               -- الوزن من 10
  label TEXT,
  updated_at TEXT, updated_by TEXT
);
CREATE TABLE IF NOT EXISTS pod_codes(op_code TEXT PRIMARY KEY, hash TEXT NOT NULL, salt TEXT NOT NULL, issued_at TEXT NOT NULL, expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used_at TEXT, issued_by TEXT);
CREATE TABLE IF NOT EXISTS pod_exceptions(op_code TEXT PRIMARY KEY, reason TEXT NOT NULL, granted_by TEXT NOT NULL, granted_at TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'المالك');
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
CREATE TABLE IF NOT EXISTS prayer_sent (user_id INTEGER NOT NULL, day TEXT NOT NULL, ev TEXT NOT NULL, at TEXT, PRIMARY KEY(user_id, day, ev));
CREATE TABLE IF NOT EXISTS price_calibration (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, factor REAL, sinai_surcharge REAL, sample_routes INTEGER, median_before REAL, median_after REAL, within15_before INTEGER, within15_after INTEGER, note TEXT);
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
CREATE TABLE IF NOT EXISTS price_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, side TEXT NOT NULL, kind TEXT NOT NULL, party TEXT, party_name TEXT, offer TEXT, ref TEXT, from_place TEXT, to_place TEXT, cargo TEXT, tons REAL, trucks INTEGER, price REAL NOT NULL, basis TEXT, per_truck REAL, per_ton REAL, via TEXT, by TEXT, final INTEGER DEFAULT 0, currency TEXT, truck TEXT);
CREATE TABLE IF NOT EXISTS price_suggestions (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, ref TEXT, from_code TEXT, to_code TEXT, km_road REAL, tons REAL, suggested_price REAL, actual_price REAL, ratio REAL, note TEXT, engine TEXT, computed_at TEXT);
CREATE TABLE IF NOT EXISTS proj_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL, area TEXT NOT NULL, status TEXT NOT NULL, owner TEXT NOT NULL,
  note TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS "projects" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "name" TEXT,
  "manager" TEXT,
  "status" TEXT,
  "due" TEXT,
  "details" TEXT,
  "created_by_name" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  client TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  "internal" TEXT,
  "place" TEXT,
  "place_id" TEXT,
  "roles_required" TEXT
);
CREATE TABLE IF NOT EXISTS public_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT, name TEXT, phone TEXT, type TEXT, operation TEXT, place TEXT, details TEXT, status TEXT, note TEXT, incident_code TEXT, ip TEXT, ua TEXT, created_at TEXT, reviewed_by TEXT, reviewed_at TEXT);
CREATE TABLE IF NOT EXISTS push_keys (id INTEGER PRIMARY KEY, public TEXT NOT NULL, private TEXT NOT NULL, created_at TEXT);
CREATE TABLE IF NOT EXISTS push_subs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, endpoint TEXT UNIQUE NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, ua TEXT, created_at TEXT, last_ok TEXT, last_err TEXT, fails INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS push_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token TEXT UNIQUE NOT NULL, platform TEXT, ua TEXT, created_at TEXT, last_ok TEXT, last_err TEXT, fails INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS pw_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, pid INTEGER, ip TEXT, user_id INTEGER, username TEXT, old_prefix TEXT, new_prefix TEXT, salt_changed INTEGER, src TEXT);
CREATE TABLE IF NOT EXISTS pw_email_req (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, email TEXT NOT NULL, phone TEXT, ip TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', decided_by TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS pw_reset (
  user_id INTEGER PRIMARY KEY,
  hash TEXT NOT NULL,
  expires INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL,
  req_count INTEGER NOT NULL DEFAULT 1,
  req_window INTEGER NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  rtoken TEXT,
  csalt TEXT,
  "lexp" INTEGER,
  "ltoken" TEXT
);
CREATE TABLE IF NOT EXISTS rate_hits(bucket TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rate_rfq_log (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, ip TEXT, phone TEXT, ref TEXT, created_at INTEGER NOT NULL, lead_code TEXT);
CREATE TABLE IF NOT EXISTS rec_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, asked_by TEXT, client TEXT, cargo TEXT, tons REAL, from_place TEXT, to_place TEXT, trucks_count INTEGER, no_result_reason TEXT, chosen TEXT, no_choice_reason TEXT, decided_at TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS recovery_locks (user_id INTEGER PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, lock_until INTEGER, last_at TEXT);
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
CREATE TABLE IF NOT EXISTS ref_seq (kind TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS referral_codes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, phone TEXT, agent TEXT, status TEXT NOT NULL DEFAULT 'issued', issued_by TEXT, issued_at TEXT, expires_at TEXT, used_at TEXT, used_phone TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS referral_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, action TEXT, code TEXT, user_id INTEGER, referrer_user INTEGER, detail TEXT);
CREATE TABLE IF NOT EXISTS registered_devices (
  user_id INTEGER NOT NULL,
  did TEXT NOT NULL,
  label TEXT,
  ua TEXT,
  ip TEXT,
  first_seen INTEGER,
  last_seen INTEGER,
  status TEXT NOT NULL DEFAULT 'approved',
  approved_by TEXT,
  approved_at INTEGER,
  confirmed INTEGER NOT NULL DEFAULT 0,
  confirmed_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 1,
  dev_code TEXT,
  dev_code_exp INTEGER,
  "is_agent" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id, did)
);
CREATE TABLE IF NOT EXISTS "rent_bills" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"operation" TEXT,"from_date" TEXT,"to_date" TEXT,"qty" REAL,"c_rate" REAL,"vat" TEXT,"vat_by" TEXT,"vat_at" TEXT,"s_rate" REAL,"doc_no" TEXT,"notes" TEXT,"review" TEXT,"reported_by" TEXT,"review_by" TEXT,"review_at" TEXT,"review_note" TEXT,"void" TEXT,"void_reason" TEXT,"void_by" TEXT,"void_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "vat_base_mode" TEXT);
CREATE TABLE IF NOT EXISTS repair_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  driver_code TEXT,
  truck_code TEXT,
  date TEXT,
  workshop TEXT,
  description TEXT,
  amount REAL,
  status TEXT,
  created_at TEXT,
  paid_amount REAL DEFAULT 0,
  "truck" TEXT,
  "by_kind" TEXT,
  "by_code" TEXT,
  "void" INTEGER DEFAULT 0,
  "breakdown_id" INTEGER
);
CREATE TABLE IF NOT EXISTS request_expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, offer_code TEXT, kind TEXT, bearer TEXT, amount REAL, created_at TEXT, confirmed INTEGER NOT NULL DEFAULT 0, confirmed_at TEXT, confirmed_by TEXT);
CREATE TABLE IF NOT EXISTS rewards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referrer_user INTEGER NOT NULL,
  referrer_name TEXT,
  code TEXT,
  referred_user INTEGER NOT NULL,
  referred_kind TEXT,
  referred_code TEXT,
  trip TEXT,
  amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'eligible',
  note TEXT,
  created_at TEXT,
  decided_at TEXT,
  decided_by TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  "beneficiary_user" INTEGER,
  "capped" INTEGER NOT NULL DEFAULT 0,
  "expires_at" TEXT,
  "payout_mode" TEXT,
  "redeemed_at" TEXT,
  "redeemed_by" TEXT,
  "redeemed_ref" TEXT,
  "side" TEXT NOT NULL DEFAULT 'referrer'
);
CREATE TABLE IF NOT EXISTS room_files(
      id INTEGER PRIMARY KEY AUTOINCREMENT, folder INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL,
      mime TEXT, size INTEGER NOT NULL DEFAULT 0, stored TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, created_by TEXT);
CREATE TABLE IF NOT EXISTS room_folders(
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, parent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, created_by TEXT);
CREATE TABLE IF NOT EXISTS room_grants(
      username TEXT PRIMARY KEY, user_id INTEGER, granted_by TEXT, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS room_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL, target TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '', ip TEXT);
CREATE TABLE IF NOT EXISTS room_notes(
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT);
CREATE TABLE IF NOT EXISTS sales_places (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT, created_by TEXT, UNIQUE(kind, name));
CREATE TABLE IF NOT EXISTS sales_quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  no TEXT UNIQUE,
  brand TEXT NOT NULL,
  status TEXT NOT NULL,
  client TEXT,
  client_name TEXT NOT NULL,
  client_en TEXT,
  attn TEXT,
  date TEXT,
  validity INTEGER,
  cover1 TEXT,
  cover2 TEXT,
  lead_text TEXT,
  letter TEXT,
  terms TEXT,
  note TEXT,
  subtitle TEXT,
  lines TEXT NOT NULL,
  reason TEXT,
  created_at TEXT,
  created_by TEXT,
  created_name TEXT,
  updated_at TEXT,
  issued_at TEXT,
  issued_by TEXT,
  decided_at TEXT,
  decided_by TEXT,
  lead TEXT,
  info TEXT,
  offers TEXT,
  converted_at TEXT,
  converted_by TEXT,
  archived_at TEXT,
  archived_by TEXT,
  "contracts" TEXT
);
CREATE TABLE IF NOT EXISTS saved_filters (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, entity TEXT NOT NULL, name TEXT NOT NULL, query TEXT NOT NULL, created_at TEXT, "shared_role" TEXT, "owner_name" TEXT);
CREATE TABLE IF NOT EXISTS schema_migrations (
  name        TEXT PRIMARY KEY,          -- اسم ملف الترحيل من غير .sql
  file_md5    TEXT,                      -- md5 الملف في الريبو
  applied_at  TEXT NOT NULL,             -- وقت التطبيق الفعلي (UTC) لو معروف، وإلا وقت التسجيل
  status      TEXT NOT NULL CHECK (status IN ('applied', 'already-applied')),
  applied_by  TEXT,
  note        TEXT
);
CREATE TABLE IF NOT EXISTS screen_log (id INTEGER PRIMARY KEY AUTOINCREMENT, screen TEXT, at TEXT, ex TEXT, change TEXT, by_who TEXT);
CREATE TABLE IF NOT EXISTS sec_confirm (k TEXT PRIMARY KEY, by TEXT, at TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS sec_platforms (id TEXT PRIMARY KEY, label TEXT NOT NULL, required INTEGER NOT NULL DEFAULT 1, sort INTEGER DEFAULT 100, hint TEXT);
CREATE TABLE IF NOT EXISTS secret_access_log(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, by TEXT, at TEXT, action TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS secrets_registry(
  name TEXT PRIMARY KEY,
  kind TEXT,
  present INTEGER DEFAULT 0,
  where_stored TEXT,
  last_used_by TEXT,
  last_used_at TEXT,
  note TEXT,
  updated_at TEXT,
  cls TEXT DEFAULT 'سري',
  enc INTEGER DEFAULT 0,
  "category" TEXT,
  "created_at" TEXT,
  "status" TEXT DEFAULT 'شغال'
);
CREATE TABLE IF NOT EXISTS seq (prefix TEXT PRIMARY KEY, n INTEGER);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL, did TEXT, ua TEXT, ip TEXT, created INTEGER, last_seen INTEGER, demo INTEGER DEFAULT 0, active_party TEXT, active_role TEXT);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS settlement_signs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, settlement INTEGER NOT NULL, side TEXT NOT NULL,
    user_id INTEGER, username TEXT, at TEXT, amount REAL, ip TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS settlements (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, truck TEXT, owner_party TEXT, agent_party TEXT,
    amount REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'EGP',
    status TEXT NOT NULL DEFAULT 'بانتظار الطرفين',
    owner_signed_by TEXT, owner_signed_at TEXT, agent_signed_by TEXT, agent_signed_at TEXT,
    net_snapshot TEXT, agent_change_id INTEGER, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS share_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, user_id INTEGER, username TEXT, role TEXT, op TEXT,
    audience TEXT, status TEXT, started_at TEXT, last_ping_at TEXT,
    last_lat TEXT, last_lng TEXT, last_acc TEXT, pings INTEGER DEFAULT 0,
    stopped_at TEXT, stop_reason TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS share_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    share INTEGER NOT NULL, user_id INTEGER, at TEXT, lat TEXT, lng TEXT, acc TEXT, source TEXT);
CREATE TABLE IF NOT EXISTS shipment_events(id INTEGER PRIMARY KEY AUTOINCREMENT, op_code TEXT, at TEXT, kind TEXT, by_role TEXT, by_user TEXT, doc_id INTEGER, note TEXT, source TEXT, truck TEXT, driver TEXT);
CREATE TABLE IF NOT EXISTS "shortages" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"status" TEXT,"operation" TEXT,"qty" REAL,"details" TEXT,"claim" REAL,"c_amount" REAL,"s_amount" REAL,"requested_by" TEXT,"decided_by" TEXT,"decided_at" TEXT,"decision_note" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);
CREATE TABLE IF NOT EXISTS signup_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, signup_id INTEGER NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL, note TEXT, stored TEXT, name TEXT, mime TEXT, size INTEGER, uploaded_at TEXT, decided_by TEXT, decided_at TEXT, requested_by TEXT, requested_at TEXT, optional INTEGER);
CREATE TABLE IF NOT EXISTS signup_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  signup_id INTEGER NOT NULL,
  from_place TEXT NOT NULL,
  to_place TEXT NOT NULL,
  cargo TEXT,
  tons REAL,
  trucks_needed INTEGER,
  notes TEXT,
  created_at TEXT,
  offer TEXT,
  status TEXT,
  "deliver_by" TEXT
);
CREATE TABLE IF NOT EXISTS signups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  contact TEXT,
  address TEXT,
  note TEXT,
  trucks_count INTEGER,
  status TEXT NOT NULL,
  created_at TEXT,
  decided_by TEXT,
  decided_at TEXT,
  reason TEXT,
  ref TEXT,
  ip TEXT,
  agent TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  marketing_ok INTEGER DEFAULT 0,
  marketing_at TEXT,
  client_class TEXT,
  src_channel TEXT,
  referrer TEXT,
  utm TEXT,
  heard_from TEXT,
  "supplier_class" TEXT,
  "email" TEXT,
  "no_account" INTEGER,
  "campaign" TEXT,
  "national_id" TEXT,
  "provider_specialty" TEXT
);
CREATE TABLE IF NOT EXISTS site_events (day TEXT NOT NULL, ev TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, ev));
CREATE TABLE IF NOT EXISTS sso_used(jti TEXT PRIMARY KEY, at INTEGER);
CREATE TABLE IF NOT EXISTS stage_overrides (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_code TEXT NOT NULL, stage TEXT NOT NULL, reason TEXT NOT NULL,
    by_user TEXT, role TEXT, at TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS suggestions (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT, party TEXT, party_name TEXT,
  kind TEXT, title TEXT, details TEXT, status TEXT, owner TEXT, response TEXT, responded_at TEXT, created_by TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS "supplier_change_requests" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "truck" TEXT,"new_supplier" TEXT,"reason" TEXT,"old_supplier" TEXT,"status" TEXT,"decided_by" TEXT,"decided_at" TEXT,"requested_by" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, settle_required INTEGER, settle_snapshot TEXT, settle_id INTEGER, settled_at TEXT, decision_note TEXT);
CREATE TABLE IF NOT EXISTS supplier_quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, offer TEXT NOT NULL, supplier TEXT NOT NULL, status TEXT NOT NULL, note_out TEXT, deadline TEXT, requested_by TEXT, requested_name TEXT, requested_at TEXT, reminders INTEGER DEFAULT 0, reminded_at TEXT, seen_at TEXT,
      price REAL, basis TEXT, trucks INTEGER, available_date TEXT, note TEXT, replied_at TEXT, updated_at TEXT, replied_by TEXT, via TEXT, rounds INTEGER DEFAULT 0, history TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT, client_price REAL, commission_pct REAL, take INTEGER, accepted_at TEXT, accepted_via TEXT, cancel_until TEXT, withdrawn_at TEXT, withdraw_note TEXT, client_notified_at TEXT, client_notified_by TEXT, target REAL, target_at TEXT, target_by TEXT, agreed INTEGER DEFAULT 0, confirm_at TEXT, confirm_by TEXT, lapsed_at TEXT, valid_until TEXT, client_counter REAL, counter_at TEXT, "client_remind_at" TEXT);
CREATE TABLE IF NOT EXISTS sys_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, decided_on TEXT NOT NULL, msg_no TEXT, source TEXT NOT NULL, title TEXT NOT NULL UNIQUE, details TEXT, area TEXT, patch TEXT, status TEXT NOT NULL DEFAULT 'ساري', superseded_by INTEGER, created_by TEXT, created_at TEXT, code TEXT, decider TEXT, impact TEXT, lifecycle TEXT, parent_code TEXT, entry_type TEXT DEFAULT 'قرار جديد', amend_reason TEXT);
CREATE TABLE IF NOT EXISTS sys_flags (k TEXT PRIMARY KEY, v TEXT, by_user TEXT, at TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS task (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  title TEXT NOT NULL,
  dept TEXT,
  status TEXT DEFAULT 'مخطط',
  owner TEXT DEFAULT 'مش متحدد',
  priority INTEGER DEFAULT 5,
  decision TEXT,
  proof TEXT,
  phase INTEGER DEFAULT 1,
  docs INTEGER DEFAULT 0,
  docs_at TEXT,
  created_at TEXT,
  updated_at TEXT,
  "agreed" TEXT
);
CREATE TABLE IF NOT EXISTS task_assign (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, task TEXT, who TEXT, by_who TEXT,
    at TEXT, until TEXT, ended_at TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS task_handoffs(id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL, from_dept TEXT, to_dept TEXT, from_party TEXT, to_party TEXT, state TEXT NOT NULL, reason TEXT, at TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS task_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, task TEXT NOT NULL, at TEXT, by_who TEXT,
    kind TEXT, before TEXT, after TEXT, note TEXT, needs_review INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS task_review (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, task_id INTEGER, task_code TEXT, reviewer TEXT, checklist_result TEXT, note TEXT, by_user TEXT);
CREATE TABLE IF NOT EXISTS "tasks" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "title" TEXT,
  "project" TEXT,
  "assignee" TEXT,
  "due" TEXT,
  "priority" TEXT,
  "status" TEXT,
  "needs_approval" TEXT,
  "related" TEXT,
  "details" TEXT,
  "result" TEXT,
  "requested_by" TEXT,
  "done_at" TEXT,
  "approved_by" TEXT,
  "approved_at" TEXT,
  "approval_note" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  kind TEXT,
  plan_item TEXT,
  plan_label TEXT,
  link_state TEXT,
  "place_id" TEXT,
  pct INTEGER DEFAULT 0,
  dept TEXT,
  handoff_dept TEXT,
  handoff_state TEXT,
  decision_id INTEGER,
  proof_url TEXT,
  proof_at TEXT,
  late_at TEXT,
  "scope" TEXT,
  "operation" TEXT,
  "party" TEXT,
  reject_reason TEXT,
  "auto_key" TEXT,
  "req_text" TEXT,
  "sec_audience" TEXT,
  "sec_sensitive" TEXT,
  "sec_level" TEXT,
  "close_criteria" TEXT,
  "origin_source" TEXT,
  "origin_ref" TEXT,
  "target_output" TEXT,
  "target_receiver" TEXT,
  "proof_kind" TEXT,
  "reviewer_name" TEXT,
  "reviewed_at" TEXT,
  "checklist_result" TEXT,
  "review_note" TEXT,
  "review_state" TEXT,
  "verified_at" TEXT,
  "verified_by" TEXT,
  "assignee_type" TEXT,
  "audience" TEXT,
  "expected_proof" TEXT,
  "fields_auto" TEXT,
  "plan_steps" TEXT,
  "proof_location" TEXT,
  "sheet_item_no" TEXT,
  "sheet_name" TEXT,
  "sheet_tab" TEXT,
  "sheet_url" TEXT,
  "verify_note" TEXT
);
CREATE TABLE IF NOT EXISTS "tax_payments" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"kind" TEXT,"period" TEXT,"amount" REAL,"currency" TEXT,"method" TEXT,"ref_no" TEXT,"notes" TEXT,"void" TEXT,"void_reason" TEXT,"void_by" TEXT,"void_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, review TEXT, review_by TEXT, review_at TEXT, review_note TEXT);
CREATE TABLE IF NOT EXISTS terms_activation(
  id INTEGER PRIMARY KEY AUTOINCREMENT, term_key TEXT NOT NULL,
  scope TEXT NOT NULL, scope_ref TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, set_by TEXT, set_at TEXT,
  UNIQUE(term_key, scope, scope_ref));
CREATE TABLE IF NOT EXISTS terms_fixed(
  key TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT, updated_at TEXT, updated_by TEXT);
CREATE TABLE IF NOT EXISTS terms_library(
  key TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, updated_at TEXT, updated_by TEXT);
CREATE TABLE IF NOT EXISTS test_creds (username TEXT PRIMARY KEY, password TEXT, role TEXT, name TEXT, note TEXT, status TEXT NOT NULL DEFAULT 'active', updated_by TEXT, updated_at INTEGER);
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
CREATE TABLE IF NOT EXISTS tg_link_code (chat_id TEXT PRIMARY KEY, phone TEXT NOT NULL, party_code TEXT NOT NULL, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, gens INTEGER NOT NULL DEFAULT 1, window_start INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS track_links (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, operation TEXT NOT NULL, created_at TEXT, created_by TEXT, revoked INTEGER DEFAULT 0, first_at TEXT, last_at TEXT, wtoken TEXT);
CREATE TABLE IF NOT EXISTS track_points (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, acc REAL, speed REAL, ts INTEGER NOT NULL, unverified INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS trailer_types (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name_ar TEXT NOT NULL, name_en TEXT, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT, "descr" TEXT);
CREATE TABLE IF NOT EXISTS "trailers" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "plate" TEXT,
  "type" TEXT,
  "status" TEXT,
  "supplier" TEXT,
  "owner" TEXT,
  "tons" REAL,
  "axles" REAL,
  "chassis" TEXT,
  "year" REAL,
  "len_m" REAL,
  "width_m" REAL,
  "height_m" REAL,
  "license_exp" TEXT,
  "insurance_exp" TEXT,
  "notes" TEXT,
  "approval" TEXT,
  "approval_by" TEXT,
  "approval_at" TEXT,
  "approval_note" TEXT,
  "source" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  is_test INTEGER DEFAULT NULL,
  insurance_amount_egp REAL,
  insurance_cover_egp REAL,
  insurance_doc_id INTEGER,
  "insurance_company" TEXT,
  "insurance_policy_no" TEXT
);
CREATE TABLE IF NOT EXISTS translit_cache (ar TEXT PRIMARY KEY, en TEXT NOT NULL, source TEXT, hits INTEGER NOT NULL DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS treasuries (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  code            TEXT,
  name            TEXT,
  kind            TEXT,
  currency        TEXT,
  active          TEXT DEFAULT 'نعم',
  opening_balance REAL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS trip_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  op TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  username TEXT NOT NULL,
  role TEXT NOT NULL,
  body TEXT NOT NULL,
  redacted INTEGER NOT NULL DEFAULT 0,
  quick INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'msg',
  group_id INTEGER NOT NULL DEFAULT 0,
  "dur" INTEGER NOT NULL DEFAULT 0,
  "lat" REAL,
  "lng" REAL,
  "reply_to" INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS trip_chat_files (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, op TEXT NOT NULL, stored TEXT NOT NULL, thumb TEXT, mime TEXT, size INTEGER, created_at TEXT NOT NULL, source TEXT, shot_at TEXT, lat REAL, lng REAL, sha256 TEXT);
CREATE TABLE IF NOT EXISTS trip_chat_grants (op TEXT NOT NULL, user_id INTEGER NOT NULL, by_user TEXT, at TEXT, PRIMARY KEY(op, user_id));
CREATE TABLE IF NOT EXISTS trip_chat_group_members (group_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role TEXT NOT NULL, added_at TEXT NOT NULL, PRIMARY KEY(group_id, user_id));
CREATE TABLE IF NOT EXISTS trip_chat_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, name TEXT NOT NULL, created_by INTEGER NOT NULL, created_at TEXT NOT NULL, closed_at TEXT, kind TEXT NOT NULL DEFAULT 'custom');
CREATE TABLE IF NOT EXISTS trip_chat_read (op TEXT NOT NULL, user_id INTEGER NOT NULL, last_id INTEGER NOT NULL DEFAULT 0, at TEXT, PRIMARY KEY(op, user_id));
CREATE TABLE IF NOT EXISTS trip_chat_seen (
  chat_id INTEGER NOT NULL,
  op TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  at TEXT NOT NULL,
  "delivered_at" TEXT,
  PRIMARY KEY(chat_id, user_id)
);
CREATE TABLE IF NOT EXISTS trip_combination (
    id INTEGER PRIMARY KEY AUTOINCREMENT, trip TEXT NOT NULL, tractor TEXT NOT NULL, trailer TEXT,
    attached_at TEXT, detached_at TEXT, attached_by TEXT, detached_by TEXT, detach_reason TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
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
CREATE TABLE IF NOT EXISTS truck_agent_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, agent_party TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'ملك غيره', status TEXT NOT NULL DEFAULT 'مطلوب',
    requested_by_side TEXT, requested_by_user TEXT, requested_at TEXT,
    decided_by_user TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS truck_agents (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, agent TEXT, party TEXT, status TEXT, created_at TEXT, decided_at TEXT);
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
CREATE TABLE IF NOT EXISTS truck_doc_status (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    truck TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL,
    doc_id INTEGER, reason TEXT, reviewed_by TEXT, reviewed_at TEXT,
    UNIQUE(truck, kind));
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
CREATE TABLE IF NOT EXISTS truck_manager_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, manager_party TEXT, manager_user_id INTEGER,
    manager_name TEXT, scope TEXT NOT NULL DEFAULT 'both', status TEXT NOT NULL DEFAULT 'نشط',
    granted_by TEXT, granted_at TEXT, revoked_by TEXT, revoked_at TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS truck_managers(truck_code TEXT NOT NULL, kind TEXT NOT NULL, party TEXT NOT NULL, added_by TEXT, added_at TEXT);
CREATE TABLE IF NOT EXISTS truck_owner_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, owner_party TEXT NOT NULL,
    share_pct REAL NOT NULL DEFAULT 100, status TEXT NOT NULL DEFAULT 'مطلوب',
    requested_by_side TEXT, requested_by_user TEXT, requested_at TEXT,
    decided_by_user TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT, note TEXT,
    created_at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);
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
CREATE TABLE IF NOT EXISTS "trucks" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  "head_plate" TEXT,
  "trailer" TEXT,
  "type" TEXT,
  "status" TEXT,
  "brand" TEXT,
  "model" TEXT,
  "year" REAL,
  "color" TEXT,
  "chassis" TEXT,
  "motor" TEXT,
  "tons" REAL,
  "axles" REAL,
  "len_m" REAL,
  "width_m" REAL,
  "height_m" REAL,
  "owner1" TEXT,
  "owner2" TEXT,
  "supplier" TEXT,
  "ops_emp" TEXT,
  "license_unit" TEXT,
  "head_exp" TEXT,
  "insurance_exp" TEXT,
  "gps" TEXT,
  "gps_no" TEXT,
  "join_date" TEXT,
  "notes" TEXT,
  "approval" TEXT,
  "approval_by" TEXT,
  "approval_at" TEXT,
  "approval_note" TEXT,
  "source" TEXT,
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  "eq_salab" REAL,
  "eq_tarp" REAL,
  "eq_chains" REAL,
  "agent" TEXT,
  "body_type" TEXT,
  "base_place" TEXT,
  "owner_phone" TEXT,
  "owner_name" TEXT,
  "traffic_dept" TEXT,
  "license_start" TEXT,
  "license_owner_name" TEXT,
  "poa_state" TEXT,
  "cool_brand" TEXT,
  "cool_no" TEXT,
  "work_areas" TEXT,
  "safety" TEXT,
  "expense_cap" REAL,
  "is_archived" INTEGER DEFAULT 0,
  plate_needs_review TEXT,
  axle_config TEXT,
  "tare_tons" REAL,
  "payload_tons" REAL,
  "body_other" TEXT,
  empty_weight_ton REAL,
  "empty_kg" REAL,
  "gross_kg" REAL,
  "rated_capacity_ton" REAL,
  "needs_review" INTEGER DEFAULT 0,
  "head_exp_source" TEXT,
  "license_entered_by" TEXT,
  "license_entered_at" TEXT,
  "license_source" TEXT,
  "license_approved_by" TEXT,
  "license_approved_at" TEXT,
  "license_drive_file_id" TEXT,
  license_exp TEXT,
  insurance_doc_id INTEGER,
  driver_photo_state TEXT,
  driver_photo_note TEXT,
  insurance_amount_egp REAL,
  insurance_cover_egp REAL,
  supplier_name_en TEXT,
  "insurance_company" TEXT,
  "insurance_policy_no" TEXT
);
CREATE TABLE IF NOT EXISTS trusted_devices (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, fp TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ui_lists (key TEXT PRIMARY KEY, title TEXT, items TEXT NOT NULL, updated_at TEXT);
CREATE TABLE IF NOT EXISTS upload_hashes (sha256 TEXT NOT NULL, owner TEXT NOT NULL, entity TEXT, ref_code TEXT, attachment_id INTEGER, at TEXT NOT NULL, PRIMARY KEY(sha256, owner));
CREATE TABLE IF NOT EXISTS user_guide_state (user_id INTEGER NOT NULL, role TEXT NOT NULL, step_id TEXT NOT NULL, status TEXT NOT NULL, updated_at TEXT, PRIMARY KEY (user_id, role, step_id));
CREATE TABLE IF NOT EXISTS user_recovery_codes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, hash TEXT NOT NULL, salt TEXT NOT NULL, batch TEXT NOT NULL, created_at TEXT NOT NULL, used_at TEXT, used_ip TEXT);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  name TEXT,
  role TEXT NOT NULL,
  salt TEXT,
  hash TEXT,
  active INTEGER DEFAULT 1,
  employee TEXT,
  created_at TEXT,
  totp_secret TEXT,
  totp_enabled INTEGER DEFAULT 0,
  totp_recovery TEXT,
  totp_last INTEGER,
  party TEXT,
  perms TEXT,
  must_change INTEGER DEFAULT 0,
  last_login TEXT,
  phone TEXT,
  email TEXT,
  google_sub TEXT,
  prefs TEXT,
  hr_officer INTEGER DEFAULT 0,
  twofa_grace TEXT,
  review_account INTEGER DEFAULT 0,
  twofa_off_at TEXT,
  twofa_off_by TEXT,
  twofa_off_reason TEXT,
  it_officer INTEGER NOT NULL DEFAULT 0,
  phone_verified INTEGER NOT NULL DEFAULT 0,
  pv_grace TEXT,
  person_code TEXT,
  extra_roles TEXT,
  email_verified INTEGER DEFAULT 0,
  "twofa_grace_by" TEXT,
  "is_archived" INTEGER DEFAULT 0,
  "closed_at" TEXT,
  "anonymized_at" TEXT,
  "is_super" INTEGER DEFAULT 0,
  "my_code" TEXT,
  "ref_code" TEXT,
  "referrer_user" INTEGER,
  updated_at TEXT,
  updated_by TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  twofa_enroll_required INTEGER DEFAULT 0,
  twofa_enroll_set_at TEXT,
  "login_code_exempt" TEXT,
  "login_code_exempt_at" TEXT,
  "login_code_exempt_reason" TEXT,
  "twofa_exempt" TEXT
);
CREATE TABLE IF NOT EXISTS vault_gate_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, username TEXT, ip TEXT, action TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS vault_gate_fails(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, ip TEXT, username TEXT, kind TEXT);
CREATE TABLE IF NOT EXISTS vault_gate_sessions(token TEXT PRIMARY KEY, user_id INTEGER, created_at TEXT, expires_at TEXT);
CREATE TABLE IF NOT EXISTS webauthn_chal (
    key TEXT PRIMARY KEY,
    user_id INTEGER,
    challenge TEXT NOT NULL,
    expires INTEGER NOT NULL,
    kind TEXT NOT NULL
  );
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
CREATE TABLE IF NOT EXISTS weigh_parts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, side TEXT NOT NULL, seq INTEGER,
    gross REAL, tare REAL, net REAL, photo INTEGER, at TEXT, by TEXT, created_at TEXT, "mode" TEXT, "units" INTEGER);
CREATE TABLE IF NOT EXISTS weigh_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL UNIQUE, offer TEXT, client TEXT, driver TEXT,
    tol REAL, load_weight REAL, unload_weight REAL, weight_diff REAL, allowed REAL,
    load_photo INTEGER, unload_photo INTEGER, load_at TEXT, unload_at TEXT, load_by TEXT, unload_by TEXT,
    state TEXT NOT NULL DEFAULT '', requested_at TEXT,
    client_decision TEXT, client_at TEXT, client_by TEXT, client_note TEXT,
    ops_decision TEXT, ops_at TEXT, ops_by TEXT, ops_note TEXT, auto_at TEXT,
    created_at TEXT, updated_at TEXT, scale_ticket_no TEXT, scale_at TEXT, scale_place TEXT, scale_photo TEXT, scale_proposed_net_kg REAL, scale_proposed_by TEXT, scale_proposed_reason TEXT, scale_proposed_photo TEXT, scale_dispute_state TEXT, scale_driver_note TEXT, scale_driver_at TEXT, scale_driver_by TEXT);
CREATE TABLE IF NOT EXISTS weigh_verify (
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL,
    note TEXT, status TEXT NOT NULL DEFAULT 'مفتوح', by TEXT, at TEXT,
    decision TEXT, decision_note TEXT, decided_by TEXT, decided_at TEXT);

-- ==== view ====
CREATE VIEW IF NOT EXISTS deletes_unlogged AS
SELECT d.id, d.at, d.tbl, d.code, d.row_json FROM deleted_rows d
WHERE NOT EXISTS (
  SELECT 1 FROM action_log a
  WHERE a.action='delete' AND a.entity=d.tbl AND a.entity_id=d.code
    AND a.at >= strftime('%Y-%m-%dT%H:%M:%SZ', d.at, '-15 seconds')
    AND a.at <= strftime('%Y-%m-%dT%H:%M:%SZ', d.at, '+15 seconds'));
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

-- ==== index ====
CREATE INDEX IF NOT EXISTS action_geo_ent ON action_geo(entity, entity_id);
CREATE INDEX IF NOT EXISTS action_geo_rid ON action_geo(request_id);
CREATE INDEX IF NOT EXISTS action_geo_user ON action_geo(user_id, at DESC);
CREATE INDEX IF NOT EXISTS action_log_at ON action_log(at DESC);
CREATE INDEX IF NOT EXISTS action_log_entity ON action_log(entity, entity_id, at DESC);
CREATE INDEX IF NOT EXISTS action_log_item ON action_log(item_code, at DESC);
CREATE INDEX IF NOT EXISTS action_log_user ON action_log(username, at DESC);
CREATE INDEX IF NOT EXISTS activities_due ON activities(notified_at, remind_at);
CREATE INDEX IF NOT EXISTS activities_ref ON activities(ref_e, ref_code);
CREATE INDEX IF NOT EXISTS admin_login_at ON admin_login_log(at);
CREATE UNIQUE INDEX IF NOT EXISTS agent_notifs_uniq ON agent_notifications(agent_code, task_id, type);
CREATE INDEX IF NOT EXISTS agent_payouts_a ON agent_payouts(agent);
CREATE INDEX IF NOT EXISTS agent_todos_key ON agent_todos(agent_key);
CREATE INDEX IF NOT EXISTS alog_failures_at ON alog_failures(at DESC);
CREATE INDEX IF NOT EXISTS api_audit_k ON api_audit(key_id, id);
CREATE INDEX IF NOT EXISTS api_hook_log_h ON api_hook_log(hook, id);
CREATE INDEX IF NOT EXISTS archive_log_tbl ON archive_log(tbl, at);
CREATE INDEX IF NOT EXISTS assist_use_day ON assist_use_log(day, kind, user_id);
CREATE INDEX IF NOT EXISTS att_ref ON attachments(entity, ref_code);
CREATE INDEX IF NOT EXISTS audit_ix ON audit(entity, code);
CREATE INDEX IF NOT EXISTS auth_tokens_user ON auth_tokens(user_id, kind);
CREATE UNIQUE INDEX IF NOT EXISTS bol_pay_links_token ON bol_pay_links(pay_token);
CREATE INDEX IF NOT EXISTS bol_payments_bol  ON bol_payments(bol_id, paid_at);
CREATE INDEX IF NOT EXISTS bol_payments_op   ON bol_payments(operation, paid_at);
CREATE INDEX IF NOT EXISTS bol_payments_ref  ON bol_payments(ref);
CREATE INDEX IF NOT EXISTS bsl_stmt ON bank_statement_lines(statement_id);
CREATE INDEX IF NOT EXISTS caps_subject ON caps(subject, cap);
CREATE INDEX IF NOT EXISTS car_entries_truck ON car_entries(truck, date);
CREATE INDEX IF NOT EXISTS cash_plan_items_month ON cash_plan_items(start_month);
CREATE INDEX IF NOT EXISTS cf_kind ON consistency_findings(kind);
CREATE INDEX IF NOT EXISTS cf_status ON consistency_findings(status);
CREATE INDEX IF NOT EXISTS chain_log_truck ON chain_log(truck);
CREATE INDEX IF NOT EXISTS client_credits_party ON client_credits(party_code);
CREATE UNIQUE INDEX IF NOT EXISTS client_credits_ref ON client_credits(ref) WHERE ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS comments_ref ON comments(ref_e, ref_code);
CREATE INDEX IF NOT EXISTS convo_msg_u ON convo_msg(username, id);
CREATE INDEX IF NOT EXISTS dec_proofs_code ON dec_proofs(dec_code);
CREATE INDEX IF NOT EXISTS deleted_rows_tbl ON deleted_rows(tbl, code);
CREATE INDEX IF NOT EXISTS dev_doc_files_doc ON dev_doc_files(doc_id);
CREATE INDEX IF NOT EXISTS dev_plan_hist_item ON dev_plan_hist(item_id, id);
CREATE INDEX IF NOT EXISTS dev_plan_proof_plan ON dev_plan_proof(plan_id);
CREATE INDEX IF NOT EXISTS device_locs_did ON device_locs(did, ts);
CREATE INDEX IF NOT EXISTS device_locs_usr ON device_locs(user_id, ts);
CREATE INDEX IF NOT EXISTS docl_subject ON doc_links(subject_type, subject_code);
CREATE INDEX IF NOT EXISTS document_access_at ON document_access(at);
CREATE INDEX IF NOT EXISTS document_access_doc ON document_access(doc_id, id);
CREATE INDEX IF NOT EXISTS document_favorites_user ON document_favorites(username, doc_id);
CREATE INDEX IF NOT EXISTS documents_at ON documents(uploaded_at);
CREATE INDEX IF NOT EXISTS documents_hash ON documents(sha256);
CREATE INDEX IF NOT EXISTS documents_section ON documents(section, id);
CREATE INDEX IF NOT EXISTS domestic_routes_key ON domestic_routes(from_key, to_key);
CREATE INDEX IF NOT EXISTS dr_code ON deleted_rows(tbl, code);
CREATE INDEX IF NOT EXISTS dr_tbl ON deleted_rows(tbl, at);
CREATE INDEX IF NOT EXISTS driver_invites_d ON driver_invites(driver, status);
CREATE INDEX IF NOT EXISTS driver_links_d ON driver_links(driver, status);
CREATE UNIQUE INDEX IF NOT EXISTS driver_links_one_active_truck ON driver_links(truck) WHERE status='active';
CREATE INDEX IF NOT EXISTS driver_links_t ON driver_links(truck, status);
CREATE INDEX IF NOT EXISTS driver_sos_open ON driver_sos(status);
CREATE INDEX IF NOT EXISTS driver_sos_points_sos ON driver_sos_points(sos);
CREATE INDEX IF NOT EXISTS driver_unlinks_l ON driver_unlinks(link, status);
CREATE UNIQUE INDEX IF NOT EXISTS drivers_user_uq ON drivers(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS drv_sessions_op ON drv_sessions(op);
CREATE INDEX IF NOT EXISTS drv_sessions_open ON drv_sessions(user_id, status);
CREATE INDEX IF NOT EXISTS feature_proofs_f ON feature_proofs(feature_id);
CREATE INDEX IF NOT EXISTS fin_permits_u ON fin_permits(username, capability, active);
CREATE INDEX IF NOT EXISTS geo_city_norm2 ON geo_city(name_norm);
CREATE INDEX IF NOT EXISTS gl_entries_date ON gl_entries(entry_date);
CREATE INDEX IF NOT EXISTS gl_lines_entry ON gl_lines(entry_id);
CREATE INDEX IF NOT EXISTS guide_events_u ON guide_events(user_id, id);
CREATE INDEX IF NOT EXISTS guide_steps_r ON guide_steps(role, ord);
CREATE INDEX IF NOT EXISTS hr_adjust_em ON hr_adjust(emp, month);
CREATE INDEX IF NOT EXISTS hr_att_em ON hr_attendance(emp, day);
CREATE INDEX IF NOT EXISTS hr_leaves_em ON hr_leaves(emp);
CREATE INDEX IF NOT EXISTS hr_payroll_em ON hr_payroll(emp, month);
CREATE INDEX IF NOT EXISTS idx_aol_agent ON agent_owner_links(agent, status);
CREATE INDEX IF NOT EXISTS idx_aol_party ON agent_owner_links(party, status);
CREATE INDEX IF NOT EXISTS idx_app_builds_key ON app_builds(app_key, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bol_payments_easykash_ref ON bol_payments(ref) WHERE created_by='easykash';
CREATE INDEX IF NOT EXISTS idx_car_truck ON car_entries(truck, void);
CREATE INDEX IF NOT EXISTS idx_decopin ON decision_opinions(decision_id);
CREATE INDEX IF NOT EXISTS idx_decpath ON decision_path(decision_id);
CREATE INDEX IF NOT EXISTS idx_dz_exec_tasks_date ON dz_exec_tasks(task_date DESC);
CREATE INDEX IF NOT EXISTS idx_dz_exec_tasks_status ON dz_exec_tasks(status);
CREATE INDEX IF NOT EXISTS idx_dz_installment_lines_plan ON dz_installment_lines(plan_id, seq);
CREATE INDEX IF NOT EXISTS idx_dz_installments_status ON dz_installments(status);
CREATE INDEX IF NOT EXISTS idx_dz_request_events_req ON dz_request_events(request_id, id);
CREATE INDEX IF NOT EXISTS idx_dz_requests_status ON dz_requests(status);
CREATE INDEX IF NOT EXISTS idx_dz_requests_updated ON dz_requests(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_dz_social_user ON dz_social_links(user_key, status);
CREATE INDEX IF NOT EXISTS idx_rep_truck ON repair_payments(truck, void);
CREATE INDEX IF NOT EXISTS idx_ta_agent ON truck_agents(agent, status);
CREATE INDEX IF NOT EXISTS idx_ta_party ON truck_agents(party, status);
CREATE INDEX IF NOT EXISTS idx_ta_truck ON truck_agents(truck, status);
CREATE INDEX IF NOT EXISTS installment_schedule_due ON installment_schedule(due_date, status);
CREATE INDEX IF NOT EXISTS installment_schedule_plan ON installment_schedule(plan, seq);
CREATE INDEX IF NOT EXISTS intl_detention_key ON intl_detention(dest_key);
CREATE INDEX IF NOT EXISTS intl_rates_key ON intl_rates(dest_key, effective_date);
CREATE INDEX IF NOT EXISTS ix_audit_action_at         ON audit(action, at);
CREATE INDEX IF NOT EXISTS ix_audit_user_action       ON audit(user, action);
CREATE INDEX IF NOT EXISTS ix_client_transfers_op ON client_transfers(operation);
CREATE INDEX IF NOT EXISTS ix_client_transfers_status ON client_transfers(status);
CREATE INDEX IF NOT EXISTS ix_dar_status ON document_access_requests(status, expires_at);
CREATE INDEX IF NOT EXISTS ix_dev_plan_plan_id        ON dev_plan(plan_id);
CREATE INDEX IF NOT EXISTS ix_driver_contacts_op ON driver_contacts(operation);
CREATE INDEX IF NOT EXISTS ix_dse_received   ON driver_stage_events(received_at);
CREATE INDEX IF NOT EXISTS ix_dse_trip_stage ON driver_stage_events(trip_code, stage, captured_at);
CREATE INDEX IF NOT EXISTS ix_followups_party ON followups(party);
CREATE INDEX IF NOT EXISTS ix_followups_status ON followups(status);
CREATE INDEX IF NOT EXISTS ix_fuel_alerts_state ON fuel_alerts(state);
CREATE INDEX IF NOT EXISTS ix_fuel_fills_truck_date ON fuel_fills(truck, date);
CREATE INDEX IF NOT EXISTS ix_inv_op ON invoices(op_code);
CREATE INDEX IF NOT EXISTS ix_inv_party ON invoices(party_code);
CREATE INDEX IF NOT EXISTS ix_invpay_no ON invoice_payments(invoice_no);
CREATE INDEX IF NOT EXISTS ix_offers_client           ON offers(client);
CREATE INDEX IF NOT EXISTS ix_offers_status           ON offers(status);
CREATE INDEX IF NOT EXISTS ix_operations_offer        ON operations(offer);
CREATE INDEX IF NOT EXISTS ix_person_links_person ON person_links(person_code);
CREATE INDEX IF NOT EXISTS ix_persons_phone ON persons(phone);
CREATE INDEX IF NOT EXISTS ix_sessions_user           ON sessions(user_id);
CREATE INDEX IF NOT EXISTS ix_supplier_quotes_status  ON supplier_quotes(status);
CREATE INDEX IF NOT EXISTS ix_track_links_wtoken      ON track_links(wtoken);
CREATE INDEX IF NOT EXISTS ix_trip_chat_files_chat ON trip_chat_files(chat_id);
CREATE INDEX IF NOT EXISTS ix_trip_chat_op ON trip_chat(op, id);
CREATE INDEX IF NOT EXISTS ix_trip_chat_seen_op ON trip_chat_seen(op, user_id);
CREATE INDEX IF NOT EXISTS ix_trip_ratings_op ON trip_ratings(operation);
CREATE INDEX IF NOT EXISTS ix_trip_ratings_ratee ON trip_ratings(ratee_side, ratee_code);
CREATE INDEX IF NOT EXISTS ix_truck_licences_truck ON truck_licences(truck, version DESC);
CREATE INDEX IF NOT EXISTS ix_truck_poa_truck ON truck_poa(truck, id DESC);
CREATE INDEX IF NOT EXISTS ix_users_party             ON users(party);
CREATE INDEX IF NOT EXISTS ix_users_phone             ON users(phone);
CREATE INDEX IF NOT EXISTS ix_users_role_active       ON users(role, active);
CREATE INDEX IF NOT EXISTS landing_files_snap ON landing_files(snap_id);
CREATE INDEX IF NOT EXISTS ledger_party ON ledger(party);
CREATE INDEX IF NOT EXISTS lr_status ON link_requests(status, kind);
CREATE INDEX IF NOT EXISTS notifications_u ON notifications(user_id, id);
CREATE INDEX IF NOT EXISTS notifications_u_read ON notifications(user_id, read_at);
CREATE INDEX IF NOT EXISTS notifications_unread ON notifications(user_id, read_at);
CREATE INDEX IF NOT EXISTS offer_prices_o ON offer_prices(offer);
CREATE INDEX IF NOT EXISTS op_stage_events_op ON op_stage_events(op, stage);
CREATE INDEX IF NOT EXISTS ops_start_date ON operations(start_date);
CREATE INDEX IF NOT EXISTS ops_status ON operations(status);
CREATE INDEX IF NOT EXISTS ops_truck ON operations(truck);
CREATE INDEX IF NOT EXISTS pay_channels_owner ON pay_channels(owner_user_id, active);
CREATE UNIQUE INDEX IF NOT EXISTS pay_channels_uniq ON pay_channels(owner_user_id, kind, number) WHERE number IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS perm_grant_u ON perm_grant(kind, username, screen, action) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS place_docs_p ON place_docs(place);
CREATE INDEX IF NOT EXISTS pod_holds_op ON pod_holds(op, released_at);
CREATE INDEX IF NOT EXISTS price_log_side ON price_log(side, id);
CREATE UNIQUE INDEX IF NOT EXISTS proj_tasks_title_uq ON proj_tasks(title);
CREATE INDEX IF NOT EXISTS push_subs_u ON push_subs(user_id);
CREATE INDEX IF NOT EXISTS rate_rfq_day ON rate_rfq_log(day);
CREATE INDEX IF NOT EXISTS rate_rfq_phone ON rate_rfq_log(phone, created_at);
CREATE INDEX IF NOT EXISTS referral_codes_phone ON referral_codes(phone);
CREATE INDEX IF NOT EXISTS repair_payments_drv ON repair_payments(driver_code, truck_code);
CREATE INDEX IF NOT EXISTS rewards_ref ON rewards(referrer_user);
CREATE INDEX IF NOT EXISTS rewards_referred ON rewards(referred_user);
CREATE UNIQUE INDEX IF NOT EXISTS rewards_trip ON rewards(trip) WHERE trip IS NOT NULL;
CREATE INDEX IF NOT EXISTS room_files_folder ON room_files(folder);
CREATE INDEX IF NOT EXISTS room_log_at ON room_log(at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS saved_filters_u ON saved_filters(user_id, entity, name);
CREATE INDEX IF NOT EXISTS share_views_s ON share_views(share, id);
CREATE INDEX IF NOT EXISTS signup_docs_s ON signup_docs(signup_id);
CREATE INDEX IF NOT EXISTS signup_requests_s ON signup_requests(signup_id);
CREATE INDEX IF NOT EXISTS signups_user ON signups(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS stage_overrides_uniq ON stage_overrides(trip_code, stage);
CREATE INDEX IF NOT EXISTS supplier_quotes_o ON supplier_quotes(offer);
CREATE INDEX IF NOT EXISTS supplier_quotes_s ON supplier_quotes(supplier);
CREATE UNIQUE INDEX IF NOT EXISTS tal_active ON truck_agent_links(truck, agent_party) WHERE status IN ('مطلوب','نشط');
CREATE UNIQUE INDEX IF NOT EXISTS tasks_auto_key ON tasks(auto_key) WHERE auto_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tc_open ON trip_combination(trip) WHERE detached_at IS NULL;
CREATE INDEX IF NOT EXISTS tc_tractor ON trip_combination(tractor, detached_at);
CREATE INDEX IF NOT EXISTS tc_trailer ON trip_combination(trailer, detached_at);
CREATE INDEX IF NOT EXISTS tc_trip ON trip_combination(trip, detached_at);
CREATE UNIQUE INDEX IF NOT EXISTS tml_active ON truck_manager_links(truck, COALESCE(manager_party,''), scope) WHERE status='نشط';
CREATE UNIQUE INDEX IF NOT EXISTS tol_active ON truck_owner_links(truck, owner_party) WHERE status IN ('مطلوب','نشط');
CREATE INDEX IF NOT EXISTS track_links_op ON track_links(operation);
CREATE INDEX IF NOT EXISTS track_points_op ON track_points(operation, ts);
CREATE INDEX IF NOT EXISTS track_points_ts ON track_points(ts);
CREATE UNIQUE INDEX IF NOT EXISTS uq_dar_open ON document_access_requests(requester_id, attachment_id) WHERE status IN ('pending','approved');
CREATE UNIQUE INDEX IF NOT EXISTS uq_trucks_chassis ON trucks(chassis) WHERE chassis IS NOT NULL AND chassis <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_trucks_motor ON trucks(motor) WHERE motor IS NOT NULL AND motor <> '';
CREATE INDEX IF NOT EXISTS urc_user ON user_recovery_codes(user_id, used_at);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_uq ON users(lower(email)) WHERE email IS NOT NULL AND email <> '';
CREATE UNIQUE INDEX IF NOT EXISTS users_my_code ON users(my_code) WHERE my_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_referrer ON users(referrer_user);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uq ON users(lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS ux_bols_op_valid ON bols(op_code) WHERE status='valid';
CREATE UNIQUE INDEX IF NOT EXISTS ux_det_rates ON detention_rates(scope, ref);
CREATE UNIQUE INDEX IF NOT EXISTS ux_drivers_display_handle ON drivers(display_handle);
CREATE UNIQUE INDEX IF NOT EXISTS ux_drivers_driver_code ON drivers(driver_code);
CREATE UNIQUE INDEX IF NOT EXISTS ux_inv_pay_idem ON invoice_payments(invoice_no, idem_key) WHERE idem_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_money_confirms ON money_confirms(entity, entity_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_persons_national_id
        ON persons(national_id) WHERE national_id IS NOT NULL AND national_id <> '';
CREATE UNIQUE INDEX IF NOT EXISTS ux_truck_managers ON truck_managers(truck_code, party);
CREATE INDEX IF NOT EXISTS weigh_parts_op ON weigh_parts(operation, side);

-- ==== trigger ====
CREATE TRIGGER IF NOT EXISTS action_log_no_del BEFORE DELETE ON action_log BEGIN SELECT RAISE(ABORT,'action_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS action_log_no_upd BEFORE UPDATE ON action_log BEGIN SELECT RAISE(ABORT,'action_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS cargo_other_keep BEFORE UPDATE ON cargo_types WHEN OLD.code='other' AND (NEW.code<>'other' OR NEW.active<>1) BEGIN SELECT RAISE(ABORT,'«أخرى» بند ثابت — الكود والحالة مايتغيروش'); END;
CREATE TRIGGER IF NOT EXISTS cargo_other_no_del BEFORE DELETE ON cargo_types WHEN OLD.code='other' BEGIN SELECT RAISE(ABORT,'«أخرى» بند ثابت في القايمة — مينفعش يتمسح'); END;
CREATE TRIGGER IF NOT EXISTS dal_no_delete BEFORE DELETE ON document_access_log BEGIN SELECT RAISE(ABORT,'append only'); END;
CREATE TRIGGER IF NOT EXISTS dal_no_update BEFORE UPDATE ON document_access_log BEGIN SELECT RAISE(ABORT,'append only'); END;
CREATE TRIGGER IF NOT EXISTS del_audit_account_delete_requests AFTER DELETE ON account_delete_requests BEGIN INSERT INTO deleted_rows(at, tbl, code, row_json, src) VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'account_delete_requests', CAST(OLD.id AS TEXT), json_object('id',OLD."id",'user_id',OLD."user_id",'username',OLD."username",'party',OLD."party",'status',OLD."status",'note',OLD."note",'at',OLD."at",'source',OLD."source",'contact',OLD."contact",'due_at',OLD."due_at",'verified_at',OLD."verified_at",'appr1',OLD."appr1",'appr2',OLD."appr2",'executed_at',OLD."executed_at",'backup_path',OLD."backup_path"), 'sql'); END;
CREATE TRIGGER IF NOT EXISTS del_audit_custody AFTER DELETE ON custody BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'custody', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'date',OLD."date",'operation',OLD."operation",'side',OLD."side",'amount',OLD."amount",'method',OLD."method",'received_by',OLD."received_by",'doc_no',OLD."doc_no",'notes',OLD."notes",'review',OLD."review",'reported_by',OLD."reported_by",'review_by',OLD."review_by",'review_at',OLD."review_at",'review_note',OLD."review_note",'void',OLD."void",'void_reason',OLD."void_reason",'void_by',OLD."void_by",'void_at',OLD."void_at",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test"), 'sql');
END;
CREATE TRIGGER IF NOT EXISTS del_audit_drivers AFTER DELETE ON drivers BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'drivers', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'name',OLD."name",'national_id',OLD."national_id",'phone',OLD."phone",'phone2',OLD."phone2",'license_no',OLD."license_no",'license_class',OLD."license_class",'license_exp',OLD."license_exp",'supplier',OLD."supplier",'agent',OLD."agent",'status',OLD."status",'join_date',OLD."join_date",'address',OLD."address",'notes',OLD."notes",'approval',OLD."approval",'approval_by',OLD."approval_by",'approval_at',OLD."approval_at",'approval_note',OLD."approval_note",'source',OLD."source",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test",'user_id',OLD."user_id",'driver_code',OLD."driver_code",'display_handle',OLD."display_handle",'is_archived',OLD."is_archived",'face_ref_doc',OLD."face_ref_doc",'face_ref_approved',OLD."face_ref_approved",'face_ref_note',OLD."face_ref_note",'acquired_by',OLD."acquired_by",'acquired_source',OLD."acquired_source",'acquired_at',OLD."acquired_at",'acquired_by_user',OLD."acquired_by_user",'id_is_placeholder',OLD."id_is_placeholder",'name_ar',OLD."name_ar",'name_en',OLD."name_en"), 'sql');
END;
CREATE TRIGGER IF NOT EXISTS del_audit_expenses AFTER DELETE ON expenses BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'expenses', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'date',OLD."date",'category',OLD."category",'amount',OLD."amount",'method',OLD."method",'payee',OLD."payee",'truck',OLD."truck",'details',OLD."details",'status',OLD."status",'requested_by',OLD."requested_by",'decided_by',OLD."decided_by",'decided_at',OLD."decided_at",'decision_note',OLD."decision_note",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test",'ref_no',OLD."ref_no",'pay_proof',OLD."pay_proof",'pay_by',OLD."pay_by",'pay_at',OLD."pay_at"), 'sql');
END;
CREATE TRIGGER IF NOT EXISTS del_audit_ledger AFTER DELETE ON ledger BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'ledger', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'date',OLD."date",'type',OLD."type",'party',OLD."party",'operation',OLD."operation",'offer',OLD."offer",'doc_no',OLD."doc_no",'net',OLD."net",'currency',OLD."currency",'vat_rate',OLD."vat_rate",'wht_base',OLD."wht_base",'wht_rate',OLD."wht_rate",'method',OLD."method",'ref_no',OLD."ref_no",'merged',OLD."merged",'notes',OLD."notes",'void',OLD."void",'void_reason',OLD."void_reason",'void_by',OLD."void_by",'void_at',OLD."void_at",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test",'pay_proof',OLD."pay_proof",'pay_by',OLD."pay_by",'pay_at',OLD."pay_at",'review',OLD."review",'review_by',OLD."review_by",'review_at',OLD."review_at",'review_note',OLD."review_note"), 'sql');
END;
CREATE TRIGGER IF NOT EXISTS del_audit_offers AFTER DELETE ON offers BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'offers', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'client',OLD."client",'status',OLD."status",'approval',OLD."approval",'date',OLD."date",'from_place',OLD."from_place",'to_place',OLD."to_place",'cargo',OLD."cargo",'tons',OLD."tons",'price',OLD."price",'notes',OLD."notes",'created_at',OLD."created_at",'created_by',OLD."created_by",'is_test',OLD."is_test"), 'sql');
END;
CREATE TRIGGER IF NOT EXISTS del_audit_op_stage_events AFTER DELETE ON op_stage_events BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'op_stage_events', CAST(OLD.op AS TEXT), json_object('id',OLD."id",'op',OLD."op",'stage',OLD."stage",'event_at',OLD."event_at",'recorded_at',OLD."recorded_at",'by_user',OLD."by_user",'by_role',OLD."by_role",'reason',OLD."reason",'approx',OLD."approx",'lat',OLD."lat",'lng',OLD."lng",'void',OLD."void"), 'sql');
END;
CREATE TRIGGER IF NOT EXISTS del_audit_operations AFTER DELETE ON operations BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'operations', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'offer',OLD."offer",'status',OLD."status",'start_date',OLD."start_date",'delivery_date',OLD."delivery_date",'driver',OLD."driver",'truck',OLD."truck",'client_ok',OLD."client_ok",'approval',OLD."approval",'tons',OLD."tons",'c_rate',OLD."c_rate",'s_rate',OLD."s_rate",'notes',OLD."notes",'created_at',OLD."created_at",'created_by',OLD."created_by",'is_test',OLD."is_test",'settled',OLD."settled",'cancel_reason',OLD."cancel_reason"), 'sql');
END;
CREATE TRIGGER IF NOT EXISTS del_audit_parties AFTER DELETE ON parties BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'parties', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'name',OLD."name",'type',OLD."type",'phone',OLD."phone",'phone2',OLD."phone2",'address',OLD."address",'national_id',OLD."national_id",'tax_no',OLD."tax_no",'contact',OLD."contact",'reg_date',OLD."reg_date",'status',OLD."status",'sales_emp',OLD."sales_emp",'tax_class',OLD."tax_class",'credit_limit',OLD."credit_limit",'credit_days',OLD."credit_days",'patience',OLD."patience",'tier',OLD."tier",'notes',OLD."notes",'agent',OLD."agent",'approval',OLD."approval",'approval_by',OLD."approval_by",'approval_at',OLD."approval_at",'approval_note',OLD."approval_note",'source',OLD."source",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test",'det_profile_c',OLD."det_profile_c",'supplier_class',OLD."supplier_class",'transport_license',OLD."transport_license",'commercial_reg',OLD."commercial_reg",'social',OLD."social",'trusted',OLD."trusted",'telegram_chat_id',OLD."telegram_chat_id",'is_archived',OLD."is_archived",'acquired_by',OLD."acquired_by",'acquired_source',OLD."acquired_source",'acquired_at',OLD."acquired_at",'acquired_by_user',OLD."acquired_by_user",'transport_license_exp',OLD."transport_license_exp",'name_ar',OLD."name_ar",'name_en',OLD."name_en"), 'sql');
END;
CREATE TRIGGER IF NOT EXISTS del_audit_trucks AFTER DELETE ON trucks BEGIN
  INSERT INTO deleted_rows(at, tbl, code, row_json, src)
  VALUES(strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'trucks', CAST(OLD.code AS TEXT), json_object('id',OLD."id",'code',OLD."code",'head_plate',OLD."head_plate",'trailer',OLD."trailer",'type',OLD."type",'status',OLD."status",'brand',OLD."brand",'model',OLD."model",'year',OLD."year",'color',OLD."color",'chassis',OLD."chassis",'motor',OLD."motor",'tons',OLD."tons",'axles',OLD."axles",'len_m',OLD."len_m",'width_m',OLD."width_m",'height_m',OLD."height_m",'owner1',OLD."owner1",'owner2',OLD."owner2",'supplier',OLD."supplier",'ops_emp',OLD."ops_emp",'license_unit',OLD."license_unit",'head_exp',OLD."head_exp",'insurance_exp',OLD."insurance_exp",'gps',OLD."gps",'gps_no',OLD."gps_no",'join_date',OLD."join_date",'notes',OLD."notes",'approval',OLD."approval",'approval_by',OLD."approval_by",'approval_at',OLD."approval_at",'approval_note',OLD."approval_note",'source',OLD."source",'created_at',OLD."created_at",'updated_at',OLD."updated_at",'created_by',OLD."created_by",'updated_by',OLD."updated_by",'is_test',OLD."is_test",'eq_salab',OLD."eq_salab",'eq_tarp',OLD."eq_tarp",'eq_chains',OLD."eq_chains",'agent',OLD."agent",'body_type',OLD."body_type",'base_place',OLD."base_place",'owner_phone',OLD."owner_phone",'owner_name',OLD."owner_name",'traffic_dept',OLD."traffic_dept",'license_start',OLD."license_start",'license_owner_name',OLD."license_owner_name",'poa_state',OLD."poa_state",'cool_brand',OLD."cool_brand",'cool_no',OLD."cool_no",'work_areas',OLD."work_areas",'safety',OLD."safety",'expense_cap',OLD."expense_cap",'is_archived',OLD."is_archived",'plate_needs_review',OLD."plate_needs_review",'axle_config',OLD."axle_config",'tare_tons',OLD."tare_tons",'payload_tons',OLD."payload_tons"), 'sql');
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_agent_payouts_d AFTER DELETE ON agent_payouts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'agent_payouts','delete',OLD.id,OLD.amount,NULL,NULL,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_agent_payouts_i AFTER INSERT ON agent_payouts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'agent_payouts','insert',NEW.id,NEW.amount,NULL,NULL,'insert'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_agent_payouts_u AFTER UPDATE ON agent_payouts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'agent_payouts','update',NEW.id,NEW.amount,NULL,NULL,'update'||''); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_append_only_d BEFORE DELETE ON fin_audit BEGIN SELECT RAISE(ABORT,'fin_audit سجل تدقيق: مينفعش يتمسح'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_append_only_u BEFORE UPDATE ON fin_audit BEGIN SELECT RAISE(ABORT,'fin_audit سجل تدقيق: مينفعش يتعدل'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_bol_payments_d AFTER DELETE ON bol_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'bol_payments','delete',OLD.id,OLD.amount,NULL,OLD.status,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_bol_payments_i AFTER INSERT ON bol_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'bol_payments','insert',NEW.id,NEW.amount,NULL,NEW.status,'created_by='||COALESCE(NEW.created_by,'')); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_bol_payments_u AFTER UPDATE ON bol_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'bol_payments','update',NEW.id,NEW.amount,NULL,NEW.status,'amt:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||''); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_cash_plan_items_d AFTER DELETE ON cash_plan_items BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'cash_plan_items','delete',OLD.id,OLD.amount,OLD.party,NULL,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_cash_plan_items_i AFTER INSERT ON cash_plan_items BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'cash_plan_items','insert',NEW.id,NEW.amount,NEW.party,NULL,'created_by='||COALESCE(NEW.created_by,'')); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_cash_plan_items_u AFTER UPDATE ON cash_plan_items BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'cash_plan_items','update',NEW.id,NEW.amount,NEW.party,NULL,'update'||'; by='||COALESCE(NEW.updated_by,'')); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_custody_d AFTER DELETE ON custody BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'custody','delete',OLD.code,OLD.amount,OLD.side,OLD.review,'was received_by='||COALESCE(OLD.received_by,''));
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_custody_i AFTER INSERT ON custody BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'custody','insert',NEW.code,NEW.amount,NEW.side,NEW.review,'received_by='||COALESCE(NEW.received_by,''));
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_custody_u AFTER UPDATE ON custody BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'custody','update',NEW.code,NEW.amount,NEW.side,NEW.review,
    'amount:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; review:'||COALESCE(OLD.review,'')||'>'||COALESCE(NEW.review,'')||'; void:'||COALESCE(OLD.void,'')||'>'||COALESCE(NEW.void,'')||'; by='||COALESCE(NEW.updated_by,''));
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_expenses_d AFTER DELETE ON expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'expenses','delete',OLD.code,OLD.amount,OLD.payee,OLD.status,'was created_by='||COALESCE(OLD.created_by,''));
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_expenses_i AFTER INSERT ON expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'expenses','insert',NEW.code,NEW.amount,NEW.payee,NEW.status,'created_by='||COALESCE(NEW.created_by,''));
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_expenses_u AFTER UPDATE ON expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'expenses','update',NEW.code,NEW.amount,NEW.payee,NEW.status,
    'amount:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; payee:'||COALESCE(OLD.payee,'')||'>'||COALESCE(NEW.payee,'')||'; status:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||'; by='||COALESCE(NEW.updated_by,''));
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_fin_permits_d AFTER DELETE ON fin_permits BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'fin_permits','delete',OLD.id,NULL,NULL,NULL,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_fin_permits_i AFTER INSERT ON fin_permits BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'fin_permits','insert',NEW.id,NULL,NULL,NULL,'insert'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_fin_permits_u AFTER UPDATE ON fin_permits BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'fin_permits','update',NEW.id,NULL,NULL,NULL,'update'||''); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_pay_d AFTER DELETE ON hr_pay BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_pay','delete',NULL,OLD.salary,NULL,NULL,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_pay_i AFTER INSERT ON hr_pay BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_pay','insert',NULL,NEW.salary,NULL,NULL,'insert'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_pay_u AFTER UPDATE ON hr_pay BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_pay','update',NULL,NEW.salary,NULL,NULL,'update'||'; by='||COALESCE(NEW.updated_by,'')); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_payroll_d AFTER DELETE ON hr_payroll BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_payroll','delete',OLD.id,OLD.net,NULL,OLD.status,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_payroll_i AFTER INSERT ON hr_payroll BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_payroll','insert',NEW.id,NEW.net,NULL,NEW.status,'insert'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_hr_payroll_u AFTER UPDATE ON hr_payroll BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_payroll','update',NEW.id,NEW.net,NULL,NEW.status,'amt:'||COALESCE(OLD.net,'')||'>'||COALESCE(NEW.net,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||''); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_ledger_d AFTER DELETE ON ledger BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'ledger','delete',OLD.code,OLD.net,OLD.party,OLD.review,'was created_by='||COALESCE(OLD.created_by,''));
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_ledger_i AFTER INSERT ON ledger BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'ledger','insert',NEW.code,NEW.net,NEW.party,NEW.review,'created_by='||COALESCE(NEW.created_by,''));
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_ledger_u AFTER UPDATE ON ledger BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'ledger','update',NEW.code,NEW.net,NEW.party,NEW.review,
    'net:'||COALESCE(OLD.net,'')||'>'||COALESCE(NEW.net,'')||'; party:'||COALESCE(OLD.party,'')||'>'||COALESCE(NEW.party,'')||'; date:'||COALESCE(OLD.date,'')||'>'||COALESCE(NEW.date,'')||'; review:'||COALESCE(OLD.review,'')||'>'||COALESCE(NEW.review,'')||'; void:'||COALESCE(OLD.void,'')||'>'||COALESCE(NEW.void,'')||'; by='||COALESCE(NEW.updated_by,''));
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_offers_d AFTER DELETE ON offers BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra)
  VALUES(datetime('now'),'offers','delete',OLD.code,OLD.price,OLD.client,OLD.status,
         'was created_by='||COALESCE(OLD.created_by,'')||' was updated_by='||COALESCE(OLD.updated_by,''));
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_operations_d AFTER DELETE ON operations BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra)
  VALUES(datetime('now'),'operations','delete',OLD.code,OLD.agreed_price,OLD.driver,OLD.status,
         'was created_by='||COALESCE(OLD.created_by,'')||' was updated_by='||COALESCE(OLD.updated_by,''));
END;
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_d AFTER DELETE ON owner_pay_accounts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts','delete',OLD.id,NULL,NULL,NULL,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_i AFTER INSERT ON owner_pay_accounts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts','insert',NEW.id,NULL,NULL,NULL,'created_by='||COALESCE(NEW.created_by,'')); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_log_d AFTER DELETE ON owner_pay_accounts_log BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts_log','delete',OLD.id,NULL,NULL,NULL,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_log_i AFTER INSERT ON owner_pay_accounts_log BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts_log','insert',NEW.id,NULL,NULL,NULL,'insert'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_log_u AFTER UPDATE ON owner_pay_accounts_log BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts_log','update',NEW.id,NULL,NULL,NULL,'update'||''); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_owner_pay_accounts_u AFTER UPDATE ON owner_pay_accounts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts','update',NEW.id,NULL,NULL,NULL,'update'||''); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_repair_payments_d AFTER DELETE ON repair_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'repair_payments','delete',OLD.id,OLD.amount,NULL,OLD.status,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_repair_payments_i AFTER INSERT ON repair_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'repair_payments','insert',NEW.id,NEW.amount,NULL,NEW.status,'insert'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_repair_payments_u AFTER UPDATE ON repair_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'repair_payments','update',NEW.id,NEW.amount,NULL,NEW.status,'amt:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||''); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_request_expenses_d AFTER DELETE ON request_expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'request_expenses','delete',OLD.id,OLD.amount,NULL,NULL,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_request_expenses_i AFTER INSERT ON request_expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'request_expenses','insert',NEW.id,NEW.amount,NULL,NULL,'insert'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_request_expenses_u AFTER UPDATE ON request_expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'request_expenses','update',NEW.id,NEW.amount,NULL,NULL,'update'||''); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_shortages_d AFTER DELETE ON shortages BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'shortages','delete',OLD.code,OLD.c_amount,NULL,OLD.status,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_shortages_i AFTER INSERT ON shortages BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'shortages','insert',NEW.code,NEW.c_amount,NULL,NEW.status,'created_by='||COALESCE(NEW.created_by,'')); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_shortages_u AFTER UPDATE ON shortages BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'shortages','update',NEW.code,NEW.c_amount,NULL,NEW.status,'amt:'||COALESCE(OLD.c_amount,'')||'>'||COALESCE(NEW.c_amount,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||'; by='||COALESCE(NEW.updated_by,'')); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_tax_payments_d AFTER DELETE ON tax_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'tax_payments','delete',OLD.code,OLD.amount,NULL,OLD.review,'deleted'); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_tax_payments_i AFTER INSERT ON tax_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'tax_payments','insert',NEW.code,NEW.amount,NULL,NEW.review,'created_by='||COALESCE(NEW.created_by,'')); END;
CREATE TRIGGER IF NOT EXISTS fin_audit_tax_payments_u AFTER UPDATE ON tax_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'tax_payments','update',NEW.code,NEW.amount,NULL,NEW.review,'amt:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; rev:'||COALESCE(OLD.review,'')||'>'||COALESCE(NEW.review,'')||'; by='||COALESCE(NEW.updated_by,'')); END;
CREATE TRIGGER IF NOT EXISTS price_log_no_delete BEFORE DELETE ON price_log BEGIN SELECT RAISE(ABORT, 'price log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS price_log_no_update BEFORE UPDATE ON price_log BEGIN SELECT RAISE(ABORT, 'price log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS tr_trip_chat_files_no_delete BEFORE DELETE ON trip_chat_files BEGIN SELECT RAISE(ABORT, 'trip chat file is immutable'); END;
CREATE TRIGGER IF NOT EXISTS tr_trip_chat_files_no_update BEFORE UPDATE ON trip_chat_files BEGIN SELECT RAISE(ABORT, 'trip chat file is immutable'); END;
CREATE TRIGGER IF NOT EXISTS tr_trip_chat_no_delete BEFORE DELETE ON trip_chat BEGIN SELECT RAISE(ABORT, 'trip chat is immutable'); END;
CREATE TRIGGER IF NOT EXISTS tr_trip_chat_no_update BEFORE UPDATE ON trip_chat BEGIN SELECT RAISE(ABORT, 'trip chat is immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_drivers_code_ai AFTER INSERT ON drivers
WHEN NEW.driver_code IS NULL OR TRIM(COALESCE(NEW.driver_code,''))=''
BEGIN
  UPDATE drivers SET
    driver_code = NEW.code,
    display_handle = 'كابتن ' || (CASE WHEN TRIM(COALESCE(NEW.name,''))='' THEN 'سواق' ELSE substr(TRIM(NEW.name),1,instr(TRIM(NEW.name)||' ',' ')-1) END) || ' · ' || NEW.code
  WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_drivers_code_immutable BEFORE UPDATE OF driver_code ON drivers
WHEN OLD.driver_code IS NOT NULL AND NEW.driver_code IS NOT OLD.driver_code
BEGIN SELECT RAISE(ABORT,'driver_code immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_drivers_code_req BEFORE UPDATE OF driver_code ON drivers
WHEN NEW.driver_code IS NULL OR TRIM(NEW.driver_code)=''
BEGIN SELECT RAISE(ABORT,'driver_code required'); END;
CREATE TRIGGER IF NOT EXISTS trg_drivers_name_au AFTER UPDATE OF name ON drivers
WHEN TRIM(COALESCE(NEW.name,'')) <> TRIM(COALESCE(OLD.name,''))
BEGIN
  UPDATE drivers SET
    display_handle = 'كابتن ' || (CASE WHEN TRIM(COALESCE(NEW.name,''))='' THEN 'سواق' ELSE substr(TRIM(NEW.name),1,instr(TRIM(NEW.name)||' ',' ')-1) END) || ' · ' || COALESCE(NULLIF(TRIM(NEW.driver_code),''), NEW.code)
  WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS trg_owner_no_deactivate BEFORE UPDATE OF active ON users WHEN NEW.active=0 AND OLD.active<>0 AND EXISTS (SELECT 1 FROM owner_accounts WHERE LOWER(username)=LOWER(OLD.username)) BEGIN SELECT RAISE(ABORT,'حساب المالك لا يُعطَّل من قاعدة البيانات'); END;
CREATE TRIGGER IF NOT EXISTS trg_owner_no_delete BEFORE DELETE ON users WHEN EXISTS (SELECT 1 FROM owner_accounts WHERE LOWER(username)=LOWER(OLD.username)) BEGIN SELECT RAISE(ABORT,'حساب المالك لا يُحذف من قاعدة البيانات'); END;
CREATE TRIGGER IF NOT EXISTS users_closed_at AFTER UPDATE OF active ON users WHEN NEW.active=0 AND OLD.active=1 AND (NEW.closed_at IS NULL OR NEW.closed_at='') BEGIN UPDATE users SET closed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id; END;

-- 2026-12-18 (قرار محمد: أي ثغرة أمنية/مالية تُقفل فورًا): جدول التدقيق الرئيسي append-only في السكيما نفسها،
-- لا في سكربت صيانة مرة واحدة. db.js ينشئ نفس المحفزين عند الإقلاع للقواعد الموجودة.
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;


-- ==== 2026-12-19: 18 جدول موجود في برود ومش في schema.sql (استخراج قراءة فقط من sqlite_master، برود 431) ====
CREATE TABLE IF NOT EXISTS agent_runs( id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, started_at TEXT NOT NULL, ms INTEGER, scanned INTEGER, made INTEGER, note TEXT );
CREATE TABLE IF NOT EXISTS agent_suggestions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref_entity TEXT,
  ref_code TEXT,
  title TEXT,
  reason TEXT,
  payload TEXT,
  score REAL,
  status TEXT NOT NULL DEFAULT 'pending',
  decided_by TEXT,
  decided_at TEXT,
  decision_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  dedupe TEXT UNIQUE,
  "escalated_to" TEXT,
  "review_state" TEXT,
  "reviewed_at" TEXT,
  "reviewed_by" TEXT
);
CREATE TABLE IF NOT EXISTS agreement_approvals ( id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, user_id INTEGER NOT NULL, username TEXT, approved_at TEXT NOT NULL, ip TEXT, channel TEXT, code_id INTEGER );
CREATE TABLE IF NOT EXISTS agreement_codes ( id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, user_id INTEGER NOT NULL, hash TEXT NOT NULL, salt TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, channel TEXT, to_addr TEXT, created_at TEXT NOT NULL, used_at TEXT, ip TEXT );
CREATE TABLE IF NOT EXISTS backup_keypair (id INTEGER PRIMARY KEY CHECK (id=1), kid TEXT NOT NULL, public_pem TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT, fingerprint TEXT);
CREATE TABLE IF NOT EXISTS carrier_equipment ( id INTEGER PRIMARY KEY AUTOINCREMENT, supplier TEXT NOT NULL, kind TEXT NOT NULL, qty REAL NOT NULL DEFAULT 0, checked_at TEXT NOT NULL, checked_by TEXT, valid_until TEXT, status TEXT, note TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS client_errors (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, username TEXT, kind TEXT, screen TEXT, action TEXT, status INTEGER, message TEXT, ua TEXT, ip TEXT);
CREATE TABLE IF NOT EXISTS dept_escalations ( id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, period TEXT NOT NULL, decision TEXT NOT NULL, reason TEXT NOT NULL, by TEXT, at TEXT );
CREATE TABLE IF NOT EXISTS fin_test_key ( id INTEGER PRIMARY KEY CHECK (id=1), active INTEGER NOT NULL DEFAULT 0, granted_by TEXT, granted_at TEXT, expires_at TEXT );
CREATE TABLE IF NOT EXISTS hr_tasks ( id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, assignee TEXT, status TEXT NOT NULL DEFAULT 'مفتوحة', priority TEXT NOT NULL DEFAULT 'متوسطة', due_at TEXT, created_at TEXT, updated_at TEXT, created_by TEXT);
CREATE TABLE IF NOT EXISTS landing_pw (id INTEGER PRIMARY KEY CHECK (id=1), pw_enc TEXT, set_by TEXT, set_at TEXT);
CREATE TABLE IF NOT EXISTS login_acct (user TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, locked_until INTEGER, last_ip TEXT, ips INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS login_fails (ip TEXT NOT NULL, user TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 0, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, locked_until INTEGER, ever_ok INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(ip, user));
CREATE TABLE IF NOT EXISTS owner_recovery_requests ( reference TEXT PRIMARY KEY, cookie_digest TEXT UNIQUE NOT NULL, requested_at INTEGER NOT NULL, pending_until INTEGER NOT NULL, owner_id INTEGER, activated_at INTEGER, active_until INTEGER, used_at INTEGER, attempts INTEGER NOT NULL DEFAULT 0 );
CREATE TABLE IF NOT EXISTS owner_recovery_window (singleton INTEGER PRIMARY KEY CHECK(singleton=1), expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS privacy_reveal ( id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, role TEXT, kind TEXT NOT NULL, ref TEXT NOT NULL, field TEXT NOT NULL, reason TEXT, at TEXT NOT NULL, ip TEXT );
CREATE TABLE IF NOT EXISTS restore_drills ( id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, month TEXT NOT NULL, backup TEXT, ok INTEGER NOT NULL DEFAULT 0, tables INTEGER, operations INTEGER, detail TEXT);
CREATE TABLE IF NOT EXISTS truck_maint ( id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, kind TEXT NOT NULL, at_km REAL, at_date TEXT, next_km REAL, interval_km REAL, note TEXT, cost REAL, by TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS agent_suggestions_status ON agent_suggestions(status, agent);
CREATE INDEX IF NOT EXISTS ix_agreement_approvals_ref ON agreement_approvals(ref);
CREATE INDEX IF NOT EXISTS ix_agreement_codes_ref ON agreement_codes(ref, user_id);
CREATE INDEX IF NOT EXISTS carrier_equipment_sup ON carrier_equipment(supplier, kind);
CREATE UNIQUE INDEX IF NOT EXISTS ix_dept_esc ON dept_escalations(dept, period);
CREATE INDEX IF NOT EXISTS truck_maint_truck ON truck_maint(truck, kind);

-- ==== 2026-12-19: terms_versions — فيه كاتب حقيقي (render566/test/pw.test.js:2550 INSERT OR REPLACE) ====
CREATE TABLE IF NOT EXISTS terms_versions(version INTEGER PRIMARY KEY, date TEXT, waybill_terms TEXT, agreement_terms TEXT, by TEXT, at TEXT);

-- ==== 2026-12-19: retention_runs — الكاتب مش موجود في الريبو. اتلاقى بيتم الكتابة فيه على برود كل ~4 دقايق (kind=gps) ====
CREATE TABLE IF NOT EXISTS retention_runs ( id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, cutoff_ms INTEGER NOT NULL, deleted INTEGER NOT NULL, kept INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL, note TEXT );
CREATE INDEX IF NOT EXISTS retention_runs_kind_at ON retention_runs(kind, at);

-- 2026-12-19 (CI): task_proofs كانت بتتعمل من كود وقت التشغيل بس، فقاعدة من غير تشغيل كامل كانت بتضرب no such table
CREATE TABLE IF NOT EXISTS task_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER, task_code TEXT, kind TEXT, ref TEXT, note TEXT, by TEXT, at TEXT, screen_no INTEGER, button_no INTEGER);
CREATE INDEX IF NOT EXISTS task_proofs_code_ix ON task_proofs(task_code);

-- 2026-12-19 (أمر محمد): نوع الطرف إجباري — البوابة على القاعدة نفسها (الرسالة بالعربي ومفهومة)
CREATE TRIGGER IF NOT EXISTS parties_type_required_ins BEFORE INSERT ON parties WHEN NEW.type IS NULL OR TRIM(NEW.type) = ''
BEGIN SELECT RAISE(ABORT, 'نوع الطرف مطلوب: اختار نوع الطرف (عميل / مورد / مالك فرد) قبل الحفظ'); END;
CREATE TRIGGER IF NOT EXISTS parties_type_required_upd BEFORE UPDATE OF type ON parties WHEN NEW.type IS NULL OR TRIM(NEW.type) = ''
BEGIN SELECT RAISE(ABORT, 'نوع الطرف مطلوب: اختار نوع الطرف (عميل / مورد / مالك فرد) قبل الحفظ'); END;

-- 2026-12-21: مركز العملات (fxcenter.js) كان بيقرا عرضين مش موجودين أصلًا، فالشاشة فاضية.
-- التعريفات دي مبنية على عقد الاستخدام جوه fxcenter.js: كل صف دفتر بعملته، سعر الصرف الساري
-- في تاريخه، والجنيه دايماً ١. العملة اللي ملهاش سعر بتفضل net_egp = NULL (مش صفر) وبتتحسب «ناقص».
CREATE VIEW IF NOT EXISTS v_ledger_unified AS
WITH base AS (
  SELECT l.id AS id, l.code AS code, l.date AS date, l.type AS type, l.party AS party, l.net AS net, l.currency AS currency,
         l.void AS void, l.review AS review, l.is_test AS is_test,
         UPPER(TRIM(COALESCE(l.currency,''))) AS ccy
  FROM ledger l
),
rated AS (
  SELECT b.*,
    (SELECT fr.rate_to_egp FROM fx_rates fr WHERE fr.currency=b.ccy AND fr.rate_date<=COALESCE(b.date,'') AND fr.is_test=b.is_test ORDER BY fr.rate_date DESC LIMIT 1) AS r_rate,
    (SELECT MAX(fr.rate_date) FROM fx_rates fr WHERE fr.currency=b.ccy AND fr.rate_date<=COALESCE(b.date,'') AND fr.is_test=b.is_test) AS r_date
  FROM base b
)
SELECT id, code, date, type, party, net, currency, ccy AS currency_code,
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN 1 ELSE r_rate END AS rate_used,
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN date ELSE r_date END AS rate_date_used,
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN 'جنيه' WHEN r_rate IS NOT NULL THEN 'مغطى' ELSE 'غير مغطى' END AS fx_status,
  CASE WHEN ccy IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN net WHEN r_rate IS NOT NULL THEN ROUND(net*r_rate,2) ELSE NULL END AS net_egp,
  void, review, is_test
FROM rated;

CREATE VIEW IF NOT EXISTS v_fin_by_currency AS
WITH x AS (
  SELECT currency_code, is_test, net, net_egp, rate_date_used,
    CASE WHEN COALESCE(void,'')='نعم' THEN 1 ELSE 0 END AS is_void,
    CASE WHEN COALESCE(void,'')<>'نعم' AND COALESCE(review,'') NOT IN ('بانتظار الاعتماد','مرفوض') THEN 1 ELSE 0 END AS is_live
  FROM v_ledger_unified
)
SELECT currency_code, is_test,
  COUNT(*) AS n_rows,
  SUM(is_live) AS n_counted,
  ROUND(SUM(CASE WHEN is_live=1 THEN net ELSE 0 END),2) AS total_original,
  ROUND(SUM(CASE WHEN is_live=1 AND net_egp IS NOT NULL THEN net ELSE 0 END),2) AS covered_original,
  ROUND(SUM(CASE WHEN is_live=1 AND net_egp IS NULL THEN net ELSE 0 END),2) AS uncovered_original,
  ROUND(SUM(CASE WHEN is_live=1 THEN COALESCE(net_egp,0) ELSE 0 END),2) AS total_egp,
  SUM(CASE WHEN is_live=1 AND net_egp IS NULL THEN 1 ELSE 0 END) AS n_uncovered,
  ROUND(SUM(CASE WHEN is_void=1 THEN net ELSE 0 END),2) AS void_total,
  MIN(CASE WHEN is_live=1 THEN rate_date_used END) AS first_rate_date,
  MAX(CASE WHEN is_live=1 THEN rate_date_used END) AS last_rate_date,
  CASE WHEN SUM(CASE WHEN is_live=1 AND net_egp IS NULL THEN 1 ELSE 0 END) > 0 THEN 'ناقص' ELSE 'مكتمل' END AS fx_status,
  CASE WHEN SUM(CASE WHEN is_live=1 AND net_egp IS NULL THEN 1 ELSE 0 END) > 0 THEN 0 ELSE 1 END AS included_in_unified
FROM x GROUP BY currency_code, is_test;


-- ============================================================================
-- 2026-12-23 (أمر-٢٤٥، موافقة محمد 230339354): إكمال السكيما — إضافة بس.
-- السبب: 119 جدول موجود على برود ومش موجود في schema.sql، فتركيب جديد من الملف ده
-- بيطلع قاعدة الكود بيرمي عليها «no such table». الـDDL مأخوذ من sqlite_master على
-- القاعدة الحية زي ما هي (نفس الأعمدة والافتراضيات)، ومتحوّل لـCREATE ... IF NOT EXISTS
-- عشان الملف يفضل آمن لو اتشغّل على قاعدة موجودة. مفيش حذف ومفيش DROP ومفيش تعديل
-- على أي CREATE TABLE قديم فوق.
-- الجداول: 119 · الفهارس: 82
-- ============================================================================

CREATE TABLE IF NOT EXISTS acq_spend (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL,
  month TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  note TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT
);

CREATE TABLE IF NOT EXISTS agent_wa_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    party_code TEXT NOT NULL,
    phone_mask TEXT,
    phone_hash TEXT,
    template TEXT,
    ref TEXT,
    title TEXT,
    body TEXT,
    status TEXT NOT NULL,
    reason TEXT,
    outbox_id INTEGER,
    provider TEXT,
    at TEXT,
    sent_at TEXT,
    by TEXT);

CREATE TABLE IF NOT EXISTS agent_wa_verify (
    party_code TEXT PRIMARY KEY,
    phone TEXT NOT NULL,
    verified_at TEXT NOT NULL,
    verified_by TEXT,
    note TEXT);

CREATE TABLE IF NOT EXISTS agreement_confirmations (offer TEXT PRIMARY KEY, confirmed_at INTEGER NOT NULL, by_user TEXT, ip TEXT);

CREATE TABLE IF NOT EXISTS agreement_offer_codes (offer TEXT PRIMARY KEY, hash TEXT NOT NULL, salt TEXT NOT NULL, price REAL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS api_credit_holds (
    offer_id INTEGER PRIMARY KEY, offer TEXT NOT NULL, party TEXT NOT NULL, amount REAL NOT NULL,
    created_at TEXT NOT NULL, hold_expires_at TEXT NOT NULL, released_at TEXT, release_reason TEXT
  );

CREATE TABLE IF NOT EXISTS app_secrets (k TEXT PRIMARY KEY, v TEXT);

CREATE TABLE IF NOT EXISTS assist_doc_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, by_user TEXT, entity TEXT, ref_code TEXT, kind TEXT, note TEXT, status TEXT DEFAULT 'مفتوح', closed_at TEXT, notify_error TEXT);

CREATE TABLE IF NOT EXISTS assist_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user_id INTEGER, username TEXT, role TEXT, kind TEXT, q TEXT, ref TEXT, title TEXT, rows_n INTEGER, ok INTEGER DEFAULT 1, err TEXT);

CREATE TABLE IF NOT EXISTS assist_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, period TEXT, role TEXT, user_id INTEGER, payload TEXT);

CREATE TABLE IF NOT EXISTS audit_delete_shadow (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  tbl    TEXT    NOT NULL,
  rows   INTEGER NOT NULL,
  at     TEXT    NOT NULL,
  actor  TEXT,
  source TEXT
);

CREATE TABLE IF NOT EXISTS audit_delete_shadow_meta (
  k TEXT PRIMARY KEY,
  v TEXT
);

CREATE TABLE IF NOT EXISTS buttons(id INTEGER PRIMARY KEY AUTOINCREMENT, screen_no INTEGER NOT NULL, button_no INTEGER NOT NULL, button_label TEXT, button_id TEXT, handler TEXT, gate TEXT, unlabeled INTEGER DEFAULT 0, created_at TEXT);

CREATE TABLE IF NOT EXISTS cand_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT '*',
  scope TEXT,
  level TEXT NOT NULL,
  field TEXT NOT NULL,
  op TEXT NOT NULL DEFAULT '=',
  value TEXT,
  weight INTEGER NOT NULL DEFAULT 10,
  active INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT
);

CREATE TABLE IF NOT EXISTS capacity_forecast (id INTEGER PRIMARY KEY AUTOINCREMENT, route TEXT NOT NULL, period TEXT NOT NULL,
    expected REAL NOT NULL DEFAULT 0, basis TEXT, note TEXT, by TEXT, at TEXT, updated_at TEXT, UNIQUE(route, period));

CREATE TABLE IF NOT EXISTS claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    incident TEXT NOT NULL,
    date TEXT,
    party TEXT,
    amount REAL,
    policy_no TEXT,
    insurer TEXT,
    status TEXT NOT NULL DEFAULT 'مفتوحة',
    notify_by TEXT,
    notified_at TEXT,
    docs TEXT,
    history TEXT,
    decision_note TEXT,
    deadline_alert_at TEXT,
    decided_by TEXT,
    decided_at TEXT,
    created_by TEXT,
    created_at TEXT,
    is_test INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS client_otp (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, user_id INTEGER, hash TEXT NOT NULL, salt TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL, used_at INTEGER);

CREATE TABLE IF NOT EXISTS client_otp_sends (email TEXT NOT NULL, ts INTEGER NOT NULL, ip TEXT);

CREATE TABLE IF NOT EXISTS client_otp_tries (email TEXT NOT NULL, ts INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS client_plan_subs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT NOT NULL, package TEXT NOT NULL,
    from_date TEXT, to_date TEXT, state TEXT NOT NULL DEFAULT 'ساري', by TEXT, at TEXT);

CREATE TABLE IF NOT EXISTS collect_log (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT, invoice TEXT, cur TEXT, stage TEXT, due TEXT, days_late INTEGER, at TEXT, by_user TEXT, note TEXT);

CREATE TABLE IF NOT EXISTS commission_holds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'جنيه',
    due REAL NOT NULL,
    reserved REAL NOT NULL DEFAULT 0,
    released REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ساري',
    opened_at TEXT NOT NULL,
    opened_by TEXT,
    updated_at TEXT,
    updated_by TEXT
  );

CREATE TABLE IF NOT EXISTS contract_expiry_notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    ref TEXT NOT NULL,
    due_date TEXT NOT NULL,
    days_left INTEGER,
    notified_at TEXT,
    notified_to INTEGER,
    created_at TEXT,
    UNIQUE(kind, ref, due_date));

CREATE TABLE IF NOT EXISTS contract_signatures(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL,
    contract_no TEXT, party_code TEXT,
    doc_version TEXT,
    snapshot TEXT NOT NULL, snapshot_hash TEXT NOT NULL,
    signer_name TEXT, signer_user TEXT,
    method TEXT NOT NULL DEFAULT 'otp',
    code_hash TEXT, code_sent_at TEXT, code_expires_at TEXT, code_used_at TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    signed_at TEXT, ip TEXT, ua TEXT,
    superseded_at TEXT, note TEXT);

CREATE TABLE IF NOT EXISTS cs_satisfaction (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, party TEXT, party_name TEXT,
    operation TEXT, score INTEGER, comment TEXT, channel TEXT, at TEXT, by TEXT, invited_at TEXT);

CREATE TABLE IF NOT EXISTS cs_tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, party TEXT, party_name TEXT,
    operation TEXT, subject TEXT NOT NULL, category TEXT, priority TEXT, status TEXT NOT NULL DEFAULT 'جديد', opened_at TEXT, opened_by TEXT,
    assignee TEXT, due_at TEXT, first_response_at TEXT, closed_at TEXT, closed_by TEXT, resolution TEXT, last_update TEXT);

CREATE TABLE IF NOT EXISTS custody_acks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, custody TEXT, party TEXT NOT NULL,
    mode TEXT, signer_kind TEXT, signer_name TEXT, signer_role TEXT, stage TEXT,
    place TEXT, lat REAL, lng REAL, at TEXT NOT NULL,
    by_user TEXT, ip TEXT, note TEXT, doc_no TEXT, attachment_id INTEGER,
    void INTEGER NOT NULL DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT, created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS daily_report (
    day TEXT PRIMARY KEY,
    at TEXT NOT NULL,
    sha TEXT,
    env TEXT,
    uptime_s INTEGER,
    errors_5xx INTEGER,
    incidents_open INTEGER,
    backup_name TEXT,
    backup_bytes INTEGER,
    backup_at TEXT,
    tests_failed INTEGER,
    tests_total INTEGER,
    watchdog_down INTEGER,
    watchdog_fails INTEGER,
    body TEXT
  );

CREATE TABLE IF NOT EXISTS deposit_notices(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    offer TEXT NOT NULL, client TEXT, amount REAL NOT NULL, total REAL, pct REAL,
    at TEXT NOT NULL, by TEXT, users INTEGER NOT NULL DEFAULT 0, note TEXT,
    UNIQUE(offer, amount));

CREATE TABLE IF NOT EXISTS dept_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, period TEXT NOT NULL, target REAL, actual REAL);

CREATE TABLE IF NOT EXISTS dispute_run_steps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER NOT NULL,
    step_key TEXT NOT NULL,
    done_at TEXT, done_by TEXT, note TEXT,
    UNIQUE(run_id, step_key));

CREATE TABLE IF NOT EXISTS dispute_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    incident TEXT NOT NULL UNIQUE,
    type TEXT, type_norm TEXT, playbook TEXT,
    started_by TEXT, started_at TEXT,
    status TEXT NOT NULL DEFAULT 'جارية',
    closed_by TEXT, closed_at TEXT, close_note TEXT,
    is_test INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS doc_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  kind TEXT NOT NULL,
  verdict TEXT NOT NULL,
  reasons TEXT,
  doc_id INTEGER,
  checked_at TEXT,
  checked_by TEXT,
  UNIQUE(party, kind)
);

CREATE TABLE IF NOT EXISTS docscore_approvals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT NOT NULL,
    attachment_id INTEGER, state TEXT NOT NULL, expires_at TEXT,
    by_user TEXT, at TEXT, note TEXT);

CREATE TABLE IF NOT EXISTS driver_truck_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    driver TEXT NOT NULL,
    party TEXT,
    truck TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    hours INTEGER NOT NULL DEFAULT 72,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    decided_at TEXT,
    decided_by TEXT,
    reason TEXT,
    by_user TEXT
  );

CREATE TABLE IF NOT EXISTS dup_findings(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, a TEXT, b TEXT, evidence TEXT,
      score REAL, seen INTEGER DEFAULT 0, decided TEXT, decided_by TEXT, decided_at TEXT, created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS dz_party_credit (
    id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, op_code TEXT, amount REAL NOT NULL,
    reason TEXT, used_op TEXT, created_at TEXT);

CREATE TABLE IF NOT EXISTS dz_payplan_grandfather (
    op_code TEXT PRIMARY KEY, batch TEXT NOT NULL, at TEXT NOT NULL, by TEXT);

CREATE TABLE IF NOT EXISTS dz_trip_payplan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op_code TEXT NOT NULL, seq INTEGER NOT NULL, key TEXT NOT NULL, label TEXT NOT NULL,
    pct REAL NOT NULL, amount REAL NOT NULL DEFAULT 0, due_at TEXT, status TEXT NOT NULL DEFAULT 'مستحقة',
    paid_at TEXT, paid_amount REAL, method TEXT, note TEXT, created_at TEXT, updated_at TEXT);

CREATE TABLE IF NOT EXISTS email_optout (email TEXT PRIMARY KEY, at TEXT);

CREATE TABLE IF NOT EXISTS expense_bearer_defaults (
  category   TEXT PRIMARY KEY,
  bearer     TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS expense_bearer_transfers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  expense       TEXT NOT NULL,
  operation     TEXT,
  from_bearer   TEXT NOT NULL,
  to_bearer     TEXT NOT NULL,
  reason        TEXT NOT NULL,
  status        TEXT NOT NULL,
  party_ok      INTEGER NOT NULL DEFAULT 0,
  party_ref     TEXT,                       -- مرجع إقرار الطرف: واتساب/إيميل/محضر/رقم مستند — يتسجل مع الموافقة
  requested_by  TEXT,
  requested_at  TEXT NOT NULL,
  decided_by    TEXT,
  decided_at    TEXT,
  decision_note TEXT
);

CREATE TABLE IF NOT EXISTS expense_split_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, expense TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT, by TEXT
);

CREATE TABLE IF NOT EXISTS expense_splits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  expense TEXT NOT NULL,
  operation TEXT NOT NULL,
  amount REAL NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT
);

CREATE TABLE IF NOT EXISTS followup_log (id INTEGER PRIMARY KEY AUTOINCREMENT, followup_id INTEGER NOT NULL, at TEXT NOT NULL, by_user TEXT, kind TEXT NOT NULL, result TEXT, note TEXT, next_at TEXT, next_step TEXT);

CREATE TABLE IF NOT EXISTS fuel_dev_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, akey TEXT UNIQUE, truck TEXT, period TEXT,
    l_per_100 REAL, baseline REAL, deviation_pct REAL, threshold_pct REAL, reason TEXT,
    state TEXT NOT NULL DEFAULT 'مفتوح', created_at TEXT, seen_by TEXT, seen_at TEXT);

CREATE TABLE IF NOT EXISTS gov_docs (
  key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  body TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'official',
  status TEXT NOT NULL DEFAULT 'مسودة',
  approved_by TEXT,
  approved_at TEXT,
  doc_id INTEGER,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS incident_alerts(
      id INTEGER PRIMARY KEY AUTOINCREMENT, incident TEXT NOT NULL UNIQUE, operation TEXT, type TEXT,
      severity TEXT NOT NULL DEFAULT 'حرج', title TEXT, title_en TEXT, created_at TEXT NOT NULL,
      ack_by TEXT, ack_at TEXT, decision TEXT, decision_note TEXT, decision_by TEXT, decision_at TEXT);

CREATE TABLE IF NOT EXISTS ins_claims (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, op_code TEXT, claim_no TEXT, company TEXT, amount REAL, cur TEXT, status TEXT, deadline TEXT, docs_required TEXT, docs TEXT, note TEXT, opened_at TEXT, opened_by TEXT, closed_at TEXT, closed_by TEXT, history TEXT);

CREATE TABLE IF NOT EXISTS insure_renewals(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    unit_table TEXT NOT NULL, unit_code TEXT NOT NULL,
    old_policy_no TEXT, old_company TEXT, old_exp TEXT NOT NULL,
    due_at TEXT, status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT, created_by TEXT, notified_at TEXT,
    renewed_at TEXT, renewed_by TEXT, new_policy_no TEXT, new_company TEXT, new_exp TEXT, new_amount REAL,
    dismissed_at TEXT, dismissed_by TEXT, note TEXT,
    UNIQUE(unit_table, unit_code, old_exp));

CREATE TABLE IF NOT EXISTS key_tiers(
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, name_en TEXT,
    priority INTEGER NOT NULL DEFAULT 1, note TEXT, created_at TEXT, created_by TEXT);

CREATE TABLE IF NOT EXISTS load_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  load TEXT NOT NULL,
  party TEXT NOT NULL,
  truck TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'بانتظار الموافقة',
  offer TEXT,
  reason TEXT,
  decided_by TEXT,
  decided_at TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS load_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  from_place TEXT NOT NULL,
  to_place TEXT NOT NULL,
  cargo TEXT,
  tons REAL,
  price REAL,
  currency TEXT,
  ready_at TEXT,
  deadline_at TEXT,
  truck_type TEXT,
  body_type TEXT,
  client TEXT,
  trucks_needed INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'منشور',
  notes TEXT,
  published_by TEXT,
  published_at TEXT,
  closed_at TEXT,
  closed_by TEXT,
  close_reason TEXT,
  claims_count INTEGER NOT NULL DEFAULT 0,
  is_test INTEGER NOT NULL DEFAULT 0,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS maint_order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, at TEXT NOT NULL,
  kind TEXT NOT NULL, from_status TEXT, to_status TEXT, note TEXT, by TEXT, by_name TEXT
);

CREATE TABLE IF NOT EXISTS maint_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  truck TEXT NOT NULL,
  kind TEXT NOT NULL,
  description TEXT,
  vendor TEXT,
  vendor_name TEXT,
  odometer_km REAL,
  parts_cost REAL DEFAULT 0,
  labor_cost REAL DEFAULT 0,
  other_cost REAL DEFAULT 0,
  total_cost REAL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'مفتوح',
  opened_at TEXT,
  opened_by TEXT,
  started_at TEXT,
  submitted_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  closed_at TEXT,
  cancel_reason TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT
, incident TEXT);

CREATE TABLE IF NOT EXISTS mgr_delegations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  manager TEXT NOT NULL,
  manager_name TEXT,
  delegate TEXT NOT NULL,
  dept TEXT,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  scopes TEXT NOT NULL DEFAULT '',
  reason TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  revoked_by TEXT
, max_amount REAL);

CREATE TABLE IF NOT EXISTS money_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0,
    cur TEXT NOT NULL DEFAULT 'EGP',
    approved_by TEXT NOT NULL,
    approved_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'بانتظار المراجعة',
    reviewed_by TEXT, reviewed_at TEXT, review_note TEXT,
    reversed_by TEXT, reversed_at TEXT, reverse_reason TEXT,
    is_test INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

CREATE TABLE IF NOT EXISTS monitor_probe (id INTEGER PRIMARY KEY CHECK (id = 1), at TEXT);

CREATE TABLE IF NOT EXISTS monitor_samples (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, ok INTEGER NOT NULL, failed TEXT, ms INTEGER, degraded INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS notif_wa_outbox(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, phone TEXT, title TEXT, body TEXT, url TEXT, tag TEXT, priority TEXT, status TEXT NOT NULL DEFAULT 'pending', tries INTEGER NOT NULL DEFAULT 0, last_err TEXT, at TEXT, sent_at TEXT, party_code TEXT);

CREATE TABLE IF NOT EXISTS notify_failures (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, module TEXT, ref TEXT, recipients INTEGER, error TEXT);

CREATE TABLE IF NOT EXISTS op_diversions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  op TEXT NOT NULL,
  old_to TEXT, old_to_id TEXT,
  new_to TEXT NOT NULL, new_to_id TEXT,
  km_added REAL,
  c_amount REAL DEFAULT 0, s_amount REAL DEFAULT 0,
  c_cur TEXT, s_cur TEXT,
  status TEXT NOT NULL,
  requested_by TEXT, requested_role TEXT, requested_note TEXT, requested_at TEXT NOT NULL,
  priced_by TEXT, priced_at TEXT, price_note TEXT,
  approved_by TEXT, approved_at TEXT, reject_reason TEXT,
  applied_at TEXT
, ok_ops TEXT, ok_owner TEXT, ok_client TEXT);

CREATE TABLE IF NOT EXISTS op_extras (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, k TEXT NOT NULL, v TEXT, by TEXT, at TEXT, UNIQUE(operation,k));

CREATE TABLE IF NOT EXISTS op_split(
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE NOT NULL,
    admin_fee_pct REAL, diesel_margin_pct REAL, agent_commission_pct REAL,
    reason TEXT, set_by TEXT, set_at TEXT);

CREATE TABLE IF NOT EXISTS ops_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    key TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'critical',
    title TEXT NOT NULL,
    body TEXT,
    sent INTEGER NOT NULL DEFAULT 0,
    sent_at TEXT,
    via TEXT,
    repeats INTEGER NOT NULL DEFAULT 0,
    last_at TEXT,
    closed_at TEXT
  );

CREATE TABLE IF NOT EXISTS ops_incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    opened_at TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'critical',
    title TEXT NOT NULL,
    failed TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    ack_at TEXT, ack_by TEXT,
    repair_at TEXT, repair_by TEXT,
    resolved_at TEXT, resolved_by TEXT,
    mttr_minutes REAL,
    note TEXT
  );

CREATE TABLE IF NOT EXISTS org_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  actor TEXT NOT NULL,
  actor_name TEXT,
  role TEXT,
  action TEXT NOT NULL,
  ref_type TEXT,
  ref_code TEXT,
  detail TEXT,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS owner_payables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    bol_no TEXT,
    supplier TEXT,
    owners TEXT,
    currency TEXT NOT NULL DEFAULT 'جنيه',
    supplier_price REAL NOT NULL,
    deductions REAL NOT NULL DEFAULT 0,
    amount REAL NOT NULL,
    basis TEXT,
    status TEXT NOT NULL DEFAULT 'مقفول',
    locked_at TEXT NOT NULL,
    locked_by TEXT,
    reopened_at TEXT,
    reopened_by TEXT,
    reopen_reason TEXT,
    created_at TEXT,
    created_by TEXT
  );

CREATE TABLE IF NOT EXISTS owner_recovery_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT, code_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL, created_by TEXT, used_at TEXT, used_ip TEXT
    );

CREATE TABLE IF NOT EXISTS owner_recovery_email (
      id INTEGER PRIMARY KEY, email TEXT NOT NULL, verified_at TEXT,
      token_hash TEXT, sent_at TEXT, set_by TEXT
    );

CREATE TABLE IF NOT EXISTS pallet_moves (
    id INTEGER PRIMARY KEY AUTOINCREMENT, pallet TEXT NOT NULL, kind TEXT NOT NULL, at TEXT,
    by TEXT, client TEXT, operation TEXT, note TEXT);

CREATE TABLE IF NOT EXISTS pallets (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, type TEXT, size TEXT,
    state TEXT NOT NULL DEFAULT 'في المخزن', client TEXT, operation TEXT,
    out_at TEXT, due_at TEXT, back_at TEXT, condition TEXT, note TEXT, created_at TEXT, updated_at TEXT);

CREATE TABLE IF NOT EXISTS "part_items"(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      warehouse_id INTEGER NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL, name_en TEXT,
      category TEXT, unit TEXT,
      min_qty REAL, reorder_qty REAL,
      location TEXT, supplier TEXT, last_cost REAL,
      active INTEGER NOT NULL DEFAULT 1,
      note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT,
      UNIQUE(warehouse_id, code));

CREATE TABLE IF NOT EXISTS part_moves(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item TEXT NOT NULL,
    kind TEXT NOT NULL,              -- in | out | adjust
    qty REAL NOT NULL,
    unit_cost REAL,
    truck TEXT, operation TEXT, offer TEXT,
    party TEXT, note TEXT, ref TEXT,
    at TEXT NOT NULL, by TEXT, warehouse_id INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS part_warehouse_trucks(
    warehouse_id INTEGER NOT NULL,
    truck TEXT NOT NULL,
    created_at TEXT, created_by TEXT,
    PRIMARY KEY(warehouse_id, truck));

CREATE TABLE IF NOT EXISTS part_warehouses(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    owner TEXT NOT NULL,
    location TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    note TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT);

CREATE TABLE IF NOT EXISTS "partner_distributions" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "period" TEXT,"partner" TEXT,"cur" TEXT,"share_pct" REAL,"net_profit" REAL,"amount" REAL,"commission" REAL,"status" TEXT,"approved_by" TEXT,"approved_at" TEXT,"paid_at" TEXT,"pay_ref" TEXT,"note" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE IF NOT EXISTS "partner_meetings" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"kind" TEXT,"title" TEXT,"attendees" TEXT,"quorum_pct" REAL,"quorum_ok" TEXT,"agenda" TEXT,"decisions" TEXT,"votes" TEXT,"doc_no" TEXT,"status" TEXT,"approved_by" TEXT,"approved_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE IF NOT EXISTS "partner_shares" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"partner" TEXT,"kind" TEXT,"pct" REAL,"from_partner" TEXT,"consent_pct" REAL,"consent_ref" TEXT,"value" REAL,"doc_no" TEXT,"meeting" TEXT,"notes" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE IF NOT EXISTS "partner_withdrawals" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"partner" TEXT,"period" TEXT,"amount" REAL,"cur" TEXT,"method" TEXT,"ref_no" TEXT,"receipt_doc" TEXT,"status" TEXT,"approved_by" TEXT,"approved_at" TEXT,"paid_by" TEXT,"paid_at" TEXT,"note" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE IF NOT EXISTS "partners" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"name_en" TEXT,"kind" TEXT,"party" TEXT,"username" TEXT,"share_pct" REAL,"capital" REAL,"commission_pct" REAL,"join_date" TEXT,"status" TEXT,"agreement_no" TEXT,"agreement_at" TEXT,"notice_days" REAL,"exit_date" TEXT,"exit_valuation" TEXT,"notes" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE IF NOT EXISTS pay_reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doc_kind TEXT NOT NULL, doc TEXT NOT NULL, client TEXT, client_name TEXT,
    tier INTEGER NOT NULL, days_late INTEGER, amount REAL, due_date TEXT,
    state TEXT NOT NULL DEFAULT 'مستحق', body_ar TEXT, body_en TEXT,
    created_at TEXT, sent_at TEXT, sent_by TEXT, stop_reason TEXT);

CREATE TABLE IF NOT EXISTS plan_packages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name_ar TEXT NOT NULL, name_en TEXT NOT NULL,
    price REAL, currency TEXT, cycle TEXT, priority_rank INTEGER, reports TEXT, active INTEGER NOT NULL DEFAULT 1,
    note TEXT, created_at TEXT, updated_at TEXT);

CREATE TABLE IF NOT EXISTS pod_reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE,
  operation   TEXT NOT NULL,
  verify_code TEXT NOT NULL UNIQUE,
  version     INTEGER NOT NULL DEFAULT 1,
  status      TEXT NOT NULL DEFAULT 'صادر',
  snapshot    TEXT NOT NULL,
  issued_at   TEXT NOT NULL,
  issued_by   TEXT,
  is_test     INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS price_below_approvals(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quote TEXT NOT NULL, line INTEGER NOT NULL,
    price REAL NOT NULL, reference REAL, floor REAL, client TEXT,
    status TEXT NOT NULL DEFAULT 'approved',
    requested_by TEXT, requested_at TEXT, approved_by TEXT, approved_at TEXT, note TEXT,
    revoked_at TEXT, revoked_by TEXT);

CREATE TABLE IF NOT EXISTS price_client(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client TEXT NOT NULL, from_place TEXT, to_place TEXT NOT NULL, truck TEXT, currency TEXT,
    price REAL NOT NULL, unit TEXT, note TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT);

CREATE TABLE IF NOT EXISTS price_floors(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_place TEXT, to_place TEXT NOT NULL, truck TEXT, currency TEXT,
    min_price REAL NOT NULL, unit TEXT, note TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT);

CREATE TABLE IF NOT EXISTS project_delegates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project TEXT NOT NULL,
  username TEXT NOT NULL,
  delegate_name TEXT,
  scopes TEXT NOT NULL,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  granted_by TEXT,
  granted_at TEXT,
  revoked_by TEXT,
  revoked_at TEXT,
  revoke_reason TEXT,
  note TEXT
);

CREATE TABLE IF NOT EXISTS "project_members" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "project" TEXT,"username" TEXT,"member_name" TEXT,"role" TEXT,"perms" TEXT,"active" TEXT,"added_by" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE IF NOT EXISTS push_delivery(id INTEGER PRIMARY KEY AUTOINCREMENT, nid INTEGER, sub_id INTEGER, ok INTEGER NOT NULL, err TEXT, at TEXT);

CREATE TABLE IF NOT EXISTS push_retry(id INTEGER PRIMARY KEY AUTOINCREMENT, sub_id INTEGER NOT NULL, payload TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, next_at TEXT NOT NULL, last_err TEXT, created_at TEXT);

CREATE TABLE IF NOT EXISTS request_changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    party TEXT,
    changes TEXT,
    before_values TEXT,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'بانتظار الموافقة',
    created_by TEXT,
    created_at TEXT NOT NULL,
    decided_by TEXT,
    decided_at TEXT,
    decision_note TEXT
  );

CREATE TABLE IF NOT EXISTS route_index_subs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT NOT NULL, plan TEXT, from_date TEXT, to_date TEXT,
    state TEXT NOT NULL DEFAULT 'ساري', by TEXT, at TEXT);

CREATE TABLE IF NOT EXISTS screens(screen_no INTEGER PRIMARY KEY, screen_name TEXT NOT NULL, file TEXT, created_at TEXT);

CREATE TABLE IF NOT EXISTS sla_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL, code TEXT NOT NULL, at TEXT NOT NULL,
  event TEXT NOT NULL, note TEXT, by TEXT
);

CREATE TABLE IF NOT EXISTS sla_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  code TEXT NOT NULL,
  anchor_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'مفتوح',
  escalated_at TEXT,
  closed_at TEXT,
  close_reason TEXT,
  created_at TEXT,
  updated_at TEXT,
  UNIQUE(kind, code)
);

CREATE TABLE IF NOT EXISTS sla_policies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL UNIQUE,
  hours INTEGER NOT NULL,
  escalate_roles TEXT NOT NULL,
  updated_at TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS social_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  media_note TEXT,
  content_id INTEGER,
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'مسودة',
  approved_by TEXT,
  approved_at TEXT,
  published_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  external_ref TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sop_defs (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT NOT NULL, dept TEXT,
    steps TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, seeded INTEGER NOT NULL DEFAULT 0, by TEXT, at TEXT, updated_at TEXT);

CREATE TABLE IF NOT EXISTS sop_steps (id INTEGER PRIMARY KEY AUTOINCREMENT, sop TEXT NOT NULL, ref_code TEXT NOT NULL, step_no INTEGER NOT NULL,
    done INTEGER NOT NULL DEFAULT 0, done_at TEXT, done_by TEXT, note TEXT, UNIQUE(sop, ref_code, step_no));

CREATE TABLE IF NOT EXISTS tender_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tender TEXT NOT NULL, at TEXT, kind TEXT, note TEXT, by TEXT, by_name TEXT);

CREATE TABLE IF NOT EXISTS tender_feed (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  ref_no TEXT,
  title TEXT,
  issuer TEXT,
  announced_at TEXT,
  deadline TEXT,
  scope_text TEXT,
  url TEXT,
  fingerprint TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'وارد',
  score INTEGER NOT NULL DEFAULT 0,
  matches TEXT,
  tender TEXT,
  note TEXT,
  ingested_at TEXT,
  ingested_by TEXT,
  decided_at TEXT,
  decided_by TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS tender_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tender TEXT NOT NULL, seq INTEGER,
    from_place TEXT, to_place TEXT, truck_type TEXT, cargo TEXT, tons REAL, trips INTEGER DEFAULT 1,
    unit_price REAL, cost_price REAL, awarded INTEGER DEFAULT 0, awarded_price REAL,
    note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT);

CREATE TABLE IF NOT EXISTS "tenders" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "ref_no" TEXT,"title" TEXT,"issuer" TEXT,"issuer_party" TEXT,"channel" TEXT,"source_ref" TEXT,"owner" TEXT,"announced_at" TEXT,"deadline" TEXT,"deadline_time" TEXT,"opening_at" TEXT,"bond_value" REAL,"bond_status" TEXT,"estimated_value" REAL,"currency" TEXT,"scope_desc" TEXT,"status" TEXT,"price_total" REAL,"cost_total" REAL,"margin_value" REAL,"review_state" TEXT,"reviewed_by" TEXT,"reviewed_at" TEXT,"review_note" TEXT,"submitted_by" TEXT,"submitted_at" TEXT,"submission_ref" TEXT,"submission_method" TEXT,"result_at" TEXT,"award_value" REAL,"award_note" TEXT,"lost_to" TEXT,"lose_reason" TEXT,"lose_note" TEXT,"contract" TEXT,"offers_count" REAL,"notes" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE IF NOT EXISTS tire_units (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, serial TEXT, size TEXT, brand TEXT,
    truck TEXT, position TEXT, install_at TEXT, install_odo REAL, remove_at TEXT, remove_odo REAL,
    remove_reason TEXT, state TEXT NOT NULL DEFAULT 'في الخدمة', cost REAL, expected_km REAL,
    note TEXT, created_at TEXT, updated_at TEXT);

CREATE TABLE IF NOT EXISTS training_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  driver TEXT NOT NULL,
  module TEXT NOT NULL,
  score INTEGER NOT NULL,
  passed INTEGER NOT NULL DEFAULT 0,
  answers TEXT,
  at TEXT,
  by TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS training_modules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  title_en TEXT,
  body TEXT,
  body_en TEXT,
  questions TEXT NOT NULL,
  pass_score INTEGER NOT NULL DEFAULT 70,
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS transport_plan_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL, kind TEXT NOT NULL, level TEXT NOT NULL DEFAULT 'تحذير',
      text TEXT NOT NULL, at TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0, ref TEXT
    );

CREATE TABLE IF NOT EXISTS transport_plan_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cargo_type TEXT NOT NULL, name TEXT NOT NULL, fields TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, UNIQUE(cargo_type, name)
    );

CREATE TABLE IF NOT EXISTS transport_plan_uses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL, offer TEXT, contract INTEGER,
      price REAL, cur TEXT, at TEXT NOT NULL, by TEXT
    );

CREATE TABLE IF NOT EXISTS "transport_plans" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "party_code" TEXT,"name" TEXT,"from_place" TEXT,"to_place" TEXT,"cargo_type" TEXT,"cargo" TEXT,"truck_type" TEXT,"tons" REAL,"pallets" REAL,"trucks_count" REAL,"frequency" TEXT,"next_date" TEXT,"end_date" TEXT,"permit_req" TEXT,"permit_exp" TEXT,"notes" TEXT,"status" TEXT,"est_price" REAL,"est_per_ton" REAL,"est_km" REAL,"est_cur" TEXT,"est_at" TEXT,"est_note" TEXT,"share_token" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, locked INTEGER NOT NULL DEFAULT 0, parent_id INTEGER, template_id INTEGER, indicative_min INTEGER, indicative_max INTEGER);

CREATE TABLE IF NOT EXISTS truck_defects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  truck TEXT NOT NULL,
  kind TEXT NOT NULL,
  date TEXT NOT NULL,
  workshop TEXT,
  cost REAL,
  status TEXT NOT NULL DEFAULT 'مفتوح',
  note TEXT,
  attachment_id INTEGER,
  by_kind TEXT,
  by_code TEXT,
  created_at TEXT NOT NULL,
  closed_at TEXT,
  closed_by TEXT,
  void INTEGER NOT NULL DEFAULT 0,
  void_reason TEXT
);

CREATE TABLE IF NOT EXISTS truck_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject TEXT NOT NULL DEFAULT 'trucks',
  truck TEXT NOT NULL,
  angle TEXT NOT NULL,
  attachment_id INTEGER,
  note TEXT,
  at TEXT NOT NULL,
  by_user TEXT
);

CREATE TABLE IF NOT EXISTS truck_position_history(id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER, source TEXT, driver TEXT);

CREATE TABLE IF NOT EXISTS truck_positions(truck TEXT PRIMARY KEY, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER, source TEXT, driver TEXT, updated_at TEXT);

CREATE TABLE IF NOT EXISTS truck_reservations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, truck TEXT NOT NULL, route TEXT,
    from_date TEXT NOT NULL, to_date TEXT NOT NULL, operation TEXT, status TEXT NOT NULL DEFAULT 'محجوز', note TEXT, by TEXT, at TEXT, updated_at TEXT);

CREATE TABLE IF NOT EXISTS verification_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  ref TEXT,
  note TEXT,
  at TEXT NOT NULL,
  by TEXT,
  source TEXT
);

CREATE TABLE IF NOT EXISTS workshop_quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  request TEXT NOT NULL,
  workshop TEXT,
  workshop_name TEXT,
  parts_cost REAL DEFAULT 0,
  labor_cost REAL DEFAULT 0,
  other_cost REAL DEFAULT 0,
  total REAL DEFAULT 0,
  lead_days INTEGER,
  warranty_months INTEGER,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'مطلوب',
  submitted_by TEXT,
  submitted_at TEXT,
  decided_by TEXT,
  decided_at TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS workshop_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  truck TEXT NOT NULL,
  kind TEXT,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'مفتوح',
  maint_order TEXT,
  opened_by TEXT,
  opened_at TEXT,
  closed_at TEXT,
  close_reason TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE INDEX IF NOT EXISTS audit_delete_shadow_tbl_at ON audit_delete_shadow(tbl, at);

CREATE UNIQUE INDEX IF NOT EXISTS money_reviews_u ON money_reviews(entity, entity_id);

CREATE INDEX IF NOT EXISTS money_reviews_s ON money_reviews(status, id DESC);

CREATE UNIQUE INDEX IF NOT EXISTS screens_name_uq ON screens(screen_name);

CREATE UNIQUE INDEX IF NOT EXISTS buttons_uq ON buttons(screen_no, button_no);

CREATE INDEX IF NOT EXISTS monitor_samples_at ON monitor_samples(at);

CREATE INDEX IF NOT EXISTS ops_alerts_key ON ops_alerts(key, closed_at);

CREATE INDEX IF NOT EXISTS ops_incidents_status ON ops_incidents(status, opened_at);

CREATE UNIQUE INDEX IF NOT EXISTS op_extras_op_k_uq ON op_extras(operation,k);

CREATE UNIQUE INDEX IF NOT EXISTS custody_acks_one ON custody_acks(operation, party) WHERE void=0;

CREATE UNIQUE INDEX IF NOT EXISTS owner_payables_op_ver ON owner_payables(operation, version);

CREATE INDEX IF NOT EXISTS owner_payables_op ON owner_payables(operation);

CREATE UNIQUE INDEX IF NOT EXISTS commission_holds_op ON commission_holds(operation);

CREATE INDEX IF NOT EXISTS tender_items_tender ON tender_items(tender);

CREATE INDEX IF NOT EXISTS tender_events_tender ON tender_events(tender);

CREATE INDEX IF NOT EXISTS claims_incident ON claims(incident);

CREATE INDEX IF NOT EXISTS claims_status ON claims(status);

CREATE INDEX IF NOT EXISTS ix_tp_party ON transport_plans(party_code);

CREATE INDEX IF NOT EXISTS ix_tp_next ON transport_plans(next_date);

CREATE INDEX IF NOT EXISTS ix_tpu_plan ON transport_plan_uses(plan_id);

CREATE INDEX IF NOT EXISTS ix_tpa_plan ON transport_plan_alerts(plan_id);

CREATE INDEX IF NOT EXISTS price_floors_to ON price_floors(to_place, active);

CREATE INDEX IF NOT EXISTS price_client_c ON price_client(client, to_place, active);

CREATE INDEX IF NOT EXISTS price_below_q ON price_below_approvals(quote, line);

CREATE INDEX IF NOT EXISTS part_moves_item ON part_moves(item, at);

CREATE INDEX IF NOT EXISTS part_moves_op ON part_moves(operation);

CREATE INDEX IF NOT EXISTS deposit_notices_offer ON deposit_notices(offer);

CREATE INDEX IF NOT EXISTS ix_op_diversions_op ON op_diversions(op, status);

CREATE INDEX IF NOT EXISTS notif_wa_status ON notif_wa_outbox(status);

CREATE INDEX IF NOT EXISTS maint_orders_truck ON maint_orders(truck, status);

CREATE UNIQUE INDEX IF NOT EXISTS expense_splits_uq ON expense_splits(expense, operation);

CREATE INDEX IF NOT EXISTS expense_splits_op ON expense_splits(operation);

CREATE INDEX IF NOT EXISTS verification_events_user ON verification_events(user_id, kind);

CREATE UNIQUE INDEX IF NOT EXISTS verification_events_ref ON verification_events(ref) WHERE ref IS NOT NULL;

CREATE INDEX IF NOT EXISTS project_delegates_p ON project_delegates(project, username);

CREATE INDEX IF NOT EXISTS social_posts_due ON social_posts(status, scheduled_at);

CREATE INDEX IF NOT EXISTS driver_truck_requests_d ON driver_truck_requests(driver, status);

CREATE INDEX IF NOT EXISTS driver_truck_requests_p ON driver_truck_requests(party, status);

CREATE INDEX IF NOT EXISTS org_actions_party ON org_actions(party, at);

CREATE INDEX IF NOT EXISTS truck_defects_truck ON truck_defects(truck, void, date);

CREATE INDEX IF NOT EXISTS dispute_runs_status ON dispute_runs(status);

CREATE INDEX IF NOT EXISTS mgr_del_manager ON mgr_delegations(manager, to_date);

CREATE INDEX IF NOT EXISTS mgr_del_delegate ON mgr_delegations(delegate, to_date);

CREATE INDEX IF NOT EXISTS agent_wa_log_p ON agent_wa_log(party_code, at);

CREATE INDEX IF NOT EXISTS contract_signatures_c ON contract_signatures(contract_id, status);

CREATE INDEX IF NOT EXISTS contract_signatures_h ON contract_signatures(snapshot_hash);

CREATE UNIQUE INDEX IF NOT EXISTS ix_pod_reports_op ON pod_reports(operation);

CREATE INDEX IF NOT EXISTS api_credit_holds_party ON api_credit_holds(party) WHERE released_at IS NULL;

CREATE INDEX IF NOT EXISTS load_posts_status ON load_posts(status);

CREATE INDEX IF NOT EXISTS load_claims_load ON load_claims(load, status);

CREATE INDEX IF NOT EXISTS load_claims_party ON load_claims(party);

CREATE INDEX IF NOT EXISTS tender_feed_status ON tender_feed(status);

CREATE INDEX IF NOT EXISTS doc_verifications_party ON doc_verifications(party);

CREATE INDEX IF NOT EXISTS workshop_quotes_req ON workshop_quotes(request, status);

CREATE INDEX IF NOT EXISTS training_attempts_driver ON training_attempts(driver, module);

CREATE INDEX IF NOT EXISTS ix_ebt_expense ON expense_bearer_transfers(expense);

CREATE INDEX IF NOT EXISTS ix_ebt_status ON expense_bearer_transfers(status);

CREATE INDEX IF NOT EXISTS ix_reqch_code ON request_changes(code, status);

CREATE INDEX IF NOT EXISTS ix_reqch_status ON request_changes(status);

CREATE INDEX IF NOT EXISTS docscore_appr_ref ON docscore_approvals(entity, ref_code, kind);

CREATE UNIQUE INDEX IF NOT EXISTS dz_trip_payplan_uq ON dz_trip_payplan(op_code, seq);

CREATE INDEX IF NOT EXISTS ix_tph_truck ON truck_position_history(truck, ts);

CREATE UNIQUE INDEX IF NOT EXISTS truck_photos_sub ON truck_photos(subject, truck, angle);

CREATE UNIQUE INDEX IF NOT EXISTS ix_tire_serial_service ON tire_units(serial) WHERE state='في الخدمة';

CREATE INDEX IF NOT EXISTS ix_tire_truck ON tire_units(truck, state);

CREATE INDEX IF NOT EXISTS ix_client_plan_subs ON client_plan_subs(client, state);

CREATE INDEX IF NOT EXISTS ix_pallets_state ON pallets(state, client);

CREATE INDEX IF NOT EXISTS ix_pallet_moves ON pallet_moves(pallet, id);

CREATE UNIQUE INDEX IF NOT EXISTS ix_pay_reminders_doc_tier ON pay_reminders(doc_kind, doc, tier);

CREATE INDEX IF NOT EXISTS ix_pay_reminders_state ON pay_reminders(state);

CREATE INDEX IF NOT EXISTS ix_route_index_subs_client ON route_index_subs(client, state);

CREATE INDEX IF NOT EXISTS part_wh_owner ON part_warehouses(owner, active);

CREATE INDEX IF NOT EXISTS part_moves_wh ON part_moves(warehouse_id, item, at);

CREATE INDEX IF NOT EXISTS assist_log_u ON assist_log(user_id, at);

CREATE INDEX IF NOT EXISTS client_otp_email ON client_otp(email, sent_at);

CREATE INDEX IF NOT EXISTS client_otp_sends_email ON client_otp_sends(email, ts);

CREATE INDEX IF NOT EXISTS client_otp_tries_email ON client_otp_tries(email, ts);

CREATE UNIQUE INDEX IF NOT EXISTS ux_tp_share ON transport_plans(share_token);

CREATE INDEX IF NOT EXISTS ins_claims_op ON ins_claims(op_code);

CREATE INDEX IF NOT EXISTS ins_claims_status ON ins_claims(status);

CREATE INDEX IF NOT EXISTS ix_followup_log ON followup_log(followup_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS collect_log_once ON collect_log(party, invoice, stage);

-- =======================================================================================
-- SCHEMA-MISSING-COLUMNS-29 (2026-12-25): خمسة جداول كانت بتتعمل من موديولاتها بس،
-- فقاعدة مبنية من schema.sql لوحدها كانت ناقصاها (والبوت والأدوات بيسألوا عليها).
-- التعريف هنا **منقول بالحرف** من CREATE TABLE اللي في الموديول، والموديولات سايبة ensure()
-- كطبقة أمان زي ما هي. كله IF NOT EXISTS — إضافة فقط، مفيش أي تغيير على قاعدة قايمة.
-- =======================================================================================
CREATE TABLE IF NOT EXISTS debt_plans(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  party TEXT NOT NULL,
  op_code TEXT,
  total REAL NOT NULL,
  count INTEGER NOT NULL,
  currency TEXT,
  start_date TEXT,
  status TEXT NOT NULL DEFAULT 'نشط',
  provider TEXT,
  fee_pct REAL,
  contract_at TEXT,
  contract_by TEXT,
  contract_ref TEXT,
  note TEXT,
  created_by TEXT,
  created_at TEXT,
  is_test INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS debt_installments(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan TEXT NOT NULL,
  seq INTEGER NOT NULL,
  due_date TEXT NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'مستحق',
  paid_at TEXT,
  paid_amount REAL,
  paid_by TEXT,
  pay_ref TEXT,
  is_test INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS debt_invoices(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contract_ref TEXT NOT NULL,
  plan TEXT NOT NULL,
  party TEXT NOT NULL,
  provider TEXT,
  kind TEXT NOT NULL,
  total REAL NOT NULL,
  currency TEXT,
  status TEXT NOT NULL DEFAULT 'صادرة',
  issued_at TEXT,
  reason TEXT,
  created_by TEXT,
  created_at TEXT,
  is_test INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS deposit_receipts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  ledger_code TEXT NOT NULL UNIQUE,
  party TEXT NOT NULL,
  party_name TEXT,
  operation TEXT,
  currency TEXT,
  amount REAL NOT NULL DEFAULT 0,
  method TEXT,
  received_at TEXT NOT NULL,
  received_by TEXT,
  ref_no TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'صادرة',
  void_reason TEXT,
  void_by TEXT,
  void_at TEXT,
  created_by TEXT,
  created_at TEXT,
  is_test INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS client_truck_asks(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  op TEXT NOT NULL,
  client TEXT,
  truck TEXT,
  driver TEXT,
  at TEXT NOT NULL,
  by TEXT,
  users INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT,
  note TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  UNIQUE(op, truck, driver)
);
CREATE INDEX IF NOT EXISTS debt_installments_plan ON debt_installments(plan, seq);
CREATE INDEX IF NOT EXISTS debt_installments_due ON debt_installments(status, due_date);
CREATE INDEX IF NOT EXISTS debt_plans_party ON debt_plans(party, status);
CREATE UNIQUE INDEX IF NOT EXISTS installment_invoice_once ON debt_invoices(contract_ref) WHERE kind='فاتورة';
CREATE INDEX IF NOT EXISTS debt_invoices_plan ON debt_invoices(plan);
CREATE INDEX IF NOT EXISTS deposit_receipts_party ON deposit_receipts(party, received_at);
CREATE INDEX IF NOT EXISTS client_truck_asks_op ON client_truck_asks(op);

-- 2026-12-25 (SILENT-CATCH-MASKS-SCHEMA): ٨ جداول الكود بيعملها جوه ensure() ومسارها
-- بيتقفل في try/catch بيرجّع null أو {ok:false}، فقاعدة جديدة بتتبني من الملف ده بس كانت بتفتقدها
-- والقراءة بترجع «مفيش صف» بدل ما تقول «الجدول مش موجود». النص هنا منقول حرفيًا من CREATE في الموديول.
-- من agentpublish.js
CREATE TABLE IF NOT EXISTS agent_quote_requests(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, offer TEXT NOT NULL, agent TEXT, party TEXT, agent_name TEXT,
    truck_type TEXT, hours INTEGER, deadline TEXT, note TEXT,
    status TEXT NOT NULL DEFAULT 'pending', blocked_why TEXT, wa_id INTEGER,
    price REAL, basis TEXT, trucks INTEGER, reply_note TEXT, replied_at TEXT, replied_by TEXT, via TEXT,
    created_at TEXT, created_by TEXT);
-- من agenttargets.js
CREATE TABLE IF NOT EXISTS agent_targets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent TEXT NOT NULL, period TEXT NOT NULL,
    target_value REAL NOT NULL DEFAULT 0, bonus_pct REAL NOT NULL DEFAULT 0,
    note TEXT, set_by TEXT, set_at TEXT,
    UNIQUE(agent, period));
-- من agenttargets.js
CREATE TABLE IF NOT EXISTS agent_referrals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent TEXT NOT NULL, kind TEXT NOT NULL, ref_code TEXT NOT NULL,
    by_name TEXT, note TEXT, at TEXT, bonus REAL NOT NULL DEFAULT 0,
    canceled_at TEXT, canceled_by TEXT, cancel_reason TEXT,
    UNIQUE(agent, kind, ref_code));
-- من contractarchive.js
CREATE TABLE IF NOT EXISTS contract_archive (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL,
    contract_no TEXT,
    party_code TEXT,
    signature_id INTEGER NOT NULL UNIQUE,
    snapshot_hash TEXT NOT NULL,
    doc_version TEXT,
    signer_name TEXT,
    signer_user TEXT,
    signed_at TEXT,
    file_name TEXT NOT NULL,
    file_sha256 TEXT NOT NULL,
    file_size INTEGER,
    created_at TEXT,
    created_by TEXT,
    verified_at TEXT,
    verify_status TEXT);
-- من ownerrefresh.js
CREATE TABLE IF NOT EXISTS owner_refresh (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  at TEXT NOT NULL,
  by_user TEXT,
  status_snapshot TEXT,
  trucks_snapshot INTEGER,
  note TEXT
);
-- من payplan.js
CREATE TABLE IF NOT EXISTS dz_payplan_warn (
      id INTEGER PRIMARY KEY AUTOINCREMENT, op_code TEXT NOT NULL, party TEXT, deposit_amount REAL,
      paid_amount REAL, trip_status TEXT, at TEXT);
-- من chat.js
CREATE TABLE IF NOT EXISTS trip_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, gid INTEGER NOT NULL DEFAULT 0, from_user INTEGER NOT NULL, from_role TEXT, to_user INTEGER, state TEXT NOT NULL DEFAULT 'ringing', created_at TEXT NOT NULL, answered_at TEXT, ended_at TEXT, ended_by INTEGER);
-- من chat.js
CREATE TABLE IF NOT EXISTS trip_call_signals (id INTEGER PRIMARY KEY AUTOINCREMENT, call_id INTEGER NOT NULL, from_user INTEGER NOT NULL, kind TEXT NOT NULL, payload TEXT, created_at TEXT NOT NULL);

-- 2026-12-25 (SCHEMA-CODE-ONLY-TABLES-40): ٢٩ جدول بيعملهم الكود بـCREATE TABLE IF NOT EXISTS جوه ensure()
-- ومكانوش في schema.sql. النص منقول حرفيًا من الموديول. الاستثناءات المكتوبة (migration مقصود) عليها
-- تعليق «schema-exempt» في الموديول نفسه، والتيست test/schema-code-only-tables.test.js بيفرض الاتنين.
-- من agent-actions.js
CREATE TABLE IF NOT EXISTS agent_actions (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, agent TEXT, action TEXT NOT NULL, target TEXT, allowed INTEGER NOT NULL DEFAULT 0, reason TEXT, source TEXT);
-- من backupotp.js
CREATE TABLE IF NOT EXISTS backup_otp(
  user_id INTEGER NOT NULL, purpose TEXT NOT NULL, hash TEXT NOT NULL, csalt TEXT NOT NULL,
  expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, purpose));
-- من bkconfirm.js
CREATE TABLE IF NOT EXISTS bk_confirm_code (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, action TEXT NOT NULL,
  code TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT
);
-- من campaignpage.js
CREATE TABLE IF NOT EXISTS campaign_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, at TEXT NOT NULL, ref TEXT, ua TEXT);
-- من coord.js
CREATE TABLE IF NOT EXISTS dz_coord (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL, sender TEXT NOT NULL, kind TEXT NOT NULL,
    text TEXT NOT NULL, ref TEXT, to_agent TEXT NOT NULL);
-- من creditnotes.js
CREATE TABLE IF NOT EXISTS credit_notes(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    party TEXT NOT NULL,
    party_name TEXT,
    currency TEXT,
    issue_date TEXT NOT NULL,
    invoice_no TEXT,
    op_code TEXT,
    reason TEXT,
    subtotal REAL NOT NULL DEFAULT 0,
    vat_rate REAL NOT NULL DEFAULT 0,
    vat_amount REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'صادرة',
    void_reason TEXT,
    void_by TEXT,
    void_at TEXT,
    created_by TEXT,
    created_at TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  );
-- من customerowner.js
CREATE TABLE IF NOT EXISTS dz_customer_owner (customer TEXT PRIMARY KEY, owner TEXT NOT NULL, at TEXT, by TEXT);
-- من idem.js
CREATE TABLE IF NOT EXISTS idem_keys (k TEXT PRIMARY KEY, at TEXT NOT NULL, scope TEXT);
-- من keyaccounts.js
CREATE TABLE IF NOT EXISTS ka_tier_log(id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, at TEXT, by TEXT, from_tier TEXT, to_tier TEXT, mode TEXT, reason TEXT, metrics TEXT);
-- من keyaccounts.js
CREATE TABLE IF NOT EXISTS ka_credit_reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, at TEXT, by TEXT,
    status TEXT NOT NULL DEFAULT 'بانتظار الاعتماد', old_limit REAL, new_limit REAL, old_days REAL, new_days REAL,
    guarantee_kind TEXT, guarantee_amount REAL, guarantee_exp TEXT, guarantee_ref TEXT, note TEXT,
    decided_by TEXT, decided_at TEXT, decision_note TEXT);
-- من keyaccounts.js
CREATE TABLE IF NOT EXISTS ka_manager_log(id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, at TEXT, by TEXT,
    manager TEXT, backup TEXT, scope TEXT, action TEXT);
-- من moneyevents.js
CREATE TABLE IF NOT EXISTS money_events(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op_code TEXT NOT NULL,
    kind TEXT NOT NULL,
    amount REAL,
    actor TEXT,
    ts TEXT NOT NULL,
    ref TEXT,
    note TEXT
  );
-- من ops/agent_roster.js
CREATE TABLE IF NOT EXISTS agent_nudges(
      id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, at TEXT NOT NULL,
      reason TEXT, last_run_before TEXT, resolved_at TEXT, ran_after_at TEXT, escalated_at TEXT);
-- من ops/agent_roster.js
CREATE TABLE IF NOT EXISTS knowledge_entries(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, scope TEXT NOT NULL DEFAULT 'all',
      title TEXT NOT NULL, reason TEXT, owner TEXT, happened_at TEXT, source TEXT,
      fix TEXT, avoid TEXT, agent TEXT, created_at TEXT NOT NULL);
-- من ops/roster.js
CREATE TABLE IF NOT EXISTS ops_roles (
  code TEXT PRIMARY KEY, name TEXT NOT NULL, cadence TEXT NOT NULL, at_time TEXT, weekday INTEGER,
  interval_min INTEGER, enabled INTEGER NOT NULL DEFAULT 1, paused_reason TEXT,
  fails INTEGER NOT NULL DEFAULT 0, last_run_at TEXT, last_ok_at TEXT, last_status TEXT,
  last_summary TEXT, last_ms INTEGER, created_at TEXT
);
-- من ops/roster.js
CREATE TABLE IF NOT EXISTS ops_role_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, slot TEXT, started_at TEXT NOT NULL,
  finished_at TEXT, ms INTEGER, status TEXT NOT NULL, summary TEXT, error TEXT
);
-- من ownerinc.js
CREATE TABLE IF NOT EXISTS owner_incentive_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT 'trips',
  threshold INTEGER NOT NULL DEFAULT 1,
  amount REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT
);
-- من ownerinc.js
CREATE TABLE IF NOT EXISTS owner_incentive_awards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month TEXT NOT NULL,
  party TEXT NOT NULL,
  rule_id INTEGER NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  basis INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'مستحق',
  created_at TEXT NOT NULL
);
-- من paydemand.js
CREATE TABLE IF NOT EXISTS payment_demands(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    party TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT,
    due_date TEXT,
    status TEXT NOT NULL DEFAULT 'مفتوحة',
    opened_at TEXT,
    opened_by TEXT,
    closed_at TEXT,
    closed_by TEXT,
    close_ref TEXT,
    note TEXT
  );
-- من planproof.js
CREATE TABLE IF NOT EXISTS plan_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, added_by TEXT, added_at TEXT NOT NULL, decision TEXT, reason TEXT, reviewed_by TEXT, reviewed_at TEXT);
-- من planproof.js
CREATE TABLE IF NOT EXISTS plan_upload (item_id INTEGER PRIMARY KEY, state TEXT NOT NULL, updated_at TEXT NOT NULL, uploaded_at TEXT, fail_reason TEXT);
-- من planproof.js
CREATE TABLE IF NOT EXISTS plan_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, item_id INTEGER, at TEXT NOT NULL, source TEXT, msg_id TEXT, text TEXT, logged_at TEXT NOT NULL);
-- من priceapprove.js
CREATE TABLE IF NOT EXISTS offer_price_approvals(id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, price REAL, unit_price REAL, by TEXT, at TEXT, note TEXT, revoked_at TEXT, revoked_by TEXT);
-- من reviewnote.js
CREATE TABLE IF NOT EXISTS task_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, task_code TEXT NOT NULL, body TEXT NOT NULL, by TEXT, at TEXT);
-- من reviewnote.js
CREATE TABLE IF NOT EXISTS task_edits (id INTEGER PRIMARY KEY AUTOINCREMENT, task_code TEXT NOT NULL, field TEXT NOT NULL, old_value TEXT, new_value TEXT, by TEXT, at TEXT);
-- من roadmap.js
CREATE TABLE IF NOT EXISTS roadmap_imports (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, by TEXT, file TEXT, rows INTEGER, matched INTEGER, updated INTEGER, phase_changed INTEGER, added INTEGER, note TEXT);
-- من s14plates.js
CREATE TABLE IF NOT EXISTS truck_plate_ops (operator TEXT NOT NULL, plate_key TEXT NOT NULL, truck TEXT NOT NULL, UNIQUE(operator, plate_key));
-- من speed.js
CREATE TABLE IF NOT EXISTS seo_speed (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL, path TEXT NOT NULL, status INTEGER, ms REAL, bytes INTEGER, ok INTEGER NOT NULL DEFAULT 0, note TEXT);
-- من tripproblems.js
CREATE TABLE IF NOT EXISTS op_issue_alerts (sig TEXT PRIMARY KEY, at TEXT, code TEXT, sent INTEGER);

-- من onboard.js — موافقات شروط الخدمة
CREATE TABLE IF NOT EXISTS terms_accept (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, signup_id INTEGER, version TEXT, accepted_at TEXT, source TEXT, ip TEXT);
-- من ownerrecovery.js — طلبات استرجاع حساب المالك
CREATE TABLE IF NOT EXISTS owner_recovery_requests_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT, method TEXT NOT NULL, code_id INTEGER,
  requested_at TEXT NOT NULL, activate_at TEXT NOT NULL, status TEXT NOT NULL,
  ip TEXT, activated_at TEXT, finished_at TEXT, note TEXT);
-- من paymentreceipts.js — إيصالات الدفع
CREATE TABLE IF NOT EXISTS payment_receipts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_no TEXT NOT NULL UNIQUE,
  client_id TEXT NOT NULL,
  client_name TEXT,
  amount REAL NOT NULL DEFAULT 0,
  method TEXT NOT NULL,
  reference TEXT,
  received_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_by TEXT,
  created_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  reject_reason TEXT,
  void_reason TEXT,
  void_by TEXT,
  void_at TEXT,
  note TEXT,
  attachment_doc_id TEXT,
  ledger_code TEXT,
  operation TEXT,
  is_test INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS payment_receipts_client ON payment_receipts(client_id, received_at);
CREATE TABLE IF NOT EXISTS payment_receipt_counters(year TEXT PRIMARY KEY, seq INTEGER NOT NULL DEFAULT 0);
-- من portal.js — إقرارات الحد الائتماني
CREATE TABLE IF NOT EXISTS credit_acks (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, limit_amount REAL, credit_days INTEGER, version TEXT, at TEXT, by TEXT, ip TEXT);
-- من sharelink.js — لينكات المشاركة
CREATE TABLE IF NOT EXISTS share_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT UNIQUE NOT NULL,
  operation TEXT NOT NULL,
  created_by TEXT, created_at TEXT,
  expires_at TEXT, revoked_at TEXT, revoked_by TEXT,
  views INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS ix_share_links_op ON share_links(operation, id);

-- 2026-12-25: UJ-SC-02 — موظفي العميل. الجدول كان بيتعمل من الكود بس (clientemployees.js)، فقاعدة جديدة من
-- schema.sql ماكانتش بتعرفه. إضافة لا حذف — نفس الأعمدة بالحرف.
CREATE TABLE IF NOT EXISTS client_employees (id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT NOT NULL, name TEXT NOT NULL, phone TEXT, national_id TEXT, status TEXT NOT NULL DEFAULT 'نشط', perms TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT);
CREATE INDEX IF NOT EXISTS ix_client_employees_client ON client_employees(client);

-- 2026-12-26 (SCHEMA-CODE-ONLY-TABLES-40 · الدفعة التانية): ١٢ جدول كانوا بيتعملوا جوه ensure()/cacheEnsure()
-- وقت التشغيل بس، فقاعدة جديدة من schema.sql كانت تفضل ناقصة لحد أول نداء. إضافة لا حذف — التعريف منقول حرفيًا من الكود.
-- من compapprove.js
CREATE TABLE IF NOT EXISTS comp_approvers(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL UNIQUE,
  roles TEXT NOT NULL,
  updated_at TEXT, updated_by TEXT);
-- من compcaps.js
CREATE TABLE IF NOT EXISTS comp_caps(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL UNIQUE,
  cap REAL NOT NULL,
  note TEXT,
  updated_at TEXT, updated_by TEXT);
-- من comppolicy.js
CREATE TABLE IF NOT EXISTS comp_policy(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version INTEGER NOT NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'مسودة',
  published_at TEXT, published_by TEXT,
  drafted_at TEXT, drafted_by TEXT);
-- من conflicts.js
CREATE TABLE IF NOT EXISTS conflict_declarations(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user TEXT NOT NULL,
  party_code TEXT NOT NULL,
  kind TEXT NOT NULL,
  description TEXT,
  declared_at TEXT NOT NULL,
  declared_by TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  cleared_at TEXT, cleared_by TEXT, clear_reason TEXT);
-- من govmeetings.js
CREATE TABLE IF NOT EXISTS gov_meetings(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL, title TEXT NOT NULL,
  attendees TEXT, agenda TEXT, minutes TEXT,
  status TEXT NOT NULL DEFAULT 'مسودة',
  created_at TEXT, created_by TEXT, approved_at TEXT, approved_by TEXT);
-- من govmeetings.js
CREATE TABLE IF NOT EXISTS gov_meeting_decisions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER NOT NULL, text TEXT NOT NULL,
  owner TEXT, due TEXT, status TEXT NOT NULL DEFAULT 'مفتوح',
  created_at TEXT, created_by TEXT);
-- من invaccess.js
CREATE TABLE IF NOT EXISTS investor_access(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user TEXT NOT NULL, from_date TEXT NOT NULL, to_date TEXT NOT NULL,
  note TEXT, granted_at TEXT, granted_by TEXT,
  revoked_at TEXT, revoked_by TEXT, revoke_reason TEXT);
-- من invprospects.js
CREATE TABLE IF NOT EXISTS inv_prospects(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL, contact TEXT, source TEXT,
  stage TEXT NOT NULL DEFAULT 'تم التعريف',
  owner TEXT, next_at TEXT, notes TEXT,
  created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT);
-- من licgate.js
CREATE TABLE IF NOT EXISTS docs_gate_approved (entity TEXT NOT NULL, code TEXT NOT NULL, kind TEXT NOT NULL, at TEXT, PRIMARY KEY (entity, code, kind));
-- من partnershares.js
CREATE TABLE IF NOT EXISTS partner_share_history(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL, by_user TEXT, reason TEXT,
  before_json TEXT, after_json TEXT,
  before_total REAL, after_total REAL);
-- من priceapprove.js
CREATE TABLE IF NOT EXISTS quote_price_approvals(id INTEGER PRIMARY KEY AUTOINCREMENT, quote TEXT NOT NULL, price REAL, by TEXT, at TEXT, note TEXT, revoked_at TEXT, revoked_by TEXT);
CREATE INDEX IF NOT EXISTS ix_qpa_quote ON quote_price_approvals(quote, id);
-- من profitdist.js
CREATE TABLE IF NOT EXISTS profit_distributions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  period TEXT, amount REAL NOT NULL, rows_json TEXT NOT NULL,
  note TEXT, at TEXT, by_user TEXT);

-- ============================================================================
-- ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 281861811): تفويض المالك لصلاحياته على فريقه.
-- مدير العمليات · مدير الحسابات · إدارة الفريق · استلام عهدة · تصفية كاملة ·
-- إدارة رحلة · إدارة العربية كاملة — كل تفويض مرة واحدة أو دائم (مراجعة كل ٩٠ يوم).
-- المصدر الوحيد للمنطق: ownerdelegation.js؛ الجدول ده للتخزين بس.
-- ============================================================================
CREATE TABLE IF NOT EXISTS owner_delegations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  delegate_username TEXT NOT NULL,
  delegate_user INTEGER,
  delegate_name TEXT,
  perm TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'account',
  scope_code TEXT,
  mode TEXT NOT NULL DEFAULT 'permanent',
  state TEXT NOT NULL DEFAULT 'active',
  granted_by TEXT NOT NULL,
  granted_at TEXT NOT NULL,
  expires_at TEXT,
  review_due_at TEXT,
  used_at TEXT,
  used_ref TEXT,
  revoked_by TEXT,
  revoked_at TEXT,
  note TEXT
);
CREATE INDEX IF NOT EXISTS od_party_user ON owner_delegations(party, delegate_username, state);
CREATE INDEX IF NOT EXISTS od_user ON owner_delegations(delegate_username, state);

-- ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): مصدر واحد لتجاوزات النسب — نقلة / عقد / عميل، فوق الإعدادات.
CREATE TABLE IF NOT EXISTS rate_overrides (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope TEXT NOT NULL CHECK (scope IN ('trip','contract','client')),
  ref_code TEXT NOT NULL,
  key TEXT NOT NULL,
  value REAL,
  reason TEXT, set_by TEXT, set_at TEXT,
  UNIQUE (scope, ref_code, key)
);
CREATE INDEX IF NOT EXISTS rate_overrides_ref ON rate_overrides(scope, ref_code);

-- TERMS-ACCEPT-RECORD-V1 (٢٨ ديسمبر ٢٠٢٦ — بند ٦ من قايمة الفلوس):
-- قبول شروط الدفع بيتسجل بإصدار وتاريخ ومين قبل — والبوابة تتحقق من القبول المسجل
-- مش من مجرد وجود حقل pay_terms في الفورم. صف واحد لكل (حساب · إصدار).
CREATE TABLE IF NOT EXISTS pay_terms_acceptances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  party TEXT,
  version TEXT NOT NULL,
  accepted_at TEXT NOT NULL,
  ip TEXT,
  ua TEXT,
  UNIQUE (user_id, version)
);
CREATE INDEX IF NOT EXISTS pay_terms_acc_party ON pay_terms_acceptances(party);

-- 2026-12-29 (MATCH-PAY-TERMS-1229): جدول الميزة — يتعمل مع schemaboot عند الإقلاع (IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS pay_term_matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  offer TEXT NOT NULL,
  carrier TEXT NOT NULL,
  score INTEGER,
  verdict TEXT,
  reasons TEXT,
  client_term TEXT,
  carrier_term TEXT,
  at TEXT,
  by TEXT
);
CREATE INDEX IF NOT EXISTS pay_term_matches_offer ON pay_term_matches(offer);
-- 2026-12-29 (CARRIER-SPECIALTY-1229): جدول الميزة — يتعمل مع schemaboot عند الإقلاع (IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS carrier_specialty (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier TEXT NOT NULL UNIQUE,
  kind TEXT,
  value TEXT,
  trips INTEGER,
  share REAL,
  confidence REAL,
  detail TEXT,
  computed_at TEXT
);
-- 2026-12-29 (LOAD-PLAN-1229): جدول الميزة — يتعمل مع schemaboot عند الإقلاع (IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS load_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  operation TEXT NOT NULL,
  dock TEXT,
  slot_start TEXT,
  slot_end TEXT,
  tons REAL,
  status TEXT,
  at TEXT,
  by TEXT
);
CREATE INDEX IF NOT EXISTS load_plans_day ON load_plans(day, dock);
-- 2026-12-29 (UNLOAD-PLAN-1229): جدول الميزة — يتعمل مع schemaboot عند الإقلاع (IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS unload_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  operation TEXT NOT NULL,
  receiver TEXT,
  slot_start TEXT,
  slot_end TEXT,
  eta TEXT,
  tons REAL,
  late INTEGER DEFAULT 0,
  status TEXT,
  at TEXT,
  by TEXT
);
CREATE INDEX IF NOT EXISTS unload_plans_day ON unload_plans(day, receiver);
-- 2026-12-29 (SCALE-INTEGRATION-1229): جدول الميزة — يتعمل مع schemaboot عند الإقلاع (IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS scale_readings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket TEXT NOT NULL UNIQUE,
  operation TEXT,
  side TEXT,
  gross REAL,
  tare REAL,
  net_ton REAL,
  unit TEXT,
  stable INTEGER DEFAULT 1,
  at TEXT,
  source TEXT,
  accepted INTEGER DEFAULT 0,
  reason TEXT,
  created_at TEXT,
  created_by TEXT
);
CREATE INDEX IF NOT EXISTS scale_readings_op ON scale_readings(operation, side);
-- 2026-12-29 (AFTER-HOURS-MONITOR-1229): جدول الميزة — يتعمل مع schemaboot عند الإقلاع (IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS after_hours_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  operation TEXT NOT NULL,
  kind TEXT,
  severity TEXT,
  count INTEGER,
  first_at TEXT,
  last_at TEXT,
  off_hours_minutes INTEGER,
  detail TEXT,
  day TEXT,
  at TEXT,
  by TEXT
);
CREATE INDEX IF NOT EXISTS after_hours_alerts_day ON after_hours_alerts(day, severity);
try { require('./afterhours').ensure(); } catch (e) { console.error('afterhours.ensure', e.message); }   // 2026-12-29 (AFTER-HOURS-MONITOR-1229)
try { require('./scaleint').ensure(); } catch (e) { console.error('scaleint.ensure', e.message); }   // 2026-12-29 (SCALE-INTEGRATION-1229)
try { require('./unloadplan').ensure(); } catch (e) { console.error('unloadplan.ensure', e.message); }   // 2026-12-29 (UNLOAD-PLAN-1229)
try { require('./loadplan').ensure(); } catch (e) { console.error('loadplan.ensure', e.message); }   // 2026-12-29 (LOAD-PLAN-1229)
try { require('./carrierspecialty').ensure(); } catch (e) { console.error('carrierspecialty.ensure', e.message); }   // 2026-12-29 (CARRIER-SPECIALTY-1229)
try { require('./paytermsmatch').ensure(); } catch (e) { console.error('paytermsmatch.ensure', e.message); }   // 2026-12-29 (MATCH-PAY-TERMS-1229)
  if (await require('./afterhours').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // AFTER-HOURS-MONITOR-1229
  if (await require('./scaleint').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // SCALE-INTEGRATION-1229
  if (await require('./unloadplan').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // UNLOAD-PLAN-1229
  if (await require('./loadplan').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // LOAD-PLAN-1229
  if (await require('./carrierspecialty').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // CARRIER-SPECIALTY-1229
  if (await require('./paytermsmatch').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // MATCH-PAY-TERMS-1229
'use strict';
// test/after-hours-monitor-1229.test.js — AFTER-HOURS-MONITOR-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: أي حركة أو تغيير حالة بره أوقات التشغيل لازم تطلع تنبيه، والموافقة المكتوبة بتسكّت التنبيه.
const A = require('../afterhours');
let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };
(function window() {
  const inside = A.inWindow('2026-12-29T10:00:00+02:00');   // الثلاثاء ١٠ الصبح
  ok('ثلاثاء ١٠ الصبح = جوه أوقات التشغيل', inside.inside === true, inside);
  const night = A.inWindow('2026-12-29T22:00:00+02:00');
  ok('ثلاثاء ١٠ بالليل = بره الوقت', night.inside === false && night.time_ok === false, night);
  const friday = A.inWindow('2026-12-25T10:00:00+02:00');   // الجمعة راحة
  ok('الجمعة ١٠ الصبح = بره (يوم راحة)', friday.inside === false && friday.day_ok === false, friday);
  const epoch = A.inWindow(Date.parse('2026-12-29T10:00:00+02:00'));
  ok('الطابع الزمني بالمللي ثانية بيتقرا زي ISO', epoch.inside === true, epoch);
  const overnight = A.inWindow('2026-12-29T23:30:00+02:00', { from: '22:00', to: '06:00', days: [2] });
  ok('نافذة بتعدّي نص الليل: ٢٣:٣٠ جوه', overnight.inside === true, overnight);
  const bad = A.inWindow('مش وقت');
  ok('وقت غلط = بره مع سبب (مش بيقع)', bad.inside === false && bad.reason === 'BAD_TS', bad);
})();
(function scanGrouping() {
  const res = A.scan({
    window: { from: '08:00', to: '20:00', days: [0, 1, 2, 3, 4, 6], tz_offset_minutes: 120 },
    events: [
      { operation: 'OP-1', at: '2026-12-29T23:00:00+02:00', kind: 'MOVE' },
      { operation: 'OP-1', at: '2026-12-29T23:40:00+02:00', kind: 'PING' },
      { operation: 'OP-1', at: '2026-12-29T10:00:00+02:00', kind: 'MOVE' },   // جوه الوقت — مش تنبيه
      { operation: 'OP-2', at: '2026-12-29T21:00:00+02:00', kind: 'STATUS' },
      { operation: 'OP-3', at: '2026-12-29T02:00:00+02:00', kind: 'PING' },
    ],
  });
  ok('التنبيهات متجمّعة على النقلة (٣ نقلات)', res.alerts.length === 3, res.alerts.map((a) => a.operation));
  const op1 = res.alerts.find((a) => a.operation === 'OP-1');
  ok('OP-1 فيه حدثين بره الوقت (اللي جوه اتساب)', op1.count === 2, op1);
  ok('OP-1 حركة عربية = خطر عالي', op1.severity === 'HIGH' && op1.kind === 'MOVE', op1);
  ok('OP-2 تغيير حالة = متوسط', res.alerts.find((a) => a.operation === 'OP-2').severity === 'MEDIUM', res.alerts);
  ok('OP-3 إشارة تتبع بس = منخفض', res.alerts.find((a) => a.operation === 'OP-3').severity === 'LOW', res.alerts);
  ok('الترتيب: العالي الأول', res.alerts[0].severity === 'HIGH', res.alerts.map((a) => a.severity));
  ok('الإجماليات متطابقة مع القايمة', res.totals.alerts === 3 && res.totals.high === 1 && res.totals.medium === 1 && res.totals.low === 1, res.totals);
  ok('كل تنبيه ليه نص عربي وإنجليزي', res.alerts.every((a) => a.detail_ar && a.detail_en && a.severity_ar && a.severity_en), res.alerts[0]);
  ok('أول وآخر وقت مسجّلين', op1.first_at < op1.last_at, { first: op1.first_at, last: op1.last_at });
})();
(function approved() {
  const res = A.scan({
    events: [{ operation: 'OP-4', at: '2026-12-29T23:00:00+02:00', kind: 'MOVE', approved_by: 'ops1' }],
  });
  ok('حركة بموافقة مكتوبة = مش تنبيه', res.alerts.length === 0, res.alerts);
})();
(function quiet() {
  const res = A.scan({ events: [{ operation: 'OP-5', at: '2026-12-29T12:00:00+02:00', kind: 'MOVE' }] });
  ok('حركة جوه الوقت = مفيش تنبيه', res.alerts.length === 0 && res.scanned === 1, res);
  const none = A.scan({});
  ok('مفيش أحداث = نتيجة فاضية مش خطأ', none.alerts.length === 0 && none.totals.alerts === 0, none.totals);
})();
if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('AFTER-HOURS-MONITOR-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
'use strict';
// test/carrier-specialty-1229.test.js — CARRIER-SPECIALTY-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: تصنيف الناقل بالتخصص من نقلاته الفعلية. التيست بيقيس التصنيف والترشيح على بيانات ثابتة.
const C = require('../carrierspecialty');
let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };
const rows = [
  // ناقل خط: ٨ من ١٠ على نفس الخط
  { supplier: 'S-LANE', lane: 'القاهرة→الإسكندرية', cargo: 'جاف', trips: 8 },
  { supplier: 'S-LANE', lane: 'القاهرة→أسيوط', cargo: 'جاف', trips: 2 },
  // ناقل بضاعة: ٧ من ١٠ مبرد على خطوط مختلفة
  { supplier: 'S-CARGO', lane: 'القاهرة→الإسكندرية', cargo: 'مبرد', trips: 4 },
  { supplier: 'S-CARGO', lane: 'الجيزة→طنطا', cargo: 'مبرد', trips: 3 },
  { supplier: 'S-CARGO', lane: 'القاهرة→المنصورة', cargo: 'جاف', trips: 3 },
  // متنوع
  { supplier: 'S-MIX', lane: 'القاهرة→الإسكندرية', cargo: 'جاف', trips: 5 },
  { supplier: 'S-MIX', lane: 'القاهرة→أسيوط', cargo: 'مبرد', trips: 5 },
  // جديد
  { supplier: 'S-NEW', lane: 'القاهرة→الإسكندرية', cargo: 'جاف', trips: 2 },
];
const list = C.classify(rows);
(function classification() {
  const by = new Map(list.map((x) => [x.supplier, x]));
  ok('كل ناقل اتصرّف مرة واحدة', list.length === 4, list.map((x) => x.supplier));
  ok('ناقل الخط = LANE على القاهرة→الإسكندرية', by.get('S-LANE').kind === 'LANE' && by.get('S-LANE').value === 'القاهرة→الإسكندرية', by.get('S-LANE'));
  ok('نسبة تخصص الخط ٠٫٨', by.get('S-LANE').lane_share === 0.8, by.get('S-LANE').lane_share);
  ok('ناقل البضاعة = CARGO على المبرد', by.get('S-CARGO').kind === 'CARGO' && by.get('S-CARGO').value === 'مبرد', by.get('S-CARGO'));
  ok('المتنوع = MIXED', by.get('S-MIX').kind === 'MIXED', by.get('S-MIX'));
  ok('أقل من ٣ نقلات = جديد', by.get('S-NEW').kind === 'NEW', by.get('S-NEW'));
  ok('الجديد ثقته أقل من الواحد', by.get('S-NEW').confidence < 1, by.get('S-NEW').confidence);
  ok('كل تصنيف معاه اسم عربي وإنجليزي', list.every((x) => x.kind_ar && x.kind_en), list.map((x) => [x.kind_ar, x.kind_en]));
  ok('الأكثر نقلات الأول', list[0].supplier === 'S-LANE' || list[0].supplier === 'S-CARGO', list.map((x) => [x.supplier, x.trips]));
  ok('أعلى ٣ خطوط لكل ناقل محفوظة كدليل', by.get('S-CARGO').lanes.length === 3, by.get('S-CARGO').lanes);
})();
(function laneRanking() {
  const ranked = C.rankForLane(list, 'القاهرة→الإسكندرية', '');
  ok('ترشيح خط بيرجّع المتخصصين عليه بس', ranked.length >= 1 && ranked.every((r) => r.score > 0), ranked);
  ok('متخصص الخط قبل المتنوع', ranked[0].supplier === 'S-LANE', ranked.map((r) => [r.supplier, r.score]));
  const cargoRanked = C.rankForLane(list, '', 'مبرد');
  ok('ترشيح بضاعة بيرجّع ناقل المبرد الأول', cargoRanked[0].supplier === 'S-CARGO', cargoRanked.map((r) => [r.supplier, r.score]));
  ok('الجديد درجته مخصومة (مش الأول على خطه)', C.rankForLane(list, 'القاهرة→الإسكندرية', '')[0].supplier !== 'S-NEW', null);
})();
(function helpers() {
  ok('تكوين الخط بالمخرطوم', C.laneOf('القاهرة', 'أسيوط') === 'القاهرة→أسيوط', C.laneOf('القاهرة', 'أسيوط'));
  ok('خط من ناحية واحدة مايكسرش', C.laneOf('القاهرة', '') === 'القاهرة→', C.laneOf('القاهرة', ''));
  const empty = C.classify([]);
  ok('مفيش صفوف = مفيش تصنيف (مش خطأ)', Array.isArray(empty) && empty.length === 0, empty);
  const bad = C.classify([{ supplier: '', lane: 'x', trips: 5 }]);
  ok('ناقل من غير كود بيتجاهل', bad.length === 0, bad);
})();
if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('CARRIER-SPECIALTY-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
'use strict';
// test/load-plan-1229.test.js — LOAD-PLAN-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: تخطيط التحميل — كل نقلة تاخد ميعاد في بوابة بسعة معروفة، واللي مش لاقي مكان يتقال سببه.
const L = require('../loadplan');
let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };
(function timeHelpers() {
  ok('٠٨:٣٠ = ٥١٠ دقيقة', L.minutesOf('08:30') === 510, L.minutesOf('08:30'));
  ok('الرجوع من الدقايق لصيغة الوقت', L.hhmm(510) === '08:30', L.hhmm(510));
  ok('وقت غلط بيرجع null (مش صفر)', L.minutesOf('25:00') === null && L.minutesOf('abc') === null, [L.minutesOf('25:00'), L.minutesOf('abc')]);
})();
(function capacity() {
  // بوابة واحدة ٠٨:٠٠–١٠:٠٠، موعد ساعة، ٣٠ طن في الموعد = سعة ٦٠ طن
  const plan = L.planLoads({
    date: '2026-12-29',
    docks: [{ code: 'D1', from: '08:00', to: '10:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }],
    trips: [
      { code: 'OP-1', tons: 20 },
      { code: 'OP-2', tons: 20 },
      { code: 'OP-3', tons: 30 },
    ],
  });
  ok('السعة ٦٠ طن والطلب ٧٠: اتنين اتخططول', plan.totals.planned === 2, plan.totals);
  ok('النقلة اللي مش لاقية مكان سببها مكتوب عربي/إنجليزي', plan.unscheduled.length === 1 && plan.unscheduled[0].reason === 'NO_CAPACITY' && !!plan.unscheduled[0].reason_ar && !!plan.unscheduled[0].reason_en, plan.unscheduled);
  ok('مفيش تجاوز لسعة الموعد (٢٠+٢٠ في موعدين)', plan.assignments.every((a) => a.tons <= 30), plan.assignments);
  ok('الاستخدام محسوب (٥٠ من ٦٠)', plan.totals.utilization === 0.83, plan.totals.utilization);
  ok('المواعيد بالترتيب الزمني', plan.assignments[0].slot_start <= plan.assignments[1].slot_start, plan.assignments);
})();
(function priorityAndReadiness() {
  const plan = L.planLoads({
    date: '2026-12-29',
    docks: [{ code: 'D1', from: '08:00', to: '12:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }],
    trips: [
      { code: 'LOW', tons: 5, priority: 0 },
      { code: 'URGENT', tons: 5, priority: 9 },
      { code: 'LATE-READY', tons: 5, ready_at: '09:30' },
    ],
  });
  ok('الأهم بياخد أول ميعاد', plan.assignments[0].operation === 'URGENT', plan.assignments.map((a) => [a.operation, a.slot_start]));
  ok('اللي جاهز ٠٩:٣٠ مش بياخد موعد ٠٨:٠٠', (plan.assignments.find((a) => a.operation === 'LATE-READY') || {}).slot_start === '10:00', plan.assignments);
})();
(function noDocks() {
  const plan = L.planLoads({ date: '2026-12-29', docks: [], trips: [{ code: 'OP-1', tons: 10 }] });
  ok('مفيش بوابة = كل النقلات مش متخططة', plan.assignments.length === 0 && plan.unscheduled.length === 1, plan);
  ok('السبب NO_DOCKS ومكتوب بلغتين', plan.unscheduled[0].reason === 'NO_DOCKS' && !!plan.unscheduled[0].reason_ar && !!plan.unscheduled[0].reason_en, plan.unscheduled[0]);
})();
(function badTrip() {
  const plan = L.planLoads({
    date: '2026-12-29',
    docks: [{ code: 'D1', from: '08:00', to: '09:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }],
    trips: [{ code: 'NO-TONS', tons: 0 }],
  });
  ok('نقلة من غير وزن = BAD_TRIP (مش بتتحسب صفر)', plan.unscheduled[0].reason === 'BAD_TRIP', plan.unscheduled);
})();
(function readyAfterWindow() {
  const plan = L.planLoads({
    date: '2026-12-29',
    docks: [{ code: 'D1', from: '08:00', to: '09:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 }],
    trips: [{ code: 'OP-LATE', tons: 10, ready_at: '19:00' }],
  });
  ok('جاهزة بعد آخر ميعاد = AFTER_WINDOW', plan.unscheduled[0].reason === 'AFTER_WINDOW', plan.unscheduled);
})();
(function dockPinning() {
  const plan = L.planLoads({
    date: '2026-12-29',
    docks: [
      { code: 'D1', from: '08:00', to: '09:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 },
      { code: 'D2', from: '08:00', to: '09:00', slot_minutes: 60, max_tons: 30, max_trucks: 1 },
    ],
    trips: [{ code: 'PINNED', tons: 10, dock: 'D2' }],
  });
  ok('النقلة المثبتة على بوابة تتحط فيها هي', plan.assignments[0].dock === 'D2', plan.assignments);
})();
if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('LOAD-PLAN-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
'use strict';
// test/match-pay-terms-1229.test.js — MATCH-PAY-TERMS-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: مطابقة شروط الدفع بين طلب العميل والناقل. التيست بيقيس الدوال النقية اللي بتحكم القرار:
//   تحويل نص الشرط لكود ونِسب · قلب المطابقة (سلفة/صبر/طريقة دفع) · الترتيب · قراءة شروط الناقل من تاريخه.
// مفيش قاعدة ولا سيرفر في التيست: كل الحالات من بيانات ثابتة.
const P = require('../paytermsmatch');
let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };
// ---------- ١) تحويل شروط العميل ----------
(function clientTerms() {
  const cash = P.normalizeClientTerm('نقدي');
  ok('«نقدي» = CASH ومفيش سلفة', cash.code === 'CASH' && cash.advance === 0, cash);
  ok('«نقدي» الترجمة موجودة (عربي/إنجليزي)', cash.ar === 'نقدي' && cash.en === 'Cash', { ar: cash.ar, en: cash.en });
  const dep = P.normalizeClientTerm('عربون');
  ok('«عربون» = ١٠٪ قبل التحرك · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ', dep.code === 'DEPOSIT' && dep.advance === 10 && dep.load === 50 && dep.unload === 40, dep);
  const net = P.normalizeClientTerm({ pay_terms: 'آجل 30', credit_days: 30 });
  ok('«آجل 30» = NET و٣٠ يوم', net.code === 'NET' && net.days === 30, net);
  const netFromText = P.normalizeClientTerm('آجل 45');
  ok('الأيام بتتقرا من نص الشرط لو مفيش عمود credit_days', netFromText.days === 45, netFromText);
  const inst = P.normalizeClientTerm('أقساط');
  ok('«أقساط» = INSTALLMENTS', inst.code === 'INSTALLMENTS', inst);
})();
// ---------- ٢) قلب المطابقة ----------
(function scoring() {
  const client = P.normalizeClientTerm('عربون');   // سلفة ١٠٪
  const good = P.scoreFit(client, { advance_pct: 0, tolerance_days: 0 });
  ok('ناقل من غير سلفة = مطابق ودرجة ١٠٠', good.verdict === 'OK' && good.score === 100, good);
  const greedy = P.scoreFit(client, { advance_pct: 25, tolerance_days: 30 });
  ok('ناقل بيطلب سلفة ٢٥٪ والعميل بيدفع ١٠٪ = مرفوض', greedy.verdict === 'BLOCKED' && greedy.score === 0, greedy);
  ok('سبب الرفض مكتوب بالعربي والإنجليزي', greedy.reasons[0].code === 'ADVANCE' && !!greedy.reasons[0].ar && !!greedy.reasons[0].en, greedy.reasons[0]);
  const shortPatience = P.scoreFit(P.normalizeClientTerm({ pay_terms: 'آجل 30' }), { advance_pct: 0, tolerance_days: 10 });
  ok('صبر الناقل ١٠ يوم والعميل ٣٠ = محتاج موافقة', shortPatience.verdict === 'NEEDS_APPROVAL', shortPatience);
  ok('الفرق بين الصبر والأجل مذكور بالظبط (٢٠ يوم)', shortPatience.reasons[0].values.gap === 20, shortPatience.reasons[0]);
  ok('النقص بينقّص الدرجة (أقل من ١٠٠ وأكبر من صفر)', shortPatience.score < 100 && shortPatience.score > 0, shortPatience.score);
  const exact = P.scoreFit(P.normalizeClientTerm('آجل 15'), { advance_pct: 0, tolerance_days: 15 });
  ok('صبر الناقل مساوي للأجل = مطابق', exact.verdict === 'OK' && exact.reasons.length === 0, exact);
  const method = P.scoreFit({ pay_terms: 'نقدي', pay_method: 'شيك' }, { advance_pct: 0, tolerance_days: 0, methods: ['تحويل بنكي'] });
  ok('طريقة دفع العميل مش مقبولة عند الناقل = مرفوض', method.verdict === 'BLOCKED' && method.reasons.some((r) => r.code === 'METHOD'), method);
  const onTime = P.scoreFit(client, { advance_pct: 0, tolerance_days: 0, on_time_rate: 1 });
  ok('نسبة الالتزام بتزوّد الدرجة (بحد أقصى ١٠٠)', onTime.score === 100, onTime.score);
})();
// ---------- ٣) الترتيب ----------
(function ranking() {
  const ranked = P.rankCarriers('عربون', [
    { code: 'S3', name: 'ناقل مرفوض', terms: { advance_pct: 50, tolerance_days: 0 } },
    { code: 'S1', name: 'ناقل مطابق', terms: { advance_pct: 0, tolerance_days: 0 } },
    { code: 'S2', name: 'ناقل محتاج موافقة', terms: { advance_pct: 0, tolerance_days: 0, credit_days: 0 } },
  ]);
  ok('الترتيب بيرجّع كل الناقلين', ranked.length === 3, ranked.map((r) => r.code));
  ok('المطابق الأول', ranked[0].code === 'S1', ranked.map((r) => [r.code, r.verdict]));
  ok('المرفوض آخر واحد', ranked[2].code === 'S3' && ranked[2].verdict === 'BLOCKED', ranked.map((r) => [r.code, r.verdict]));
  ok('كل ناقل معاه حكم عربي وإنجليزي', ranked.every((r) => r.verdict_ar && r.verdict_en), ranked.map((r) => [r.verdict_ar, r.verdict_en]));
  const needs = P.rankCarriers(P.normalizeClientTerm({ pay_terms: 'آجل 30' }), [
    { code: 'A', terms: { advance_pct: 0, tolerance_days: 5 } },
    { code: 'B', terms: { advance_pct: 0, tolerance_days: 0 } },
  ]);
  ok('نفس الحكم: الأطول صبرًا الأول', needs[0].code === 'A', needs.map((r) => [r.code, r.tolerance_days]));
})();
// ---------- ٤) شروط الناقل من تاريخه ----------
(function historyTerms() {
  const fromHistory = P.carrierTermsOf({ code: 'S9', credit_days: 0, deferred_trips: 3, trips: 10 });
  ok('ناقل اتأجل دفعه قبل كده = صبر ١٥ يوم افتراضي', fromHistory.tolerance_days === 15, fromHistory);
  ok('نسبة الالتزام محسوبة من تاريخه', Math.abs(fromHistory.on_time_rate - 0.7) < 1e-9, fromHistory.on_time_rate);
  const fresh = P.carrierTermsOf({ code: 'S8', credit_days: 30, deferred_trips: 0, trips: 0 });
  ok('ناقل جديد بأجل مسجّل: الصبر من عموده', fresh.tolerance_days === 30, fresh);
  ok('ناقل من غير أي تاريخ = شروط غير معروفة (بيتقال صراحة)', fresh.known === true, fresh.known);
  const blank = P.carrierTermsOf({ code: 'S7' });
  ok('ناقل مفيهوش أي بيانات = known=false والسبب بيتقال', blank.known === false, blank);
})();
if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('MATCH-PAY-TERMS-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
'use strict';
// test/scale-integration-1229.test.js — SCALE-INTEGRATION-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: قراءة الميزان الإلكتروني تدخل النظام لوحدها، والمرفوضة بتتقال بسببها مش بتترمي في صمت.
const S = require('../scaleint');
let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };
(function units() {
  ok('كجم معروفة', S.unitCode('كجم') === 'KG' && S.unitCode('kg') === 'KG', S.unitCode('كجم'));
  ok('طن معروفة', S.unitCode('طن') === 'TON' && S.unitCode('ton') === 'TON', S.unitCode('طن'));
  ok('وحدة مجهولة = null (مش بتفترض كجم)', S.unitCode('lb') === null, S.unitCode('lb'));
})();
(function parseKg() {
  const r = S.parseReading({ ticket: 'T-100', gross: 30000, tare: 10000, unit: 'kg', side: 'load', operation: 'op-9' });
  ok('قائم ٣٠٠٠٠ وفارغ ١٠٠٠٠ كجم = ٢٠ طن صافي', r.net_ton === 20 && r.gross_ton === 30 && r.tare_ton === 10, r);
  ok('القراءة مقبولة ومفيش أسباب', r.ok === true && r.reasons.length === 0, r.reasons);
  ok('الجانب مكتوب عربي وإنجليزي', r.side === 'LOAD' && r.side_ar === 'تحميل' && r.side_en === 'Load', { side: r.side, ar: r.side_ar, en: r.side_en });
  ok('كود النقلة بيتوحّد بحروف كبيرة', r.operation === 'OP-9', r.operation);
})();
(function parseTon() {
  const r = S.parseReading({ ticket: 'T-101', gross: 30, tare: 10, unit: 'طن' });
  ok('قائم ٣٠ وفارغ ١٠ طن = ٢٠ طن صافي', r.net_ton === 20, r.net_ton);
  const comma = S.parseReading({ ticket: 'T-102', gross: '30,500', tare: '10,000', unit: 'kg' });
  ok('الأرقام بفواصل بتتقرا صح (٢٠٫٥ طن)', comma.net_ton === 20.5, comma);
})();
(function rejects() {
  const unstable = S.parseReading({ ticket: 'T-1', gross: 30, tare: 10, unit: 'ton', stable: false });
  ok('قراءة مش مستقرة = مرفوضة بسبب UNSTABLE', unstable.ok === false && unstable.reasons[0].code === 'UNSTABLE', unstable.reasons);
  const inverted = S.parseReading({ ticket: 'T-2', gross: 10, tare: 30, unit: 'ton' });
  ok('الفارغ أكبر من القائم = مرفوض', inverted.ok === false && inverted.reasons.some((x) => x.code === 'TARE_OVER_GROSS'), inverted.reasons);
  const badUnit = S.parseReading({ ticket: 'T-3', gross: 30, tare: 10, unit: 'lb' });
  ok('وحدة غلط = مرفوضة', badUnit.ok === false && badUnit.reasons.some((x) => x.code === 'BAD_UNIT'), badUnit.reasons);
  const noTicket = S.parseReading({ gross: 30, tare: 10, unit: 'ton' });
  ok('من غير رقم تذكرة = مرفوض', noTicket.ok === false && noTicket.reasons.some((x) => x.code === 'NO_TICKET'), noTicket.reasons);
  ok('السبب مكتوب عربي وإنجليزي', unstable.reasons[0].ar && unstable.reasons[0].en, unstable.reasons[0]);
})();
(function decisions() {
  const reading = S.parseReading({ ticket: 'T-200', gross: 30000, tare: 10000, unit: 'kg' });
  const dup = S.decide(reading, { existing: ['T-200'] });
  ok('تذكرة مكرّرة = مرفوضة DUPLICATE', dup.accepted === false && dup.code === 'DUPLICATE', dup);
  const dev = S.decide(reading, { expected_tons: 21, tolerance_pct: 1 });
  ok('فرق ٤٫٧٪ عن المتوقع = DEVIATION', dev.accepted === false && dev.code === 'DEVIATION', dev);
  ok('نسبة الفرق محسوبة', dev.deviation_pct > 4.7 && dev.deviation_pct < 4.8, dev.deviation_pct);
  const fine = S.decide(reading, { expected_tons: 20.05, tolerance_pct: 1 });
  ok('فرق ٠٫٢٥٪ جوّه السماح = مقبولة', fine.accepted === true && fine.code === 'OK', fine);
  const rejected = S.decide({ ticket: 'T-201', gross: 5, tare: 10, unit: 'ton' }, {});
  ok('القراءة الغلط بتترفض بسببها الأول', rejected.accepted === false && rejected.code === 'TARE_OVER_GROSS', rejected);
})();
if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('SCALE-INTEGRATION-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
'use strict';
// test/unload-plan-1229.test.js — UNLOAD-PLAN-1229 (٢٩ ديسمبر ٢٠٢٦)
// البند: تخطيط التفريغ على وقت الوصول المتوقع، والمتأخر عن مواعيد المستقبِل يتقال صريح.
const U = require('../unloadplan');
let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };
(function eta() {
  const late = U.etaOf({ load_end_at: '18:00', transit_hours: 8 });
  ok('تحميل ٦ مساءً + ٨ ساعات طريق = وصول ٢ بعد نص الليل', late && late.minutes === 120 && late.dayOffset === 1, late);
  const sameDay = U.etaOf({ load_end_at: '08:00', transit_hours: 5 });
  ok('تحميل ٨ الصبح + ٥ ساعات = ١ الضهر نفس اليوم', sameDay && sameDay.minutes === 780 && sameDay.dayOffset === 0, sameDay);
  ok('من غير زمن طريق مفيش وصول (مش صفر)', U.etaOf({ load_end_at: '08:00' }) === null, U.etaOf({ load_end_at: '08:00' }));
  ok('من غير وقت تحميل مفيش وصول', U.etaOf({ transit_hours: 3 }) === null, null);
})();
(function dates() {
  ok('يوم بعد ٢٩ ديسمبر = ٣٠', U.addDays('2026-12-29', 1) === '2026-12-30', U.addDays('2026-12-29', 1));
  ok('يوم بعد ٣١ ديسمبر = ١ يناير', U.addDays('2026-12-31', 1) === '2027-01-01', U.addDays('2026-12-31', 1));
})();
const receivers = [{ code: 'R1', from: '09:00', to: '17:00', slot_minutes: 60, max_tons: 25, max_trucks: 1 }];
(function onTime() {
  const plan = U.planUnloads({
    date: '2026-12-29', receivers,
    trips: [{ code: 'OP-1', tons: 10, receiver: 'R1', load_end_at: '08:00', transit_hours: 5 }],
  });
  ok('الوصول ١٣:٠٠ بياخد موعد ١٣:٠٠', plan.assignments.length === 1 && plan.assignments[0].slot_start === '13:00', plan.assignments);
  ok('النقلة في الميعاد مش متأخرة', plan.assignments[0].late === false && plan.assignments[0].state_ar === 'في الميعاد', plan.assignments[0]);
  ok('الوصول المتوقع مكتوب على الخطة', plan.assignments[0].eta === '13:00', plan.assignments[0].eta);
})();
(function lateArrival() {
  const plan = U.planUnloads({
    date: '2026-12-29', receivers,
    trips: [{ code: 'OP-2', tons: 10, receiver: 'R1', load_end_at: '12:00', transit_hours: 6 }],
  });
  ok('الوصول ١٨:٠٠ بعد آخر ميعاد = اليوم اللي بعده', plan.assignments[0].day === '2026-12-30', plan.assignments[0]);
  ok('ومتعلّم متأخر', plan.assignments[0].late === true && plan.assignments[0].state_en === 'Late', plan.assignments[0]);
  ok('عدد المتأخرات محسوب', plan.totals.late === 1, plan.totals);
})();
(function capacity() {
  const plan = U.planUnloads({
    date: '2026-12-29', receivers,
    trips: [
      { code: 'A', tons: 20, receiver: 'R1', load_end_at: '08:00', transit_hours: 1 },
      { code: 'B', tons: 20, receiver: 'R1', load_end_at: '08:00', transit_hours: 1 },
      { code: 'C', tons: 20, receiver: 'R1', load_end_at: '08:00', transit_hours: 1 },
    ],
  });
  ok('سعة الموعد ٢٥ طن: نقلتين بس في موعد ٠٩:٠٠', plan.assignments.filter((a) => a.slot_start === '09:00').length === 1, plan.assignments);
  ok('مفيش تجاوز للسعة في أي موعد', plan.assignments.every((a) => a.tons <= 25), plan.assignments);
})();
(function unknowns() {
  const plan = U.planUnloads({
    date: '2026-12-29', receivers,
    trips: [
      { code: 'NO-TRANSIT', tons: 10, receiver: 'R1', load_end_at: '08:00' },
      { code: 'NO-RECEIVER', tons: 10, load_end_at: '08:00', transit_hours: 2 },
    ],
  });
  const byOp = new Map(plan.unscheduled.map((x) => [x.operation, x.reason]));
  ok('من غير زمن طريق = UNKNOWN_ETA', byOp.get('NO-TRANSIT') === 'UNKNOWN_ETA', [...byOp]);
  ok('من غير مستقبل مسجّل = NO_RECEIVER', byOp.get('NO-RECEIVER') === 'NO_RECEIVER', [...byOp]);
  ok('كل سبب مكتوب عربي وإنجليزي', plan.unscheduled.every((x) => x.reason_ar && x.reason_en), plan.unscheduled);
})();
if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
console.log('UNLOAD-PLAN-1229 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
'use strict';
/* ================= UNLOAD-PLAN-1229 — تخطيط التفريغ (٢٩ ديسمبر ٢٠٢٦) =================
 * البند: التفريغ بيتخطط على وقت الوصول المتوقع (ETA) مش على الاتفاق في التليفون.
 *  ١) ETA = آخر وقت تحميل + زمن الطريق (ساعات) — والنقلة اللي تعدّي نص الليل بتتخطط لليوم اللي بعده.
 *  ٢) المستقبِل (receiver) ليه مواعيد استلام وسعة في الموعد — من إعداد التشغيل.
 *  ٣) النقلة اللي وصولها بعد آخر ميعاد للمستقبل بتتحط أول ميعاد في اليوم اللي بعده ومتعلّمة «متأخرة».
 *  ٤) اللي مش لاقية مكان بتظهر في «مش متخطط» بسبب مكتوب (عربي وإنجليزي).
 * ⚠ مفيش أي تعديل على النقلة ولا على أي حساب — الخطة سجل مستقل (unload_plans).
 */
const LABELS = {
  reasons: {
    NO_CAPACITY: { ar: 'مفيش سعة عند المستقبِل', en: 'No capacity at the receiver' },
    NO_RECEIVER: { ar: 'المستقبِل مش متسجل بمواعيد', en: 'Receiver has no schedule' },
    BAD_TRIP: { ar: 'بيانات النقلة ناقصة (وزن أو وصول)', en: 'Trip data is incomplete (tons or ETA)' },
    UNKNOWN_ETA: { ar: 'مفيش وقت تحميل أو زمن طريق', en: 'No load time or transit hours' },
  },
  states: {
    LATE: { ar: 'متأخرة', en: 'Late' },
    ON_TIME: { ar: 'في الميعاد', en: 'On time' },
  },
};
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const r2 = (n) => Math.round(n * 100) / 100;
function minutesOf(v) {
  const m = String(v == null ? '' : v).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}
function hhmm(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
function addDays(day, n) {
  const d = new Date(String(day || '') + 'T00:00:00Z');
  if (isNaN(d.getTime())) return String(day || '');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function slotsOf(receiver, fallback) {
  const r = receiver || {};
  const f = fallback || {};
  const from = minutesOf(r.from) != null ? minutesOf(r.from) : (minutesOf(f.from) != null ? minutesOf(f.from) : 9 * 60);
  const to = minutesOf(r.to) != null ? minutesOf(r.to) : (minutesOf(f.to) != null ? minutesOf(f.to) : 17 * 60);
  const step = Math.max(15, num(r.slot_minutes, num(f.slot_minutes, 60)));
  const maxTons = Math.max(0, num(r.max_tons, num(f.max_tons, 25)));
  const maxTrucks = Math.max(1, num(r.max_trucks, num(f.max_trucks, 1)));
  const out = [];
  for (let t = from; t + step <= to; t += step) out.push({ start: t, end: t + step, tons: maxTons, trucks: maxTrucks, used_tons: 0, used_trucks: 0 });
  return out;
}
// وقت الوصول المتوقع: آخر تحميل + الطريق. اللي يعدّي ٢٤ ساعة بيتحوّل لليوم اللي بعده.
function etaOf(trip) {
  const t = trip || {};
  const loadEnd = minutesOf(t.load_end_at);
  const transit = num(t.transit_hours, null);
  if (loadEnd == null || transit == null) return null;
  const raw = loadEnd + Math.round(transit * 60);
  return { minutes: raw % 1440, dayOffset: Math.floor(raw / 1440), raw };
}
function planUnloads(input) {
  const i = input || {};
  const receivers = Array.isArray(i.receivers) ? i.receivers.filter((r) => r && String(r.code || '').trim()) : [];
  const trips = Array.isArray(i.trips) ? i.trips : [];
  const fallback = i.defaults || {};
  const board = new Map();
  for (const r of receivers) board.set(String(r.code).trim(), { code: String(r.code).trim(), slots: slotsOf(r, fallback), day2: slotsOf(r, fallback) });
  const queue = trips.map((t) => {
    const eta = etaOf(t);
    return { code: String(t.code || '').trim(), tons: Math.max(0, num(t.tons, 0)), receiver: String(t.receiver || '').trim(), eta };
  }).filter((t) => t.code);
  queue.sort((a, b) => ((a.eta ? a.eta.raw : 1e9) - (b.eta ? b.eta.raw : 1e9)) || a.code.localeCompare(b.code));
  const assignments = [], unscheduled = [];
  for (const t of queue) {
    if (!t.tons) { unscheduled.push({ operation: t.code, reason: 'BAD_TRIP', reason_ar: LABELS.reasons.BAD_TRIP.ar, reason_en: LABELS.reasons.BAD_TRIP.en }); continue; }
    if (!t.eta) { unscheduled.push({ operation: t.code, reason: 'UNKNOWN_ETA', reason_ar: LABELS.reasons.UNKNOWN_ETA.ar, reason_en: LABELS.reasons.UNKNOWN_ETA.en }); continue; }
    const pools = t.receiver ? [board.get(t.receiver)].filter(Boolean) : [];
    if (!pools.length) { unscheduled.push({ operation: t.code, reason: 'NO_RECEIVER', reason_ar: LABELS.reasons.NO_RECEIVER.ar, reason_en: LABELS.reasons.NO_RECEIVER.en }); continue; }
    let placed = null;
    for (const b of pools) {
      const useNextDay = t.eta.dayOffset > 0;
      const slots = useNextDay ? b.day2 : b.slots;
      for (const s of slots) {
        if (s.used_trucks >= s.trucks) continue;
        if (s.used_tons + t.tons > s.tons) continue;
        if (!useNextDay && s.start < t.eta.minutes) continue;
        placed = { receiver: b.code, slot: s, dayOffset: useNextDay ? t.eta.dayOffset : 0, late: false };
        break;
      }
      // وصوله بعد آخر ميعاد النهارده → أول ميعاد بكره ومتعلّم متأخر
      if (!placed) {
        for (const s of b.day2) {
          if (s.used_trucks >= s.trucks) continue;
          if (s.used_tons + t.tons > s.tons) continue;
          placed = { receiver: b.code, slot: s, dayOffset: 1, late: true };
          break;
        }
      }
      if (placed) break;
    }
    if (!placed) { unscheduled.push({ operation: t.code, reason: 'NO_CAPACITY', reason_ar: LABELS.reasons.NO_CAPACITY.ar, reason_en: LABELS.reasons.NO_CAPACITY.en }); continue; }
    placed.slot.used_tons = r2(placed.slot.used_tons + t.tons);
    placed.slot.used_trucks += 1;
    assignments.push({
      operation: t.code, receiver: placed.receiver,
      day: addDays(i.date, placed.dayOffset), slot_start: hhmm(placed.slot.start), slot_end: hhmm(placed.slot.end),
      eta: hhmm(t.eta.minutes), tons: r2(t.tons), late: placed.late,
      state_ar: placed.late ? LABELS.states.LATE.ar : LABELS.states.ON_TIME.ar,
      state_en: placed.late ? LABELS.states.LATE.en : LABELS.states.ON_TIME.en,
      _sort: placed.dayOffset * 1440 + placed.slot.start,
    });
  }
  assignments.sort((a, b) => (a._sort - b._sort) || a.receiver.localeCompare(b.receiver) || a.operation.localeCompare(b.operation));
  return {
    date: i.date || null,
    assignments: assignments.map(({ _sort, ...rest }) => rest),
    unscheduled,
    late: assignments.filter((a) => a.late).map((a) => a.operation),
    totals: { trips: queue.length, planned: assignments.length, unplanned: unscheduled.length, late: assignments.filter((a) => a.late).length },
  };
}
// ---------- جزء القاعدة ----------
let D = null;
const db = () => (D || (D = require('./db')));
const STAFF_ROLES = ['operations', 'ops_mgr', 'admin', 'executive'];
const canPlan = (u) => !!u && STAFF_ROLES.indexOf(String(u.role || '')) >= 0;
let ready = false;
function ensure() {
  if (ready) return;
  db();
  D.db.exec(`CREATE TABLE IF NOT EXISTS unload_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL, operation TEXT NOT NULL, receiver TEXT, slot_start TEXT, slot_end TEXT,
    eta TEXT, tons REAL, late INTEGER DEFAULT 0, status TEXT, at TEXT, by TEXT)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS unload_plans_day ON unload_plans(day, receiver)'); } catch (e) { console.error('unloadplan index: ' + (e && e.message)); }
  ready = true;
}
// نقلات في الطريق/متحمّلة ولسه ما اترحّلتش: بناخد آخر تحميل وزمن الطريق التقديري من المدة القياسية
function pendingTrips(day, transitHours) {
  const th = num(transitHours, 6);
  const sql = `SELECT op.code, COALESCE(op.tons, o.tons, 0) AS tons,
      COALESCE(op.load_done_at,'') AS load_done_at, COALESCE(op.start_date,'') AS day,
      COALESCE(o.client,'') AS receiver
    FROM operations op LEFT JOIN offers o ON o.code = op.offer
    WHERE COALESCE(op.status,'') IN ('تم التحميل','في الطريق')
      AND COALESCE(op.unload_done_at,'') = ''
      AND (? = '' OR COALESCE(op.start_date,'') = ?)`;
  try {
    return D.db.prepare(sql).all(String(day || ''), String(day || '')).map((r) => ({
      code: r.code, tons: num(r.tons, 0), receiver: r.receiver,
      load_end_at: String(r.load_done_at || '').slice(11, 16), transit_hours: th,
    }));
  } catch (e) { console.error('unloadplan pending: ' + (e && e.message)); return []; }
}
function receiversFromSettings() {
  try { const s = D.getSettings() || {}; if (Array.isArray(s.unload_receivers) && s.unload_receivers.length) return s.unload_receivers; } catch (e) { console.error('unloadplan receivers: ' + (e && e.message)); }
  return [];
}
async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'unloadplan') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canPlan(u)) throw forbid('تخطيط التفريغ للتشغيل أو الإدارة');
  if (p[1] === 'board' && method === 'GET') {
    const url = new URL('http://x' + String(req.url || ''));
    const day = url.searchParams.get('date') || '';
    const rows = pendingTrips(day, url.searchParams.get('transit_hours'));
    return send(res, 200, { date: day, trips: rows.length, receivers: receiversFromSettings(), rows }), true;
  }
  if (p[1] === 'plan' && method === 'POST') {
    const body = (await readBody(req, 60000)) || {};
    const day = String(body.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw bad('اكتب التاريخ بصيغة YYYY-MM-DD');
    const trips = Array.isArray(body.trips) && body.trips.length ? body.trips : pendingTrips(day, body.transit_hours);
    const plan = planUnloads({ date: day, trips, receivers: Array.isArray(body.receivers) && body.receivers.length ? body.receivers : receiversFromSettings(), defaults: body.defaults });
    if (body.save === true) {
      const at = new Date().toISOString();
      D.tx(() => {
        D.db.prepare('DELETE FROM unload_plans WHERE day=?').run(day);
        for (const a of plan.assignments) {
          D.db.prepare('INSERT INTO unload_plans (day, operation, receiver, slot_start, slot_end, eta, tons, late, status, at, by) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
            .run(a.day, a.operation, a.receiver, a.slot_start, a.slot_end, a.eta, a.tons, a.late ? 1 : 0, a.late ? 'LATE' : 'ON_TIME', at, u.username || '');
        }
      });
      D.audit(u.username, 'unloadplan_save', 'unload_plans', day, { planned: plan.assignments.length, late: plan.totals.late });
    }
    return send(res, 200, plan), true;
  }
  if (p[1] === 'saved' && method === 'GET' && p[2]) {
    const rows = D.db.prepare('SELECT * FROM unload_plans WHERE day=? ORDER BY slot_start').all(String(p[2]));
    return send(res, 200, { date: p[2], count: rows.length, rows }), true;
  }
  return false;
}
module.exports = { LABELS, minutesOf, hhmm, addDays, etaOf, slotsOf, planUnloads, pendingTrips, ensure, route, canPlan };
