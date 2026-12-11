-- Diziel live schema (dumped from production sqlite_master on 2026-12-11)
-- source: ~/ops-data/app.db (read-only) — tables, indexes, views, triggers
PRAGMA foreign_keys=OFF;

CREATE TABLE account_delete_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, party TEXT, status TEXT, note TEXT, at TEXT);

CREATE TABLE activities (id INTEGER PRIMARY KEY AUTOINCREMENT, ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT, note TEXT, remind_at TEXT, remind_to INTEGER, done INTEGER NOT NULL DEFAULT 0, done_at TEXT, done_by TEXT, notified_at TEXT, created_at TEXT, created_by_id INTEGER, created_by TEXT);

CREATE TABLE admin_grants (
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

CREATE TABLE "advisor_deadlines" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "item_name" TEXT,"category" TEXT,"due_date" TEXT,"notes" TEXT,"status" TEXT,"notified_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE advisors(
  code TEXT PRIMARY KEY,         -- AD-01
  name TEXT NOT NULL,
  specialty TEXT,                -- قانوني | ضرائب | IT | تأمين | ...
  kind TEXT,                     -- شخص | مكتب | داخلي
  contact TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  note TEXT, created_at TEXT
, real_name TEXT);

CREATE TABLE agent_alias(
    agent_key TEXT PRIMARY KEY,
    layout_id TEXT NOT NULL,
    note TEXT,
    created_at TEXT,
    created_by TEXT
  );

CREATE TABLE agent_changes (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, party TEXT, from_agent TEXT, to_agent TEXT, reason TEXT, status TEXT, created_at TEXT, agent_reason TEXT, agent_at TEXT, admin_reason TEXT, decided_at TEXT, decided_by TEXT);

CREATE TABLE agent_owner_links (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, party TEXT, initiated_by TEXT, status TEXT, note TEXT, created_at TEXT, decided_at TEXT, decided_by TEXT);

CREATE TABLE agent_payouts (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, amount REAL NOT NULL, date TEXT NOT NULL, note TEXT, by TEXT, by_name TEXT, at TEXT);

CREATE TABLE agent_status(
    agent_key TEXT PRIMARY KEY,
    name_ar TEXT,
    role TEXT,
    state TEXT,
    current_task TEXT,
    last_heartbeat TEXT,
    updated_by TEXT,
    updated_at TEXT
  , state_label TEXT);

CREATE TABLE agent_todos(
    agent_key TEXT,
    todo_id TEXT,
    title TEXT,
    status TEXT,
    owner TEXT,
    updated_at TEXT
  );

CREATE TABLE agent_truck_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, party TEXT, data TEXT, status TEXT, truck TEXT, reason TEXT, created_at TEXT, decided_at TEXT);

CREATE TABLE agents (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, user_id INTEGER, name TEXT NOT NULL, phone TEXT, area TEXT, track TEXT, status TEXT NOT NULL, reg_fee REAL, trip_pct REAL, join_date TEXT, notes TEXT, created_at TEXT, created_by TEXT, "license_no" TEXT, "license_issue" TEXT, "license_exp" TEXT, own_party TEXT);

CREATE TABLE alert_seen (user_id INTEGER NOT NULL, key TEXT NOT NULL, seen_at TEXT, PRIMARY KEY (user_id, key));

CREATE TABLE api_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, key_id INTEGER, key_name TEXT, endpoint TEXT, method TEXT, status INTEGER, latency_ms INTEGER, ip TEXT, request_id TEXT, detail TEXT);

CREATE TABLE api_hook_log (id INTEGER PRIMARY KEY AUTOINCREMENT, hook INTEGER NOT NULL, event TEXT, at TEXT, status INTEGER, attempts INTEGER, error TEXT, duration_ms INTEGER);

CREATE TABLE api_hooks (id INTEGER PRIMARY KEY AUTOINCREMENT, key_id INTEGER NOT NULL, url TEXT NOT NULL, secret TEXT NOT NULL, events TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, created_by TEXT, last_at TEXT, last_status INTEGER, last_error TEXT, fails INTEGER NOT NULL DEFAULT 0);

CREATE TABLE api_idem (key_id INTEGER NOT NULL, idem_key TEXT NOT NULL, endpoint TEXT, response TEXT, at TEXT, PRIMARY KEY (key_id, idem_key));

CREATE TABLE api_keys (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, prefix TEXT NOT NULL, hash TEXT UNIQUE NOT NULL, side TEXT NOT NULL DEFAULT 'client', party TEXT NOT NULL, scopes TEXT NOT NULL DEFAULT '[]', rate_limit INTEGER, ip_allow TEXT, status TEXT NOT NULL DEFAULT 'active', approved_by TEXT, approved_at TEXT, expires_at TEXT, revoked_at TEXT, revoked_by TEXT, created_at TEXT NOT NULL, created_by TEXT, last_used_at TEXT, use_count INTEGER NOT NULL DEFAULT 0);

CREATE TABLE app_items(id INTEGER PRIMARY KEY AUTOINCREMENT, app_key TEXT NOT NULL, src TEXT NOT NULL, ref TEXT NOT NULL, note TEXT, added_by TEXT, added_at TEXT, UNIQUE(app_key,src,ref));

CREATE TABLE app_stages(id INTEGER PRIMARY KEY AUTOINCREMENT, app TEXT NOT NULL, stage_no INTEGER NOT NULL, stage_name TEXT NOT NULL, status TEXT, note TEXT, updated_at TEXT, UNIQUE(app,stage_no));

CREATE TABLE apps(key TEXT PRIMARY KEY, name TEXT NOT NULL, owner_agent TEXT, owner_human TEXT, project_code TEXT, status TEXT DEFAULT 'نشط', created_at TEXT, updated_at TEXT);

CREATE TABLE archived (ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, at TEXT, by TEXT, PRIMARY KEY (ref_e, ref_code));

CREATE TABLE attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT, expiry TEXT, review TEXT, review_by TEXT, review_at TEXT, review_note TEXT, "issued_at" TEXT);

CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT, ip TEXT);

CREATE TABLE auto_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, rule TEXT NOT NULL, ok INTEGER, sent INTEGER DEFAULT 0, detail TEXT, test INTEGER DEFAULT 0);

CREATE TABLE auto_rules (key TEXT PRIMARY KEY, cfg TEXT, last_slot TEXT, last_run TEXT, last_ok INTEGER, last_msg TEXT);

CREATE TABLE auto_sent (rule TEXT NOT NULL, ref TEXT NOT NULL, at TEXT, PRIMARY KEY(rule, ref));

CREATE TABLE backup_auto (id INTEGER PRIMARY KEY CHECK (id=1), enabled INTEGER NOT NULL DEFAULT 0, pw_enc TEXT, set_by TEXT, set_at TEXT, last_day TEXT, last_at TEXT, last_ok INTEGER, last_note TEXT, verify_ok INTEGER, verify_at TEXT, verify_note TEXT, last_success_at TEXT, last_tick_at TEXT, last_attempt_at TEXT);

CREATE TABLE backup_last_saved (id INTEGER PRIMARY KEY CHECK (id=1), name TEXT, folder TEXT, bytes INTEGER, sha TEXT, verified INTEGER, at TEXT, by TEXT);

CREATE TABLE backup_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, user TEXT, dest TEXT NOT NULL, bytes INTEGER, sha TEXT, ok INTEGER NOT NULL, note TEXT, name TEXT, counts TEXT, place TEXT, fp TEXT);

CREATE TABLE blocked_devices (user_id INTEGER NOT NULL, did TEXT NOT NULL, label TEXT, blocked_at INTEGER NOT NULL, blocked_by TEXT, PRIMARY KEY(user_id, did));

CREATE TABLE bol_confirms (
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

CREATE TABLE bol_counters (
    key TEXT PRIMARY KEY,                 -- bol:YYYY | seal
    val INTEGER NOT NULL
  );

CREATE TABLE bol_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT NOT NULL, version INTEGER NOT NULL, decision TEXT NOT NULL, reason TEXT, user_id INTEGER, username TEXT, party TEXT, at TEXT NOT NULL, UNIQUE(bol_no, version));

CREATE TABLE bol_pay_links (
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

CREATE TABLE bol_payments (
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

CREATE TABLE bol_signatures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL REFERENCES bols(id),
    version INTEGER NOT NULL,             -- التوقيع على إصدار بعينه
    role TEXT NOT NULL,                   -- shipper | driver | receiver
    signer_name TEXT NOT NULL,
    method TEXT NOT NULL,                 -- email_code | driver_app
    signed_at TEXT NOT NULL,
    UNIQUE(bol_id, version, role)
  );

CREATE TABLE bol_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL REFERENCES bols(id),
    version INTEGER NOT NULL,
    change_note TEXT NOT NULL,            -- وصف التغيير: «تصاريح 0 ← 500»
    changed_by TEXT NOT NULL,
    changed_at TEXT NOT NULL
  );

CREATE TABLE bols (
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
  , valid_until TEXT, issue_mode TEXT, stall_stage TEXT, stall_reason TEXT);

CREATE TABLE car_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, category TEXT, amount REAL, date TEXT, note TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT);

CREATE TABLE cargo_safety (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name_ar TEXT NOT NULL, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0);

CREATE TABLE cargo_trailers (cargo TEXT NOT NULL, trailer TEXT NOT NULL, PRIMARY KEY (cargo, trailer));

CREATE TABLE cargo_trucks (cargo TEXT NOT NULL, truck TEXT NOT NULL, PRIMARY KEY(cargo,truck));

CREATE TABLE cargo_types (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name_ar TEXT NOT NULL, name_en TEXT, descr TEXT, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);

CREATE TABLE cash_plan_items (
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

CREATE TABLE cash_plan_scenarios (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, params TEXT, created_at TEXT, created_by TEXT);

CREATE TABLE cash_plan_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT, payload TEXT, created_at TEXT, created_by TEXT);

CREATE TABLE chain_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, kind TEXT NOT NULL, truck TEXT, trailer TEXT, driver TEXT, agent TEXT, from_value TEXT, to_value TEXT, reason TEXT, decided_by TEXT, decision_role TEXT, note TEXT, created_at TEXT);

CREATE TABLE chat_history (id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, text TEXT NOT NULL, at TEXT);

CREATE TABLE check_rules (rule_key TEXT PRIMARY KEY, name TEXT NOT NULL, cond TEXT NOT NULL, tbl TEXT, field TEXT, reason TEXT NOT NULL, severity TEXT NOT NULL DEFAULT 'red', active INTEGER NOT NULL DEFAULT 1, updated_at TEXT);

CREATE TABLE chg_tmp(id integer primary key, username text, old_role text, new_role text);

CREATE TABLE client_addresses (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, label TEXT, line TEXT NOT NULL, city TEXT, notes TEXT, is_default INTEGER DEFAULT 0, created_at TEXT NOT NULL);

CREATE TABLE client_cargo_types (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(party_code, name));

CREATE TABLE client_contracts (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, kind TEXT NOT NULL, trucks_count INTEGER, truck_type TEXT, duration TEXT, from_place TEXT, to_place TEXT, cargo TEXT, quantities TEXT, company TEXT, notes TEXT, status TEXT NOT NULL, price REAL, price_cur TEXT, price_note TEXT, price_by TEXT, price_at TEXT, created_at TEXT NOT NULL, qty_type TEXT, qty_value REAL, qty_unit TEXT, start_date TEXT, end_date TEXT, terms_json TEXT, terms_text TEXT, pay_method TEXT, pay_days INTEGER, price_basis TEXT, price_total REAL, valid_until TEXT, ops_terms TEXT, contract_no TEXT, veh_body TEXT, veh_tons REAL, veh_axles INTEGER, veh_dims TEXT, veh_reqs TEXT, late_fee_pct REAL DEFAULT 1, template_id INTEGER, clause_votes TEXT, clause_at TEXT, ins_type TEXT, cargo_value REAL, ins_rate REAL, ins_premium REAL, total_price REAL, "decided_at" TEXT, "pay_terms" TEXT, "advance_pct" REAL);

