-- schema-code-only.sql — 2027-01-01 (SCHEMA-CODE-ONLY-63)
-- الجداول اللي الكود بيعملها لنفسه ومش في schema.sql (٥١ جدول) + الـ١٢ اللي في MISSING-15-TABLES.
-- بتتنفّذ **آخر خطوة** في إقلاع db.js (بعد كل ترقيات الأعمدة) بـCREATE ... IF NOT EXISTS + ALTERs + الفهارس،
-- فمفيش أي تخطي لترقية أعمدة جوه الموديولات، ومفيش DDL جديد في schema.sql.
-- المصدر: تفريغ من قاعدة بوت حقيقية بعد تحميل الموديولات (sqlite_master + PRAGMA table_info).

-- account_role_links  <-  vendorroles.js
CREATE TABLE IF NOT EXISTS account_role_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  party TEXT NOT NULL,
  role TEXT NOT NULL,
  set_by TEXT,
  at TEXT,
  UNIQUE(user_id, party, role)
);
ALTER TABLE "account_role_links" ADD COLUMN "id" INTEGER;

-- bol_approvals  <-  dbol.js
CREATE TABLE IF NOT EXISTS bol_approvals(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_no TEXT NOT NULL, version INTEGER NOT NULL,
    role TEXT NOT NULL,              -- client | carrier | agent | driver
    party TEXT,
    decision TEXT NOT NULL,          -- approved | rejected
    method TEXT NOT NULL,            -- signature | otp
    otp_id INTEGER,
    note TEXT, by_user TEXT, at TEXT NOT NULL,
    UNIQUE(bol_no, version, role)
  );
ALTER TABLE "bol_approvals" ADD COLUMN "id" INTEGER;
ALTER TABLE "bol_approvals" ADD COLUMN "party" TEXT;
ALTER TABLE "bol_approvals" ADD COLUMN "method" TEXT;
ALTER TABLE "bol_approvals" ADD COLUMN "otp_id" INTEGER;
CREATE INDEX IF NOT EXISTS ix_bol_approvals ON bol_approvals(bol_no);

-- bol_disputes  <-  dbol.js
CREATE TABLE IF NOT EXISTS bol_disputes(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_no TEXT NOT NULL, op_code TEXT, kind TEXT, note TEXT,
    evidence_id INTEGER, amount REAL, status TEXT NOT NULL DEFAULT 'مفتوح',
    opened_by TEXT, opened_at TEXT NOT NULL, closed_at TEXT, closed_by TEXT
  );
ALTER TABLE "bol_disputes" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS ix_bol_disputes ON bol_disputes(bol_no);

-- bol_otp  <-  dbol.js
CREATE TABLE IF NOT EXISTS bol_otp(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_no TEXT NOT NULL, phone TEXT, code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL, created_by TEXT
  );
ALTER TABLE "bol_otp" ADD COLUMN "id" INTEGER;

-- bol_recv_links  <-  bolrecv.js
CREATE TABLE IF NOT EXISTS bol_recv_links(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT UNIQUE NOT NULL,
    bol_no TEXT NOT NULL,
    version INTEGER NOT NULL,
    created_by TEXT, created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    received_at TEXT, received_by TEXT, received_capacity TEXT, received_note TEXT
  );
ALTER TABLE "bol_recv_links" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS ix_bol_recv_token ON bol_recv_links(token);

-- bol_recv_opens  <-  bolrecv.js
CREATE TABLE IF NOT EXISTS bol_recv_opens(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL, bol_no TEXT,
    at TEXT NOT NULL, ip TEXT, ua TEXT, kind TEXT
  );
ALTER TABLE "bol_recv_opens" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS ix_bol_recv_opens ON bol_recv_opens(token);

-- contract_plan_bids  <-  contractplans.js
CREATE TABLE IF NOT EXISTS contract_plan_bids (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      party_code TEXT NOT NULL,
      kind TEXT NOT NULL,
      price REAL NOT NULL, price_unit TEXT, cur TEXT NOT NULL DEFAULT 'EGP',
      trucks INTEGER, available_from TEXT, note TEXT,
      status TEXT NOT NULL DEFAULT 'مقدّم',
      round INTEGER NOT NULL DEFAULT 1,
      at TEXT NOT NULL, by TEXT,
      decided_at TEXT, decided_by TEXT, decision_note TEXT
    );
