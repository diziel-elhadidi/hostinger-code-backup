'use strict';
// tasksync.js — يحوّل الشغل الحقيقي الذي ماشٍ في النظام لمهام، ويقفل المهمة وحدها لما مصدرها يتقفل.
// المصادر: رحلات مفتوحة · نزاعات/حوادث مفتوحة · عجز مفتوح · مستندات قربت تنتهي · سجلات مستنية موافقة.
// كل مهمة لها مفتاح ثابت (auto_key) حتى لا تتكرر، وتُقفل عندما يختفي المفتاح من المصدر.
const crypto = require('node:crypto');

const OPEN_OPS = ['جاري التنفيذ', 'في الطريق', 'تم التحميل'];
const CLOSED_INC = ['تم الحل', 'مغلق', 'مقفول', 'ملغى'];
const CLOSED_SH = ['معتمد', 'ملغى', 'مدفوع'];
const EXPIRE_DAYS = 30;
const INCIDENT_MAX_AGE_DAYS = 30;   // النزاعات: التي فُتحت خلال آخر 30 يوم فقط (قرار Main 2026-12-08)
const INCLUDE_INCIDENTS = false;    // const INCLUDE_INCIDENTS = false;    // متوقف الآن: كل الـ191 نزاع مفتوح على برود عمره أقل من 30 يوم، فلا مهام نزاعات حتى يُقرر
const AUTO_BY = 'النظام (مولّد آلي)';
const PROJECT = 'الشغل الحقيقي';
const ROLE_OPS = 'العمليات';
const ROLE_ACC = 'الحسابات';
const ROLE_ADM = 'الأدمن';

let last = 0;