CREATE TABLE client_credits (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, amount REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP', bol_id INTEGER, bol_no TEXT, ref TEXT, source TEXT, created_at TEXT NOT NULL);

CREATE TABLE client_pay_methods (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, kind TEXT NOT NULL, label TEXT, details TEXT, is_default INTEGER DEFAULT 0, created_at TEXT NOT NULL);

CREATE TABLE client_places (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, label TEXT, name TEXT, addr TEXT, lat REAL, lng REAL, uses INTEGER DEFAULT 1, created_at TEXT NOT NULL, last_used TEXT NOT NULL, pinned INTEGER DEFAULT 0, city TEXT, notes TEXT, is_default INTEGER DEFAULT 0);

CREATE TABLE client_social_checks (party_code TEXT NOT NULL, network TEXT NOT NULL, url TEXT NOT NULL, status TEXT NOT NULL, note TEXT, checked_at TEXT NOT NULL, PRIMARY KEY(party_code, network));

CREATE TABLE comments (id INTEGER PRIMARY KEY AUTOINCREMENT, ref_e TEXT NOT NULL, ref_code TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT, created_by_id INTEGER, created_by TEXT);

CREATE TABLE company_docs(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, number TEXT, extra TEXT, expiry TEXT, state TEXT, sort INTEGER DEFAULT 0);

CREATE TABLE contract_templates (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, terms_json TEXT NOT NULL, is_default INTEGER DEFAULT 0, active INTEGER DEFAULT 1, note TEXT, created_by TEXT, created_at TEXT, updated_at TEXT, kind TEXT);

CREATE TABLE "custody" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"operation" TEXT,"side" TEXT,"amount" REAL,"method" TEXT,"received_by" TEXT,"doc_no" TEXT,"notes" TEXT,"review" TEXT,"reported_by" TEXT,"review_by" TEXT,"review_at" TEXT,"review_note" TEXT,"void" TEXT,"void_reason" TEXT,"void_by" TEXT,"void_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);

CREATE TABLE dash_ctx (
  id INTEGER PRIMARY KEY CHECK (id=1),
  actor TEXT NOT NULL DEFAULT 'system'
);

CREATE TABLE dash_events (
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

CREATE TABLE dash_gaps (
  code TEXT PRIMARY KEY,
  gap TEXT NOT NULL,
  prover TEXT NOT NULL DEFAULT '',
  evidence TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE "dash_items" (
  code TEXT PRIMARY KEY, title TEXT NOT NULL, section TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('شغال','مفتوح','موقوف على طرف خارجي','موقوف على قرار محمد','خلص')),
  owner TEXT NOT NULL CHECK (owner IN ('المالك','كلود','وكيل الحسابات والتحصيل','وكيل التطبيق','وكيل النشر والتشغيل','غرفة العمليات','وكيل التوثيق والمعايير','وكيل القانون والعقود','وكيل الأمن والجهات الخارجية')),
  evidence_url TEXT NOT NULL DEFAULT '', evidence_opened TEXT NOT NULL DEFAULT '', standard_code TEXT NOT NULL DEFAULT '',
  source_note TEXT NOT NULL DEFAULT '', needed TEXT NOT NULL DEFAULT '', due_date TEXT NOT NULL DEFAULT '',
  is_external INTEGER NOT NULL DEFAULT 0 CHECK (is_external IN (0,1)), last_update TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT, reviewed_at TEXT, review_evidence TEXT,
  legacy_no_review INTEGER NOT NULL DEFAULT 0 CHECK (legacy_no_review IN (0,1)),
  executor TEXT NOT NULL DEFAULT '',
  has_link INTEGER GENERATED ALWAYS AS (CASE WHEN evidence_url LIKE 'http%' THEN 1 ELSE 0 END) VIRTUAL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, evidence_type TEXT, verification_method TEXT,
  CHECK (status <> 'خلص' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND review_evidence IS NOT NULL) OR legacy_no_review = 1)
);

CREATE TABLE dash_standards (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE dec_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, dec_code TEXT NOT NULL, kind TEXT NOT NULL, title TEXT, url TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, note TEXT, by TEXT, at TEXT);

CREATE TABLE dec_tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, dec_code TEXT NOT NULL, task_code TEXT NOT NULL, at TEXT, by TEXT, UNIQUE(dec_code, task_code));

CREATE TABLE demo_hidden (entity TEXT NOT NULL, code TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 1, by TEXT, at TEXT, PRIMARY KEY(entity,code));

CREATE TABLE demo_pref (username TEXT PRIMARY KEY, on_ INTEGER NOT NULL DEFAULT 0, at TEXT);

CREATE TABLE dept_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, subject TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, details TEXT, status TEXT NOT NULL, decided_on TEXT, by TEXT, updated_at TEXT, created_at TEXT, pct_set INTEGER NOT NULL DEFAULT 0, pct INTEGER NOT NULL DEFAULT 0);

CREATE TABLE dept_staff (dept TEXT NOT NULL, username TEXT NOT NULL, level TEXT NOT NULL, p_add INTEGER NOT NULL DEFAULT 0, p_edit INTEGER NOT NULL DEFAULT 0, p_del INTEGER NOT NULL DEFAULT 0, p_dec INTEGER NOT NULL DEFAULT 0, set_by TEXT, set_at TEXT, PRIMARY KEY(dept, username));

CREATE TABLE dev_defects (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, details TEXT, severity TEXT NOT NULL, status TEXT NOT NULL, screen TEXT, plan_id INTEGER, resolution TEXT, reported_by TEXT, reported_at TEXT, updated_by TEXT, updated_at TEXT, resolved_at TEXT, kind TEXT, owner TEXT);

CREATE TABLE dev_doc_files (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id INTEGER NOT NULL, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, by TEXT, at TEXT);

CREATE TABLE dev_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, link TEXT, note TEXT, role TEXT NOT NULL DEFAULT 'all', updated_by TEXT, updated_at TEXT, created_at TEXT, pct INTEGER NOT NULL DEFAULT 0, pct_set INTEGER NOT NULL DEFAULT 0);

CREATE TABLE dev_plan (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, status TEXT NOT NULL, pct INTEGER NOT NULL DEFAULT 0, pct_set INTEGER NOT NULL DEFAULT 0, owner TEXT, owner_kind TEXT, note TEXT, ref TEXT, updated_by TEXT, updated_at TEXT, created_at TEXT, phase INTEGER NOT NULL DEFAULT 0, deployed_at TEXT, plan_id INTEGER NOT NULL DEFAULT 1, dept TEXT, doc_status TEXT, doc_by TEXT, doc_at TEXT, doc_expert TEXT, doc_note TEXT, depends_on TEXT, due TEXT, gate TEXT, pr_rev REAL, pr_legal REAL, pr_dep REAL, pr_eff REAL, pr_spd REAL, pr_total REAL, pr_why TEXT, pr_at TEXT, owner_code TEXT, advisor_code TEXT, app_key TEXT, channel TEXT, mkt_msg TEXT, landing INTEGER DEFAULT 0, p4 INTEGER, p4_why TEXT);

CREATE TABLE dev_plan_hist (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, at TEXT NOT NULL, by TEXT, action TEXT NOT NULL, field TEXT, before TEXT, after TEXT, decision_id INTEGER, decision_txt TEXT);

CREATE TABLE dev_plan_log (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER NOT NULL, at TEXT NOT NULL, by TEXT, action TEXT NOT NULL, ver INTEGER, detail TEXT, reason TEXT, decision_id INTEGER, decision_txt TEXT, snapshot TEXT);

CREATE TABLE dev_plan_phases (plan_id INTEGER NOT NULL, no INTEGER NOT NULL, name TEXT NOT NULL, PRIMARY KEY(plan_id, no));

CREATE TABLE dev_plan_proof (id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT, url TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, review_status TEXT NOT NULL DEFAULT 'بانتظار المراجعة', review_by TEXT, review_at TEXT, review_note TEXT, by TEXT, at TEXT, item_ref TEXT);

CREATE TABLE dev_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT NOT NULL, dept TEXT, note TEXT, created_by TEXT, created_at TEXT, frozen INTEGER NOT NULL DEFAULT 0, frozen_ver TEXT, frozen_at TEXT, frozen_by TEXT, freeze_mode TEXT NOT NULL DEFAULT 'scope', owner TEXT);

CREATE TABLE device_locs (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  did     TEXT,
  lat     REAL NOT NULL,
  lng     REAL NOT NULL,
  acc     REAL,
  ts      INTEGER NOT NULL,
  ip      TEXT
);

CREATE TABLE device_platforms (user_id INTEGER NOT NULL, platform TEXT NOT NULL, did TEXT, ua TEXT, first_seen INTEGER, last_seen INTEGER, n INTEGER DEFAULT 1, PRIMARY KEY(user_id, platform));

CREATE TABLE docstore_tokens (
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

CREATE TABLE document_access (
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

CREATE TABLE document_access_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 request_id INTEGER,
 user_id INTEGER NOT NULL,
 role TEXT NOT NULL,
 attachment_id INTEGER,
 owner_ref TEXT,
 action TEXT NOT NULL CHECK(action IN ('requested','approved','rejected','viewed','denied','expired','revoked','uploaded','corrupt')),
 platform TEXT,
 ip TEXT,
 ts TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE document_access_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 operation_id INTEGER NOT NULL,
 attachment_id INTEGER NOT NULL REFERENCES attachments(id),
 doc_kind TEXT NOT NULL,
 requester_id INTEGER NOT NULL,
 requester_role TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(length(trim(reason))>0),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','revoked')),
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 decided_by INTEGER, decided_at TEXT, decision_note TEXT,
 expires_at TEXT,
 revoked_by INTEGER, revoked_at TEXT
);

CREATE TABLE document_favorites (
  doc_id INTEGER NOT NULL,
  username TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (doc_id, username)
);

CREATE TABLE document_fields (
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

CREATE TABLE document_sections (
  key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  roles TEXT NOT NULL,
  upload_roles TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 99
);

CREATE TABLE document_suggestions (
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

CREATE TABLE document_variants (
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

CREATE TABLE documents (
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
, orig_stored TEXT, orig_sha256 TEXT, orig_size INTEGER, orig_mime TEXT, orig_ext TEXT, orig_name TEXT, "review" TEXT, "review_by" TEXT, "review_at" TEXT, "review_note" TEXT);

CREATE TABLE driver_code_seq(n INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT);

CREATE TABLE driver_contacts (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, operation TEXT NOT NULL, driver TEXT, driver_code TEXT, party TEXT, user_id INTEGER, username TEXT, channel TEXT NOT NULL, ip TEXT, ua TEXT);

CREATE TABLE driver_invites (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT, agent TEXT, driver TEXT NOT NULL, status TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT, decided_at TEXT);

CREATE TABLE driver_links (id INTEGER PRIMARY KEY AUTOINCREMENT, driver TEXT NOT NULL, truck TEXT NOT NULL, party TEXT, status TEXT NOT NULL, note TEXT, requested_by TEXT, requested_at TEXT, decided_by TEXT, decided_at TEXT, ended_by TEXT, ended_at TEXT, end_reason TEXT);

CREATE TABLE "driver_moves" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"driver" TEXT,"from_supplier" TEXT,"to_supplier" TEXT,"by" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE driver_unlinks (id INTEGER PRIMARY KEY AUTOINCREMENT, link INTEGER NOT NULL, by_side TEXT NOT NULL, by_user TEXT, reason TEXT, status TEXT NOT NULL, admin_needed INTEGER NOT NULL DEFAULT 0, decided_by TEXT, decided_at TEXT, decision_note TEXT, created_at TEXT);

CREATE TABLE driver_verify_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, driver TEXT, at TEXT NOT NULL,
    lat REAL, lon REAL, selfie TEXT, face_ref TEXT, matched TEXT, by_user TEXT, note TEXT, "selfie_doc" TEXT, "face_ref_doc" TEXT);

CREATE TABLE "drivers" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"national_id" TEXT,"phone" TEXT,"phone2" TEXT,"license_no" TEXT,"license_class" TEXT,"license_exp" TEXT,"supplier" TEXT,"agent" TEXT,"status" TEXT,"join_date" TEXT,"address" TEXT,"notes" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, user_id INTEGER, driver_code TEXT, display_handle TEXT, is_archived INTEGER DEFAULT 0, face_ref TEXT, face_ref_at TEXT, face_ref_by TEXT, acquired_by TEXT, acquired_source TEXT, acquired_at TEXT, acquired_by_user TEXT, face_ref_doc TEXT, face_ref_approved TEXT, face_ref_note TEXT, "id_is_placeholder" INTEGER DEFAULT 0);

CREATE TABLE dz_exec_tasks(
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

CREATE TABLE dz_installment_intents(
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

CREATE TABLE dz_installment_lines(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL REFERENCES dz_installments(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    amount REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'due',
    paid_at TEXT,
    UNIQUE(plan_id, seq)
  );

CREATE TABLE dz_installments(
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

CREATE TABLE dz_request_events(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES dz_requests(id) ON DELETE CASCADE,
      at TEXT NOT NULL,
      actor TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'note',
      from_status TEXT,
      to_status TEXT,
      note TEXT NOT NULL DEFAULT ''
    );

CREATE TABLE dz_requests(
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
    , plan_lines TEXT NOT NULL DEFAULT '[]');

CREATE TABLE dz_social_links(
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

CREATE TABLE "employees" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"role" TEXT,"phone" TEXT,"status" TEXT,"notes" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, "national_id" TEXT, "id_is_placeholder" INTEGER DEFAULT 0);

CREATE TABLE "expenses" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"category" TEXT,"amount" REAL,"method" TEXT,"payee" TEXT,"truck" TEXT,"details" TEXT,"status" TEXT,"requested_by" TEXT,"decided_by" TEXT,"decided_at" TEXT,"decision_note" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "ref_no" TEXT, "pay_proof" TEXT, "pay_by" TEXT, "pay_at" TEXT);

CREATE TABLE external_trips (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, by_party TEXT, start_date TEXT, price REAL, status TEXT, created_at TEXT);

CREATE TABLE feature_advisor(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  feature_code TEXT NOT NULL,
  advisor_code TEXT NOT NULL,
  stance TEXT, opinion TEXT, source TEXT, at TEXT, by TEXT
);

CREATE TABLE feature_proofs(id INTEGER PRIMARY KEY AUTOINCREMENT, feature_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT, url TEXT, note TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, by TEXT, at TEXT);

CREATE TABLE features(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT NOT NULL, area TEXT, status TEXT, audience TEXT, pain TEXT, benefit TEXT, pitch TEXT, edge TEXT, screen_url TEXT, sort INTEGER DEFAULT 100, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT, rival TEXT, rival_note TEXT);

CREATE TABLE file_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, name TEXT NOT NULL, kind TEXT, status TEXT, version TEXT, note TEXT, created_by TEXT, updated_at TEXT);

CREATE TABLE file_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, label TEXT NOT NULL, descr TEXT, sort INTEGER DEFAULT 100, auto INTEGER DEFAULT 0, created_by TEXT, updated_at TEXT);

CREATE TABLE fin_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, tbl TEXT NOT NULL, op TEXT NOT NULL, ref TEXT, amount REAL, party TEXT, review TEXT, extra TEXT);

CREATE TABLE fin_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  decided_by TEXT NOT NULL,
  decided_at TEXT NOT NULL,
  scope TEXT NOT NULL,
  decision TEXT NOT NULL,
  applied_by TEXT,
  applied_at TEXT,
  note TEXT
);

CREATE TABLE fin_permits (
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

CREATE TABLE fuel_alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, akey TEXT UNIQUE, truck TEXT, type TEXT NOT NULL, reason TEXT, value REAL, threshold REAL, state TEXT NOT NULL DEFAULT 'مفتوح', seen_by TEXT, seen_at TEXT, created_at TEXT);

CREATE TABLE fuel_allocations (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, month TEXT NOT NULL, amount REAL, liters REAL, consumed REAL, created_at TEXT);

CREATE TABLE fuel_cards (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL UNIQUE, nfc_serial TEXT, install_code TEXT, status TEXT, tank_l REAL, l_per_100 REAL, created_at TEXT, updated_at TEXT);

CREATE TABLE fuel_fills (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT NOT NULL, truck TEXT NOT NULL, driver TEXT, operation TEXT, station TEXT, station_lat REAL, station_lng REAL, liters REAL NOT NULL, price REAL NOT NULL, total REAL NOT NULL, odometer REAL, off_network INTEGER NOT NULL DEFAULT 0, petro_ref TEXT, source TEXT NOT NULL DEFAULT 'يدوي', match_state TEXT, expense_code TEXT, photo_id INTEGER, note TEXT, created_by TEXT, created_at TEXT);

CREATE TABLE fuel_limits (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL UNIQUE, period TEXT, amount_limit REAL, liter_limit REAL, per_fill_limit REAL, fills_per_day REAL, work_days TEXT, carry_over INTEGER, created_at TEXT, updated_at TEXT);

CREATE TABLE fuel_statements (id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT NOT NULL, truck TEXT NOT NULL, driver TEXT, liters REAL, egp REAL, km REAL, l_per_100 REAL, prev_egp REAL, created_at TEXT);

CREATE TABLE fuel_topups (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT NOT NULL, amount REAL NOT NULL, method TEXT, transfer_ref TEXT, bank_confirmed_by TEXT, confirmed_at TEXT, note TEXT, created_by TEXT, created_at TEXT, state TEXT);

CREATE TABLE fuel_wallets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, balance REAL NOT NULL DEFAULT 0, balance_at TEXT, total_topup REAL NOT NULL DEFAULT 0, total_spend REAL NOT NULL DEFAULT 0, alert_min REAL, price REAL, note TEXT, created_at TEXT, updated_at TEXT);