ALTER TABLE "contract_plan_bids" ADD COLUMN "id" INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS ux_cpb ON contract_plan_bids(plan_id, party_code, round);
CREATE INDEX IF NOT EXISTS ix_cpb_plan ON contract_plan_bids(plan_id, status);

-- contract_plan_contracts  <-  contractplans.js
CREATE TABLE IF NOT EXISTS contract_plan_contracts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      party_code TEXT NOT NULL,
      kind TEXT,
      scope_qty REAL, scope_unit TEXT,
      price REAL, price_unit TEXT, cur TEXT NOT NULL DEFAULT 'EGP',
      status TEXT NOT NULL DEFAULT 'مسودة',
      snapshot TEXT, hash TEXT,
      sent_at TEXT, signed_at TEXT, signed_by TEXT, sign_ip TEXT,
      at TEXT NOT NULL, by TEXT
    );
ALTER TABLE "contract_plan_contracts" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS ix_cpc_plan ON contract_plan_contracts(plan_id, status);

-- contract_plan_orders  <-  contractplans.js
CREATE TABLE IF NOT EXISTS contract_plan_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      offer TEXT NOT NULL,
      qty REAL NOT NULL, qty_unit TEXT NOT NULL,
      price REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP',
      state TEXT NOT NULL DEFAULT 'متولد',
      at TEXT NOT NULL, by TEXT, delivered_at TEXT
    , trip_date TEXT);
ALTER TABLE "contract_plan_orders" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS ix_cpo_plan ON contract_plan_orders(plan_id, state);
CREATE UNIQUE INDEX IF NOT EXISTS ux_cpo_offer ON contract_plan_orders(offer);

-- contract_plan_payments  <-  contractplans.js
CREATE TABLE IF NOT EXISTS contract_plan_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      schedule_id INTEGER,
      at TEXT NOT NULL, paid_on TEXT NOT NULL,
      amount REAL NOT NULL, method TEXT, ref TEXT, note TEXT,
      method_mismatch INTEGER NOT NULL DEFAULT 0,
      late INTEGER NOT NULL DEFAULT 0,
      unmatched INTEGER NOT NULL DEFAULT 0,
      by TEXT
    );
ALTER TABLE "contract_plan_payments" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS ix_cpp_plan ON contract_plan_payments(plan_id);

-- contract_plan_schedule  <-  contractplans.js
CREATE TABLE IF NOT EXISTS contract_plan_schedule (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      due_date TEXT NOT NULL,
      amount REAL NOT NULL,
      method TEXT,
      note TEXT,
      paid REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
ALTER TABLE "contract_plan_schedule" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS ix_cps_plan ON contract_plan_schedule(plan_id, seq);

-- contract_plan_versions  <-  contractplans.js
CREATE TABLE IF NOT EXISTS contract_plan_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      version INTEGER NOT NULL,
      snapshot TEXT NOT NULL,
      reason TEXT NOT NULL,
      at TEXT NOT NULL, by TEXT
    );
ALTER TABLE "contract_plan_versions" ADD COLUMN "id" INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS ux_cpv_plan ON contract_plan_versions(plan_id, version);

-- contract_plans  <-  contractplans.js
CREATE TABLE IF NOT EXISTS contract_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      party_code TEXT NOT NULL,
      name TEXT,
      contractor TEXT,
      from_place TEXT NOT NULL, to_place TEXT NOT NULL,
      cargo TEXT, truck_type TEXT NOT NULL,
      total_qty REAL NOT NULL, qty_unit TEXT NOT NULL DEFAULT 'نقلة',
      agreed_price REAL NOT NULL, price_unit TEXT, cur TEXT NOT NULL DEFAULT 'EGP',
      start_date TEXT, end_date TEXT,
      status TEXT NOT NULL DEFAULT 'مسودة',
      version INTEGER NOT NULL DEFAULT 1,
      paused INTEGER NOT NULL DEFAULT 0, pause_reason TEXT, paused_at TEXT,
      approved_by TEXT, approved_at TEXT, started_at TEXT,
      notes TEXT,
      created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    , pending_approval TEXT, entity_kind TEXT, entity_name TEXT, entity_ref TEXT, entity_profile TEXT, capacity_qty REAL, capacity_unit TEXT, capacity_per TEXT, capacity_action TEXT);
