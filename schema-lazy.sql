-- جداول بتتعمل كسول في ensure() بتاعة وحداتها — بتتعمل عند الإقلاع كمان
-- عشان مفيش قراءة تشوف جدول غايب وترجع فاضي في صمت (LAZY-TABLES-SILENT-EMPTY)
-- vendorroles.js
CREATE TABLE IF NOT EXISTS account_role_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  party TEXT NOT NULL,
  role TEXT NOT NULL,
  set_by TEXT,
  at TEXT,
  UNIQUE(user_id, party, role)
);
-- bolrecv.js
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
-- bolrecv.js
CREATE TABLE IF NOT EXISTS bol_recv_opens(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL, bol_no TEXT,
    at TEXT NOT NULL, ip TEXT, ua TEXT, kind TEXT
  );
-- refundrule.js
CREATE TABLE IF NOT EXISTS client_penalties(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    party_code TEXT NOT NULL,
    operation TEXT,
    amount REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'جنيه',
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'غير محصّلة',
    ref TEXT UNIQUE,
    at TEXT,
    created_by TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  );
-- clientsearch.js
CREATE TABLE IF NOT EXISTS client_search_requests(
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, party TEXT, from_place TEXT, to_place TEXT,
  truck_type TEXT, tons REAL, trips INTEGER, need_at TEXT, note TEXT, status TEXT, offer_code TEXT,
  handled_by TEXT, handled_at TEXT, handled_note TEXT, created_by TEXT, created_at TEXT);
CREATE INDEX IF NOT EXISTS ix_csr_party ON client_search_requests(party, id);

-- schemafix.js
CREATE TABLE IF NOT EXISTS client_wallet (id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT, party TEXT, code TEXT, direction TEXT, amount REAL, balance REAL, currency TEXT, note TEXT, at TEXT);
-- contractplans.js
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
-- contractplans.js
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
-- contractplans.js
CREATE TABLE IF NOT EXISTS contract_plan_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      offer TEXT NOT NULL,
      qty REAL NOT NULL, qty_unit TEXT NOT NULL,
      price REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP',
      state TEXT NOT NULL DEFAULT 'متولد',
      at TEXT NOT NULL, by TEXT, delivered_at TEXT
    );
-- contractplans.js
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
-- contractplans.js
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
-- contractplans.js
CREATE TABLE IF NOT EXISTS contract_plan_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      version INTEGER NOT NULL,
      snapshot TEXT NOT NULL,
      reason TEXT NOT NULL,
      at TEXT NOT NULL, by TEXT
    );
-- contractplans.js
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
    );
-- creditapproval.js
CREATE TABLE IF NOT EXISTS credit_approvals (id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, client TEXT, currency TEXT, supplier TEXT, supplier_days REAL, supplier_ok_at TEXT, supplier_ok_by TEXT, agent TEXT, agent_days REAL, agent_ok_at TEXT, agent_ok_by TEXT, client_days REAL, credit_amount REAL, opened_at TEXT, opened_by TEXT, status TEXT NOT NULL DEFAULT 'مسودة', version INTEGER NOT NULL DEFAULT 1, extension_of INTEGER, note TEXT);
-- custodyflow.js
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
-- depreciation.js
CREATE TABLE IF NOT EXISTS dep_posted (id INTEGER PRIMARY KEY AUTOINCREMENT, asset TEXT NOT NULL, period TEXT NOT NULL, amount REAL NOT NULL, entry_id INTEGER, created_at TEXT, UNIQUE(asset, period));
-- depositexempt.js
CREATE TABLE IF NOT EXISTS deposit_exemptions (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, reason TEXT, granted_by TEXT, granted_at TEXT, revoked_by TEXT, revoked_at TEXT, revoke_reason TEXT, active INTEGER NOT NULL DEFAULT 1);
-- driverwage.js
CREATE TABLE IF NOT EXISTS driver_wage_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    driver TEXT,
    amount REAL NOT NULL,
    method TEXT,
    note TEXT,
    paid_at TEXT NOT NULL,
    by_user TEXT,
    created_at TEXT
  );
-- creditapproval.js
CREATE TABLE IF NOT EXISTS external_covers (id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, kind TEXT NOT NULL, company TEXT, amount REAL, currency TEXT, contract_no TEXT, note TEXT, at TEXT, by TEXT);
-- depreciation.js
CREATE TABLE IF NOT EXISTS fixed_assets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, cost REAL NOT NULL, salvage REAL NOT NULL DEFAULT 0, months INTEGER NOT NULL, start_month TEXT NOT NULL, currency TEXT, created_by TEXT, created_at TEXT, is_test INTEGER NOT NULL DEFAULT 0);
-- glaudit.js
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
-- ownerdash.js
CREATE TABLE IF NOT EXISTS od_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, target TEXT NOT NULL,
      action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', by_user TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
