'use strict';
// S14 (د) — قيد فريد (المشغّل، اللوحة المطبّعة) على مستوى القاعدة. إعادة تصميم بعد حادثة 2026-12-16:
// النسخة الأولى حطّت ~٣٨ replace() متداخلة جوه جسم تريجر → «parser stack overflow» عند تحميل الـschema والقاعدة بقت غير مقروءة.
// التصميم الحالي:
//   • مفتاح اللوحة بيتحسب في JS (identity.plateKey — نفس دالة الفحص) ويتكتب كعمود عادي trucks.plate_key من D.insert/D.update.
//   • التريجرز مسطّحة: INSERT … SELECT … WHERE على أعمدة NEW.* بس. مفيش دوال متداخلة ولا UNION جوه أي تريجر.
//   • الجدول المساعد truck_plate_ops(operator, plate_key, truck) UNIQUE(operator, plate_key). المشغّل = supplier|owner1|owner2 أو '(none)'.
//   • الصفوف الموجودة: مفيش UPDATE عليها. الجدول المساعد بيتعمّر من الصفوف الحالية بحساب المفتاح في JS (INSERT OR IGNORE)،
//     وعمود plate_key على الصفوف القديمة يفضل NULL (ADD COLUMN مبيلمسش الصفوف).
//   • التركيب بيجرّب الأول على نسخة (VACUUM INTO) — يفتحها من جديد ويشغّل integrity_check — وبعدين يطبّق على الأصل ويعيد الفحص.
//     أي فشل = مفيش تركيب، والإقلاع بيكمّل (من غير القيد). النسخة اليدوية قبل التطبيق هي الضمان الوحيد؛ مفيش اعتماد على before-upgrade.
//   • الرجوع: tools/s14-rollback.sql.
const fs = require('fs'), path = require('path');
const { plateKey } = require('./identity');
const FLAG = 's14_plate_ops_v2';
const OLD_FLAG = 's14_plate_ops_v1';
const keyOf = (plate) => plateKey(plate == null ? '' : plate) || null;

// ملحوظة: كل تريجر هنا جمل INSERT مسطّحة. الحراس بالشكل: WHERE <عمود> مش فاضي.
const sup = (c) => `trim(COALESCE(NEW.${c},''))<>''`;
const noDup = (c) => `AND NOT EXISTS (SELECT 1 FROM truck_plate_ops x WHERE x.operator=trim(NEW.${c}) AND x.plate_key=NEW.plate_key AND x.truck=NEW.code)`;
const insertBody = () => [
  `INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT trim(NEW.supplier),NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND ${sup('supplier')};`,
  `INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT trim(NEW.owner1),NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND ${sup('owner1')} ${noDup('owner1')};`,
  `INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT trim(NEW.owner2),NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND ${sup('owner2')} ${noDup('owner2')};`,
  `INSERT INTO truck_plate_ops(operator,plate_key,truck) SELECT '(none)',NEW.plate_key,NEW.code WHERE COALESCE(NEW.plate_key,'')<>'' AND NOT ${sup('supplier')} AND NOT ${sup('owner1')} AND NOT ${sup('owner2')};`,
].join('\n  ');
const DDL = `
CREATE TABLE IF NOT EXISTS truck_plate_ops (operator TEXT NOT NULL, plate_key TEXT NOT NULL, truck TEXT NOT NULL, UNIQUE(operator, plate_key));
CREATE INDEX IF NOT EXISTS truck_plate_ops_truck ON truck_plate_ops(truck);
CREATE TRIGGER IF NOT EXISTS trg_s14_ai AFTER INSERT ON trucks BEGIN
  ${insertBody()}
END;
CREATE TRIGGER IF NOT EXISTS trg_s14_au AFTER UPDATE OF code, head_plate, plate_key, supplier, owner1, owner2 ON trucks
  WHEN OLD.code IS NOT NEW.code OR OLD.head_plate IS NOT NEW.head_plate OR OLD.plate_key IS NOT NEW.plate_key OR OLD.supplier IS NOT NEW.supplier OR OLD.owner1 IS NOT NEW.owner1 OR OLD.owner2 IS NOT NEW.owner2
BEGIN
  DELETE FROM truck_plate_ops WHERE truck=OLD.code;
  ${insertBody()}
END;
CREATE TRIGGER IF NOT EXISTS trg_s14_ad AFTER DELETE ON trucks BEGIN DELETE FROM truck_plate_ops WHERE truck=OLD.code; END;`;

const hasCol = (db) => db.prepare("PRAGMA table_info(trucks)").all().some(c => c.name === 'plate_key');
let _active = null;   // كاش: هل العمود موجود (يتحدّث بعد install)
const active = (db) => { if (_active === null) { try { _active = hasCol(db); } catch (e) { _active = false; } } return _active; };