ALTER TABLE "contract_plans" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS ix_cp_party ON contract_plans(party_code, status);
CREATE INDEX IF NOT EXISTS ix_cp_status ON contract_plans(status, paused);

-- custody_paper_requests  <-  custodyflow.js
CREATE TABLE IF NOT EXISTS custody_paper_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    requested_by TEXT,
    requested_user TEXT,
    source TEXT,
    note TEXT,
    at TEXT NOT NULL,
    ip TEXT,
    void INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
ALTER TABLE "custody_paper_requests" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS custody_paper_requests_op ON custody_paper_requests(operation, id);

-- gl_audit_log  <-  glaudit.js
CREATE TABLE IF NOT EXISTS gl_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    tbl TEXT NOT NULL,
    op TEXT NOT NULL,
    row_id INTEGER,
    entry_id INTEGER,
    actor TEXT,
    before_json TEXT,
    after_json TEXT
  );
ALTER TABLE "gl_audit_log" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS gl_audit_log_row ON gl_audit_log(tbl, row_id);
CREATE INDEX IF NOT EXISTS gl_audit_log_entry ON gl_audit_log(entry_id);

-- od_log  <-  ownerdash.js
CREATE TABLE IF NOT EXISTS od_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, target TEXT NOT NULL,
      action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', by_user TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
ALTER TABLE "od_log" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS od_log_at ON od_log(at DESC);

-- od_outbox  <-  ownerdash.js
CREATE TABLE IF NOT EXISTS od_outbox(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, target TEXT NOT NULL,
      action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', by_user TEXT NOT NULL DEFAULT '',
      at TEXT NOT NULL, written_at TEXT, error TEXT);
ALTER TABLE "od_outbox" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS od_outbox_pending ON od_outbox(written_at);

-- od_state  <-  ownerdash.js
CREATE TABLE IF NOT EXISTS od_state(
      kind TEXT NOT NULL, target TEXT NOT NULL, action TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '', by_user TEXT NOT NULL DEFAULT '',
      at TEXT NOT NULL, PRIMARY KEY(kind, target));
ALTER TABLE "od_state" ADD COLUMN "kind" TEXT;

-- offer_flow_events  <-  orderflow.js
CREATE TABLE IF NOT EXISTS offer_flow_events(id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, queue_from TEXT, queue_to TEXT, actor TEXT, role TEXT, note TEXT);
ALTER TABLE "offer_flow_events" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS offer_flow_events_offer ON offer_flow_events(offer, id);

-- party_link_requests  <-  portal.js
CREATE TABLE IF NOT EXISTS party_link_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, party_code TEXT, phone TEXT, note TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, ip TEXT);
ALTER TABLE "party_link_requests" ADD COLUMN "id" INTEGER;

-- trip_stage_values  <-  stagevalues.js
CREATE TABLE IF NOT EXISTS trip_stage_values (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      operation TEXT NOT NULL,
      stage TEXT NOT NULL,
      value REAL NOT NULL,
      cur TEXT NOT NULL DEFAULT 'EGP',
      note TEXT,
      at TEXT NOT NULL,
      by TEXT
    );
ALTER TABLE "trip_stage_values" ADD COLUMN "id" INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS ux_tsv_op_stage ON trip_stage_values(operation, stage);
CREATE INDEX IF NOT EXISTS ix_tsv_op ON trip_stage_values(operation);