CREATE TABLE fx_rates (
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

CREATE TABLE geo_cache (key TEXT PRIMARY KEY, at INTEGER, payload TEXT);

CREATE TABLE geo_places (id INTEGER PRIMARY KEY AUTOINCREMENT, name_ar TEXT, name_en TEXT, kind TEXT, lat REAL, lng REAL, region TEXT);

CREATE TABLE guide_events (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, event TEXT NOT NULL, step_id TEXT, role TEXT, ts TEXT NOT NULL);

CREATE TABLE guide_steps (id TEXT PRIMARY KEY, role TEXT NOT NULL, stage TEXT, ord INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, media_id TEXT, action_url TEXT, completion_event TEXT);

CREATE TABLE hr_adjust (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, month TEXT NOT NULL, date TEXT, kind TEXT NOT NULL, amount REAL NOT NULL, note TEXT, payroll INTEGER, created_at TEXT, created_by TEXT);

CREATE TABLE hr_assign (emp TEXT PRIMARY KEY, shift_id INTEGER, site_ids TEXT);

CREATE TABLE hr_attendance (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, username TEXT, day TEXT NOT NULL, in_at TEXT NOT NULL, in_lat REAL, in_lng REAL, in_acc REAL, out_at TEXT, out_lat REAL, out_lng REAL, out_acc REAL, note TEXT, site_id INTEGER, site_name TEXT, shift_id INTEGER, shift_name TEXT, late_min INTEGER, in_dist INTEGER, early_min INTEGER);

CREATE TABLE hr_leaves (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, kind TEXT NOT NULL, from_date TEXT NOT NULL, to_date TEXT NOT NULL, days REAL NOT NULL, reason TEXT, status TEXT NOT NULL, requested_by TEXT, created_at TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT);

CREATE TABLE hr_pay (emp TEXT PRIMARY KEY, salary REAL, comm_basis TEXT, comm_pct REAL, comm_fixed REAL, leave_days REAL, hire_date TEXT, updated_at TEXT, updated_by TEXT);

CREATE TABLE hr_payroll (id INTEGER PRIMARY KEY AUTOINCREMENT, emp TEXT NOT NULL, month TEXT NOT NULL, salary REAL, commission REAL, bonus REAL, deductions REAL, advances REAL, unpaid_days REAL, unpaid_amt REAL, net REAL, detail TEXT, status TEXT NOT NULL, posted_by TEXT, posted_at TEXT, void_by TEXT, void_at TEXT, void_note TEXT, expense TEXT);

CREATE TABLE hr_shifts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, start_t TEXT NOT NULL, end_t TEXT NOT NULL, grace INTEGER NOT NULL DEFAULT 15, active INTEGER NOT NULL DEFAULT 1);

CREATE TABLE hr_sites (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, radius INTEGER NOT NULL DEFAULT 150, active INTEGER NOT NULL DEFAULT 1);

CREATE TABLE "incidents" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"type" TEXT,"severity" TEXT,"status" TEXT,"title" TEXT,"operation" TEXT,"party" TEXT,"details" TEXT,"claim" REAL,"owner" TEXT,"resolution" TEXT,"reported_by" TEXT,"closed_by" TEXT,"closed_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, "lat" TEXT, "lng" TEXT);

CREATE TABLE incomplete_followups(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, code TEXT, note TEXT, at TEXT, by_user TEXT);

CREATE TABLE incomplete_resumed(kind TEXT, code TEXT, at TEXT, by_user TEXT, PRIMARY KEY(kind, code));

CREATE TABLE info_class(        -- تصنيف خريطة المعلومات
  type_key TEXT PRIMARY KEY,     -- مفتاح النوع من infoMap
  cls TEXT NOT NULL DEFAULT 'داخلي',  -- عام | داخلي | سري
  roles TEXT,                    -- JSON array للأدوار المسموح لها
  updated_at TEXT, updated_by TEXT
);

CREATE TABLE "installment_offers" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "provider" TEXT,"method" TEXT,"tenor_months" REAL,"fee_pct" REAL,"calc_method" TEXT,"late_fee_pct" REAL,"late_fee_grace" REAL,"active" TEXT,"source_note" TEXT,"valid_from" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE "installment_plans" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "customer" TEXT,"customer_name" TEXT,"offer" TEXT,"provider" TEXT,"method" TEXT,"tenor_months" REAL,"fee_pct" REAL,"calc_method" TEXT,"late_fee_pct" REAL,"late_fee_grace" REAL,"cash_amount" REAL,"deposit_amount" REAL,"deposit_at" TEXT,"deposit_by" TEXT,"financed_amount" REAL,"financed_total" REAL,"monthly_amount" REAL,"due_day" REAL,"first_due" TEXT,"operation" TEXT,"invoice_no" TEXT,"status" TEXT,"activated_by" TEXT,"activated_at" TEXT,"cancel_reason" TEXT,"cancelled_by" TEXT,"cancelled_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE installment_schedule (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan TEXT NOT NULL, seq INTEGER NOT NULL, due_date TEXT NOT NULL,
    amount REAL NOT NULL, paid_at TEXT, paid_amount REAL,
    late_fee REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'مستحق', paid_by TEXT,
    UNIQUE (plan, seq));

CREATE TABLE instinct_files(
      id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER, name TEXT NOT NULL, mime TEXT,
      size INTEGER NOT NULL DEFAULT 0, stored TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT);

CREATE TABLE "interactions" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"party" TEXT,"lead" TEXT,"type" TEXT,"topic" TEXT,"outcome" TEXT,"summary" TEXT,"next_action" TEXT,"next_date" TEXT,"by" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);

CREATE TABLE invite_campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, kind TEXT, count INTEGER, created_by TEXT, created_at TEXT);

CREATE TABLE invite_links (code TEXT PRIMARY KEY, campaign_id INTEGER, kind TEXT, created_at TEXT, signup_id INTEGER, user_id INTEGER, phone TEXT, signup_at TEXT, recipient TEXT);

CREATE TABLE invite_sends (id INTEGER PRIMARY KEY AUTOINCREMENT, link_code TEXT, campaign_id INTEGER, day TEXT, marked_by TEXT, marked_at TEXT);

CREATE TABLE landing_files (snap_id INTEGER NOT NULL, name TEXT NOT NULL, size INTEGER, sha TEXT, mtime TEXT);

CREATE TABLE landing_snaps (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, by TEXT, kind TEXT NOT NULL, files INTEGER, bytes INTEGER, sha TEXT, name TEXT, note TEXT, psha TEXT);

CREATE TABLE "leads" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"contact" TEXT,"phone" TEXT,"email" TEXT,"stage" TEXT,"source" TEXT,"tag" TEXT,"expected_trucks" REAL,"expected_value" REAL,"sales_emp" TEXT,"address" TEXT,"reason" TEXT,"client" TEXT,"notes" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_archived INTEGER DEFAULT 0);

CREATE TABLE "ledger" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"type" TEXT,"party" TEXT,"operation" TEXT,"offer" TEXT,"doc_no" TEXT,"net" REAL,"currency" TEXT,"vat_rate" REAL,"wht_base" REAL,"wht_rate" REAL,"method" TEXT,"ref_no" TEXT,"merged" TEXT,"notes" TEXT,"void" TEXT,"void_reason" TEXT,"void_by" TEXT,"void_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "pay_proof" TEXT, "pay_by" TEXT, "pay_at" TEXT, "review" TEXT, "review_by" TEXT, "review_at" TEXT, "review_note" TEXT, corrects_month TEXT, correction_note TEXT);

CREATE TABLE legal_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, audience TEXT NOT NULL DEFAULT "all", version INTEGER NOT NULL DEFAULT 1, title TEXT, body TEXT, status TEXT NOT NULL DEFAULT "draft", required INTEGER NOT NULL DEFAULT 1, note TEXT, created_by TEXT, created_at TEXT, published_by TEXT, published_at TEXT);

CREATE TABLE lic_alert_log(sig TEXT PRIMARY KEY, at TEXT);

CREATE TABLE lic_services (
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
);

CREATE TABLE lic_settings (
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

CREATE TABLE license_alert_log (
    day TEXT NOT NULL, kind TEXT NOT NULL, code TEXT NOT NULL, field TEXT, days INTEGER, exp TEXT, level TEXT, at TEXT NOT NULL,
    PRIMARY KEY (day, kind, code, field));

CREATE TABLE login_otp (user_id INTEGER PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL, csalt TEXT, nonce TEXT);

CREATE TABLE nlog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  ref_kind TEXT,
  ref_no TEXT,
  actor TEXT,
  at TEXT NOT NULL
);

CREATE TABLE notif_prefs (user_id INTEGER NOT NULL, type TEXT NOT NULL, on_ INTEGER NOT NULL DEFAULT 1, updated_at TEXT, PRIMARY KEY(user_id,type));

CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT, url TEXT, tag TEXT, at TEXT NOT NULL, read_at TEXT, kind TEXT, ref_type TEXT, ref_code TEXT);

CREATE TABLE offer_prices (id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, price REAL NOT NULL, side TEXT NOT NULL, channel TEXT, reason TEXT, final INTEGER DEFAULT 0, by TEXT, by_name TEXT, at TEXT);