-- ownerdash.js
CREATE TABLE IF NOT EXISTS od_outbox(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, target TEXT NOT NULL,
      action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', by_user TEXT NOT NULL DEFAULT '',
      at TEXT NOT NULL, written_at TEXT, error TEXT);
-- ownerdash.js
CREATE TABLE IF NOT EXISTS od_state(
      kind TEXT NOT NULL, target TEXT NOT NULL, action TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '', by_user TEXT NOT NULL DEFAULT '',
      at TEXT NOT NULL, PRIMARY KEY(kind, target));
-- orderflow.js
CREATE TABLE IF NOT EXISTS offer_flow_events(id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, queue_from TEXT, queue_to TEXT, actor TEXT, role TEXT, note TEXT);
-- bolfee.js
CREATE TABLE IF NOT EXISTS op_bol_fee(
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE NOT NULL,
    fee REAL, reason TEXT, set_by TEXT, set_at TEXT);
-- truckunit.js
CREATE TABLE IF NOT EXISTS operating_units (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, truck TEXT NOT NULL, trailer TEXT, driver TEXT, first_op TEXT, created_at TEXT, created_by TEXT);
-- contacts.js
CREATE TABLE IF NOT EXISTS party_contacts (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT);
-- portal.js
CREATE TABLE IF NOT EXISTS party_link_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, party_code TEXT, phone TEXT, note TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, ip TEXT);
-- refundrule.js
CREATE TABLE IF NOT EXISTS penalty_collections(id INTEGER PRIMARY KEY AUTOINCREMENT, penalty_ref TEXT, receipt_ref TEXT UNIQUE, amount REAL, at TEXT, by TEXT);
-- clientprice.js
CREATE TABLE IF NOT EXISTS price_component_override(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL, ref TEXT NOT NULL, component TEXT NOT NULL,
    value REAL, reason TEXT, set_by TEXT, set_at TEXT,
    UNIQUE(scope, ref, component));
-- partnerreturn.js
CREATE TABLE IF NOT EXISTS referral_beneficiaries(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer_user INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'named',
    name TEXT NOT NULL,
    relation TEXT,
    share_pct REAL NOT NULL DEFAULT 100,
    phone TEXT,
    nid TEXT,
    wallet_owner_type TEXT,
    wallet_owner_code TEXT,
    status TEXT NOT NULL DEFAULT 'نشط',
    note TEXT,
    created_at TEXT NOT NULL,
    created_by TEXT
  );
-- reqsteps.js
CREATE TABLE IF NOT EXISTS request_steps (party_code TEXT PRIMARY KEY, shipment TEXT, contact TEXT, insurance TEXT, updated_at TEXT);
-- shipmentno.js
CREATE TABLE IF NOT EXISTS shipment_seq(year INTEGER PRIMARY KEY, last INTEGER NOT NULL DEFAULT 0);
-- shipmentno.js
CREATE TABLE IF NOT EXISTS shipments(
    shipment_no TEXT PRIMARY KEY,
    op_code TEXT NOT NULL UNIQUE,          -- شحنة واحدة لكل نقلة (النقلة هي وحدة الشغل)
    bol_no TEXT,                           -- البوليصة اللي شايلة الشحنة (تتحدث عند الإصدار)
    status TEXT NOT NULL DEFAULT 'open',   -- open | closed | canceled
    created_by TEXT, created_at TEXT NOT NULL,
    closed_at TEXT
  );
-- pubtrack.js
CREATE TABLE IF NOT EXISTS track_revocations(track_no TEXT PRIMARY KEY, at TEXT, by TEXT);
-- stagevalues.js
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
-- clientprefs.js
CREATE TABLE IF NOT EXISTS user_prefs (
    user_id INTEGER PRIMARY KEY,
    theme TEXT,
    lang TEXT,
    updated_at TEXT
  );
-- vendorcatalog.js
CREATE TABLE IF NOT EXISTS vendor_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  item TEXT NOT NULL,
  price REAL,
  new_price REAL,
  stock REAL,
  unit TEXT,
  status TEXT NOT NULL DEFAULT '${OK}',
  updated_by TEXT,
  updated_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  note TEXT,
  created_at TEXT,
  UNIQUE(party, item)
);
-- vendorcatalog.js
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
-- vendorcredit.js
CREATE TABLE IF NOT EXISTS vendor_credit_alerts (
  party TEXT NOT NULL,
  kind TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE(party, kind)
);
-- vendorcredit.js
CREATE TABLE IF NOT EXISTS vendor_credit_limits (
  party TEXT PRIMARY KEY,
  limit_amount REAL NOT NULL DEFAULT 0,
  warn_pct INTEGER NOT NULL DEFAULT 70,
  set_by TEXT,
  set_at TEXT,
  updated_at TEXT
);
-- vendordocs.js
CREATE TABLE IF NOT EXISTS vendor_doc_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  doc TEXT NOT NULL,
  kind TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE(party, doc, kind)
);
-- vendordocs.js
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
-- vendorinvoice.js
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
-- vendor3way.js
CREATE TABLE IF NOT EXISTS vendor_match_approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL UNIQUE,
  approved_amount REAL,
  by_user TEXT,
  at TEXT
);
-- vendor3way.js
CREATE TABLE IF NOT EXISTS vendor_match_receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL UNIQUE,
  received_amount REAL NOT NULL,
  note TEXT,
  by_user TEXT,
  at TEXT
);
-- vendorprice.js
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
-- vendorpurchase.js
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
-- vendorrating.js
CREATE TABLE IF NOT EXISTS vendor_ratings(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_id INTEGER NOT NULL UNIQUE,
    party TEXT NOT NULL,
    score INTEGER NOT NULL,
    note TEXT,
    by_user TEXT,
    at TEXT
  );