-- vendor_catalog  <-  (sqlite_master)
CREATE TABLE IF NOT EXISTS vendor_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  item TEXT NOT NULL,
  price REAL,
  new_price REAL,
  stock REAL,
  unit TEXT,
  status TEXT NOT NULL DEFAULT 'معتمد',
  updated_by TEXT,
  updated_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  note TEXT,
  created_at TEXT, category TEXT,
  UNIQUE(party, item)
);
ALTER TABLE "vendor_catalog" ADD COLUMN "id" INTEGER;

-- vendor_catalog_changes  <-  vendorcatalog.js
CREATE TABLE IF NOT EXISTS vendor_catalog_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  item TEXT NOT NULL,
  old_price REAL,
  new_price REAL,
  status TEXT,
  by_user TEXT,
  decided_by TEXT,
  at TEXT
);
ALTER TABLE "vendor_catalog_changes" ADD COLUMN "id" INTEGER;

-- vendor_credit_alerts  <-  vendorcredit.js
CREATE TABLE IF NOT EXISTS vendor_credit_alerts (
  party TEXT NOT NULL,
  kind TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE(party, kind)
);
ALTER TABLE "vendor_credit_alerts" ADD COLUMN "party" TEXT;

-- vendor_credit_limits  <-  vendorcredit.js
CREATE TABLE IF NOT EXISTS vendor_credit_limits (
  party TEXT PRIMARY KEY,
  limit_amount REAL NOT NULL DEFAULT 0,
  warn_pct INTEGER NOT NULL DEFAULT 70,
  set_by TEXT,
  set_at TEXT,
  updated_at TEXT
);
ALTER TABLE "vendor_credit_limits" ADD COLUMN "party" TEXT;

-- vendor_doc_alerts  <-  vendordocs.js
CREATE TABLE IF NOT EXISTS vendor_doc_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  doc TEXT NOT NULL,
  kind TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE(party, doc, kind)
);
ALTER TABLE "vendor_doc_alerts" ADD COLUMN "id" INTEGER;

-- vendor_docs  <-  vendordocs.js
CREATE TABLE IF NOT EXISTS vendor_docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  doc TEXT NOT NULL,
  expires_at TEXT,
  set_by TEXT,
  set_at TEXT,
  updated_at TEXT,
  UNIQUE(party, doc)
);
ALTER TABLE "vendor_docs" ADD COLUMN "id" INTEGER;

-- vendor_invoice_events  <-  vendorinvoice.js
CREATE TABLE IF NOT EXISTS vendor_invoice_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL,
  party TEXT,
  action TEXT NOT NULL,
  reason TEXT,
  original_total REAL,
  new_total REAL,
  reversal_no TEXT,
  new_invoice_no TEXT,
  by_user TEXT,
  at TEXT
);
ALTER TABLE "vendor_invoice_events" ADD COLUMN "id" INTEGER;

-- vendor_match_approvals  <-  vendor3way.js
CREATE TABLE IF NOT EXISTS vendor_match_approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL UNIQUE,
  approved_amount REAL,
  by_user TEXT,
  at TEXT
);
ALTER TABLE "vendor_match_approvals" ADD COLUMN "id" INTEGER;

-- vendor_match_receipts  <-  vendor3way.js
CREATE TABLE IF NOT EXISTS vendor_match_receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL UNIQUE,
  received_amount REAL NOT NULL,
  note TEXT,
  by_user TEXT,
  at TEXT
);
ALTER TABLE "vendor_match_receipts" ADD COLUMN "id" INTEGER;

-- vendor_price_rules  <-  vendorprice.js
CREATE TABLE IF NOT EXISTS vendor_price_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  item TEXT NOT NULL,
  scope_type TEXT NOT NULL,
  scope_value TEXT,
  price REAL NOT NULL,
  unit TEXT,
  priority INTEGER NOT NULL DEFAULT 10,
  active INTEGER NOT NULL DEFAULT 1,
  set_by TEXT,
  set_at TEXT,
  updated_at TEXT
);
ALTER TABLE "vendor_price_rules" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS vpr_lookup ON vendor_price_rules(party, item, active);