function ensure(db) {
  try { db.prepare('ALTER TABLE tasks ADD COLUMN auto_key TEXT').run(); } catch (e) { /* موجود */ }
  try { db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS tasks_auto_key ON tasks(auto_key) WHERE auto_key IS NOT NULL').run(); } catch (e) { /* موجود */ }
}

function collect(db) {
  const want = new Map();
  const add = (key, t) => { if (!want.has(key)) want.set(key, t); };

  //   1) رحلات لا تزال مفتوحة
  try {
    const rows = db.prepare("SELECT code,status,start_date,driver,truck,offer FROM operations WHERE 1=1" + require('./db').noTest('operations') + " AND status IN (" + OPEN_OPS.map(() => '?').join(',') + ") AND (is_test IS NULL OR CAST(COALESCE(is_test,0) AS REAL)=0)").all(...OPEN_OPS);
    for (const r of rows) add('op:' + r.code, {
      title: 'متابعة الرحلة' + (require('./notifytext').tripLabelByCode(r.code).has_route ? ' ' + require('./notifytext').tripLabelByCode(r.code).ar : '') + ' — ' + r.status,
      assignee: ROLE_OPS, due: r.start_date || null,
      priority: r.status === 'في الطريق' ? 'عالية' : 'متوسطة',
      related: 'operations/' + r.code,
      details: 'سائق: ' + (r.driver || '—') + ' · عربية: ' + (r.truck || '—') + ' · طلب: ' + (r.offer || '—') + ' · الحالة: ' + r.status,
    });
  } catch (e) { /* جدول مش موجود */ }

  //   2) نزاعات وحوادث مفتوحة — متوقفة بقرار Main (2026-12-08): لا مهام لنزاعات حتى يقرر
  if (INCLUDE_INCIDENTS) try {
    const rows = db.prepare("SELECT code,title,owner,date,severity,operation,status FROM incidents WHERE (status IS NULL OR status NOT IN (" + CLOSED_INC.map(() => '?').join(',') + ")) AND (date IS NULL OR date(date) >= date('now', ?))").all(...CLOSED_INC, '-' + INCIDENT_MAX_AGE_DAYS + ' day');
    for (const r of rows) add('inc:' + r.code, {
      title: 'حل ' + (r.title || 'نزاع') + ' — ' + (r.status || 'مفتوح'),
      assignee: ROLE_OPS, due: r.date || null,
      priority: /عالي|خطير|كبير/.test(String(r.severity || '')) ? 'عالية' : 'متوسطة',
      related: 'incidents/' + r.code,
      details: 'رحلة: ' + (r.operation || '—') + ' · خطورة: ' + (r.severity || '—') + ' · الحالة: ' + (r.status || 'مفتوح'),
    });
  } catch (e) { /* جدول مش موجود */ }

  // 3) بلاغات عجز مفتوحة
  try {
    const rows = db.prepare('SELECT code,date,status,operation,qty,details FROM shortages WHERE status IS NULL OR status NOT IN (' + CLOSED_SH.map(() => '?').join(',') + ')').all(...CLOSED_SH);
    for (const r of rows) add('sh:' + r.code, {
      title: 'تسوية عجز' + (r.operation && require('./notifytext').tripLabelByCode(r.operation).has_route ? ' — ' + require('./notifytext').tripLabelByCode(r.operation).ar : ''),
      assignee: ROLE_ACC, due: r.date || null, priority: 'عالية',
      related: 'shortages/' + r.code,
      details: 'الكمية: ' + (r.qty == null ? '—' : r.qty) + ' · الحالة: ' + (r.status || 'مفتوح') + (r.details ? ' · ' + String(r.details).slice(0, 80) : ''),
    });
  } catch (e) { /* جدول مش موجود */ }

  // 4) مستندات قربت تنتهي (30 يوم أو أقل)
  try {
    const rows = db.prepare("SELECT id,entity,ref_code,kind,name,expiry FROM attachments WHERE expiry IS NOT NULL AND expiry <> '' AND date(expiry) <= date('now','+" + EXPIRE_DAYS + " day')").all();
    for (const r of rows) add('doc:' + r.entity + ':' + r.ref_code + ':' + (r.kind || r.name), {
      title: '[' + r.ref_code + '] تجديد ' + (r.kind || r.name) + ' — ينتهي ' + r.expiry,
      assignee: r.entity === 'trucks' || r.entity === 'drivers' ? ROLE_OPS : ROLE_ACC,
      due: r.expiry, priority: 'عالية',
      related: (r.entity || 'attachments') + '/' + r.ref_code,
      details: 'المستند: ' + (r.name || r.kind || '—') + ' · ينتهي: ' + r.expiry,
    });
  } catch (e) { /* جدول مش موجود */ }

  // 5) سجلات منتظرة موافقة (نفس منطق شاشة الموافقات، بصف الأدمن الحقيقي لأجل الصلاحيات)
  try {
    const AP = require('./approve');
    const adm = db.prepare("SELECT * FROM users WHERE role='admin' AND active=1 ORDER BY id LIMIT 1").get();
    if (adm) {
      const p = AP.pending(adm);
      for (const r of (p.records || [])) {
        add('appr:' + r.entity + ':' + r.code, {
          title: '[' + r.code + '] موافقة ' + (r.kind || r.entity) + ': ' + (r.label || ''),
          assignee: ROLE_ADM, due: null, priority: 'عالية',
          related: r.entity + '/' + r.code,
          details: [r.sub, r.by ? 'مقدّم الطلب: ' + r.by : '', r.at ? 'من ' + String(r.at).slice(0, 10) : ''].filter(Boolean).join(' · '),
        });
      }
      for (const g of (p.signups || [])) {
        add('appr:signup:' + g.id, {
          title: '[تسجيل ' + g.id + '] موافقة تسجيل: ' + (g.name || g.username || ''),
          assignee: ROLE_ADM, due: null, priority: 'متوسطة',
          related: 'signups/' + g.id,
          details: [g.phone, g.username].filter(Boolean).join(' · '),
        });
      }
    }
  } catch (e) { /* موديول الموافقات مش متاح */ }

  return want;
}

function deptFor(key) {   // 2026-12-19 (قاعدة المالك): مفيش مهمة من غير قسم — المولّدة بتاخد قسمها من مصدرها
  const k = String(key || '');
  if (k.indexOf('appr:signup') === 0) return 'المبيعات والعملاء';
  if (k.indexOf('edit:/it-perms') === 0 || k.indexOf('edit:/backup-x') === 0) return 'الأمن والـIT';
  if (k.indexOf('edit:/client-errors') === 0) return 'الكود';
  if (k.indexOf('edit:/driver-accounts') === 0) return 'الأسطول';
  if (k.indexOf('edit:/operations') === 0) return 'التشغيل';
  if (k.indexOf('edit:/expenses') === 0) return 'المالية والتحصيل';
  return 'غير مصنّف';
}

function run(D, force) {
  const db = D.db;
  const nowMs = Date.now();
  if (!force && nowMs - last < 120000) return null;
  last = nowMs;
  ensure(db);
  const now = D.now();
  const want = collect(db);
  let created = 0, closed = 0, updated = 0;
  const have = new Map(db.prepare('SELECT id,code,title,status,auto_key FROM tasks WHERE auto_key IS NOT NULL').all().map((r) => [r.auto_key, r]));
  const ins = db.prepare('INSERT INTO tasks(code,title,project,assignee,due,priority,status,related,details,created_at,updated_at,created_by,auto_key,req_text,origin_source,origin_ref,target_output,target_receiver,close_criteria,sec_audience,sec_sensitive,sec_level,verified_by,verified_at,verify_note,dept) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');   // 2026-12-19: بوابة التحقق — المهمة المولّدة متحققة من مصدرها   // 2026-12-13: المهام الآلية بتتفتح كاملة بالحقول التسعة
  for (const [key, t] of want) {
    const cur = have.get(key);
    if (!cur) {
      const code = 'AUTO-' + crypto.createHash('md5').update(key).digest('hex').slice(0, 8).toUpperCase();
      // 2026-12-19 (قرار المستخدم: مفيش استثناء — كل المهام بنود خطة): المفتاح اللي اتحوّل لبند خطة مايتولّدش تاني
      let _covered = null;
      try { _covered = db.prepare('SELECT 1 FROM tasks WHERE origin_ref=?').get(key); } catch (e) { _covered = null; }
      if (_covered) { have.set(key, { id: 0, code: '', title: t.title, status: 'جديدة', auto_key: key }); continue; }
      try {
        ins.run(code, t.title, PROJECT, t.assignee || '', t.due || null, t.priority || 'متوسطة', 'جديدة', t.related || '', t.details || '', now, now, AUTO_BY, key, t.title + (t.details ? ' — ' + t.details : ''), 'مزامنة آلية: ' + PROJECT, t.related || key, 'إقفال البند: ' + t.title, t.assignee || 'الإدارة', 'دليل إقفال على البند (لينك/صورة/فيديو)', t.assignee || 'الإدارة', 'لا', 'عادي', 'system:source', now, 'تحقق آلي: المهمة مولّدة من مصدر موثّق (' + key + ')', deptFor(key));
        created++;
      } catch (e) { /* كود مكرر */ }
    } else if (cur.title !== t.title || cur.status === 'مكتملة') {
      db.prepare('UPDATE tasks SET title=?,project=?,assignee=?,due=?,status=?,done_at=NULL,updated_at=?,updated_by=? WHERE id=?')
        .run(t.title, PROJECT, t.assignee || '', t.due || null, cur.status === 'مكتملة' ? 'جديدة' : cur.status, now, AUTO_BY, cur.id);
      updated++;
    }
  }
  for (const [key, cur] of have) {
    if (String(key).indexOf('plan:') === 0) continue;   // 2026-12-19 (قرار المالك): بنود الخطة حالتها بيد المالك — المزامنة متلمسهاش
    if (!want.has(key) && cur.status !== 'مكتملة' && cur.status !== 'ملغاة') {
      let demo = false;
      if (String(key).startsWith('op:')) { try { const r = db.prepare('SELECT is_test FROM operations WHERE code=?').get(String(key).slice(3)); demo = !!(r && require('./db').isTestVal(r.is_test)); } catch (e) {} }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
      // 2026-12-19 (قرار المالك): ممنوع أي تغيير حالة تلقائي — بنسجل الحدث في action_log بس.
      // 2026-12-19 (طلب المالك): سطر ملخّص واحد لكل تشغيل — مش صف لكل مهمة (كان بيغرق action_log).
      closed++;
    }
  }
  if (closed || created || updated) {
    try { db.prepare("INSERT INTO action_log (at,user_id,username,role,surface,action,entity,entity_id,detail,ok) VALUES (?,0,'system:auto-close','service','script','auto_close_summary','tasks','sync',?,1)").run(now, JSON.stringify({ would_close: closed, changed: 0, created, updated, note: 'الإقفال التلقائي متوقف بقرار المالك 19 ديسمبر — الحالة بتتغير بس بسحب المستخدم' })); } catch (e) {}
  }
  if (created || closed || updated) { try { D.bump(); } catch (e) {} }   //   if (created || closed || updated) { try { D.bump(); } catch (e) {} }   // كسر كاش computeAll حتى تظهر المهام الجديدة فورًا من غير إعادة تشغيل
  return { scanned: want.size, created, updated, closed };
}

function maybeRun(D) { try { return run(D, false); } catch (e) { return { error: e.message }; } }

module.exports = { run, maybeRun, deptFor };