CREATE TABLE "offers" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"client" TEXT,"lead" TEXT,"from_place" TEXT,"to_place" TEXT,"cargo" TEXT,"tons" REAL,"trucks_needed" REAL,"calc" TEXT,"qty_plan" REAL,"unit_price" REAL,"bill_cycle" TEXT,"price" REAL,"price_reason" TEXT,"price_channel" TEXT,"quote_commission" REAL,"market" TEXT,"market_at" TEXT,"currency" TEXT,"s_currency" TEXT,"comm_currency" TEXT,"deal" TEXT,"det_on" TEXT,"det_free_load" REAL,"det_free_unload" REAL,"det_rate" REAL,"det_rate_s" REAL,"det_free_load_s" REAL,"det_free_unload_s" REAL,"has_custody" TEXT,"custody_hint" REAL,"need_waybill" TEXT,"status" TEXT,"reason" TEXT,"notes" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "truck_type" TEXT, "sales_quote" TEXT, "channel" TEXT, pay_method TEXT, pickup_mode TEXT, pickup_at TEXT, max_load REAL, project TEXT, country TEXT, customs_port TEXT, from_lat REAL, from_lng REAL, to_lat REAL, to_lng REAL, truck_desc TEXT, cargo_codes TEXT, cargo_safety TEXT, trip_days REAL, permit_req TEXT, permit_type TEXT, permit_no TEXT, permit_exp TEXT, safety_tools TEXT, pricing_state TEXT, counter_price REAL, price_hint REAL, permit_cargo_auth TEXT, "from_desc" TEXT, "to_desc" TEXT, "distance_km" REAL, "distance_kind" TEXT, "temp_req" TEXT, "trailer_len" REAL, "ins_type" TEXT, "cargo_value" REAL, "pay_terms" TEXT, "advance_pct" REAL, "credit_days" REAL, weight_kg TEXT, pieces TEXT, pallets TEXT, price_basis TEXT, special_terms TEXT, excl_items TEXT, missing_data TEXT, unit TEXT, cargo_l TEXT, cargo_w TEXT, cargo_h TEXT, cargo_overhang TEXT, custody_amount REAL, settle_amount REAL, pay_notes TEXT, pay_due_date TEXT, credit_kind TEXT, expense_bearer TEXT, "det_bearer" TEXT, unload_papers TEXT, unload_papers_addr TEXT, unload_papers_cost REAL, is_archived INTEGER DEFAULT 0, "weigh_tol" REAL, "ops_owner" TEXT, "ops_claimed_at" TEXT);

CREATE TABLE op_agent (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE, agent TEXT, party TEXT, pct REAL, status TEXT, reason TEXT, created_at TEXT, decided_at TEXT, set_by TEXT);

CREATE TABLE op_stage_events(id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, stage INTEGER NOT NULL, event_at TEXT NOT NULL, recorded_at TEXT NOT NULL, by_user TEXT, by_role TEXT, reason TEXT, approx INTEGER DEFAULT 0, lat REAL, lng REAL, void INTEGER DEFAULT 0);

CREATE TABLE open_decisions (id TEXT PRIMARY KEY, answer TEXT, note TEXT, decided_at TEXT, decided_by TEXT);

CREATE TABLE open_items (id INTEGER PRIMARY KEY, payload TEXT, updated_at TEXT, updated_by TEXT);

CREATE TABLE "operations" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "offer" TEXT,"start_date" TEXT,"driver" TEXT,"truck" TEXT,"broker" TEXT,"calc" TEXT,"qty_plan" REAL,"tons" REAL,"bill_cycle" TEXT,"s_calc" TEXT,"qty_review" TEXT,"qty_by" TEXT,"qty_at" TEXT,"qty_review_by" TEXT,"qty_review_at" TEXT,"qty_review_note" TEXT,"cargo" TEXT,"trailer_code" TEXT,"company_permit" TEXT,"contractor_permit" TEXT,"c_cur" TEXT,"k_cur" TEXT,"c_rate" REAL,"c_overnight" REAL,"c_det_rate" REAL,"c_road" REAL,"commission" REAL,"commission_pct" REAL,"c_class" TEXT,"c_vat_rate" REAL,"c_vat" TEXT,"c_vat_by" TEXT,"c_vat_at" TEXT,"c_office" REAL,"s_cur" TEXT,"s_rate" REAL,"s_overnight" REAL,"s_det_rate" REAL,"s_road" REAL,"s_tip" REAL,"s_office" REAL,"det_on" TEXT,"det_free_load" REAL,"det_free_unload" REAL,"det_free_load_s" REAL,"det_free_unload_s" REAL,"det_load_days" REAL,"det_unload_days" REAL,"det_note" TEXT,"det_review" TEXT,"det_by" TEXT,"det_at" TEXT,"det_review_by" TEXT,"det_review_at" TEXT,"det_review_note" TEXT,"other_costs" REAL,"status" TEXT,"delivery_date" TEXT,"client_ok" TEXT,"client_ok_at" TEXT,"client_ok_note" TEXT,"on_time" TEXT,"issue" TEXT,"cancel_reason" TEXT,"settled" TEXT,"settled_by" TEXT,"settled_at" TEXT,"defer_reason" TEXT,"defer_at" TEXT,"defer_by" TEXT,"spay_defer_reason" TEXT,"spay_defer_at" TEXT,"spay_defer_by" TEXT,"has_custody" TEXT,"custody_hint" REAL,"custody_confirms" TEXT,"need_waybill" TEXT,"waybill_status" TEXT,"load_weight" REAL,"unload_weight" REAL,"notes" TEXT,"supplier_snap" TEXT,"owner1_snap" TEXT,"owner2_snap" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "ins_company" TEXT, "ins_price" REAL, "ins_cost" REAL, "from_place_id" TEXT, "to_place_id" TEXT, "det_kind" TEXT, "det_kind_reason" TEXT, "det_load_hours" REAL, "det_unload_hours" REAL, "det_hours_amt" REAL, "det_hours_c_amt" REAL, "det_hours_nights" REAL, "det_hours_cfg" TEXT, "det_hours_s_cur" TEXT, "det_hours_c_cur" TEXT, "det_client" TEXT, "det_client_by" TEXT, "det_client_at" TEXT, "det_client_note" TEXT, "channel" TEXT, receiver_name TEXT, receiver_phone TEXT, receiver_contact TEXT, owner_ok TEXT, owner_ok_at TEXT, owner_ok_by TEXT, owner_ok_note TEXT, driver_ok TEXT, driver_ok_at TEXT, driver_ok_by TEXT, driver_ok_note TEXT, client_ok_by TEXT, is_archived INTEGER DEFAULT 0, assigned_at TEXT, assigned_by TEXT, km_loaded REAL, km_empty REAL, "weigh_state" TEXT, "weigh_tol" REAL, "weigh_requested_at" TEXT, "weigh_client" TEXT, "weigh_client_at" TEXT, "weigh_client_by" TEXT, "weigh_client_note" TEXT, "weigh_ops" TEXT, "weigh_ops_at" TEXT, "weigh_ops_by" TEXT, "weigh_ops_note" TEXT, "weigh_auto_at" TEXT, "weigh_skip" TEXT, "weigh_skip_at" TEXT, "weigh_skip_by" TEXT, "weigh_verify_open" INTEGER, "weigh_on" INTEGER, "weigh_on_at" TEXT, "weigh_on_by" TEXT, "weigh_on_note" TEXT, "load_units" INTEGER, "unload_units" INTEGER, "weigh_basis" TEXT, "paper_waybill_status" TEXT, "settle_client_ok" TEXT, "settle_client_at" TEXT, "settle_client_by" TEXT, "settle_client_note" TEXT, "distance_km" REAL, "trip_hours" REAL, "cancel_fee" REAL, "load_arrived_at" TEXT, "load_arrived_lat" REAL, "load_arrived_lng" REAL, "load_done_at" TEXT, "agreed_price" REAL, "agreed_reason" TEXT, "agreed_note" TEXT, "assigned_source" TEXT);

CREATE TABLE owner_accounts (username TEXT PRIMARY KEY, decision_txt TEXT, set_by TEXT, at TEXT);

CREATE TABLE owner_pay_accounts(id INTEGER PRIMARY KEY AUTOINCREMENT, owner_code TEXT, label TEXT, bank TEXT, account_no TEXT, iban TEXT, active INTEGER DEFAULT 1, approved_by TEXT, approved_at TEXT, created_by TEXT, created_at TEXT, changed_by TEXT, changed_at TEXT);

CREATE TABLE owner_pay_accounts_log(id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER, owner_code TEXT, action TEXT, by_user TEXT, at TEXT, detail TEXT);

CREATE TABLE "parties" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"type" TEXT,"phone" TEXT,"phone2" TEXT,"address" TEXT,"national_id" TEXT,"tax_no" TEXT,"contact" TEXT,"reg_date" TEXT,"status" TEXT,"sales_emp" TEXT,"tax_class" TEXT,"credit_limit" REAL,"credit_days" REAL,"patience" REAL,"tier" TEXT,"notes" TEXT,"agent" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "det_profile_c" TEXT, supplier_class TEXT, transport_license TEXT, commercial_reg TEXT, social TEXT, "trusted" TEXT, "telegram_chat_id" TEXT, is_archived INTEGER DEFAULT 0, acquired_by TEXT, acquired_source TEXT, acquired_at TEXT, acquired_by_user TEXT, transport_license_exp TEXT);

CREATE TABLE partner_grants (
  user_id INTEGER PRIMARY KEY,
  sections TEXT NOT NULL DEFAULT '{}',
  sensitive TEXT NOT NULL DEFAULT '{}',
  fin_manage INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  suspended INTEGER NOT NULL DEFAULT 0,
  granted_by TEXT,
  updated_at INTEGER
);

CREATE TABLE pay_channels (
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

CREATE TABLE period_locks(month TEXT PRIMARY KEY, locked_by TEXT, locked_at TEXT, note TEXT);

CREATE TABLE person_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        person_code TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_code TEXT NOT NULL,
        role TEXT,
        created_at TEXT NOT NULL,
        UNIQUE(entity_type, entity_code)
    );

CREATE TABLE persons (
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

CREATE TABLE phone_verify (user_id INTEGER PRIMARY KEY, phone TEXT NOT NULL, hash TEXT, expires INTEGER, attempts INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'requested', req_count INTEGER NOT NULL DEFAULT 1, req_window INTEGER NOT NULL, requested_at INTEGER NOT NULL, generated_at INTEGER, generated_by TEXT, sent_at INTEGER, sent_by TEXT, used_at INTEGER);

CREATE TABLE place_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, place TEXT NOT NULL, kind TEXT, number TEXT, issuer TEXT, issued_at TEXT, expires_at TEXT, name TEXT NOT NULL, mime TEXT, size INTEGER, stored TEXT NOT NULL, note TEXT, created_at TEXT, created_by TEXT);

CREATE TABLE places (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, kind TEXT, lat REAL, lng REAL, addr_desc TEXT, contact_name TEXT, contact_phone TEXT, work_hours TEXT, notes TEXT, active INTEGER DEFAULT 1, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, det_profile TEXT, "site_type" TEXT, "region" TEXT);

CREATE TABLE plan_advisor(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  advisor_code TEXT NOT NULL,
  stance TEXT,                   -- موافق | تحفظ | مرفوض | بانتظار
  opinion TEXT,
  source TEXT,                   -- ملف أو رقم رسالة
  at TEXT, by TEXT
);

CREATE TABLE plan_feature(
  item_id INTEGER NOT NULL,
  feature_code TEXT NOT NULL,    -- features.code (FM-xx)
  link_state TEXT NOT NULL DEFAULT 'مؤكد', -- مؤكد | مقترح
  created_at TEXT, created_by TEXT,
  PRIMARY KEY(item_id,feature_code)
);

CREATE TABLE plan_reviews(       -- مراجعة البوست/القناة على 3 مراحل
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  stage TEXT NOT NULL,           -- pre (قبل الصياغة) | post (بعد الصياغة) | pub (بعد النشر)
  status TEXT NOT NULL DEFAULT 'لسه',  -- لسه | شغال | معتمد | مرفوض
  by TEXT, at TEXT, note TEXT,
  UNIQUE(item_id,stage)
);