-- vendorreadlog.js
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
-- vendorrefund.js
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
-- vendorsettle.js
CREATE TABLE IF NOT EXISTS vendor_settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  period TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  invoices_count INTEGER NOT NULL DEFAULT 0,
  currency TEXT,
  status TEXT NOT NULL DEFAULT '${CLOSED}',
  gl_entry_id INTEGER,
  gl_entry_no TEXT,
  closed_by TEXT,
  closed_at TEXT,
  note TEXT,
  created_at TEXT,
  UNIQUE(party, period)
);
-- vendorsuspend.js
CREATE TABLE IF NOT EXISTS vendor_suspensions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  party_name TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT '${ACTIVE}',
  by_user TEXT,
  at TEXT,
  lifted_by TEXT,
  lifted_at TEXT,
  lift_reason TEXT,
  created_at TEXT,
  updated_at TEXT
);
-- vendortrucklinks.js
CREATE TABLE IF NOT EXISTS vendor_truck_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  truck TEXT NOT NULL,
  supplier TEXT,
  status TEXT NOT NULL DEFAULT '${ACTIVE}',
  from_at TEXT,
  to_at TEXT,
  by_user TEXT,
  reason TEXT,
  created_at TEXT,
  updated_at TEXT
);
-- vendorvisits.js
CREATE TABLE IF NOT EXISTS vendor_visits(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    party TEXT NOT NULL,
    at TEXT NOT NULL,
    by TEXT,
    result TEXT,
    note TEXT,
    lat TEXT, lng TEXT, photo TEXT,
    is_test TEXT
  );
-- wallet.js
CREATE TABLE IF NOT EXISTS wallet_accounts(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_type TEXT NOT NULL,
    owner_code TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'جنيه',
    allow_negative INTEGER NOT NULL DEFAULT 0,
    max_debit REAL NOT NULL DEFAULT 0,
    note TEXT,
    is_archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    created_by TEXT,
    UNIQUE(owner_type, owner_code, currency)
  );
-- wallet.js
CREATE TABLE IF NOT EXISTS wallet_entries(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    wallet_id INTEGER NOT NULL,
    at TEXT NOT NULL,
    direction TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT NOT NULL,
    channel TEXT NOT NULL,
    ref_type TEXT NOT NULL,
    ref_code TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    approved_by TEXT,
    approved_at TEXT,
    void INTEGER NOT NULL DEFAULT 0,
    void_reason TEXT,
    fx_rate REAL,
    fx_date TEXT,
    idem_key TEXT,
    note TEXT,
    gl_entry_id INTEGER,
    ledger_code TEXT,
    created_at TEXT NOT NULL,
    created_by TEXT
  );
-- clientwallet.js
CREATE TABLE IF NOT EXISTS wallet_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_code TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'جنيه',
  kind TEXT NOT NULL,
  amount REAL NOT NULL,
  direction TEXT NOT NULL,
  ref TEXT,
  idem TEXT,
  status TEXT NOT NULL DEFAULT 'منفذة',
  invoice_no TEXT,
  op_code TEXT,
  topup_id INTEGER,
  refund_id INTEGER,
  note TEXT,
  at TEXT NOT NULL,
  by TEXT
);
-- clientwallet.js
CREATE TABLE IF NOT EXISTS wallet_refunds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_code TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'جنيه',
  amount REAL NOT NULL,
  channel TEXT,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'بانتظار الاعتماد',
  idem TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT,
  decided_at TEXT,
  decided_by TEXT,
  decision_note TEXT
);
-- clientwallet.js
CREATE TABLE IF NOT EXISTS wallet_topups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_code TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'جنيه',
  amount REAL NOT NULL,
  method TEXT NOT NULL,
  ref_no TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'بانتظار التأكيد',
  idem TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT,
  decided_at TEXT,
  decided_by TEXT,
  decision_note TEXT,
  credit_id INTEGER
);
-- weather.js
CREATE TABLE IF NOT EXISTS weather_alerts(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      op TEXT NOT NULL, metric TEXT NOT NULL, day TEXT NOT NULL,
      value REAL, threshold REAL, at TEXT NOT NULL, users INTEGER NOT NULL DEFAULT 0,
      UNIQUE(op, metric, day));