-- vendor_purchase_requests  <-  vendorpurchase.js
CREATE TABLE IF NOT EXISTS vendor_purchase_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT,
  party TEXT NOT NULL,
  item TEXT NOT NULL,
  kind TEXT NOT NULL,
  truck TEXT,
  qty REAL,
  note TEXT,
  status TEXT NOT NULL,
  price REAL,
  decided_by TEXT,
  decided_at TEXT,
  decision_note TEXT,
  requested_by TEXT,
  created_at TEXT,
  updated_at TEXT
);
ALTER TABLE "vendor_purchase_requests" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS vendor_purchase_requests_party ON vendor_purchase_requests(party, status);

-- vendor_read_log  <-  vendorreadlog.js
CREATE TABLE IF NOT EXISTS vendor_read_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        TEXT NOT NULL,
  user_id   INTEGER,
  username  TEXT,
  party     TEXT,
  entity    TEXT,
  entity_id TEXT,
  path      TEXT
);
ALTER TABLE "vendor_read_log" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS ix_vrl_party_at ON vendor_read_log(party, at);

-- vendor_refunds  <-  vendorrefund.js
CREATE TABLE IF NOT EXISTS vendor_refunds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT,
  kind TEXT NOT NULL,
  entry_id INTEGER,
  entry_no TEXT,
  amount REAL,
  reason TEXT NOT NULL,
  reversal_no TEXT,
  refund_entry_no TEXT,
  by_user TEXT,
  at TEXT
);
ALTER TABLE "vendor_refunds" ADD COLUMN "id" INTEGER;

-- vendor_settlements  <-  (sqlite_master)
CREATE TABLE IF NOT EXISTS vendor_settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  period TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  invoices_count INTEGER NOT NULL DEFAULT 0,
  currency TEXT,
  status TEXT NOT NULL DEFAULT 'مقفولة',
  gl_entry_id INTEGER,
  gl_entry_no TEXT,
  closed_by TEXT,
  closed_at TEXT,
  note TEXT,
  created_at TEXT,
  UNIQUE(party, period)
);
ALTER TABLE "vendor_settlements" ADD COLUMN "id" INTEGER;

-- vendor_suspensions  <-  (sqlite_master)
CREATE TABLE IF NOT EXISTS vendor_suspensions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  party_name TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'موقوف',
  by_user TEXT,
  at TEXT,
  lifted_by TEXT,
  lifted_at TEXT,
  lift_reason TEXT,
  created_at TEXT,
  updated_at TEXT
);
ALTER TABLE "vendor_suspensions" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS vendor_suspensions_party ON vendor_suspensions(party, status);

-- vendor_truck_links  <-  (sqlite_master)
CREATE TABLE IF NOT EXISTS vendor_truck_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  truck TEXT NOT NULL,
  supplier TEXT,
  status TEXT NOT NULL DEFAULT 'نشط',
  from_at TEXT,
  to_at TEXT,
  by_user TEXT,
  reason TEXT,
  created_at TEXT,
  updated_at TEXT
);
ALTER TABLE "vendor_truck_links" ADD COLUMN "id" INTEGER;
CREATE INDEX IF NOT EXISTS vtl_truck ON vendor_truck_links(truck, status);
CREATE UNIQUE INDEX IF NOT EXISTS vtl_one_active ON vendor_truck_links(truck) WHERE status='نشط';

-- client_penalties  <-  refundrule.js
CREATE TABLE IF NOT EXISTS client_penalties( id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, operation TEXT, amount REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'جنيه', reason TEXT, status TEXT NOT NULL DEFAULT 'غير محصّلة', ref TEXT UNIQUE, at TEXT, created_by TEXT, is_test INTEGER NOT NULL DEFAULT 0, collected_amount REAL DEFAULT 0, collected_at TEXT, collected_by TEXT );

-- client_search_requests  <-  clientsearch.js
CREATE TABLE IF NOT EXISTS client_search_requests(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, party TEXT, from_place TEXT, to_place TEXT,truck_type TEXT, tons REAL, trips INTEGER, need_at TEXT, note TEXT, status TEXT, offer_code TEXT,handled_by TEXT, handled_at TEXT, handled_note TEXT, created_by TEXT, created_at TEXT);