CREATE TABLE plan_steps(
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

CREATE TABLE plan_weights(
  k TEXT PRIMARY KEY,            -- revenue | legal | deps | effort | speed
  w REAL NOT NULL,               -- الوزن من 10
  label TEXT,
  updated_at TEXT, updated_by TEXT
);

CREATE TABLE pod_codes(op_code TEXT PRIMARY KEY, hash TEXT NOT NULL, salt TEXT NOT NULL, issued_at TEXT NOT NULL, expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used_at TEXT, issued_by TEXT);

CREATE TABLE pod_exceptions(op_code TEXT PRIMARY KEY, reason TEXT NOT NULL, granted_by TEXT NOT NULL, granted_at TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'المالك');

CREATE TABLE prayer_sent (user_id INTEGER NOT NULL, day TEXT NOT NULL, ev TEXT NOT NULL, at TEXT, PRIMARY KEY(user_id, day, ev));

CREATE TABLE price_list_items (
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

CREATE TABLE price_lists (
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

CREATE TABLE price_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, side TEXT NOT NULL, kind TEXT NOT NULL, party TEXT, party_name TEXT, offer TEXT, ref TEXT, from_place TEXT, to_place TEXT, cargo TEXT, tons REAL, trucks INTEGER, price REAL NOT NULL, basis TEXT, per_truck REAL, per_ton REAL, via TEXT, by TEXT, final INTEGER DEFAULT 0, currency TEXT, truck TEXT);

CREATE TABLE "projects" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "name" TEXT,"manager" TEXT,"status" TEXT,"due" TEXT,"details" TEXT,"created_by_name" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, client TEXT);

CREATE TABLE public_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT, name TEXT, phone TEXT, type TEXT, operation TEXT, place TEXT, details TEXT, status TEXT, note TEXT, incident_code TEXT, ip TEXT, ua TEXT, created_at TEXT, reviewed_by TEXT, reviewed_at TEXT);

CREATE TABLE push_keys (id INTEGER PRIMARY KEY, public TEXT NOT NULL, private TEXT NOT NULL, created_at TEXT);

CREATE TABLE push_subs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, endpoint TEXT UNIQUE NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, ua TEXT, created_at TEXT, last_ok TEXT, last_err TEXT, fails INTEGER DEFAULT 0);

CREATE TABLE push_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token TEXT UNIQUE NOT NULL, platform TEXT, ua TEXT, created_at TEXT, last_ok TEXT, last_err TEXT, fails INTEGER DEFAULT 0);

CREATE TABLE pw_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, pid INTEGER, ip TEXT, user_id INTEGER, username TEXT, old_prefix TEXT, new_prefix TEXT, salt_changed INTEGER, src TEXT);

CREATE TABLE pw_email_req (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, email TEXT NOT NULL, phone TEXT, ip TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', decided_by TEXT, decided_at TEXT);

CREATE TABLE pw_reset (user_id INTEGER PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL, req_count INTEGER NOT NULL DEFAULT 1, req_window INTEGER NOT NULL, verified INTEGER NOT NULL DEFAULT 0, rtoken TEXT, "csalt" TEXT);

CREATE TABLE rec_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, asked_by TEXT, client TEXT, cargo TEXT, tons REAL, from_place TEXT, to_place TEXT, trucks_count INTEGER, no_result_reason TEXT, chosen TEXT, no_choice_reason TEXT, decided_at TEXT, note TEXT);

CREATE TABLE registered_devices (user_id INTEGER NOT NULL, did TEXT NOT NULL, label TEXT, ua TEXT, ip TEXT, first_seen INTEGER, last_seen INTEGER, status TEXT NOT NULL DEFAULT 'approved', approved_by TEXT, approved_at INTEGER, confirmed INTEGER NOT NULL DEFAULT 0, confirmed_at INTEGER, attempts INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(user_id, did));

CREATE TABLE "rent_bills" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"operation" TEXT,"from_date" TEXT,"to_date" TEXT,"qty" REAL,"c_rate" REAL,"vat" TEXT,"vat_by" TEXT,"vat_at" TEXT,"s_rate" REAL,"doc_no" TEXT,"notes" TEXT,"review" TEXT,"reported_by" TEXT,"review_by" TEXT,"review_at" TEXT,"review_note" TEXT,"void" TEXT,"void_reason" TEXT,"void_by" TEXT,"void_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0);

CREATE TABLE repair_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, date TEXT, workshop TEXT, description TEXT, amount REAL, status TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0);

CREATE TABLE request_expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, offer_code TEXT, kind TEXT, bearer TEXT, amount REAL, created_at TEXT);

CREATE TABLE room_files(
      id INTEGER PRIMARY KEY AUTOINCREMENT, folder INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL,
      mime TEXT, size INTEGER NOT NULL DEFAULT 0, stored TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, created_by TEXT);

CREATE TABLE room_folders(
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, parent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, created_by TEXT);

CREATE TABLE room_grants(
      username TEXT PRIMARY KEY, user_id INTEGER, granted_by TEXT, at TEXT NOT NULL);

CREATE TABLE room_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL, target TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '', ip TEXT);

CREATE TABLE room_notes(
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT);

CREATE TABLE sales_places (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT, created_by TEXT, UNIQUE(kind, name));

CREATE TABLE sales_quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, no TEXT UNIQUE, brand TEXT NOT NULL, status TEXT NOT NULL, client TEXT, client_name TEXT NOT NULL, client_en TEXT, attn TEXT, date TEXT, validity INTEGER, cover1 TEXT, cover2 TEXT, lead_text TEXT, letter TEXT, terms TEXT, note TEXT, subtitle TEXT, lines TEXT NOT NULL, reason TEXT,
      created_at TEXT, created_by TEXT, created_name TEXT, updated_at TEXT, issued_at TEXT, issued_by TEXT, decided_at TEXT, decided_by TEXT, lead TEXT, info TEXT, offers TEXT, converted_at TEXT, converted_by TEXT, archived_at TEXT, archived_by TEXT);

CREATE TABLE saved_filters (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, entity TEXT NOT NULL, name TEXT NOT NULL, query TEXT NOT NULL, created_at TEXT, shared_role TEXT, owner_name TEXT);

CREATE TABLE sec_confirm (k TEXT PRIMARY KEY, by TEXT, at TEXT, note TEXT);

CREATE TABLE sec_platforms (id TEXT PRIMARY KEY, label TEXT NOT NULL, required INTEGER NOT NULL DEFAULT 1, sort INTEGER DEFAULT 100, hint TEXT);

CREATE TABLE secret_access_log(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, by TEXT, at TEXT, action TEXT, note TEXT
);

CREATE TABLE secrets_registry(  -- الأسرار: موجود/مش موجود + آخر استخدام
  name TEXT PRIMARY KEY,
  kind TEXT,                     -- keystore | token | password | api_key
  present INTEGER NOT NULL DEFAULT 0,
  where_stored TEXT,             -- vault | server-file | db-encrypted
  last_used_by TEXT, last_used_at TEXT,
  note TEXT, updated_at TEXT
, cls TEXT DEFAULT 'سري', enc INTEGER DEFAULT 0);

CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL, did TEXT, ua TEXT, ip TEXT, created INTEGER, last_seen INTEGER);

CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);

CREATE TABLE "shortages" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"status" TEXT,"operation" TEXT,"qty" REAL,"details" TEXT,"claim" REAL,"c_amount" REAL,"s_amount" REAL,"requested_by" TEXT,"decided_by" TEXT,"decided_at" TEXT,"decision_note" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE signup_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, signup_id INTEGER NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL, note TEXT, stored TEXT, name TEXT, mime TEXT, size INTEGER, uploaded_at TEXT, decided_by TEXT, decided_at TEXT, requested_by TEXT, requested_at TEXT, optional INTEGER);

CREATE TABLE signup_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, signup_id INTEGER NOT NULL, from_place TEXT NOT NULL, to_place TEXT NOT NULL, cargo TEXT, tons REAL, trucks_needed INTEGER, notes TEXT, created_at TEXT, offer TEXT, status TEXT);

CREATE TABLE signups (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, phone TEXT, contact TEXT, address TEXT, note TEXT, trucks_count INTEGER, status TEXT NOT NULL, created_at TEXT, decided_by TEXT, decided_at TEXT, reason TEXT, ref TEXT, ip TEXT, agent TEXT, is_test INTEGER NOT NULL DEFAULT 0, marketing_ok INTEGER DEFAULT 0, marketing_at TEXT, client_class TEXT, src_channel TEXT, referrer TEXT, utm TEXT, heard_from TEXT, supplier_class TEXT, email TEXT, no_account INTEGER);

CREATE TABLE site_events (day TEXT NOT NULL, ev TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, ev));

CREATE TABLE suggestions (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT, party TEXT, party_name TEXT,
  kind TEXT, title TEXT, details TEXT, status TEXT, owner TEXT, response TEXT, responded_at TEXT, created_by TEXT, created_at TEXT, updated_at TEXT);

CREATE TABLE "supplier_change_requests" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "truck" TEXT,"new_supplier" TEXT,"reason" TEXT,"old_supplier" TEXT,"status" TEXT,"decided_by" TEXT,"decided_at" TEXT,"requested_by" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE supplier_quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, offer TEXT NOT NULL, supplier TEXT NOT NULL, status TEXT NOT NULL, note_out TEXT, deadline TEXT, requested_by TEXT, requested_name TEXT, requested_at TEXT, reminders INTEGER DEFAULT 0, reminded_at TEXT, seen_at TEXT,
      price REAL, basis TEXT, trucks INTEGER, available_date TEXT, note TEXT, replied_at TEXT, updated_at TEXT, replied_by TEXT, via TEXT, rounds INTEGER DEFAULT 0, history TEXT, decided_by TEXT, decided_at TEXT, decision_note TEXT, client_price REAL, commission_pct REAL, take INTEGER, accepted_at TEXT, accepted_via TEXT, cancel_until TEXT, withdrawn_at TEXT, withdraw_note TEXT, client_notified_at TEXT, client_notified_by TEXT, target REAL, target_at TEXT, target_by TEXT, agreed INTEGER DEFAULT 0, confirm_at TEXT, confirm_by TEXT, lapsed_at TEXT, valid_until TEXT, client_counter REAL, counter_at TEXT, client_remind_at TEXT);

CREATE TABLE sys_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, decided_on TEXT NOT NULL, msg_no TEXT, source TEXT NOT NULL, title TEXT NOT NULL UNIQUE, details TEXT, area TEXT, patch TEXT, status TEXT NOT NULL DEFAULT 'ساري', superseded_by INTEGER, created_by TEXT, created_at TEXT, code TEXT, decider TEXT, impact TEXT, lifecycle TEXT, parent_code TEXT, entry_type TEXT DEFAULT 'قرار جديد', amend_reason TEXT);

CREATE TABLE sys_flags (k TEXT PRIMARY KEY, v TEXT, by_user TEXT, at TEXT, note TEXT);

CREATE TABLE "tasks" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "title" TEXT,"project" TEXT,"assignee" TEXT,"due" TEXT,"priority" TEXT,"status" TEXT,"needs_approval" TEXT,"related" TEXT,"details" TEXT,"result" TEXT,"requested_by" TEXT,"done_at" TEXT,"approved_by" TEXT,"approved_at" TEXT,"approval_note" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, kind TEXT, plan_item TEXT, plan_label TEXT, link_state TEXT, "place_id" TEXT, "scope" TEXT, "operation" TEXT, "party" TEXT, "proof_url" TEXT, "proof_at" TEXT, "reject_reason" TEXT, auto_key TEXT);

CREATE TABLE "tax_payments" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "date" TEXT,"kind" TEXT,"period" TEXT,"amount" REAL,"currency" TEXT,"method" TEXT,"ref_no" TEXT,"notes" TEXT,"void" TEXT,"void_reason" TEXT,"void_by" TEXT,"void_at" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, review TEXT, review_by TEXT, review_at TEXT, review_note TEXT);

CREATE TABLE test_creds (username TEXT PRIMARY KEY, password TEXT, role TEXT, name TEXT, note TEXT, status TEXT NOT NULL DEFAULT 'active', updated_by TEXT, updated_at INTEGER);

CREATE TABLE track_links (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, operation TEXT NOT NULL, created_at TEXT, created_by TEXT, revoked INTEGER DEFAULT 0, first_at TEXT, last_at TEXT, wtoken TEXT);

CREATE TABLE track_points (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, acc REAL, speed REAL, ts INTEGER NOT NULL, unverified INTEGER DEFAULT 0);

CREATE TABLE trailer_types (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name_ar TEXT NOT NULL, name_en TEXT, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT, "descr" TEXT);

CREATE TABLE "trailers" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "plate" TEXT,"type" TEXT,"status" TEXT,"supplier" TEXT,"owner" TEXT,"tons" REAL,"axles" REAL,"chassis" TEXT,"year" REAL,"len_m" REAL,"width_m" REAL,"height_m" REAL,"license_exp" TEXT,"insurance_exp" TEXT,"notes" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT);

CREATE TABLE trip_chat (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    username TEXT NOT NULL,
    role TEXT NOT NULL,
    body TEXT NOT NULL,
    redacted INTEGER NOT NULL DEFAULT 0,
    quick INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'msg', group_id INTEGER NOT NULL DEFAULT 0, "lat" REAL, "lng" REAL, "label" TEXT);

CREATE TABLE trip_chat_files (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, op TEXT NOT NULL, stored TEXT NOT NULL, thumb TEXT, mime TEXT, size INTEGER, created_at TEXT NOT NULL, "dur" REAL);

CREATE TABLE trip_chat_grants (op TEXT NOT NULL, user_id INTEGER NOT NULL, by_user TEXT, at TEXT, PRIMARY KEY(op, user_id));

CREATE TABLE trip_chat_group_members (group_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role TEXT NOT NULL, added_at TEXT NOT NULL, PRIMARY KEY(group_id, user_id));

