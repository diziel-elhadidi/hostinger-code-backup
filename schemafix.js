'use strict';
// P9 (20 ديسمبر 2026، أمر main): الحارس طلّع ٢٢ حاجة ناقصة على قاعدة برود نفسها — جداول وأعمدة الكود بيقراها
// ويكتب فيها فعلاً. الملف ده بيعملها كلها عند الإقلاع، بعد تحميل كل الوحدات (هي اللي بتعمل جداولها)، وبطريقة
// آمنة للتكرار: CREATE TABLE IF NOT EXISTS + ALTER محروس بفحص وجود العمود.
// المصدر لكل بند: مكان استخدامه في الكود (مكتوب جنبه). مفيش تخمين.

// 2026-12-21 (توجيه main): كل حساب جديد بدور إلزامي لازم ياخد مهلة 2FA تلقائيًا — مفيش null.
//   تريجر على مستوى القاعدة بيغطي كل مسارات الإنشاء (الشاشة · التسجيل · السكربتات) بدل ما نلمس كل مسار لوحده.
function twofaGraceTrigger(db) {
  try {
    db.exec(`CREATE TRIGGER IF NOT EXISTS trg_users_twofa_grace AFTER INSERT ON users
      WHEN NEW.twofa_grace IS NULL
      BEGIN
        UPDATE users SET twofa_grace = date('now', '+' || COALESCE((SELECT CAST(REPLACE(v,'"','') AS INTEGER) FROM settings WHERE k='twofa_grace_days'), 3) || ' days')
        WHERE id = NEW.id AND twofa_grace IS NULL;
      END`);
    return true;
  } catch (e) { return false; }
}