// تعمير الجدول المساعد من الصفوف الحالية بحساب المفتاح في JS — مفيش أي كتابة على trucks
function backfill(db) {
  const ins = db.prepare('INSERT OR IGNORE INTO truck_plate_ops(operator,plate_key,truck) VALUES(?,?,?)');
  const skipped = []; let n = 0;
  for (const t of db.prepare('SELECT code, head_plate, supplier, owner1, owner2 FROM trucks').all()) {
    const k = keyOf(t.head_plate); if (!k) continue;
    const ops = [...new Set([t.supplier, t.owner1, t.owner2].map(x => String(x == null ? '' : x).trim()).filter(Boolean))]; if (!ops.length) ops.push('(none)');
    let any = false; for (const op of ops) { const r = ins.run(op, k, t.code); if (Number(r.changes) > 0) { any = true; n++; } }
    if (!any && !db.prepare('SELECT 1 FROM truck_plate_ops WHERE truck=? AND plate_key=?').get(t.code, k)) skipped.push({ code: t.code, plate: t.head_plate });
  }
  return { rows: n, skipped };
}
// أقصى عمق أقواس في نص SQL — بنتأكد إنه صغير (حادثة الـparser stack)
const maxParenDepth = (sql) => { let d = 0, m = 0; for (const c of String(sql)) { if (c === '(') { d++; if (d > m) m = d; } else if (c === ')') d--; } return m; };
const MAX_DEPTH = 6;
function apply(db, doBackfill) {
  db.exec('BEGIN');
  try {
    if (!hasCol(db)) db.exec('ALTER TABLE trucks ADD COLUMN plate_key TEXT');   // مبيعدّلش أي صف
    db.exec('DROP TRIGGER IF EXISTS trg_s14_ai; DROP TRIGGER IF EXISTS trg_s14_au; DROP TRIGGER IF EXISTS trg_s14_ad;');   // أي نسخة قديمة من التريجرز تتشال الأول
    db.exec(DDL);
    for (const r of db.prepare("SELECT name, sql FROM sqlite_master WHERE name LIKE 'trg_s14%'").all()) if (maxParenDepth(r.sql) > MAX_DEPTH) throw new Error('trigger too deep: ' + r.name);
    let bf = { rows: 0, skipped: [] }; if (doBackfill) bf = backfill(db);
    db.exec('COMMIT'); return bf;
  } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; }
}
const integrity = (file) => { const { DatabaseSync } = require('node:sqlite'); const c = new DatabaseSync(file); try { const r = c.prepare('PRAGMA integrity_check').get(); c.prepare('SELECT COUNT(*) c FROM sqlite_master').get(); return r.integrity_check; } finally { c.close(); } };

// opts.file: مسار app.db (بيعمل بروفة على نسخة قبل الأصل). من غيره (اختبار في الذاكرة) مفيش بروفة.
function install(db, opts) {
  opts = opts || {};
  const has = (n) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(n);
  if (!has('trucks') || !has('settings')) return { installed: false, reason: 'no trucks/settings table' };
  const done = !!db.prepare('SELECT 1 FROM settings WHERE k=?').get(FLAG);
  if (done && active(db)) return { installed: true, firstRun: false, trucks: db.prepare('SELECT COUNT(*) c FROM trucks').get().c };
  const before = db.prepare('SELECT COUNT(*) c FROM trucks').get().c;
  if (opts.file && !opts.skipPreflight) {   // بروفة على نسخة: تركيب + إعادة فتح + integrity_check
    const tmp = path.join(path.dirname(opts.file), '.s14-preflight-' + process.pid + '.db'); try { fs.unlinkSync(tmp); } catch (e) {}
    try {
      db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
      const { DatabaseSync } = require('node:sqlite'); const c = new DatabaseSync(tmp);
      try { apply(c, true); } finally { c.close(); }
      const chk = integrity(tmp); if (chk !== 'ok') throw new Error('preflight integrity_check = ' + chk);
    } catch (e) { try { fs.unlinkSync(tmp); } catch (e2) {} return { installed: false, reason: 'preflight failed: ' + e.message }; }
    try { fs.unlinkSync(tmp); } catch (e) {}
  }
  const bf = apply(db, true);
  db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)').run(FLAG, '1');
  _active = true;
  const after = db.prepare('SELECT COUNT(*) c FROM trucks').get().c;
  if (before !== after) throw new Error('trucks count changed: ' + before + ' -> ' + after);
  return { installed: true, firstRun: true, trucks: after, rows: db.prepare('SELECT COUNT(*) c FROM truck_plate_ops').get().c, skipped: bf.skipped };
}
module.exports = { install, apply, backfill, DDL, FLAG, OLD_FLAG, keyOf, active, maxParenDepth, MAX_DEPTH, integrity, isViolation: (err) => !!(err && /truck_plate_ops/.test(String(err.message))) };