CREATE TABLE trip_chat_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, name TEXT NOT NULL, created_by INTEGER NOT NULL, created_at TEXT NOT NULL, closed_at TEXT, kind TEXT NOT NULL DEFAULT 'custom');

CREATE TABLE trip_chat_read (op TEXT NOT NULL, user_id INTEGER NOT NULL, last_id INTEGER NOT NULL DEFAULT 0, at TEXT, PRIMARY KEY(op, user_id));

CREATE TABLE trip_chat_seen (chat_id INTEGER NOT NULL, op TEXT NOT NULL, user_id INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY(chat_id, user_id));

CREATE TABLE trip_ratings ( id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, side TEXT NOT NULL, rater_code TEXT NOT NULL, ratee_side TEXT NOT NULL, ratee_code TEXT NOT NULL, stars INTEGER NOT NULL, tags TEXT, note TEXT, created_at TEXT NOT NULL, updated_at TEXT, edits INTEGER NOT NULL DEFAULT 0, user_id INTEGER, username TEXT, ip TEXT, ua TEXT, case_code TEXT, hidden INTEGER NOT NULL DEFAULT 0, UNIQUE(operation, side) );

CREATE TABLE truck_agents (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, agent TEXT, party TEXT, status TEXT, created_at TEXT, decided_at TEXT);

CREATE TABLE "trucks" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, "head_plate" TEXT,"trailer" TEXT,"type" TEXT,"status" TEXT,"brand" TEXT,"model" TEXT,"year" REAL,"color" TEXT,"chassis" TEXT,"motor" TEXT,"tons" REAL,"axles" REAL,"len_m" REAL,"width_m" REAL,"height_m" REAL,"owner1" TEXT,"owner2" TEXT,"supplier" TEXT,"ops_emp" TEXT,"license_unit" TEXT,"head_exp" TEXT,"insurance_exp" TEXT,"gps" TEXT,"gps_no" TEXT,"join_date" TEXT,"notes" TEXT,"approval" TEXT,"approval_by" TEXT,"approval_at" TEXT,"approval_note" TEXT,"source" TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, updated_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, "eq_salab" REAL, "eq_tarp" REAL, "eq_chains" REAL, "agent" TEXT, "body_type" TEXT, "base_place" TEXT, "traffic_dept" TEXT, "license_start" TEXT, "license_owner_name" TEXT, "poa_state" TEXT, "cool_brand" TEXT, "cool_no" TEXT, "work_areas" TEXT, "safety" TEXT, "owner_phone" TEXT, "owner_name" TEXT, is_archived INTEGER DEFAULT 0, "expense_cap" REAL, "plate_needs_review" INTEGER);

CREATE TABLE trusted_devices (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, fp TEXT NOT NULL, expires INTEGER NOT NULL);

CREATE TABLE ui_lists (key TEXT PRIMARY KEY, title TEXT, items TEXT NOT NULL, updated_at TEXT);

CREATE TABLE user_guide_state (user_id INTEGER NOT NULL, role TEXT NOT NULL, step_id TEXT NOT NULL, status TEXT NOT NULL, updated_at TEXT, PRIMARY KEY (user_id, role, step_id));

CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, name TEXT, role TEXT NOT NULL, salt TEXT, hash TEXT, active INTEGER DEFAULT 1, employee TEXT, created_at TEXT, totp_secret TEXT, totp_enabled INTEGER DEFAULT 0, totp_recovery TEXT, totp_last INTEGER, party TEXT, perms TEXT, must_change INTEGER DEFAULT 0, last_login TEXT, phone TEXT, email TEXT, google_sub TEXT, prefs TEXT, hr_officer INTEGER DEFAULT 0, twofa_grace TEXT, phone_verified INTEGER NOT NULL DEFAULT 0, pv_grace TEXT, review_account INTEGER DEFAULT 0, person_code TEXT, extra_roles TEXT, email_verified INTEGER NOT NULL DEFAULT 0, twofa_off_at TEXT, twofa_off_by TEXT, twofa_off_reason TEXT, twofa_grace_by TEXT, is_archived INTEGER DEFAULT 0);

CREATE TABLE vault_gate_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, username TEXT, ip TEXT, action TEXT, note TEXT);

CREATE TABLE vault_gate_fails(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, ip TEXT, username TEXT, kind TEXT);

CREATE TABLE vault_gate_sessions(token TEXT PRIMARY KEY, user_id INTEGER, created_at TEXT, expires_at TEXT);

CREATE TABLE weigh_parts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, side TEXT NOT NULL, seq INTEGER,
    gross REAL, tare REAL, net REAL, photo INTEGER, at TEXT, by TEXT, created_at TEXT, "mode" TEXT, "units" INTEGER);

CREATE TABLE weigh_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL UNIQUE, offer TEXT, client TEXT, driver TEXT,
    tol REAL, load_weight REAL, unload_weight REAL, weight_diff REAL, allowed REAL,
    load_photo INTEGER, unload_photo INTEGER, load_at TEXT, unload_at TEXT, load_by TEXT, unload_by TEXT,
    state TEXT NOT NULL DEFAULT '', requested_at TEXT,
    client_decision TEXT, client_at TEXT, client_by TEXT, client_note TEXT,
    ops_decision TEXT, ops_at TEXT, ops_by TEXT, ops_note TEXT, auto_at TEXT,
    created_at TEXT, updated_at TEXT);

CREATE TABLE weigh_verify (
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL,
    note TEXT, status TEXT NOT NULL DEFAULT 'مفتوح', by TEXT, at TEXT,
    decision TEXT, decision_note TEXT, decided_by TEXT, decided_at TEXT);

CREATE INDEX activities_due ON activities(notified_at, remind_at);

CREATE INDEX activities_ref ON activities(ref_e, ref_code);

CREATE INDEX agent_payouts_a ON agent_payouts(agent);

CREATE INDEX agent_todos_key ON agent_todos(agent_key);

CREATE INDEX api_audit_k ON api_audit(key_id, id);

CREATE INDEX api_hook_log_h ON api_hook_log(hook, id);

CREATE INDEX att_ref ON attachments(entity, ref_code);

CREATE INDEX audit_ix ON audit(entity, code);

CREATE UNIQUE INDEX bol_pay_links_token ON bol_pay_links(pay_token);

CREATE INDEX bol_payments_bol  ON bol_payments(bol_id, paid_at);

CREATE INDEX bol_payments_op   ON bol_payments(operation, paid_at);

CREATE INDEX bol_payments_ref  ON bol_payments(ref);

CREATE INDEX cash_plan_items_month ON cash_plan_items(start_month);

CREATE INDEX chain_log_truck ON chain_log(truck);

CREATE INDEX client_credits_party ON client_credits(party_code);

CREATE UNIQUE INDEX client_credits_ref ON client_credits(ref) WHERE ref IS NOT NULL;

CREATE INDEX comments_ref ON comments(ref_e, ref_code);

CREATE INDEX dec_proofs_code ON dec_proofs(dec_code);

CREATE INDEX dev_doc_files_doc ON dev_doc_files(doc_id);

CREATE INDEX dev_plan_hist_item ON dev_plan_hist(item_id, id);

CREATE INDEX dev_plan_proof_plan ON dev_plan_proof(plan_id);

CREATE INDEX device_locs_did ON device_locs(did, ts);

CREATE INDEX device_locs_usr ON device_locs(user_id, ts);

CREATE INDEX document_access_at ON document_access(at);

CREATE INDEX document_access_doc ON document_access(doc_id, id);

CREATE INDEX document_favorites_user ON document_favorites(username, doc_id);

CREATE INDEX documents_at ON documents(uploaded_at);

CREATE INDEX documents_hash ON documents(sha256);

CREATE INDEX documents_section ON documents(section, id);

CREATE INDEX driver_invites_d ON driver_invites(driver, status);

CREATE INDEX driver_links_d ON driver_links(driver, status);

CREATE UNIQUE INDEX driver_links_one_active_driver ON driver_links(driver) WHERE status='active';

CREATE UNIQUE INDEX driver_links_one_active_truck ON driver_links(truck) WHERE status='active';

CREATE INDEX driver_links_t ON driver_links(truck, status);

CREATE INDEX driver_unlinks_l ON driver_unlinks(link, status);

CREATE UNIQUE INDEX drivers_user_uq ON drivers(user_id) WHERE user_id IS NOT NULL;

CREATE INDEX feature_proofs_f ON feature_proofs(feature_id);

CREATE INDEX fin_permits_u ON fin_permits(username, capability, active);

CREATE INDEX guide_events_u ON guide_events(user_id, id);

CREATE INDEX guide_steps_r ON guide_steps(role, ord);

CREATE INDEX hr_adjust_em ON hr_adjust(emp, month);

CREATE INDEX hr_att_em ON hr_attendance(emp, day);

CREATE INDEX hr_leaves_em ON hr_leaves(emp);

CREATE INDEX hr_payroll_em ON hr_payroll(emp, month);

CREATE INDEX idx_aol_agent ON agent_owner_links(agent, status);

CREATE INDEX idx_aol_party ON agent_owner_links(party, status);

CREATE INDEX idx_car_truck ON car_entries(truck, void);

CREATE INDEX idx_dash_events_item ON dash_events(item_code, at);

CREATE INDEX idx_dash_items_ext ON dash_items(is_external);

CREATE INDEX idx_dash_items_owner ON dash_items(owner);

CREATE INDEX idx_dash_items_status ON dash_items(status);

CREATE INDEX idx_dz_exec_tasks_date ON dz_exec_tasks(task_date DESC);

CREATE INDEX idx_dz_exec_tasks_status ON dz_exec_tasks(status);

CREATE INDEX idx_dz_installment_lines_plan ON dz_installment_lines(plan_id, seq);

CREATE INDEX idx_dz_installments_status ON dz_installments(status);

CREATE INDEX idx_dz_request_events_req ON dz_request_events(request_id, id);

CREATE INDEX idx_dz_requests_status ON dz_requests(status);

CREATE INDEX idx_dz_requests_updated ON dz_requests(updated_at DESC);

CREATE INDEX idx_dz_social_user ON dz_social_links(user_key, status);

CREATE INDEX idx_rep_truck ON repair_payments(truck, void);

CREATE INDEX idx_ta_agent ON truck_agents(agent, status);

CREATE INDEX idx_ta_party ON truck_agents(party, status);

CREATE INDEX idx_ta_truck ON truck_agents(truck, status);

CREATE INDEX installment_schedule_due ON installment_schedule(due_date, status);

CREATE INDEX installment_schedule_plan ON installment_schedule(plan, seq);

CREATE INDEX ix_audit_action_at         ON audit(action, at);

CREATE INDEX ix_audit_user_action       ON audit(user, action);

CREATE INDEX ix_dar_status ON document_access_requests(status, expires_at);

CREATE INDEX ix_dev_plan_plan_id        ON dev_plan(plan_id);

CREATE INDEX ix_driver_contacts_op ON driver_contacts(operation);

CREATE INDEX ix_fuel_alerts_state ON fuel_alerts(state);

CREATE INDEX ix_fuel_fills_truck_date ON fuel_fills(truck, date);

CREATE INDEX ix_fx_rates_cur_date ON fx_rates(currency, rate_date);

CREATE INDEX ix_offers_client           ON offers(client);

CREATE INDEX ix_offers_ops_owner ON offers(ops_owner, status);

CREATE INDEX ix_offers_status           ON offers(status);

CREATE INDEX ix_operations_offer        ON operations(offer);

CREATE INDEX ix_person_links_person ON person_links(person_code);

CREATE INDEX ix_persons_phone ON persons(phone);

CREATE INDEX ix_pli_dest ON price_list_items(destination_place);

CREATE INDEX ix_pli_list ON price_list_items(list_id);

CREATE INDEX ix_sessions_user           ON sessions(user_id);

CREATE INDEX ix_supplier_quotes_status  ON supplier_quotes(status);

CREATE INDEX ix_track_links_wtoken      ON track_links(wtoken);

CREATE INDEX ix_trip_chat_files_chat ON trip_chat_files(chat_id);

CREATE INDEX ix_trip_chat_op ON trip_chat(op, id);

CREATE INDEX ix_trip_chat_seen_op ON trip_chat_seen(op, user_id);

CREATE INDEX ix_trip_ratings_op ON trip_ratings(operation);

CREATE INDEX ix_trip_ratings_ratee ON trip_ratings(ratee_side, ratee_code);

CREATE INDEX ix_users_party             ON users(party);

CREATE INDEX ix_users_phone             ON users(phone);

CREATE INDEX ix_users_role_active       ON users(role, active);

CREATE INDEX landing_files_snap ON landing_files(snap_id);

CREATE INDEX ledger_party ON ledger(party);

CREATE INDEX notifications_u ON notifications(user_id, id);

CREATE INDEX notifications_u_read ON notifications(user_id, read_at);

CREATE INDEX notifications_unread ON notifications(user_id, read_at);

CREATE INDEX offer_prices_o ON offer_prices(offer);