function ensure(db) {
  twofaGraceTrigger(db);
  // TRIP-13 / UJ-LOAD-27 (٢ يناير ٢٠٢٧، قرار محمد): إقرار استلام المستلم — الاسم على النقلة، والتوقيع
  //   **مرفق** في نفس جدول attachments بنوع «توقيع المستلم» (نفس حماية أدلة التسليم: مفيش تعديل).
  //   العمودين دول بيقراهم مسار التسليم في driver.js (بوابة إتمام «تم التسليم»).
  try { const _add2 = (t, c, ty) => { try { const has = new Set(db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name)); if (!has.has(c)) db.exec(`ALTER TABLE "${t}" ADD COLUMN "${c}" ${ty}`); } catch (e) { } };
    _add2('operations', 'recv_name', 'TEXT'); _add2('operations', 'recv_sign', 'TEXT'); } catch (e) { }
  // 2026-12-21: fin_audit + تريجراته المالية — كانت على برود بس ومش في مسار البناء.
  try { require('./fin-audit-schema').ensure(db); } catch (e) { try { console.error('fin-audit-schema: ' + (e && e.message)); } catch (x) {} }
  const hasT = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
  const cols = (t) => new Set(db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
  const add = (t, c, ty) => {
    if (!hasT(t)) return null;                       // الجدول نفسه بيتعمل في مكان تاني؛ الـALTER يستنى
    if (cols(t).has(c)) return null;
    db.exec(`ALTER TABLE "${t}" ADD COLUMN "${c}" ${ty}`);
    return t + '.' + c;
  };
  const done = [];

  // ---- جداول ناقصة ----
  // app_secrets: unsub.js (SELECT v FROM app_secrets WHERE k='unsub') — INSERT OR IGNORE(k,v)
  db.exec('CREATE TABLE IF NOT EXISTS app_secrets (k TEXT PRIMARY KEY, v TEXT)');
  // email_optout: unsub.js (SELECT 1 … WHERE email=?) + (SELECT email, at … ORDER BY at DESC)
  db.exec('CREATE TABLE IF NOT EXISTS email_optout (email TEXT PRIMARY KEY, at TEXT)');
  // op_extras: opextras.js (SELECT k, v … WHERE operation=?) + INSERT … ON CONFLICT(operation,k)
  db.exec('CREATE TABLE IF NOT EXISTS op_extras (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, k TEXT NOT NULL, v TEXT, by TEXT, at TEXT, UNIQUE(operation,k))');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS op_extras_op_k_uq ON op_extras(operation,k)');   // ON CONFLICT(operation,k) محتاج الفهرس ده

  // alerts/dev_plan بيتعملوا جوه دوال (مش وقت التحميل)، فلو مش موجودين بنعملهم هنا بنفس أعمدة الكود + الناقص.
  // لو موجودين، الـCREATE بيتخطى والـALTER تحت بيضيف الناقص.
  db.exec("CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, kind TEXT, entity TEXT, code TEXT, field TEXT, before TEXT, after TEXT, task_ref TEXT, reason TEXT, actor TEXT, executor TEXT, sent INTEGER DEFAULT 0, sent_at TEXT, fields TEXT, summary TEXT, client_name TEXT, task_title TEXT)");
  db.exec("CREATE TABLE IF NOT EXISTS dev_plan (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, status TEXT NOT NULL, pct INTEGER NOT NULL DEFAULT 0, pct_set INTEGER NOT NULL DEFAULT 0, owner TEXT, owner_kind TEXT, note TEXT, ref TEXT, updated_by TEXT, updated_at TEXT, created_at TEXT, source TEXT, order_no TEXT, evidence TEXT, evidence_state TEXT, prev_ref TEXT, group_name TEXT)");

  // جداول الكود بيكتب فيها ومفيش CREATE ليها في أي مكان — موجودة على برود من نسخة قديمة، وغايبة على أي تثبيت جديد.
  // الأعمدة مستخرجة من الـINSERT/SELECT الفعلي في الكود (مش تخمين)، وأي عمود زيادة على برود مش هنا.
  db.exec('CREATE TABLE IF NOT EXISTS deleted_rows (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, tbl TEXT, code TEXT, row_json TEXT, src TEXT)');   // actionlog.js:129 + accountdel.js:210
  db.exec('CREATE TABLE IF NOT EXISTS bol_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_id INTEGER, operation TEXT, amount REAL, fee REAL, cur TEXT, paid_at TEXT, ref TEXT, status TEXT, payer TEXT, in_channel_id INTEGER, out_channel_id INTEGER, note TEXT, created_by TEXT, created_at TEXT)');   // bolpayments.js:113,1099
  db.exec('CREATE TABLE IF NOT EXISTS device_locs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, did TEXT, lat REAL, lng REAL, acc REAL, ts INTEGER, ip TEXT)');   // server.js:2254 + devmap.js/drvsess.js
  db.exec('CREATE INDEX IF NOT EXISTS device_locs_user_ts ON device_locs(user_id, ts)');
  // price_lists: التعريف لازم يطابق أعمدة برود الفعلية (15 عمود) — تعريف ب٣ أعمدة كان هيعمل جدول ناقص على أي تثبيت جديد
  db.exec('CREATE TABLE IF NOT EXISTS price_lists (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, company TEXT, list_date TEXT, origin TEXT, currency TEXT, pricing_basis TEXT, source_doc TEXT, source_sheet TEXT, import_batch TEXT, superseded_by TEXT, created_at TEXT, type TEXT, fuel_indexed INTEGER DEFAULT 1)');
  db.exec('CREATE TABLE IF NOT EXISTS pw_email_req (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, email TEXT NOT NULL, phone TEXT, ip TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'pending\', decided_by TEXT, decided_at TEXT)');   // pwreset.js:13
  db.exec('CREATE TABLE IF NOT EXISTS dev_plan_hist (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, at TEXT NOT NULL, by TEXT, action TEXT NOT NULL, field TEXT, before TEXT, after TEXT)');   // devplan.js:22
  db.exec(`CREATE TABLE IF NOT EXISTS bol_pay_links (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_id INTEGER NOT NULL, bol_no TEXT, milestone TEXT NOT NULL, amount REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP', product_code TEXT, redirect_url TEXT, status TEXT NOT NULL DEFAULT 'created', provider TEXT NOT NULL DEFAULT 'easykash', created_by TEXT, created_at TEXT NOT NULL, checked_at TEXT, raw TEXT, pay_token TEXT, UNIQUE(product_code))`);   // paylink.js:15-33
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS bol_pay_links_token ON bol_pay_links(pay_token)');

  // dept_plans: escalation.js:87-89 — SELECT id … WHERE dept=? AND period=? ثم INSERT(dept,period,target,actual) وUPDATE target
  db.exec('CREATE TABLE IF NOT EXISTS dept_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, period TEXT NOT NULL, target REAL, actual REAL)');

  // ---- أعمدة على جداول موجودة ----
  // odo.js:13 — UPDATE operations SET odo_km=?, gps_km=?, odo_flag=? ; fleet.js بيقراهم
  for (const [c, ty] of [['odo_km', 'REAL'], ['gps_km', 'REAL'], ['odo_flag', 'TEXT']]) { const r = add('operations', c, ty); if (r) done.push(r); }
  // operations.plate / driver_name — بتتقرا في agent.js, agentroom.js, portal
  for (const [c, ty] of [['plate', 'TEXT'], ['driver_name', 'TEXT']]) { const r = add('operations', c, ty); if (r) done.push(r); }
  // db.js:630 — INSERT INTO audit(… executor, task_ref)
  for (const [c, ty] of [['executor', 'TEXT'], ['task_ref', 'TEXT']]) { const r = add('audit', c, ty); if (r) done.push(r); }
  // portal.js:62 CREATE client_contracts ناقص pay_terms/advance_pct (ccontract.js, ctrtpl.js بيقروا *)
  for (const [c, ty] of [['pay_terms', 'TEXT'], ['advance_pct', 'REAL']]) { const r = add('client_contracts', c, ty); if (r) done.push(r); }
  // db.js:615 — INSERT INTO alerts(… summary, client_name, task_title)
  for (const [c, ty] of [['summary', 'TEXT'], ['client_name', 'TEXT'], ['task_title', 'TEXT']]) { const r = add('alerts', c, ty); if (r) done.push(r); }
  // emailauth.js:20 / otp.js:9 — بيضيفوهم وقت التحميل، بس بعد ما الحارس بيشتغل
  { const r = add('users', 'email_verified', 'INTEGER NOT NULL DEFAULT 0'); if (r) done.push(r); }
  { const r = add('users', 'twofa_grace', 'TEXT'); if (r) done.push(r); }
  // places.js:241 — INSERT/UPDATE places(… name_en …)
  { const r = add('places', 'name_en', 'TEXT'); if (r) done.push(r); }
  // devplan.js:6 CREATE dev_plan ناقص ٦ أعمدة بيستخدمها devplan.js/apps.js/aihq.js
  for (const [c, ty] of [['source', 'TEXT'], ['order_no', 'TEXT'], ['evidence', 'TEXT'], ['evidence_state', 'TEXT'], ['prev_ref', 'TEXT'], ['group_name', 'TEXT']]) { const r = add('dev_plan', c, ty); if (r) done.push(r); }

  if (done.length) console.log('[schemafix] أُضيف: ' + done.join(', '));

  db.exec("CREATE TABLE IF NOT EXISTS dash_ctx ( id INTEGER PRIMARY KEY CHECK (id=1), actor TEXT NOT NULL DEFAULT 'system' )");   // dash_ctx
  db.exec("CREATE TABLE IF NOT EXISTS \"dash_items\" ( code TEXT PRIMARY KEY, title TEXT NOT NULL, section TEXT NOT NULL DEFAULT '', status TEXT NOT NULL CHECK (status IN ('شغال','مفتوح','موقوف على طرف خارجي','موقوف على قرار محمد','معتمد','خلص')), owner TEXT NOT NULL CHECK (owner IN ('المالك','كلود','وكيل الحسابات والتحصيل','وكيل التطبيق','وكيل النشر والتشغيل','غرفة العمليات','وكيل التوثيق والمعايير','وكيل القانون والعقود','وكيل الأمن والجهات الخارجية')), evidence_url TEXT NOT NULL DEFAULT '', evidence_opened TEXT NOT NULL DEFAULT '', standard_code TEXT NOT NULL DEFAULT '', source_note TEXT NOT NULL DEFAULT '', needed TEXT NOT NULL DEFAULT '', due_date TEXT NOT NULL DEFAULT '', is_external INTEGER NOT NULL DEFAULT 0 CHECK (is_external IN (0,1)), last_update TEXT NOT NULL DEFAULT '', reviewed_by TEXT, reviewed_at TEXT, review_evidence TEXT, legacy_no_review INTEGER NOT NULL DEFAULT 0 CHECK (legacy_no_review IN (0,1)), executor TEXT NOT NULL DEFAULT '', has_link INTEGER GENERATED ALWAYS AS (CASE WHEN evidence_url LIKE 'http%' THEN 1 ELSE 0 END) VIRTUAL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, evidence_type TEXT, verification_method TEXT, item_kind TEXT NOT NULL DEFAULT 'شغل' CHECK (item_kind IN ('شغل','مقترح')), evidence_state TEXT, media_url TEXT NOT NULL DEFAULT '', review_link TEXT NOT NULL DEFAULT '', CHECK (status <> 'خلص' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND review_evidence IS NOT NULL) OR legacy_no_review = 1) )");   // dash_items
  db.exec("CREATE TABLE IF NOT EXISTS email_log ( id INTEGER PRIMARY KEY AUTOINCREMENT, by_user TEXT, to_addr TEXT, subject TEXT, entity TEXT, ref TEXT, marketing INTEGER DEFAULT 0, status TEXT, error TEXT, at TEXT )");   // email_log
  db.exec("CREATE TABLE IF NOT EXISTS detention_rates(id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, ref TEXT NOT NULL, per_block REAL, block_hours REAL, currency TEXT, free_hours REAL, bearer TEXT, note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT)");   // detention_rates
  db.exec("CREATE TABLE IF NOT EXISTS followups (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, party TEXT, owner TEXT, last_action TEXT, last_action_at TEXT, next_step TEXT, due_date TEXT, status TEXT NOT NULL DEFAULT 'مفتوح', evidence TEXT, created_at TEXT, updated_at TEXT)");   // followups
  db.exec("CREATE TABLE IF NOT EXISTS fx_rates ( id INTEGER PRIMARY KEY AUTOINCREMENT, currency TEXT NOT NULL, rate_date TEXT NOT NULL, rate_to_egp REAL NOT NULL CHECK (rate_to_egp > 0), set_by TEXT NOT NULL, set_at TEXT NOT NULL DEFAULT (datetime('now')), note TEXT, is_test INTEGER NOT NULL DEFAULT 0, UNIQUE(currency, rate_date), CHECK (UPPER(currency) <> 'EGP' AND currency <> 'جنيه') )");   // fx_rates
  db.exec("CREATE TABLE IF NOT EXISTS content_items ( id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, channel TEXT, audience TEXT, kind TEXT, status TEXT, scheduled_at TEXT, published_at TEXT, link TEXT, campaign TEXT, owner TEXT, body TEXT, notes TEXT, views INTEGER DEFAULT 0, clicks INTEGER DEFAULT 0, leads INTEGER DEFAULT 0, created_at TEXT , is_test INTEGER NOT NULL DEFAULT 0)");   // content_items
  db.exec("CREATE TABLE IF NOT EXISTS campaigns ( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, audience TEXT, channel TEXT, start_date TEXT, end_date TEXT, notes TEXT, active INTEGER DEFAULT 1, created_by TEXT, created_at TEXT , is_test INTEGER NOT NULL DEFAULT 0)");   // campaigns
  db.exec("CREATE TABLE IF NOT EXISTS intake_requests(id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT, telegram_message_id TEXT, chat_id TEXT, sender TEXT, text TEXT, sent_at TEXT, kind TEXT, status TEXT, task_code TEXT, missing TEXT, link TEXT, created_at TEXT, created_by TEXT)");   // intake_requests
  db.exec("CREATE TABLE IF NOT EXISTS it_assets ( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, kind TEXT, serial TEXT, assigned_to TEXT, location TEXT, purchase_date TEXT, cost REAL, warranty_end TEXT, status TEXT, contract TEXT, notes TEXT, created_by TEXT, created_at TEXT, updated_at TEXT )");   // it_assets
  db.exec("CREATE TABLE IF NOT EXISTS it_tickets ( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, title TEXT, body TEXT, category TEXT, priority TEXT, status TEXT, reporter TEXT, reporter_name TEXT, assignee TEXT, assignee_name TEXT, resolution TEXT, created_at TEXT, updated_at TEXT, resolved_at TEXT )");   // it_tickets
  db.exec("CREATE TABLE IF NOT EXISTS it_comments ( id INTEGER PRIMARY KEY AUTOINCREMENT, ticket TEXT, by_user TEXT, text TEXT, at TEXT )");   // it_comments
  db.exec("CREATE TABLE IF NOT EXISTS legal_accept ( id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, doc_id INTEGER, kind TEXT, version INTEGER, at TEXT, ip TEXT, via TEXT )");   // legal_accept
  db.exec("CREATE TABLE IF NOT EXISTS legal_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, audience TEXT NOT NULL DEFAULT 'all', version INTEGER NOT NULL DEFAULT 1, title TEXT, body TEXT, status TEXT NOT NULL DEFAULT 'draft', required INTEGER NOT NULL DEFAULT 1, note TEXT, created_by TEXT, created_at TEXT, published_by TEXT, published_at TEXT, title_ar TEXT, title_en TEXT, body_ar TEXT, body_en TEXT)");   // legal_docs
  db.exec("CREATE TABLE IF NOT EXISTS fx_exchanges ( id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, from_treasury TEXT, to_treasury TEXT, amount_out REAL, cur_out TEXT, amount_in REAL, cur_in TEXT, rate REAL, ref_no TEXT, evidence TEXT, note TEXT, by_user TEXT, at TEXT, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT )");   // fx_exchanges
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations ( name TEXT PRIMARY KEY, file_md5 TEXT, applied_at TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('applied', 'already-applied')), applied_by TEXT, note TEXT )");   // schema_migrations
  // SETTINGS-CREATE-TABLE-IN-ROUTE (صف ٢٤٥٠) + PAY_SCHED_HISTORY-STORES-OLD-VALUES (صف ٢٤٤٩):
  //   جدول تاريخ جدول السداد مكانه هنا مش جوّه راوت الحفظ، وبيسجّل القيم القديمة **والجديدة**.
  db.exec("CREATE TABLE IF NOT EXISTS pay_sched_history (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, by_user TEXT, deposit REAL, after_load REAL, before_unload REAL, new_deposit REAL, new_after_load REAL, new_before_unload REAL, note TEXT)");
  for (const c of ['new_deposit', 'new_after_load', 'new_before_unload']) { try { db.exec('ALTER TABLE pay_sched_history ADD COLUMN ' + c + ' REAL'); } catch (e) {} }
  db.exec("CREATE TABLE IF NOT EXISTS contract_pay_terms (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, code TEXT, name TEXT, deposit_pct REAL DEFAULT 10, after_load_pct REAL DEFAULT 60, before_unload_pct REAL DEFAULT 30, active INTEGER DEFAULT 1, notes TEXT, created_at TEXT NOT NULL, created_by TEXT, updated_at TEXT)");   // contract_pay_terms
  db.exec("CREATE TABLE IF NOT EXISTS pay_channels ( id INTEGER PRIMARY KEY AUTOINCREMENT, owner_user_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('bank','wallet','cash','other')), label TEXT, number TEXT, holder TEXT, active INTEGER NOT NULL DEFAULT 1, created_by TEXT NOT NULL, created_at TEXT NOT NULL, updated_by TEXT, updated_at TEXT , \"note\" TEXT)");   // pay_channels
  db.exec("CREATE TABLE IF NOT EXISTS persons ( code TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'فرد', name TEXT NOT NULL, national_id TEXT, phone TEXT, email TEXT, address TEXT, commercial_reg TEXT, tax_no TEXT, responsible_person_code TEXT, missing_national_id INTEGER NOT NULL DEFAULT 0, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT , \"id_is_placeholder\" INTEGER DEFAULT 0)");   // persons
  db.exec("CREATE TABLE IF NOT EXISTS person_links ( id INTEGER PRIMARY KEY AUTOINCREMENT, person_code TEXT NOT NULL, entity_type TEXT NOT NULL, entity_code TEXT NOT NULL, role TEXT, created_at TEXT NOT NULL, UNIQUE(entity_type, entity_code) )");   // person_links
  db.exec("CREATE TABLE IF NOT EXISTS task_proofs ( id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER, task_code TEXT, kind TEXT NOT NULL, ref TEXT, note TEXT, by TEXT, at TEXT NOT NULL , screen_no TEXT, button_no TEXT)");   // task_proofs
  add("agents", "national_id", "TEXT");
  add("signups", "national_id", "TEXT");   // 2026-12-22 (UJ-VR-06): الرقم القومي لازم يتحفظ مع طلب التسجيل نفسه   // 2026-12-22 (UJ-VR-06): الوكلاء كانوا خارج قاعدة الرقم القومي
  add("tasks", "verify_note", "TEXT");
  add("agent_status", "name_en", "TEXT");   // UJ-I18N-4 (2026-12-22): كل جدول فيه name_ar لازم فيه name_en
  add("cargo_safety", "name_en", "TEXT");
  add("signups", "provider_specialty", "TEXT");
  add("operations", "reopen_reason", "TEXT");
  add("operations", "reopened_at", "TEXT");
  add("operations", "reopened_by", "TEXT");
  add("operations", "reopen_count", "INTEGER");
  add("dev_plan", "doc_status", "TEXT");
  add("dev_plan", "doc_by", "TEXT");
  add("dev_plan", "doc_at", "TEXT");
  add("dev_plan", "doc_expert", "TEXT");
  add("dev_plan", "doc_note", "TEXT");
  add("dev_plan", "due", "TEXT");
  add("dev_plan", "pr_rev", "REAL");
  add("dev_plan", "pr_legal", "REAL");
  add("dev_plan", "pr_dep", "REAL");
  add("dev_plan", "pr_eff", "REAL");
  add("dev_plan", "pr_spd", "REAL");
  add("dev_plan", "pr_total", "REAL");
  add("dev_plan", "pr_why", "TEXT");
  add("dev_plan", "pr_at", "TEXT");
  add("dev_plan_hist", "decision_id", "INTEGER");
  add("dev_plan_hist", "decision_txt", "TEXT");
  add("offers", "agent_code", "TEXT");
  add("offers", "agent_pct", "REAL");


  // ٢٨ ديسمبر ٢٠٢٦ (أمر محمد عبر main — SCHEMA_GUARD_STRICT صارم افتراضيًا): الأعمدة اللي الكود
  // بيستخدمها وماكانتش بتتعمل في الهجرة. الوضع الصارم بيوقع الإقلاع على أي عمود ناقص،
  // فبتتعمل هنا مرة واحدة وبتبقى جزء من السكيما.
  add("users", "terms_need", "TEXT");
  add("audit", "executor", "TEXT");
  add("audit", "task_ref", "TEXT");
  add("drivers", "training_state", "TEXT");
  add("drivers", "training_score", "REAL");
  add("drivers", "training_at", "TEXT");
  add("tasks", "verify_note", "TEXT");
  add("signups", "provider_specialty", "TEXT");
  add("operations", "dwell_fee_review", "TEXT");
  add("operations", "dwell_fee_approved_egp", "REAL");
  add("operations", "dwell_fee_approved_by", "TEXT");
  add("operations", "dwell_fee_approved_at", "TEXT");
  add("operations", "odocs_method", "TEXT");
  add("operations", "odocs_ref", "TEXT");
  add("operations", "odocs_holder", "TEXT");
  add("operations", "odocs_state", "TEXT");
  add("operations", "odocs_at", "TEXT");
  add("operations", "odocs_history", "TEXT");
  add("operations", "c_docs_fee", "TEXT");
  add("operations", "plate", "TEXT");
  add("operations", "driver_name", "TEXT");
  add("operations", "provider_pct", "REAL");
  add("operations", "provider_amt", "REAL");
  add("operations", "provider_party", "TEXT");
  add("operations", "agree_hash", "TEXT");
  add("operations", "agree_at", "TEXT");
  add("operations", "agree_by", "TEXT");
  add("operations", "agree_device", "TEXT");
  add("operations", "agree_total", "REAL");
  add("operations", "agree_lines", "TEXT");
  add("incidents", "ins_filed_at", "TEXT");
  add("incidents", "ins_settled_at", "TEXT");
  add("incidents", "ins_note", "TEXT");
  add("incidents", "sc_json", "TEXT");
  add("incidents", "sc_police_no", "TEXT");
  add("incidents", "sc_det_days", "INTEGER");
  add("incidents", "sc_det_authority", "TEXT");
  add("incidents", "sc_det_released_at", "TEXT");
  add("incidents", "sc_saved_at", "TEXT");
  add("incidents", "sc_saved_by", "TEXT");

  // DEF-138 (٣١ ديسمبر ٢٠٢٦): اللي الماسح `ops/sql-cols-scan.js` طلّعه بعد ما الـensure بقى شغّال.
  //   كل سطر جنبه مكان استخدامه في الكود — مفيش تخمين.
  add("audit", "ref_code", "TEXT");                 // afterhours.js:152
  add("bol_decisions", "by_user", "TEXT");          // controlcenter.js:49
  add("bol_payments", "at", "TEXT");                // controlcenter.js:58 · dbol.js:234
  add("bol_payments", "method", "TEXT");            // controlcenter.js:58 · dbol.js:234
  add("payment_receipts", "bank", "TEXT");          // paymentreceipts.js:205
  add("payment_receipts", "cheque_date", "TEXT");   // paymentreceipts.js:205
  add("bol_payments", "bol_no", "TEXT");            // controlcenter.js:58
  add("operations", "custody_driver_ack", "TEXT");  // custodyflow.js:325
  add("operations", "custody_client_ack", "TEXT");  // custodyflow.js:366
  add("trucks", "trailer_exp", "TEXT");             // db.js:394
  add("payment_receipts", "cheque_no", "TEXT");     // paymentreceipts.js:205
  add("bols", "receiver_name", "TEXT");             // portal.js:1009
  add("offers", "price_rounds", "TEXT");            // priceapprove.js:93 · 103
  add("weigh_tickets", "drv_weight", "REAL");       // weigh.js:87
  add("weigh_tickets", "drv_weight_state", "TEXT"); // weigh.js:111
  // جدول قديم (مش بديل المحفظة): wallet.js بيقراه في ورقة الترحيل، وقراءته فاشلة = صفر أرصدة قديمة.
  //   بينشأ فاضي عشان القراءة تنجح وترجّع صفر بدل ما ترمي — مش بديل لـ wallet_accounts.
  try { if (!hasT('client_wallet')) { db.exec('CREATE TABLE IF NOT EXISTS client_wallet (id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT, party TEXT, code TEXT, direction TEXT, amount REAL, balance REAL, currency TEXT, note TEXT, at TEXT)'); done.push('client_wallet (legacy)'); } } catch (e) { console.error('[schemafix] client_wallet: ' + (e && e.message)); }

  // ٢٨ ديسمبر ٢٠٢٦ (أمر محمد عبر main): تريجرات تدقيق على الدفتر — تسجّل مش تمنع.
  // بتتعمل هنا عشان تشتغل مع كل إقلاع من غير ما نلمس server.js.
  try { require('./tripagree').ensure(); done.push('tripagree'); } catch (e) { console.error('[tripagree] ' + (e && e.message)); }
  try { require('./weigh').ensure(); done.push('weigh'); } catch (e) { console.error('[tripagree] ' + (e && e.message)); }
  try { require('./glaudit').ensure(db); done.push('glaudit'); } catch (e) { console.error('[glaudit] ' + (e && e.message)); if (process.env.SCHEMA_GUARD_STRICT === '1') throw e; }

  return done;
}

module.exports = { twofaGraceTrigger, ensure };
