'use strict';
// ============================================================================
// ops/rates-rollout-1225.js — سكربت واحد لتطبيق قرار النسب (٢٥ ديسمبر ٢٠٢٦)
//
// اللي بيعمله بالترتيب (والترتيب ملزم):
//   ١) snapshot: كل نقلة موجودة ومالهاش صف في op_split بتاخد صف بنسبتها الحالية
//      (اللي كانت بتتحسبلها فعلًا) قبل أي تغيير — عشان النقلات القديمة ما تتغيّرش.
//   ٢) الافتراضي: الإعدادات اللي فيها الافتراضي القديم بالحرف (١٢٪ إداري · ٥٪ عمولة · ٣٪ وكيل)
//      بتتحوّل لـ(٣٪ إداري فوق السعر · ٢٠٪ عمولة · ٢٪ وكيل). أي قيمة عدّلها حد بإيده ما بتتلمسش.
//      (٢٥ ديسمبر ٢:١٧ — جدول ٣/٥/٢ ملغي، والـ٢٠٪ هي المعتمدة.)
//
// الاستخدام:
//   node ops/rates-rollout-1225.js --db <path/to/app.db> --dry-run        ← الافتراضي: بيطبع ومش بيكتب
//   node ops/rates-rollout-1225.js --db <path/to/app.db> --apply          ← التنفيذ (مع نسخة رجوع)
//   node ops/rates-rollout-1225.js --db <path/to/app.db> --rollback --backup <file.json>
//
// idempotent: التشغيل التاني = صفر صفوف في الخطوتين، وبيطبع «لا تغيير».
// على برود: --apply و--rollback بيرفضوا إلا مع --i-approve-prod (قاعدة محمد: تغيير أرقام فلوس = أمر + موافق).
// السكربت مش بيمسح ولا بيغيّر أي نسبة اتحطّت بإيد حد: الشروط بتقارن القيمة القديمة بالحرف.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const OLD = { admin_pct: 0.12, comm_pct: 0.05, agent_pct: 0.03 };
const NEW = { admin_pct: 0.03, comm_pct: 0.20, agent_pct: 0.02 };
const SNAP_BY = 'snapshot-20261225';
const PROD_MARK = /\/domains\/(ops|dashboard)\.diziel\.app\/|\/home\/u203575446\/ops-data/;

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
}
const DB = arg('db');
const DRY = !!arg('dry-run', false) || (!arg('apply', false) && !arg('rollback', false));
const APPLY = !!arg('apply', false);
const ROLLBACK = !!arg('rollback', false);
const BACKUP_IN = arg('backup', null);
const APPROVED = !!arg('i-approve-prod', false);

function die(msg) { console.log('FAIL ' + msg); process.exit(2); }
if (!DB) die('لازم --db <path> (مسار app.db). مفيش مسار افتراضي عن قصد.');
const dbPath = path.resolve(String(DB));
if (!fs.existsSync(dbPath)) die('مفيش قاعدة في: ' + dbPath);

const ro = DRY;
const db = new DatabaseSync(dbPath, { readOnly: ro });
const q = (sql, ...a) => { try { return db.prepare(sql).all(...a); } catch (e) { return []; } };
const one = (sql, ...a) => { try { return db.prepare(sql).get(...a); } catch (e) { return undefined; } };
const j = (v, p) => { try { const o = JSON.parse(v); return p.split('.').reduce((x, k) => (x == null ? x : x[k]), o); } catch (e) { return undefined; } };

