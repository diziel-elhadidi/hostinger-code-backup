'use strict';
// TEST-FILTER-ALL: خريطة تشخيص للروابط المكسورة — يجب أن ترى التيست لتبلّغ عن مرجع ناقص.
// «القرارات والمعلومات» — طلب المالك عبر Main (72003845 / 72013217 / 72023729):
//   سجل قرارات بأرقام DEC وحالات (مفتوح / شغال عليه / اتنفذ / ملغي)، توثيق مسحوب من الشغل الفعلي،
//   خريطة معلومات من schema الداتابيز الحقيقية، وطبقة فحص بتعلّم الأحمر مع سبب قصير.
// السجل توثيقي: ما بيغيّرش سلوك النظام، ومفيش حذف — التصحيح بقرار جديد.
const D = require('./db');
const EX = require('./extras');
const M = require('./meta');

const now = () => new Date().toISOString();
const todayISO = require('./cairoday').todayISO;   // PL-575: تاريخ القاهرة مش UTC
const pad3 = (n) => String(n).padStart(3, '0');
const clean = (t) => String(t || '').replace(/"/g, '');
const cols = (t) => { try { return D.db.prepare('PRAGMA table_info("' + clean(t) + '")').all().map((c) => c.name); } catch (e) { return []; } };
const tableExists = (t) => { try { return !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(clean(t)); } catch (e) { return false; } };
function addCol(t, name, def) { const c = cols(t); if (!c.length || c.includes(name)) return; try { D.db.exec('ALTER TABLE "' + clean(t) + '" ADD COLUMN ' + name + ' ' + def); } catch (e) { console.error('decismap addCol', t, name, e && e.message); } }

const LIFECYCLE = ['مفتوح', 'شغال عليه', 'معتمد', 'اتنفذ', 'ملغي'];
const DECIDER = ['محمد', 'وكيل', 'فريق'];

// ---------- schema ----------
addCol('sys_decisions', 'code', 'TEXT');
addCol('sys_decisions', 'decider', 'TEXT');
addCol('sys_decisions', 'impact', 'TEXT');
addCol('sys_decisions', 'lifecycle', 'TEXT');
addCol('sys_decisions', 'parent_code', 'TEXT');
addCol('sys_decisions', 'entry_type', "TEXT DEFAULT 'قرار جديد'");
addCol('sys_decisions', 'amend_reason', 'TEXT');
D.db.exec("CREATE TABLE IF NOT EXISTS dec_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, dec_code TEXT NOT NULL, kind TEXT NOT NULL, title TEXT, url TEXT, name TEXT, mime TEXT, size INTEGER, stored TEXT, note TEXT, by TEXT, at TEXT)");
D.db.exec("CREATE TABLE IF NOT EXISTS dec_tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, dec_code TEXT NOT NULL, task_code TEXT NOT NULL, at TEXT, by TEXT, UNIQUE(dec_code, task_code))");
D.db.exec("CREATE INDEX IF NOT EXISTS dec_proofs_code ON dec_proofs(dec_code)");
D.db.exec("CREATE TABLE IF NOT EXISTS check_rules (rule_key TEXT PRIMARY KEY, name TEXT NOT NULL, cond TEXT NOT NULL, tbl TEXT, field TEXT, reason TEXT NOT NULL, severity TEXT NOT NULL DEFAULT 'red', active INTEGER NOT NULL DEFAULT 1, updated_at TEXT)");

function nextSeq() {
  const rows = D.db.prepare("SELECT code FROM sys_decisions WHERE code LIKE 'DEC-%'").all();
  let m = 0;
  for (const r of rows) { const n = parseInt(String(r.code).slice(4), 10); if (n > m) m = n; }
  return m + 1;
}

// ---------- قرارات حقيقية (بمصادرها) ----------
// كل صف: [التاريخ، رقم الرسالة/المصدر، المصدر، مين قرر، نص القرار، التفاصيل، الأثر، المجال، الحالة، الباتش]
const SEED = [
  ['2026-12-07', '71988657', 'محمد عبر تيليجرام + تقرير وكيل «وسطاء تأمين للسواقين»', 'محمد',
    'شراكة مع وسيط تأمين مرخَّص — لا تأسيس وساطة تأمين',
    'الرد الحرفي: «نعرضه لو نقدر ايه يمنعنا». العرض مسموح تحت ترخيص وسيط مرخّص بعقد بيسمينا قناة تسويق وتوزيع، والوسيط هو اللي بيعقد البوليصة. ممنوع علينا لوحدنا: تحصيل أقساط في حسابنا، إعطاء نصيحة تأمينية، أو تسمية نفسنا وسيط.',
    'مسار التأمين بقى «عرض تحت ترخيص غيرنا»؛ أي تحصيل لازم يروح للوسيط أو شركة التأمين', 'التأمين', 'شغال عليه', ''],
  ['2026-12-07', '72003845', 'محمد عبر تيليجرام', 'محمد',
    'حساب Google Play Console شركة على البريد نفسه (لا فردي)',
    'الرد الحرفي: «حسابنا شركة ع نفس الايميل». ومعه D-U-N-S، ولدينا تطبيق مرفوع من قبل باسم «diziel app» — ويجب الرفع بمفتاح الرفع القديم نفسه.',
    'الرفع على جوجل بحساب شركة + D-U-N-S؛ مسار الحساب الفردي (12 تيستر × 14 يوم) مالوش لازمة', 'التطبيقات', 'شغال عليه', ''],
  ['2026-12-07', 'بدون رقم محفوظ (قرار محمد عبر Main)', 'محمد عبر Main', 'محمد',
    'مستندات السائقين (مخدرات / فيش / تصريح دخول / تأشيرة) اختيارية وليست شرطًا للرحلة',
    'كل مستند مكتوب بجواره «(اختياري)» في شاشة الموظفين وشاشة السائقين، ومكتوب للسائق إنها لن تؤخر رحلته إن كانت ناقصة.',
    'شاشة مستندات السائقين اتبنت على التيست: عمود لكل مستند + كارت «مستنداتي (اختيارية)»', 'التشغيل', 'اتنفذ', 'v=1cccdcdf6d'],
  ['2026-12-07', 'بدون رقم محفوظ (قرار محمد عبر Main)', 'محمد عبر Main', 'محمد',
    'الدارك مود إجباري على كل شاشات النظام (الفاتح مرفوض)',
    'الملاحظة: «التاب طالع فاتح/أبيض بالكامل، وده مرفوض — الدارك مود شرط عند محمد»، وأسماء التطبيقات لازم تبقى واضحة على الغامق.',
    'كروت التطبيقات والمراحل على الثيم الغامق + سواتش كاش المتصفح اتصلح (البلوك الأبيض اتشال)', 'التصميم', 'اتنفذ', 'v=92a235bffc'],
  ['2026-12-07', '71581140', 'محمد عبر تيليجرام', 'محمد',
    'أنواع الطلب التلاتة في تطبيق العميل: نقلة واحدة / طلبات متعددة / عقد مفتوح',
    'أول ما يدوس «+ طلب نقل جديد» بيسأله نوع الطلب. نقلة واحدة = الفورم القديم بالحرف، طلبات متعددة = عدد عربيات ونوع ومدة ومسار متكرر بانتظار تسعير العمليات، عقد مفتوح = طلب عرض بسيط.',
    'شاشة الطلب الجديدة على التيست + تسمية الأنواع اتظبطت بعد ملاحظته', 'تطبيق العميل', 'اتنفذ', 'v=3efb7ecdee'],
  ['2026-12-07', '71988657', 'بحث وكيل «وسطاء تأمين للسواقين» + قرار محمد', 'محمد',
    'استبعاد الوسطاء غير المسجلين في سجل الهيئة العامة للرقابة المالية',
    'shefae.com تبيّن أنها منصة خدمات طبية لا وسيط تأمين مسجل، واسمها غير موجود في سجل وسطاء التأمين. وأي وسيط في القائمة يجب أن يكون مسجلًا في الهيئة.',
    'قايمة الوسطاء المرشحين للشراكة بتتفلتر على السجل الرسمي قبل أي كلام تجاري', 'التأمين', 'شغال عليه', ''],
  ['2026-12-07', '72012420', 'محمد عبر تيليجرام', 'محمد',
    'كل قرار وكل مهمة لازم معاها توثيق مسحوب من الشغل الفعلي (ملف / لينك / لقطة / رقم عملية)',
    'الرد الحرفي: «واعمل توثيق هناك مسحوب بعد ماتتنفذ المهمه أو القرار». والتوثيق يُعلَّق على القرار أول ما تُقفل المهمة، لا نص مكتوب باليد.',
    'عمود توثيق في الشاشة: عدد الأدلة + «ناقص» بالأحمر لو القرار اتنفذ ومفيش دليل', 'الحوكمة', 'اتنفذ', ''],
  ['2026-12-07', '72013217', 'محمد عبر تيليجرام', 'محمد',
    'كل قرار له رقم متسلسل (DEC-001…) وحالة: مفتوح / شغال عليه / اتنفذ / ملغي',
    'الرد الحرفي: «يعني القرار ياخد رقم ونعرفه حالته». وإن كان القرار يحتاج تنفيذًا تحوّل إلى مهمة مرتبطة برقم القرار.',
    'أرقام DEC على كل القرارات (بما فيها الـ141 القديمة) + تحويل القرار لمهمة من نفس الشاشة', 'الحوكمة', 'اتنفذ', ''],
  ['2026-12-07', '72023729', 'محمد عبر تيليجرام', 'محمد',
    'طبقة فحص: أي شيء خطأ أو غير مؤكد أو حساب غير مربوط يُعلَّم أحمر بسبب واحد قصير + عدّاد أعلى الشاشة',
    'الرد الحرفي: «لو فيه حاجه غلط او معلومة غير مؤكدا أو الحسابات مش مرتبطة تتعلم بالاحمر».',
    'تاب «الفحص» + عدّاد «كم أمرًا أحمر» + فلتر «الأحمر فقط» في الشاشة', 'الحوكمة', 'اتنفذ', ''],
];

// توثيق حقيقي للقرارات التي نُفِّذت (يُعلَّق مرة واحدة لكل قرار)
const SEED_PROOFS = {
  'مستندات السائقين (مخدرات / فيش / تصريح دخول / تأشيرة) اختيارية وليست شرطًا للرحلة': [
    ['link', 'شاشة مستندات السائقين على التيست', 'https://test.diziel.app/staff/#/driverdocs', ''],
    ['note', 'تقرير وكيل الرفع: v=1cccdcdf6d — 5 تعديلات بالـanchor + باك أب قبل التعديل + node --check نضيف', '', 'تقرير وكيل الرفع على تيليجرام (10:10)'],
  ],
  'الدارك مود إجباري على كل شاشات النظام (الفاتح مرفوض)': [
    ['note', 'v=92a235bffc — الكارت اتظبط والبلوك الأبيض اتشال بعد سواتش كاش عامل الخدمة', '', 'تقرير وكيل الرفع (10:13)'],
  ],
  'أنواع الطلب التلاتة في تطبيق العميل: نقلة واحدة / طلبات متعددة / عقد مفتوح': [
    ['link', 'تطبيق العميل على التيست', 'https://test.diziel.app/client/', ''],
    ['note', 'v=3efb7ecdee للأنواع التلاتة، والتسمية النهائية على bdd3cc88d2 بعد رد محمد «1»', '', 'تقرير Main (07:51 و07:58)'],
  ],
  'كل قرار وكل مهمة لازم معاها توثيق مسحوب من الشغل الفعلي (ملف / لينك / لقطة / رقم عملية)': [
    ['note', 'الشاشة نفسها: عمود «التوثيق» + «+ دليل» في تفاصيل كل قرار', '', 'هذا السجل'],
  ],
  'كل قرار له رقم متسلسل (DEC-001…) وحالة: مفتوح / شغال عليه / اتنفذ / ملغي': [
    ['note', 'ترقيم DEC-001…DEC-150 على كل صفوف sys_decisions + تحويل القرار لمهمة (dec_tasks)', '', 'هذا السجل'],
  ],
  'طبقة فحص: أي شيء خطأ أو غير مؤكد أو حساب غير مربوط يُعلَّم أحمر بسبب واحد قصير + عدّاد أعلى الشاشة': [
    ['note', 'تاب «الفحص» + check_rules بخمس قواعد + العدّاد فوق الشاشة', '', 'هذا السجل'],
  ],
};

function ensure(opts = {}) {   // opts.proofs=true فقط هو الذي يبذر أدلة (برود: من غير أدلة)
  // ترقيم كل القرارات القديمة + استنتاج الحالة والمقرر من المصدر المسجل
  const rows = D.db.prepare('SELECT id, code, source, created_by, patch, superseded_by, lifecycle, decider FROM sys_decisions ORDER BY id ASC').all();
  let seq = nextSeq();
  const upd = D.db.prepare('UPDATE sys_decisions SET code=?, decider=?, lifecycle=? WHERE id=?');
  for (const r of rows) {
    const code = r.code || 'DEC-' + pad3(seq++);
    const decider = r.decider || (/محمد|المالك/.test(String(r.source || '')) ? 'محمد' : /instinct|وكيل/i.test(String(r.created_by || '')) ? 'وكيل' : 'فريق');
    const life = r.lifecycle || (r.superseded_by ? 'ملغي' : (String(r.patch || '').trim() ? 'اتنفذ' : 'مفتوح'));
    if (!r.code || !r.decider || !r.lifecycle) upd.run(code, decider, life, r.id);
  }
  // القرارات الحقيقية التي اتُّخذت (بذر مرة واحدة لكل عنوان)
  for (const s of SEED) {
    const [on, msg, source, decider, title, details, impact, area, life, patch] = s;
    if (D.db.prepare('SELECT 1 FROM sys_decisions WHERE title=?').get(title)) continue;
    const code = 'DEC-' + pad3(nextSeq());
    try {
      D.db.prepare("INSERT INTO sys_decisions(decided_on,msg_no,source,title,details,area,patch,status,created_by,created_at,code,decider,impact,lifecycle) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .run(on, msg, source, title, details, area, patch, 'ساري', 'instinct', now(), code, decider, impact, life);
    } catch (e) { console.error('decismap seed:', e && e.message); }
  }
  // توثيق البذر
  if (opts.proofs === true) for (const [title, proofs] of Object.entries(SEED_PROOFS)) {
    const d = D.db.prepare('SELECT id, code FROM sys_decisions WHERE title=?').get(title); if (!d) continue;
    if (D.db.prepare('SELECT 1 FROM dec_proofs WHERE dec_code=?').get(d.code)) continue;
    for (const [kind, t, url, note] of proofs) {
      try { D.db.prepare('INSERT INTO dec_proofs(dec_code,kind,title,url,note,by,at) VALUES(?,?,?,?,?,?,?)').run(d.code, kind, t, url || null, note || null, 'instinct', now()); } catch (e) { console.error('decismap proof seed:', e && e.message); }
    }
  }
  syncRules();
}

// ---------- قواعد الفحص ----------
const RULES = [
  {
    key: 'dec_no_proof', name: 'قرار اتنفذ من غير دليل', tbl: 'sys_decisions', field: 'lifecycle',
    cond: "lifecycle = 'اتنفذ' ومافيش ولا صف في dec_proofs بنفس كود القرار", reason: 'اتنفذ بدون دليل',
    sql: "SELECT d.code AS ref, substr(d.title,1,110) AS label FROM sys_decisions d WHERE d.lifecycle='اتنفذ' AND NOT EXISTS(SELECT 1 FROM dec_proofs p WHERE p.dec_code=d.code) ORDER BY d.id DESC",
  },
  {
    key: 'dec_unconfirmed', name: 'قرار مصدره غير موثَّق', tbl: 'sys_decisions', field: 'msg_no',
    cond: "msg_no فارغ أو مكتوب فيه «بدون رقم» / «غير محفوظ»", reason: 'غير مؤكد',
    sql: "SELECT code AS ref, substr(title,1,110) AS label FROM sys_decisions WHERE msg_no IS NULL OR trim(msg_no)='' OR msg_no LIKE '%بدون%' OR msg_no LIKE '%غير محفوظ%' OR msg_no LIKE '%لا يوجد%' OR msg_no LIKE '%يُراجع%' OR msg_no LIKE '%ي راجع%' ORDER BY id DESC",
  },
  {
    key: 'task_no_account', name: 'مهمة مسندة لكود موظف من غير حساب دخول', tbl: 'tasks', field: 'assignee',
    cond: 'tasks.assignee فيه كود موظف ومفيش مستخدم نشط مربوط بنفس الكود', reason: 'الحساب غير مرتبط',
    sql: "SELECT t.code AS ref, substr(t.title,1,80) || ' — ' || t.assignee AS label FROM tasks t WHERE coalesce(t.assignee,'')<>'' AND NOT EXISTS(SELECT 1 FROM users u WHERE u.employee=t.assignee AND u.active=1) ORDER BY t.id DESC",
  },
  {
    key: 'money_unlinked', name: 'قيد أو مصروف غير مرتبط بعمل', tbl: 'expenses / ledger', field: 'truck / ref_no / party / operation',
    cond: 'مصروف من غير شاحنة ولا رقم مرجع، أو قيد من غير طرف ولا رحلة', reason: 'الحساب غير مرتبط بالعمل',
    sql: "SELECT 'EXP ' || code AS ref, substr(coalesce(details,category,''),1,80) AS label FROM expenses WHERE coalesce(truck,'')='' AND coalesce(ref_no,'')='' UNION ALL SELECT 'TX ' || code, coalesce(type,'') || ' ' || coalesce(net,'') FROM ledger WHERE coalesce(party,'')='' AND coalesce(operation,'')=''",
  },
  {
    key: 'broken_ref', name: 'مرجع مكسور (يشير إلى سجل غير موجود)', tbl: 'tasks / ledger / drivers / trucks / offers', field: 'party / operation / supplier / client',
    cond: 'الحقل فيه كود ولا يوجد صف مطابق في الجدول الأصلي', reason: 'مرجع مكسور',
    sql: "SELECT 'مهمة ' || t.code AS ref, 'العميل ' || t.party AS label FROM tasks t WHERE coalesce(t.party,'')<>'' AND NOT EXISTS(SELECT 1 FROM parties p WHERE p.code=t.party) UNION ALL SELECT 'مهمة ' || t.code, 'الرحلة ' || t.operation FROM tasks t WHERE coalesce(t.operation,'')<>'' AND NOT EXISTS(SELECT 1 FROM operations o WHERE o.code=t.operation) UNION ALL SELECT 'قيد ' || l.code, 'الطرف ' || l.party FROM ledger l WHERE coalesce(l.party,'')<>'' AND NOT EXISTS(SELECT 1 FROM parties p WHERE p.code=l.party) UNION ALL SELECT 'سواق ' || d.code, 'المورد ' || d.supplier FROM drivers d WHERE coalesce(d.supplier,'')<>'' AND NOT EXISTS(SELECT 1 FROM parties p WHERE p.code=d.supplier) UNION ALL SELECT 'شاحنة ' || t.code, 'المورد ' || t.supplier FROM trucks t WHERE coalesce(t.supplier,'')<>'' AND NOT EXISTS(SELECT 1 FROM parties p WHERE p.code=t.supplier) UNION ALL SELECT 'عرض ' || o.code, 'العميل ' || o.client FROM offers o WHERE coalesce(o.client,'')<>'' AND NOT EXISTS(SELECT 1 FROM parties p WHERE p.code=o.client) UNION ALL SELECT 'بند مهمة ' || x.task_code, 'القرار ' || x.dec_code FROM dec_tasks x WHERE NOT EXISTS(SELECT 1 FROM tasks t WHERE t.code=x.task_code)",
  },
];

function syncRules() {
  for (const r of RULES) {
    try {
      D.db.prepare('INSERT INTO check_rules(rule_key,name,cond,tbl,field,reason,severity,active,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(rule_key) DO UPDATE SET name=excluded.name, cond=excluded.cond, tbl=excluded.tbl, field=excluded.field, reason=excluded.reason, updated_at=excluded.updated_at')
        .run(r.key, r.name, r.cond, r.tbl, r.field, r.reason, 'red', 1, now());
    } catch (e) { console.error('decismap rule:', e && e.message); }
  }
}

// بيشغّل القواعد على الداتابيز الحقيقية. كل قاعدة بترجع عدد الصفوف + أول عيّنة.
function runChecks(sample) {
  const n = sample || 5; const out = [];
  for (const r of RULES) {
    let rows = [];
    try { rows = D.db.prepare(r.sql).all(); } catch (e) { out.push({ key: r.key, name: r.name, cond: r.cond, tbl: r.tbl, field: r.field, reason: r.reason, count: -1, error: e && e.message, samples: [] }); continue; }
    out.push({ key: r.key, name: r.name, cond: r.cond, tbl: r.tbl, field: r.field, reason: r.reason, count: rows.length, samples: rows.slice(0, n).map((x) => ({ ref: x.ref, label: x.label })) });
  }
  return out;
}

// خريطة الأحمر: كود القرار → سبب قصير (أول سبب بس)
function flagsOf(checks) {
  const byCode = {};
  for (const c of checks || []) {
    if (c.key !== 'dec_no_proof' && c.key !== 'dec_unconfirmed') continue;
    for (const s of c.samples || []) { if (s.ref && !byCode[s.ref]) byCode[s.ref] = c.reason; }
  }
  // العيّنة محدودة، فبنحسب كامل للقرارات (القواعد دي كلها على sys_decisions فممكن تتقرأ كلها)
  try {
    const all1 = D.db.prepare(RULES[0].sql).all(), all2 = D.db.prepare(RULES[1].sql).all();
    for (const r of all1) if (r.ref && !byCode[r.ref]) byCode[r.ref] = 'اتنفذ بدون دليل';
    for (const r of all2) if (r.ref && !byCode[r.ref]) byCode[r.ref] = 'غير مؤكد';
  } catch (e) {}
  return byCode;
}

// ---------- القرارات ----------
function list() {
  const rows = D.db.prepare("SELECT d.*, (SELECT count(*) FROM dec_proofs p WHERE p.dec_code=d.code) proofs_n, (SELECT count(*) FROM dec_tasks t WHERE t.dec_code=d.code) tasks_n, (SELECT count(*) FROM sys_decisions x WHERE x.parent_code=d.code) amend_n FROM sys_decisions d ORDER BY d.id DESC").all();
  const flags = flagsOf(runChecks(1));
  return rows.map((r) => ({
    id: r.id, code: r.code, date: r.decided_on, title: r.title, details: r.details || '',
    decider: r.decider || '', status: r.lifecycle || 'مفتوح', status_raw: r.status || '',
    impact: r.impact || '', source: r.source || '', msg: r.msg_no || '', area: r.area || '', patch: r.patch || '',
    storage: 'sys_decisions #' + r.id, visibility: 'المالك والأدمن (شاشة القرارات)',
    proofs_n: r.proofs_n || 0, tasks_n: r.tasks_n || 0, amend_n: r.amend_n || 0, flag: flags[r.code] || '',
    parent_code: r.parent_code || '', entry_type: r.entry_type || 'قرار جديد', amend_reason: r.amend_reason || '',
  }));
}

function get(code) {
  const d = D.db.prepare('SELECT * FROM sys_decisions WHERE code=?').get(String(code || '')); if (!d) return null;
  return {
    id: d.id, code: d.code, date: d.decided_on, title: d.title, details: d.details || '', decider: d.decider || '',
    status: d.lifecycle || 'مفتوح', impact: d.impact || '', source: d.source || '', msg: d.msg_no || '', area: d.area || '', patch: d.patch || '',
    storage: 'sys_decisions #' + d.id,
    parent_code: d.parent_code || '', entry_type: d.entry_type || 'قرار جديد', amend_reason: d.amend_reason || '',
    proofs: D.db.prepare('SELECT id,kind,title,url,name,size,note,by,at FROM dec_proofs WHERE dec_code=? ORDER BY id').all(d.code),
    tasks: D.db.prepare('SELECT t.code,t.title,t.status,t.assignee,t.due,t.proof_url,t.proof_at FROM dec_tasks x JOIN tasks t ON t.code=x.task_code WHERE x.dec_code=? ORDER BY t.code').all(d.code),
  };
}

function add(b, by, bad) {
  const on = /^\d{4}-\d\d-\d\d$/.test(String(b.decided_on || '')) ? String(b.decided_on) : todayISO();
  const life = LIFECYCLE.includes(String(b.status)) ? String(b.status) : 'مفتوح';
  const decider = DECIDER.includes(String(b.decider)) ? String(b.decider) : 'فريق';
  const impact = String(b.impact || '').slice(0, 2000) || null;
  const src = String(b.source || '').slice(0, 200) || 'تسجيل يدوي من الشاشة';
  const area = String(b.area || '').slice(0, 60) || null;
  const patch = String(b.patch || '').slice(0, 80) || '';
  const msgNo = String(b.msg_no || '').slice(0, 120) || null;
  const details = String(b.details || '').slice(0, 4000) || null;
  // قرار 72801268: أي تعديل على قرار قديم يتسجل كـ«تعديل على قرار رقم DEC-xxx» مرتبط بالأصل، ومش قرار جديد يلغيه
  if (String(b.entry_type || '') === 'تعديل') {
    const parent = String(b.parent_code || '').trim().toUpperCase();
    if (!/^DEC-\d{3,}$/.test(parent)) throw bad('اكتب رقم القرار الأصلي بصيغة DEC-xxx');
    if (!D.db.prepare('SELECT 1 FROM sys_decisions WHERE code=?').get(parent)) throw bad('لا يوجد قرار بهذا الرقم ' + parent);
    const reason = String(b.amend_reason || '').trim().slice(0, 1000);
    if (!reason) throw bad('اكتب سبب التعديل');
    const body = String(b.title || '').trim().slice(0, 400);
    if (!body) throw bad('اكتب نص التعديل');
    let n = 0;
    for (const r of D.db.prepare('SELECT code FROM sys_decisions WHERE parent_code=?').all(parent)) {
      const m = String(r.code).match(/م(\d+)$/); if (m) n = Math.max(n, parseInt(m[1], 10));
    }
    const code = parent + '-م' + (n + 1);
    const title = 'تعديل على قرار رقم ' + parent + ': ' + body;
    const i = D.db.prepare("INSERT INTO sys_decisions(decided_on,msg_no,source,title,details,area,patch,status,created_by,created_at,code,decider,impact,lifecycle,parent_code,entry_type,amend_reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(on, msgNo, src, title, details, area, patch, 'ساري', by, now(), code, decider, impact, life, parent, 'تعديل', reason);
    return { id: Number(i.lastInsertRowid), code: code, parent_code: parent, entry_type: 'تعديل' };
  }
  const title = String(b.title || '').trim().slice(0, 400); if (!title) throw bad('اكتب نص القرار');
  if (D.db.prepare('SELECT 1 FROM sys_decisions WHERE title=?').get(title)) throw bad('هذا القرار مسجَّل بالفعل بالنص نفسه');
  const code = 'DEC-' + pad3(nextSeq());
  const i = D.db.prepare("INSERT INTO sys_decisions(decided_on,msg_no,source,title,details,area,patch,status,created_by,created_at,code,decider,impact,lifecycle,entry_type) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(on, msgNo, src, title, details, area, patch, 'ساري', by, now(), code, decider, impact, life, 'قرار جديد');
  return { id: Number(i.lastInsertRowid), code: code, entry_type: 'قرار جديد' };
}

function addProof(code, b, by, bad) {
  const d = D.db.prepare('SELECT code FROM sys_decisions WHERE code=?').get(String(code || '')); if (!d) throw bad('القرار غير موجود');
  const kind = ['link', 'file', 'note', 'op'].includes(String(b.kind)) ? String(b.kind) : 'link';
  let name = '', mime = '', size = 0, stored = null, url = null;
  if (kind === 'file') {
    const f = EX.storeUpload(b.filename || 'proof', b.data, bad); name = f.name; mime = f.mime; size = f.size; stored = f.stored;
  } else if (kind === 'link') {
    url = String(b.url || '').trim(); if (!/^https?:\/\//i.test(url)) throw bad('اللينك لازم يبدأ بـ http');
  } else if (kind === 'op') {
    url = String(b.url || '').trim(); if (!url) throw bad('اكتب رقم العملية');
  }
  const title = String(b.title || '').trim().slice(0, 200) || (kind === 'note' ? String(b.note || '').slice(0, 60) : kind === 'link' ? 'لينك' : kind === 'op' ? 'رقم عملية' : name);
  if (kind === 'note' && !title) throw bad('اكتب نص التوثيق');
  const i = D.db.prepare('INSERT INTO dec_proofs(dec_code,kind,title,url,name,mime,size,stored,note,by,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(d.code, kind, title, url, name || null, mime || null, size || null, stored, String(b.note || '').slice(0, 500) || null, by, now());
  return { id: Number(i.lastInsertRowid) };
}

function proofRow(id) { return D.db.prepare('SELECT * FROM dec_proofs WHERE id=?').get(Number(id)); }

function addTask(code, b, by, bad) {
  const d = D.db.prepare('SELECT code FROM sys_decisions WHERE code=?').get(String(code || '')); if (!d) throw bad('القرار غير موجود');
  const title = String(b.title || '').trim().slice(0, 200); if (!title) throw bad('اكتب عنوان المهمة');
  const assignee = String(b.assignee || '').trim(); if (!assignee) throw bad('اكتب كود الموظف المكلّف');
  if (!D.db.prepare('SELECT 1 FROM employees WHERE code=?').get(assignee)) throw bad('كود الموظف غير موجود');
  const obj = {
    title, assignee, due: /^\d{4}-\d\d-\d\d$/.test(String(b.due || '')) ? String(b.due) : null,
    priority: String(b.priority || 'متوسطة'), status: 'جديدة', kind: String(b.kind || 'مخرج'),
    related: d.code, requested_by: by,
    details: ('قرار مرجعي ' + d.code + (b.details ? '\n' + String(b.details) : '')).slice(0, 2000),
  };
  const tcode = D.insert('tasks', obj, by);
  D.db.prepare('INSERT OR IGNORE INTO dec_tasks(dec_code,task_code,at,by) VALUES(?,?,?,?)').run(d.code, tcode, now(), by);
  return { task: tcode };
}

// ---------- خريطة المعلومات ----------
const SCREEN = {
  parties: '#/clients — #/suppliers', drivers: '#/drivers', trucks: '#/trucks', trailers: '#/trailers',
  bols: '#/waybills — #/tracking', offers: '#/offers', operations: '#/operations', ledger: '#/ledger',
  employees: '#/employees', documents: '#/documents', tasks: '#/tasks', custody: '#/custody',
  rent_bills: '#/rent_bills', expenses: '#/expenses', shortages: '#/shortages', incidents: '#/incidents',
  leads: '#/leads', interactions: '#/interactions', projects: '#/projects', supplier_change_requests: '#/supplier_change_requests',
  tax_payments: '#/tax', driver_moves: '#/drivers', sys_decisions: '#/decisions', dept_decisions: '#/devdocs',
};

// الأنواع الأساسية التي طلبها محمد بالاسم (العميل، العربية، السائق، البوليصة، العرض، الفاتورة، المستند، الموظف، القرار)
const CORE = [
  { type: 'العميل', table: 'parties', cols: ['code', 'name', 'type', 'phone', 'tax_no', 'credit_limit', 'approval'], note: 'نفس الجدول للعملاء والموردين والملاك — النوع في parties.type' },
  { type: 'العربية', table: 'trucks', cols: ['code', 'head_plate', 'type', 'status', 'supplier', 'head_exp', 'insurance_exp'], note: 'المقطورة في جدول trailers ومربوطة بالشاحنة' },
  { type: 'السواق', table: 'drivers', cols: ['code', 'name', 'phone', 'license_no', 'license_exp', 'supplier', 'status'], note: '' },
  { type: 'البوليصة', table: 'bols', cols: ['bol_no', 'op_code', 'status', 'verify_code', 'version'], note: 'البوليصة الإلكترونية للنقلة، وكود التحقق في bols.verify_code' },
  { type: 'العرض', table: 'offers', cols: ['code', 'date', 'client', 'price', 'status', 'trucks_needed'], note: 'عروض الموردين في supplier_quotes وعروض العملاء في sales_quotes' },
  { type: 'الفاتورة', table: 'documents', cols: ['code', 'name', 'kind', 'shipment_ref', 'stored'], note: 'لا جدول فواتير مستقل: الفاتورة تُخزَّن كمستند بنوع invoice، والتحصيل في ledger، ورقم الفاتورة في installments.invoice_no' },
  { type: 'المستند', table: 'documents', cols: ['code', 'name', 'mime', 'size', 'section', 'shipment_ref', 'visible_roles'], note: 'مستودع المستندات؛ ومرفقات القرارات في dec_proofs' },
  { type: 'الموظف', table: 'employees', cols: ['code', 'name', 'role', 'phone', 'status'], note: 'حساب الدخول في users.employee (كود الموظف)' },
  { type: 'القرار', table: 'sys_decisions', cols: ['code', 'decided_on', 'title', 'decider', 'lifecycle', 'impact', 'source'], note: 'قرارات الأقسام في dept_decisions، وتوثيق القرار في dec_proofs' },
  { type: 'توثيق القرار', table: 'dec_proofs', cols: ['dec_code', 'kind', 'title', 'url', 'stored', 'by', 'at'], note: 'ملف أو لينك أو رقم عملية أو ملاحظة، مربوط بكود القرار' },
];

function accessOf(table) {
  const def = M.entities[table];
  if (!def) {
    if (table === 'sys_decisions') return 'المالك والأدمن';
    if (table === 'dec_proofs') return 'المالك والأدمن';
    if (table === 'dept_decisions') return 'المدير والتنفيذي + مسؤول القسم';
    if (table === 'bols') return 'التشغيل والمالك (بوابة العميل بكود التحقق)';
    if (table === 'documents') return 'حسب قسم المستند (documents.visible_roles)';
    return 'غير محدد في مصفوفة الصلاحيات';
  }
  const r = def.read;
  if (r === M.ALL) return 'كل الموظفين';
  if (Array.isArray(r)) return 'الأدوار: ' + r.join('، ');
  return 'حسب صلاحية الشاشة';
}

function rowsCount(table) { try { return D.db.prepare('SELECT count(*) c FROM "' + clean(table) + '"').get().c; } catch (e) { return -1; } }

function mapRow(type, table, want, screen, note) {
  const exists = tableExists(table);
  const have = exists ? cols(table) : [];
  const fields = (want && want.length ? want : have.slice(1, 7)).map((c) => ({ col: c, ok: have.includes(c) }));
  const missing = fields.filter((f) => !f.ok).map((f) => f.col);
  return {
    type, table, screen: screen || SCREEN[table] || '—', access: accessOf(table),
    fields: fields.map((f) => f.col), missing, verified: exists && !missing.length,
    rows: exists ? rowsCount(table) : -1, note: note || '',
  };
}

function infoMap() {
  const out = [];
  for (const c of CORE) out.push(mapRow(c.type, c.table, c.cols, SCREEN[c.table], c.note));
  // بقية الأنواع من مصفوفة الكيانات الحقيقية (meta.entities) — جدول واحد لكل كيان
  const done = new Set(out.map((r) => r.table));
  for (const [k, def] of Object.entries(M.entities)) {
    if (done.has(k)) continue;
    if (!tableExists(k)) continue;
    out.push(mapRow(def.title || k, k, null, SCREEN[k], ''));
  }
  return out;
}

module.exports = { ensure, list, get, add, addProof, proofRow, addTask, infoMap, runChecks, LIFECYCLE, DECIDER, RULES };

// ---------- الأقسام (أرقام حقيقية من الداتابيز) ----------
const DEPT_ROWS = [
  ['executive', 'المدير التنفيذي', 'مدير تنفيذي'],
  ['sales', 'سيلز', 'سيلز'],
  ['operations', 'أوبريشن', 'أوبريشن'],
  ['accountant', 'الحسابات', 'محاسب'],
  ['data', 'الأسطول والموردين', 'مسؤول بيانات'],
  ['hr', 'شؤون الموظفين', null],
  ['admin', 'الإدارة', 'إدارة'],
  ['marketing', 'التسويق', null],
  ['it', 'IT', null],
];
// ربط تقديري: مجال القرار -> القسم. القرارات القديمة مالهاش عمود قسم، فبنربطها بالمجلد المكتوب في sys_decisions.area.
// هذا ربط بالمجال لا تصنيف رسمي — يظهر في شاشة الأقسام كنبرة إضافية.
const AREA_DEPT = {
  executive: ["الخطة", "الخطط", "المرحلة ٢", "الاختبار", "أداء", "الحوكمة", "سياسات", "الحوكمة / التواصل"],
  admin: ["الواجهة", "الواجهة والوكلاء", "التصميم", "تجربة الاستخدام", "الترجمة", "إدارة الإصدارات", "النشر"],
  it: ["الأمان", "الأمن", "النسخ الاحتياطي", "الصلاحيات", "الأدوار", "سجل النشاط", "الوكلاء والصلاحيات", "حوكمة المستندات", "شاشة المستندات", "الصلاحيات والأمان"],
  accountant: ["المالية", "الحسابات", "العملاء والضرائب", "العُهد", "التقارير"],
  hr: ["الموارد البشرية"],
  marketing: ["التطبيقات", "الموقع والتسويق", "الهوية والتسويق", "الموقع والهوية", "تطبيق العميل"],
  sales: ["المبيعات", "عملاء محتملون"],
  operations: ["التشغيل", "التشغيل والأسطول", "العمليات", "الموردين والأسطول", "السائق", "السائقين والمستخدمين", "العقود", "التأمين", "نظام التوثيق"],
  data: ["بيانات العرض", "هيكل موظفي AI", "الذكاء الاصطناعي"],
};

function deptsOverview() {
  const rows = []; const totals = { staff: 0, plan: 0, decisions: 0, tasks: 0 };
  const OPEN = "('جديدة','قيد التنفيذ','بانتظار الاعتماد')";
  for (const [key, label, empRole] of DEPT_ROWS) {
    const plan = D.db.prepare('SELECT id,name FROM dev_plans WHERE dept=? ORDER BY id LIMIT 1').get(key);
    let planN = 0, pct = 0;
    if (plan) {
      const p = D.db.prepare('SELECT count(*) n, coalesce(avg(pct),0) a FROM dev_plan WHERE plan_id=?').get(plan.id);
      planN = p.n || 0; pct = Math.round(p.a || 0);
    }
    let staff = 0;
    if (empRole) { try { staff = D.db.prepare("SELECT count(*) c FROM employees WHERE role=? AND coalesce(status,'')<>'موقوف'").get(empRole).c || 0; } catch (e) {} }
    if (!staff) { try { staff = D.db.prepare('SELECT count(*) c FROM dept_staff WHERE dept=?').get(key).c || 0; } catch (e) {} }
    let decN = 0, lastDec = '', deptDec = 0, areaDec = 0;
    try { deptDec = D.db.prepare('SELECT count(*) c FROM dept_decisions WHERE dept=?').get(key).c || 0; const l = D.db.prepare('SELECT title FROM dept_decisions WHERE dept=? ORDER BY id DESC LIMIT 1').get(key); if (l) lastDec = String(l.title).slice(0, 80); } catch (e) {}
    try { const al = AREA_DEPT[key] || []; if (al.length) { const ph = al.map(() => '?').join(','); areaDec = D.db.prepare('SELECT count(*) c FROM sys_decisions WHERE area IN (' + ph + ')').get(...al).c || 0; if (!lastDec) { const l2 = D.db.prepare('SELECT title FROM sys_decisions WHERE area IN (' + ph + ') ORDER BY id DESC LIMIT 1').get(...al); if (l2) lastDec = String(l2.title).slice(0, 80); } } } catch (e) {}
    decN = deptDec + areaDec;
    let tasksN = 0;
    if (empRole) { try { tasksN = D.db.prepare('SELECT count(*) c FROM tasks WHERE status IN ' + OPEN + " AND assignee IN (SELECT code FROM employees WHERE role=?)").get(empRole).c || 0; } catch (e) {} }
    totals.staff += staff; totals.plan += planN; totals.decisions += decN; totals.tasks += tasksN;
    rows.push({ key, label, plan: planN, plan_name: plan ? plan.name : '', pct, staff, decisions: decN, dept_decisions: deptDec, area_decisions: areaDec, last_dec: lastDec, tasks: tasksN });
  }
  return { rows, totals };
}
module.exports.deptsOverview = deptsOverview;