CREATE INDEX op_stage_events_op ON op_stage_events(op, stage);

CREATE INDEX ops_start_date ON operations(start_date);

CREATE INDEX ops_status ON operations(status);

CREATE INDEX ops_truck ON operations(truck);

CREATE INDEX pay_channels_owner ON pay_channels(owner_user_id, active);

CREATE UNIQUE INDEX pay_channels_uniq ON pay_channels(owner_user_id, kind, number) WHERE number IS NOT NULL;

CREATE INDEX place_docs_p ON place_docs(place);

CREATE INDEX price_log_side ON price_log(side, id);

CREATE INDEX push_subs_u ON push_subs(user_id);

CREATE INDEX room_files_folder ON room_files(folder);

CREATE INDEX room_log_at ON room_log(at DESC);

CREATE UNIQUE INDEX saved_filters_u ON saved_filters(user_id, entity, name);

CREATE INDEX signup_docs_s ON signup_docs(signup_id);

CREATE INDEX signup_requests_s ON signup_requests(signup_id);

CREATE INDEX signups_user ON signups(user_id);

CREATE INDEX supplier_quotes_o ON supplier_quotes(offer);

CREATE INDEX supplier_quotes_s ON supplier_quotes(supplier);

CREATE UNIQUE INDEX tasks_auto_key ON tasks(auto_key) WHERE auto_key IS NOT NULL;

CREATE INDEX track_links_op ON track_links(operation);

CREATE INDEX track_points_op ON track_points(operation, ts);

CREATE INDEX track_points_ts ON track_points(ts);

CREATE UNIQUE INDEX uq_dar_open ON document_access_requests(requester_id, attachment_id) WHERE status IN ('pending','approved');

CREATE UNIQUE INDEX ux_drivers_display_handle ON drivers(display_handle);

CREATE UNIQUE INDEX ux_drivers_driver_code ON drivers(driver_code);

CREATE UNIQUE INDEX ux_persons_national_id
        ON persons(national_id) WHERE national_id IS NOT NULL AND national_id <> '';

CREATE INDEX weigh_parts_op ON weigh_parts(operation, side);

CREATE VIEW v_fin_by_currency AS
WITH b AS (
  SELECT
    COALESCE(currency_code,'(غير مسجلة)') AS currency_code,
    is_test,
    CASE WHEN COALESCE(void,'')='' AND COALESCE(review,'') NOT IN ('بانتظار الاعتماد','مرفوض') THEN 1 ELSE 0 END AS counted,
    CASE WHEN COALESCE(void,'')='' THEN 0 ELSE 1 END AS is_void,
    net, net_egp, rate_date_used, currency_code AS raw_cur
  FROM v_ledger_unified
)
SELECT
  currency_code,
  is_test,
  COUNT(*) AS n_rows,
  SUM(counted) AS n_counted,
  ROUND(SUM(CASE WHEN counted=1 THEN net ELSE 0 END),2) AS total_original,
  ROUND(SUM(CASE WHEN counted=1 AND net_egp IS NOT NULL THEN net ELSE 0 END),2) AS covered_original,
  ROUND(SUM(CASE WHEN counted=1 AND net_egp IS NULL THEN net ELSE 0 END),2) AS uncovered_original,
  ROUND(SUM(CASE WHEN counted=1 AND net_egp IS NOT NULL THEN net_egp ELSE 0 END),2) AS total_egp,
  SUM(CASE WHEN counted=1 AND net_egp IS NULL THEN 1 ELSE 0 END) AS n_uncovered,
  ROUND(SUM(CASE WHEN is_void=1 THEN net ELSE 0 END),2) AS void_total,
  MIN(CASE WHEN counted=1 AND net_egp IS NOT NULL THEN rate_date_used END) AS first_rate_date,
  MAX(CASE WHEN counted=1 AND net_egp IS NOT NULL THEN rate_date_used END) AS last_rate_date,
  CASE
    WHEN currency_code='(غير مسجلة)' THEN 'عملة غير مسجلة'
    WHEN currency_code='EGP' THEN 'جنيه'
    WHEN SUM(CASE WHEN counted=1 AND net_egp IS NULL THEN 1 ELSE 0 END)=0 THEN 'محوّل بالكامل'
    WHEN SUM(CASE WHEN counted=1 AND net_egp IS NOT NULL THEN 1 ELSE 0 END)=0 THEN 'مفيش سعر مسجل'
    ELSE 'محوّل جزئيًا'
  END AS fx_status,
  CASE WHEN currency_code<>'(غير مسجلة)' AND SUM(CASE WHEN counted=1 AND net_egp IS NULL THEN 1 ELSE 0 END)=0 THEN 1 ELSE 0 END AS included_in_unified
FROM b
GROUP BY currency_code, is_test;

CREATE VIEW v_fin_income_by_currency AS
SELECT
  COALESCE(u.currency_code,'(غير مسجلة)') AS currency_code,
  substr(u.date,1,7) AS month,
  u.type,
  COUNT(*) AS n_rows,
  ROUND(SUM(u.net),2) AS total_original,
  ROUND(SUM(u.net_egp),2) AS total_egp,
  u.fx_status,
  u.is_test
FROM v_ledger_unified u
WHERE COALESCE(u.void,'')=''
GROUP BY COALESCE(u.currency_code,'(غير مسجلة)'), substr(u.date,1,7), u.type, u.fx_status, u.is_test;

CREATE VIEW v_ledger_cur AS
SELECT l.*,
  CASE
    WHEN l.currency IS NULL OR TRIM(l.currency)='' THEN NULL
    WHEN UPPER(TRIM(l.currency)) IN ('EGP','LE','L.E','جنيه','جنية','ج.م','ج.م.') THEN 'EGP'
    ELSE UPPER(TRIM(l.currency))
  END AS currency_code
FROM ledger l;

CREATE VIEW v_ledger_unified AS
SELECT
  v.id, v.code, v.date, v.type, v.party, v.operation, v.offer, v.net, v.currency, v.currency_code,
  v.void, v.is_test, v.review,
  CASE
    WHEN v.currency_code IS NULL THEN NULL
    WHEN v.currency_code = 'EGP' THEN 1.0
    ELSE (SELECT r.rate_to_egp FROM fx_rates r
          WHERE r.currency = v.currency_code AND r.rate_date <= v.date AND r.is_test = v.is_test
          ORDER BY r.rate_date DESC LIMIT 1)
  END AS rate_used,
  CASE
    WHEN v.currency_code IS NULL THEN NULL
    WHEN v.currency_code = 'EGP' THEN v.date
    ELSE (SELECT r.rate_date FROM fx_rates r
          WHERE r.currency = v.currency_code AND r.rate_date <= v.date AND r.is_test = v.is_test
          ORDER BY r.rate_date DESC LIMIT 1)
  END AS rate_date_used,
  CASE
    WHEN v.currency_code IS NULL THEN 'عملة غير مسجلة'
    WHEN v.currency_code = 'EGP' THEN 'جنيه'
    WHEN EXISTS (SELECT 1 FROM fx_rates r WHERE r.currency = v.currency_code AND r.rate_date <= v.date AND r.is_test = v.is_test) THEN 'محوّل بسعر إقفال'
    ELSE 'مفيش سعر مسجل'
  END AS fx_status,
  CASE
    WHEN v.currency_code = 'EGP' THEN v.net
    ELSE v.net * (SELECT r.rate_to_egp FROM fx_rates r
                  WHERE r.currency = v.currency_code AND r.rate_date <= v.date AND r.is_test = v.is_test
                  ORDER BY r.rate_date DESC LIMIT 1)
  END AS net_egp
FROM v_ledger_cur v;

CREATE TRIGGER dal_no_delete BEFORE DELETE ON document_access_log BEGIN SELECT RAISE(ABORT,'append only'); END;

CREATE TRIGGER dal_no_update BEFORE UPDATE ON document_access_log BEGIN SELECT RAISE(ABORT,'append only'); END;

CREATE TRIGGER dash_items_ev_del AFTER DELETE ON dash_items
BEGIN
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  VALUES (strftime('%Y-%m-%dT%H:%M:%SZ','now'), OLD.code, 'delete', NULL, OLD.status, NULL,
          (SELECT actor FROM dash_ctx WHERE id=1), 'row deleted');
END;

CREATE TRIGGER dash_items_ev_ins AFTER INSERT ON dash_items
BEGIN
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  VALUES (strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'create', NULL, NULL, NEW.status,
          (SELECT actor FROM dash_ctx WHERE id=1), 'insert');
END;

CREATE TRIGGER dash_items_ev_upd AFTER UPDATE ON dash_items
BEGIN
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'status', 'status', OLD.status, NEW.status,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.status IS NOT OLD.status;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'owner', 'owner', OLD.owner, NEW.owner,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.owner IS NOT OLD.owner;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'evidence', 'evidence_url', OLD.evidence_url, NEW.evidence_url,
         (SELECT actor FROM dash_ctx WHERE id=1), NULL
  WHERE NEW.evidence_url IS NOT OLD.evidence_url;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'review', 'reviewed_by', OLD.reviewed_by, NEW.reviewed_by,
         (SELECT actor FROM dash_ctx WHERE id=1), NEW.review_evidence
  WHERE NEW.reviewed_by IS NOT OLD.reviewed_by;
  INSERT INTO dash_events (at, item_code, kind, field, from_value, to_value, actor, note)
  SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now'), NEW.code, 'legacy_cleared', 'legacy_no_review', '1', '0',
         (SELECT actor FROM dash_ctx WHERE id=1), 'status changed on legacy row'
  WHERE OLD.legacy_no_review = 1 AND NEW.legacy_no_review = 0;
END;

CREATE TRIGGER dash_items_legacy_off AFTER UPDATE OF status ON dash_items
WHEN OLD.legacy_no_review = 1 AND NEW.status IS NOT OLD.status
BEGIN
  UPDATE dash_items SET legacy_no_review = 0 WHERE code = NEW.code;
END;

CREATE TRIGGER fin_audit_agent_payouts_d AFTER DELETE ON agent_payouts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'agent_payouts','delete',OLD.id,OLD.amount,NULL,NULL,'deleted'); END;

CREATE TRIGGER fin_audit_agent_payouts_i AFTER INSERT ON agent_payouts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'agent_payouts','insert',NEW.id,NEW.amount,NULL,NULL,'insert'); END;

CREATE TRIGGER fin_audit_agent_payouts_u AFTER UPDATE ON agent_payouts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'agent_payouts','update',NEW.id,NEW.amount,NULL,NULL,'update'||''); END;

CREATE TRIGGER fin_audit_bol_payments_d AFTER DELETE ON bol_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'bol_payments','delete',OLD.id,OLD.amount,NULL,OLD.status,'deleted'); END;

CREATE TRIGGER fin_audit_bol_payments_i AFTER INSERT ON bol_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'bol_payments','insert',NEW.id,NEW.amount,NULL,NEW.status,'created_by='||COALESCE(NEW.created_by,'')); END;

CREATE TRIGGER fin_audit_bol_payments_u AFTER UPDATE ON bol_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'bol_payments','update',NEW.id,NEW.amount,NULL,NEW.status,'amt:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||''); END;

CREATE TRIGGER fin_audit_cash_plan_items_d AFTER DELETE ON cash_plan_items BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'cash_plan_items','delete',OLD.id,OLD.amount,OLD.party,NULL,'deleted'); END;

CREATE TRIGGER fin_audit_cash_plan_items_i AFTER INSERT ON cash_plan_items BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'cash_plan_items','insert',NEW.id,NEW.amount,NEW.party,NULL,'created_by='||COALESCE(NEW.created_by,'')); END;

CREATE TRIGGER fin_audit_cash_plan_items_u AFTER UPDATE ON cash_plan_items BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'cash_plan_items','update',NEW.id,NEW.amount,NEW.party,NULL,'update'||'; by='||COALESCE(NEW.updated_by,'')); END;

CREATE TRIGGER fin_audit_custody_d AFTER DELETE ON custody BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'custody','delete',OLD.code,OLD.amount,OLD.side,OLD.review,'was received_by='||COALESCE(OLD.received_by,''));
END;

CREATE TRIGGER fin_audit_custody_i AFTER INSERT ON custody BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'custody','insert',NEW.code,NEW.amount,NEW.side,NEW.review,'received_by='||COALESCE(NEW.received_by,''));
END;

CREATE TRIGGER fin_audit_custody_u AFTER UPDATE ON custody BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'custody','update',NEW.code,NEW.amount,NEW.side,NEW.review,
    'amount:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; review:'||COALESCE(OLD.review,'')||'>'||COALESCE(NEW.review,'')||'; void:'||COALESCE(OLD.void,'')||'>'||COALESCE(NEW.void,'')||'; by='||COALESCE(NEW.updated_by,''));
END;

CREATE TRIGGER fin_audit_expenses_d AFTER DELETE ON expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'expenses','delete',OLD.code,OLD.amount,OLD.payee,OLD.status,'was created_by='||COALESCE(OLD.created_by,''));
END;