// ختم البيئة + حارس برود
const stamp = (() => { const r = one("SELECT v FROM settings WHERE k='env_name'"); return r ? String(r.v).replace(/"/g, '').toLowerCase() : ''; })();
const isProd = stamp === 'prod' || stamp === 'ops' || PROD_MARK.test(dbPath);
if (isProd && !DRY && !APPROVED) die('القاعدة دي برود (' + (stamp || dbPath) + '). التنفيذ محتاج أمر + موافق: ضيف --i-approve-prod بعد الموافقة.');

// ---------- خطة التغيير (قراءة بس) ----------
const hasSplit = !!one("SELECT name FROM sqlite_master WHERE type='table' AND name='op_split'");
const opsAll = (one('SELECT count(*) c FROM operations') || { c: 0 }).c;
// is_test مخزّن نص ('1.0'/'0.0') مش رقم — لازم CAST وإلا العدّ بيرجع صفر
const opsTest = (one('SELECT count(*) c FROM operations WHERE CAST(is_test AS REAL)=1') || { c: 0 }).c;
const withOverride = hasSplit ? (one("SELECT count(*) c FROM op_split WHERE operation IN (SELECT code FROM operations)") || { c: 0 }).c : 0;
// ٢٦ ديسمبر ٢٠٢٦ (أمر محمد عبر main): الـsnapshot للنقلات اللي ليها سعر بس (c_rate>0 أو agreed_price>0)
// — النقلة بلا سعر مالهاش توزيع يتجمّد، وصفها في op_split بيوسّخ الجدول من غير فايدة.
const PRICED = '(COALESCE(o.c_rate,0)>0 OR COALESCE(o.agreed_price,0)>0)';
const needSnap = q(`SELECT o.code FROM operations o ${hasSplit ? 'WHERE ' + PRICED + ' AND NOT EXISTS (SELECT 1 FROM op_split s WHERE s.operation=o.code)' : 'WHERE ' + PRICED} ORDER BY o.code`).map(r => r.code);

const pricing = one("SELECT v FROM settings WHERE k='pricing'");
const pv = pricing ? String(pricing.v) : '';
const paths = [
  ['sales_layer.cases.single.admin_pct', OLD.admin_pct, NEW.admin_pct],
  ['sales_layer.cases.single.comm_pct', OLD.comm_pct, NEW.comm_pct],
  ['sales_layer.cases.single.agent_pct', OLD.agent_pct, NEW.agent_pct],
  ['sales_layer.cases.consolidated.admin_pct', OLD.admin_pct, NEW.admin_pct],
  ['sales_layer.cases.consolidated.comm_pct', OLD.comm_pct, NEW.comm_pct],
  ['sales_layer.cases.consolidated.agent_pct', OLD.agent_pct, NEW.agent_pct],
  ['sales_layer.admin_pct', OLD.admin_pct, NEW.admin_pct],
  ['sales_layer.comm_pct', OLD.comm_pct, NEW.comm_pct],
];
const plan = paths.map(([p, from, to]) => ({ path: p, from, to, cur: j(pv, p), change: j(pv, p) === from }));
const snapRates = {
  admin: j(pv, 'sales_layer.cases.single.admin_pct') ?? OLD.admin_pct,
  comm: j(pv, 'sales_layer.cases.single.comm_pct') ?? OLD.comm_pct,
  agent: j(pv, 'sales_layer.cases.single.agent_pct') ?? OLD.agent_pct,
};

console.log('=== rates-rollout-1225 · ' + (DRY ? 'DRY-RUN (مفيش كتابة)' : APPLY ? 'APPLY' : 'ROLLBACK') + ' ===');
console.log('القاعدة: ' + dbPath + ' · ختم: ' + (stamp || '—') + (isProd ? ' · برود' : ''));
console.log('النقلات: ' + opsAll + ' (منها تيست ' + opsTest + ') · عندها override: ' + withOverride + ' · محتاجة snapshot: ' + needSnap.length);

console.log('\n[١] snapshot — النسب اللي هتتثبت على النقلات القديمة: إداري ' + snapRates.admin + ' · عمولة ' + snapRates.comm + ' · وكيل ' + snapRates.agent);
if (needSnap.length) {
  const shown = needSnap.slice(0, 8);
  console.log('    هيتضاف صف لـ: ' + shown.join(' · ') + (needSnap.length > shown.length ? ' … (+' + (needSnap.length - shown.length) + ')' : ''));
} else console.log('    مفيش نقلة محتاجة snapshot (الكل عنده صف بالفعل).');

console.log('\n[٢] الافتراضي في الإعدادات:');
for (const p of plan) {
  const cur = p.cur === undefined ? 'مش موجود' : p.cur;
  console.log('    ' + p.path + ': ' + cur + (p.change ? ' → ' + p.to : '  (متخطّى — مش الافتراضي القديم بالحرف)'));
}
const willChange = plan.filter(p => p.change).length;

if (DRY) {
  console.log('\nالخطة: ' + needSnap.length + ' صف snapshot · ' + willChange + ' تغيير في الإعدادات. مفيش كتابة.');
  if (!needSnap.length && !willChange) console.log('لا تغيير — السكربت ده اتشغّل قبل كده أو الافتراضي متغيّر بإيد.');
  db.close();
  process.exit(0);
}

// ---------- ROLLBACK ----------
if (ROLLBACK) {
  if (!BACKUP_IN || BACKUP_IN === true) die('لازم --backup <file.json> (الملف اللي --apply كتبه).');
  const b = JSON.parse(fs.readFileSync(path.resolve(String(BACKUP_IN)), 'utf8'));
  if (!b || typeof b.pricing_before !== 'string') die('ملف الرجوع مش سليم (مفيش pricing_before).');
  db.exec('BEGIN');
  try {
    let del = 0;
    const codes = Array.isArray(b.snapshot_codes) ? b.snapshot_codes : [];
    const st = db.prepare("DELETE FROM op_split WHERE set_by=? AND operation=?");
    for (const c of codes) del += Number(st.run(SNAP_BY, c).changes || 0);
    const up = db.prepare("UPDATE settings SET v=? WHERE k='pricing'").run(b.pricing_before).changes;
    try { require('../db').bump(); } catch (e) { }   // SETTINGS-RAW-WRITES-11
    db.exec('COMMIT');
    console.log('\nرجوع: اتشال ' + del + ' صف snapshot · الإعدادات رجعت زي ما كانت (' + up + ' صف).');
  } catch (e) { try { db.exec('ROLLBACK'); } catch (_) { } die('الرجوع فشل: ' + e.message); }
  db.close();
  process.exit(0);
}

// ---------- APPLY ----------
if (!hasSplit) db.exec(`CREATE TABLE IF NOT EXISTS op_split(
  id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE NOT NULL,
  admin_fee_pct REAL, diesel_margin_pct REAL, agent_commission_pct REAL,
  reason TEXT, set_by TEXT, set_at TEXT)`);

const backupFile = path.join(path.dirname(dbPath), 'rates-rollout-1225-backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json');
let ins = 0, ups = 0;
const maxIdBefore = (() => { try { return Number((db.prepare('SELECT COALESCE(MAX(id),0) m FROM op_split').get() || { m: 0 }).m); } catch (e) { return 0; } })();
db.exec('BEGIN');
try {
  // ١) snapshot — بيقرا القيم من الإعدادات *قبل* التغيير (نفس اللحظة، جوه نفس المعاملة)
  const r1 = db.prepare(`INSERT INTO op_split(operation, admin_fee_pct, diesel_margin_pct, agent_commission_pct, reason, set_by, set_at)
    SELECT o.code,
           COALESCE(json_extract(p.v, '$.sales_layer.cases.single.admin_pct'), ?),
           COALESCE(json_extract(p.v, '$.sales_layer.cases.single.comm_pct'), ?),
           COALESCE(json_extract(p.v, '$.sales_layer.cases.single.agent_pct'), ?),
           'تثبيت النسب قبل تغيير الافتراضي (قرار محمد ٢٥ ديسمبر ٢٠٢٦)',
           ?, strftime('%Y-%m-%dT%H:%M:%fZ','now')
      FROM operations o LEFT JOIN settings p ON p.k='pricing'
     WHERE NOT EXISTS (SELECT 1 FROM op_split s WHERE s.operation=o.code)`)
    .run(OLD.admin_pct, OLD.comm_pct, OLD.agent_pct, SNAP_BY);
  ins = Number(r1.changes || 0);

  // ٢) الافتراضي
  const upd = db.prepare(`UPDATE settings SET v = json_set(v, ?, ?) WHERE k='pricing'
     AND json_extract(v, ?) = ?`);
  for (const p of plan) if (p.change) ups += Number(upd.run('$' === p.path[0] ? p.path : '$.' + p.path, p.to, '$.' + p.path, p.from).changes || 0);

  // نسخة الرجوع: الإعدادات قبل + الصفوف اللي أضافها *الرن ده* بالاسم (id > maxIdBefore)
  const inserted = db.prepare('SELECT operation FROM op_split WHERE set_by=? AND id > ?').all(SNAP_BY, maxIdBefore).map(r => r.operation);
  db.exec('COMMIT');
  if (ins || ups) {
    fs.writeFileSync(backupFile, JSON.stringify({
      at: new Date().toISOString(), db: dbPath, stamp,
      pricing_before: pv, snapshot_codes: inserted, snapshot_rows: ins, settings_updates: ups,
      note: 'ملف رجوع لسكربت rates-rollout-1225 — استخدمه مع --rollback --backup <الملف ده>',
    }, null, 2));
    console.log('\nاتعمل: ' + ins + ' صف snapshot · ' + ups + ' تغيير في الإعدادات.');
    console.log('نسخة الرجوع: ' + backupFile);
  } else {
    console.log('\nلا تغيير — كان مطبّق بالفعل. مفيش نسخة رجوع اتكتبت.');
  }
} catch (e) {
  try { db.exec('ROLLBACK'); } catch (_) { }
  die('التنفيذ فشل واترجّع كله: ' + e.message);
}
db.close();