-- credit_approvals  <-  creditapproval.js
CREATE TABLE IF NOT EXISTS credit_approvals (id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, client TEXT, currency TEXT, supplier TEXT, supplier_days REAL, supplier_ok_at TEXT, supplier_ok_by TEXT, agent TEXT, agent_days REAL, agent_ok_at TEXT, agent_ok_by TEXT, client_days REAL, credit_amount REAL, opened_at TEXT, opened_by TEXT, status TEXT NOT NULL DEFAULT 'مسودة', version INTEGER NOT NULL DEFAULT 1, extension_of INTEGER, note TEXT);

-- dep_posted  <-  depreciation.js
CREATE TABLE IF NOT EXISTS dep_posted (id INTEGER PRIMARY KEY AUTOINCREMENT, asset TEXT NOT NULL, period TEXT NOT NULL, amount REAL NOT NULL, entry_id INTEGER, created_at TEXT, UNIQUE(asset, period));

-- deposit_exemptions  <-  depositexempt.js
CREATE TABLE IF NOT EXISTS deposit_exemptions (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, reason TEXT, granted_by TEXT, granted_at TEXT, revoked_by TEXT, revoked_at TEXT, revoke_reason TEXT, active INTEGER NOT NULL DEFAULT 1);

-- driver_wage_payments  <-  driverwage.js
CREATE TABLE IF NOT EXISTS driver_wage_payments ( id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, driver TEXT, amount REAL NOT NULL, method TEXT, note TEXT, paid_at TEXT NOT NULL, by_user TEXT, created_at TEXT );

-- external_covers  <-  creditapproval.js
CREATE TABLE IF NOT EXISTS external_covers (id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, kind TEXT NOT NULL, company TEXT, amount REAL, currency TEXT, contract_no TEXT, note TEXT, at TEXT, by TEXT);

-- fixed_assets  <-  depreciation.js
CREATE TABLE IF NOT EXISTS fixed_assets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, cost REAL NOT NULL, salvage REAL NOT NULL DEFAULT 0, months INTEGER NOT NULL, start_month TEXT NOT NULL, currency TEXT, created_by TEXT, created_at TEXT, is_test INTEGER NOT NULL DEFAULT 0);

-- op_bol_fee  <-  bolfee.js
CREATE TABLE IF NOT EXISTS op_bol_fee( id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE NOT NULL, fee REAL, reason TEXT, set_by TEXT, set_at TEXT);

-- operating_units  <-  truckunit.js
CREATE TABLE IF NOT EXISTS operating_units (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, truck TEXT NOT NULL, trailer TEXT, driver TEXT, first_op TEXT, created_at TEXT, created_by TEXT);

-- party_contacts  <-  contacts.js
CREATE TABLE IF NOT EXISTS party_contacts (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT);

-- penalty_collections  <-  refundrule.js
CREATE TABLE IF NOT EXISTS penalty_collections(id INTEGER PRIMARY KEY AUTOINCREMENT, penalty_ref TEXT, receipt_ref TEXT UNIQUE, amount REAL, at TEXT, by TEXT);

-- price_component_override  <-  clientprice.js
CREATE TABLE IF NOT EXISTS price_component_override( id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, ref TEXT NOT NULL, component TEXT NOT NULL, value REAL, reason TEXT, set_by TEXT, set_at TEXT, UNIQUE(scope, ref, component));

-- referral_beneficiaries  <-  partnerreturn.js
CREATE TABLE IF NOT EXISTS referral_beneficiaries( id INTEGER PRIMARY KEY AUTOINCREMENT, referrer_user INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'named', name TEXT NOT NULL, relation TEXT, share_pct REAL NOT NULL DEFAULT 100, phone TEXT, nid TEXT, wallet_owner_type TEXT, wallet_owner_code TEXT, status TEXT NOT NULL DEFAULT 'نشط', note TEXT, created_at TEXT NOT NULL, created_by TEXT );
