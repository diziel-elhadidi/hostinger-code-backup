'use strict';
// P9 (20 ديسمبر 2026، أمر main): الحارس طلّع ٢٢ حاجة ناقصة على قاعدة برود نفسها — جداول وأعمدة الكود بيقراها
// ويكتب فيها فعلاً. الملف ده بيعملها كلها عند الإقلاع، بعد تحميل كل الوحدات (هي اللي بتعمل جداولها)، وبطريقة
// آمنة للتكرار: CREATE TABLE IF NOT EXISTS + ALTER محروس بفحص وجود العمود.
// المصدر لكل بند: مكان استخدامه في الكود (مكتوب جنبه). مفيش تخمين.

function ensure(db) {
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
  // fin_audit: مفيش CREATE ليه في أي مكان في الكود — بيتكتب من triggers على برود، وبيتقرا في nightly.js:197
  // (SELECT count(*) n, COALESCE(MAX(id),0) mx FROM fin_audit) وبيتمسح في wipeops.js:23. غايبة على أي تثبيت جديد
  // فنبض الفحص المالي بيرمي fin_audit_tick_error في صمت كل ساعة (20 ديسمبر 2026، محلي على قاعدة جديدة).
  // العمود المؤكد من الكود هو id بس (MAX(id) + AUTOINCREMENT زي باقي جداول التدقيق)؛ لو على برود أعمدة زيادة،
  // الـCREATE IF NOT EXISTS مش بيلمسها.
  db.exec('CREATE TABLE IF NOT EXISTS fin_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT)');
  db.exec('CREATE TABLE IF NOT EXISTS price_lists (code TEXT PRIMARY KEY, type TEXT, fuel_indexed INTEGER DEFAULT 1)');   // db.js:334-335 — مفيش كود بيقراها غير كده
  db.exec('CREATE TABLE IF NOT EXISTS pw_email_req (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, email TEXT NOT NULL, phone TEXT, ip TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'pending\', decided_by TEXT, decided_at TEXT)');   // pwreset.js:13
  db.exec('CREATE TABLE IF NOT EXISTS dev_plan_hist (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, at TEXT NOT NULL, by TEXT, action TEXT NOT NULL, field TEXT, before TEXT, after TEXT)');   // devplan.js:22
  db.exec(`CREATE TABLE IF NOT EXISTS bol_pay_links (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_id INTEGER NOT NULL, bol_no TEXT, milestone TEXT NOT NULL, amount REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP', product_code TEXT, redirect_url TEXT, status TEXT NOT NULL DEFAULT 'created', provider TEXT NOT NULL DEFAULT 'easykash', created_by TEXT, created_at TEXT NOT NULL, checked_at TEXT, raw TEXT, pay_token TEXT, UNIQUE(product_code))`);   // paylink.js:15-33
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS bol_pay_links_token ON bol_pay_links(pay_token)');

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
  return done;
}

module.exports = { ensure };