CREATE TRIGGER fin_audit_expenses_i AFTER INSERT ON expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'expenses','insert',NEW.code,NEW.amount,NEW.payee,NEW.status,'created_by='||COALESCE(NEW.created_by,''));
END;

CREATE TRIGGER fin_audit_expenses_u AFTER UPDATE ON expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'expenses','update',NEW.code,NEW.amount,NEW.payee,NEW.status,
    'amount:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; payee:'||COALESCE(OLD.payee,'')||'>'||COALESCE(NEW.payee,'')||'; status:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||'; by='||COALESCE(NEW.updated_by,''));
END;

CREATE TRIGGER fin_audit_fin_permits_d AFTER DELETE ON fin_permits BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'fin_permits','delete',OLD.id,NULL,NULL,NULL,'deleted'); END;

CREATE TRIGGER fin_audit_fin_permits_i AFTER INSERT ON fin_permits BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'fin_permits','insert',NEW.id,NULL,NULL,NULL,'insert'); END;

CREATE TRIGGER fin_audit_fin_permits_u AFTER UPDATE ON fin_permits BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'fin_permits','update',NEW.id,NULL,NULL,NULL,'update'||''); END;

CREATE TRIGGER fin_audit_hr_pay_d AFTER DELETE ON hr_pay BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_pay','delete',NULL,OLD.salary,NULL,NULL,'deleted'); END;

CREATE TRIGGER fin_audit_hr_pay_i AFTER INSERT ON hr_pay BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_pay','insert',NULL,NEW.salary,NULL,NULL,'insert'); END;

CREATE TRIGGER fin_audit_hr_pay_u AFTER UPDATE ON hr_pay BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_pay','update',NULL,NEW.salary,NULL,NULL,'update'||'; by='||COALESCE(NEW.updated_by,'')); END;

CREATE TRIGGER fin_audit_hr_payroll_d AFTER DELETE ON hr_payroll BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_payroll','delete',OLD.id,OLD.net,NULL,OLD.status,'deleted'); END;

CREATE TRIGGER fin_audit_hr_payroll_i AFTER INSERT ON hr_payroll BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_payroll','insert',NEW.id,NEW.net,NULL,NEW.status,'insert'); END;

CREATE TRIGGER fin_audit_hr_payroll_u AFTER UPDATE ON hr_payroll BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'hr_payroll','update',NEW.id,NEW.net,NULL,NEW.status,'amt:'||COALESCE(OLD.net,'')||'>'||COALESCE(NEW.net,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||''); END;

CREATE TRIGGER fin_audit_ledger_d AFTER DELETE ON ledger BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'ledger','delete',OLD.code,OLD.net,OLD.party,OLD.review,'was created_by='||COALESCE(OLD.created_by,''));
END;

CREATE TRIGGER fin_audit_ledger_i AFTER INSERT ON ledger BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'ledger','insert',NEW.code,NEW.net,NEW.party,NEW.review,'created_by='||COALESCE(NEW.created_by,''));
END;

CREATE TRIGGER fin_audit_ledger_u AFTER UPDATE ON ledger BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'ledger','update',NEW.code,NEW.net,NEW.party,NEW.review,
    'net:'||COALESCE(OLD.net,'')||'>'||COALESCE(NEW.net,'')||'; party:'||COALESCE(OLD.party,'')||'>'||COALESCE(NEW.party,'')||'; date:'||COALESCE(OLD.date,'')||'>'||COALESCE(NEW.date,'')||'; review:'||COALESCE(OLD.review,'')||'>'||COALESCE(NEW.review,'')||'; void:'||COALESCE(OLD.void,'')||'>'||COALESCE(NEW.void,'')||'; by='||COALESCE(NEW.updated_by,''));
END;

CREATE TRIGGER fin_audit_owner_pay_accounts_d AFTER DELETE ON owner_pay_accounts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts','delete',OLD.id,NULL,NULL,NULL,'deleted'); END;

CREATE TRIGGER fin_audit_owner_pay_accounts_i AFTER INSERT ON owner_pay_accounts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts','insert',NEW.id,NULL,NULL,NULL,'created_by='||COALESCE(NEW.created_by,'')); END;

CREATE TRIGGER fin_audit_owner_pay_accounts_log_d AFTER DELETE ON owner_pay_accounts_log BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts_log','delete',OLD.id,NULL,NULL,NULL,'deleted'); END;

CREATE TRIGGER fin_audit_owner_pay_accounts_log_i AFTER INSERT ON owner_pay_accounts_log BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts_log','insert',NEW.id,NULL,NULL,NULL,'insert'); END;

CREATE TRIGGER fin_audit_owner_pay_accounts_log_u AFTER UPDATE ON owner_pay_accounts_log BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts_log','update',NEW.id,NULL,NULL,NULL,'update'||''); END;

CREATE TRIGGER fin_audit_owner_pay_accounts_u AFTER UPDATE ON owner_pay_accounts BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'owner_pay_accounts','update',NEW.id,NULL,NULL,NULL,'update'||''); END;

CREATE TRIGGER fin_audit_repair_payments_d AFTER DELETE ON repair_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'repair_payments','delete',OLD.id,OLD.amount,NULL,OLD.status,'deleted'); END;

CREATE TRIGGER fin_audit_repair_payments_i AFTER INSERT ON repair_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'repair_payments','insert',NEW.id,NEW.amount,NULL,NEW.status,'insert'); END;

CREATE TRIGGER fin_audit_repair_payments_u AFTER UPDATE ON repair_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'repair_payments','update',NEW.id,NEW.amount,NULL,NEW.status,'amt:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||''); END;

CREATE TRIGGER fin_audit_request_expenses_d AFTER DELETE ON request_expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'request_expenses','delete',OLD.id,OLD.amount,NULL,NULL,'deleted'); END;

CREATE TRIGGER fin_audit_request_expenses_i AFTER INSERT ON request_expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'request_expenses','insert',NEW.id,NEW.amount,NULL,NULL,'insert'); END;

CREATE TRIGGER fin_audit_request_expenses_u AFTER UPDATE ON request_expenses BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'request_expenses','update',NEW.id,NEW.amount,NULL,NULL,'update'||''); END;

CREATE TRIGGER fin_audit_shortages_d AFTER DELETE ON shortages BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'shortages','delete',OLD.code,OLD.c_amount,NULL,OLD.status,'deleted'); END;

CREATE TRIGGER fin_audit_shortages_i AFTER INSERT ON shortages BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'shortages','insert',NEW.code,NEW.c_amount,NULL,NEW.status,'created_by='||COALESCE(NEW.created_by,'')); END;

CREATE TRIGGER fin_audit_shortages_u AFTER UPDATE ON shortages BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'shortages','update',NEW.code,NEW.c_amount,NULL,NEW.status,'amt:'||COALESCE(OLD.c_amount,'')||'>'||COALESCE(NEW.c_amount,'')||'; rev:'||COALESCE(OLD.status,'')||'>'||COALESCE(NEW.status,'')||'; by='||COALESCE(NEW.updated_by,'')); END;

CREATE TRIGGER fin_audit_tax_payments_d AFTER DELETE ON tax_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'tax_payments','delete',OLD.code,OLD.amount,NULL,OLD.review,'deleted'); END;

CREATE TRIGGER fin_audit_tax_payments_i AFTER INSERT ON tax_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'tax_payments','insert',NEW.code,NEW.amount,NULL,NEW.review,'created_by='||COALESCE(NEW.created_by,'')); END;

CREATE TRIGGER fin_audit_tax_payments_u AFTER UPDATE ON tax_payments BEGIN
  INSERT INTO fin_audit(ts,tbl,op,ref,amount,party,review,extra) VALUES(datetime('now'),'tax_payments','update',NEW.code,NEW.amount,NULL,NEW.review,'amt:'||COALESCE(OLD.amount,'')||'>'||COALESCE(NEW.amount,'')||'; rev:'||COALESCE(OLD.review,'')||'>'||COALESCE(NEW.review,'')||'; by='||COALESCE(NEW.updated_by,'')); END;

CREATE TRIGGER price_log_no_delete BEFORE DELETE ON price_log BEGIN SELECT RAISE(ABORT, 'price log is append-only'); END;

CREATE TRIGGER price_log_no_update BEFORE UPDATE ON price_log BEGIN SELECT RAISE(ABORT, 'price log is append-only'); END;

CREATE TRIGGER tr_trip_chat_files_no_delete BEFORE DELETE ON trip_chat_files BEGIN SELECT RAISE(ABORT, 'trip chat file is immutable'); END;

CREATE TRIGGER tr_trip_chat_files_no_update BEFORE UPDATE ON trip_chat_files BEGIN SELECT RAISE(ABORT, 'trip chat file is immutable'); END;

CREATE TRIGGER tr_trip_chat_no_delete BEFORE DELETE ON trip_chat BEGIN SELECT RAISE(ABORT, 'trip chat is immutable'); END;

CREATE TRIGGER tr_trip_chat_no_update BEFORE UPDATE ON trip_chat BEGIN SELECT RAISE(ABORT, 'trip chat is immutable'); END;

CREATE TRIGGER trg_drivers_code_ai AFTER INSERT ON drivers
WHEN NEW.driver_code IS NULL OR TRIM(COALESCE(NEW.driver_code,''))=''
BEGIN
  UPDATE drivers SET
    driver_code = NEW.code,
    display_handle = 'كابتن ' || (CASE WHEN TRIM(COALESCE(NEW.name,''))='' THEN 'سواق' ELSE substr(TRIM(NEW.name),1,instr(TRIM(NEW.name)||' ',' ')-1) END) || ' · ' || NEW.code
  WHERE id = NEW.id;
END;

CREATE TRIGGER trg_drivers_code_immutable BEFORE UPDATE OF driver_code ON drivers
WHEN OLD.driver_code IS NOT NULL AND NEW.driver_code IS NOT OLD.driver_code
BEGIN SELECT RAISE(ABORT,'driver_code immutable'); END;

CREATE TRIGGER trg_drivers_code_req BEFORE UPDATE OF driver_code ON drivers
WHEN NEW.driver_code IS NULL OR TRIM(NEW.driver_code)=''
BEGIN SELECT RAISE(ABORT,'driver_code required'); END;

CREATE TRIGGER trg_drivers_name_au AFTER UPDATE OF name ON drivers
WHEN TRIM(COALESCE(NEW.name,'')) <> TRIM(COALESCE(OLD.name,''))
BEGIN
  UPDATE drivers SET
    display_handle = 'كابتن ' || (CASE WHEN TRIM(COALESCE(NEW.name,''))='' THEN 'سواق' ELSE substr(TRIM(NEW.name),1,instr(TRIM(NEW.name)||' ',' ')-1) END) || ' · ' || COALESCE(NULLIF(TRIM(NEW.driver_code),''), NEW.code)
  WHERE id = NEW.id;
END;

CREATE TRIGGER trg_owner_no_deactivate BEFORE UPDATE OF active ON users WHEN NEW.active=0 AND OLD.active<>0 AND EXISTS (SELECT 1 FROM owner_accounts WHERE LOWER(username)=LOWER(OLD.username)) BEGIN SELECT RAISE(ABORT,'حساب المالك لا يُعطَّل من قاعدة البيانات'); END;

CREATE TRIGGER trg_owner_no_delete BEFORE DELETE ON users WHEN EXISTS (SELECT 1 FROM owner_accounts WHERE LOWER(username)=LOWER(OLD.username)) BEGIN SELECT RAISE(ABORT,'حساب المالك لا يُحذف من قاعدة البيانات'); END;
CREATE TABLE assist_use_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, kind TEXT, day TEXT, created_at INTEGER);
CREATE INDEX assist_use_day ON assist_use_log(day, kind, user_id);
CREATE TABLE recovery_locks (user_id INTEGER PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, lock_until INTEGER, last_at TEXT);
CREATE TABLE user_recovery_codes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, hash TEXT NOT NULL, salt TEXT NOT NULL, batch TEXT NOT NULL, created_at TEXT NOT NULL, used_at TEXT, used_ip TEXT);
CREATE INDEX urc_user ON user_recovery_codes(user_id, used_at);
CREATE TABLE action_log (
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
CREATE INDEX action_log_at ON action_log(at DESC);
CREATE INDEX action_log_user ON action_log(username, at DESC);
CREATE INDEX action_log_item ON action_log(item_code, at DESC);
CREATE INDEX action_log_entity ON action_log(entity, entity_id, at DESC);
CREATE TRIGGER action_log_no_upd BEFORE UPDATE ON action_log BEGIN SELECT RAISE(ABORT,'action_log is append-only'); END;
CREATE TRIGGER action_log_no_del BEFORE DELETE ON action_log BEGIN SELECT RAISE(ABORT,'action_log is append-only'); END;
CREATE TABLE rate_rfq_log (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, ip TEXT, phone TEXT, ref TEXT, created_at INTEGER NOT NULL, lead_code TEXT);
CREATE INDEX rate_rfq_day ON rate_rfq_log(day);
CREATE INDEX rate_rfq_phone ON rate_rfq_log(phone, created_at);
