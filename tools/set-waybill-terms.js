#!/usr/bin/env node
'use strict';
/* كتابة/نسخ/رجوع نص إعداد مستند في الداتابيز — بـnode:sqlite مباشرة (مفيش تحميل db.js، مفيش هجرة).
   الأوامر:
     dump  <db> <outFile> [--key waybill_terms]   ← بيحفظ القيمة الحالية بالحرف + بصمة sha256 في <outFile>.meta.json
     apply <db> <inFile>  [--key waybill_terms] [--yes]
   apply بيكتب JSON.stringify(النص) زي setSetting، وبيزوّد data_version عشان الـworker الحي يقرا القيمة الجديدة
   في أقل من ثانية من غير restart، وبيسجّل صف في audit فيه القديم والجديد (بصمة وطول).
   الرجوع = apply بنفس ملف الـdump. من غير --yes مفيش كتابة. */
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs'), crypto = require('crypto');
const [cmd, dbPath, file, ...rest] = process.argv.slice(2);
const keyIdx = rest.indexOf('--key');
const KEY = keyIdx >= 0 ? rest[keyIdx + 1] : 'waybill_terms';
const YES = rest.includes('--yes');
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const usage = () => { console.error('usage: set-waybill-terms.js dump|apply <db> <file> [--key k] [--yes]'); process.exit(2); };
if (!cmd || !dbPath || !file) usage();
const db = new DatabaseSync(dbPath, { readOnly: cmd === 'dump' });
function readRaw() { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(KEY); if (!r) return null; const raw = String(r.v == null ? '' : r.v); try { const j = JSON.parse(raw); return typeof j === 'string' ? j : raw; } catch (e) { return raw; } }
if (cmd === 'dump') {
  const cur = readRaw();
  if (cur == null) { console.error('KEY_MISSING ' + KEY); process.exit(1); }
  fs.writeFileSync(file, cur, 'utf8');
  const meta = { key: KEY, file, len: cur.length, sha256: sha(cur), db: dbPath, at: new Date().toISOString() };
  fs.writeFileSync(file + '.meta.json', JSON.stringify(meta, null, 1));
  console.log('DUMPED ' + KEY + ' len=' + cur.length + ' sha256=' + meta.sha256);
  process.exit(0);
}
if (cmd === 'apply') {
  const nv = fs.readFileSync(file, 'utf8');
  const cur = readRaw();
  if (cur == null) { console.error('KEY_MISSING ' + KEY); process.exit(1); }
  if (!YES) { console.error('DRY_RUN — مفيش كتابة. القديم sha=' + sha(cur) + ' (' + cur.length + ') · الجديد sha=' + sha(nv) + ' (' + nv.length + '). ضيف --yes للتنفيذ.'); process.exit(3); }
  const rw = new DatabaseSync(dbPath);
  rw.exec('BEGIN');
  try {
    rw.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(KEY, JSON.stringify(nv));
    const vr = rw.prepare('SELECT v FROM settings WHERE k=?').get('data_version');
    const ver = Number(String((vr && vr.v) || '0').replace(/[^0-9-]/g, '')) || 0;
    rw.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run('data_version', JSON.stringify(ver + 1));
    try {
      rw.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)')
        .run(new Date().toISOString(), 'script', 'setting_update', 'settings', KEY, JSON.stringify({ old_len: cur.length, old_sha256: sha(cur), new_len: nv.length, new_sha256: sha(nv), via: 'set-waybill-terms.js' }));
    } catch (e) { console.error('AUDIT_WARN ' + e.message); }
    rw.exec('COMMIT');
  } catch (e) { try { rw.exec('ROLLBACK'); } catch (e2) {} console.error('APPLY_FAIL ' + e.message); process.exit(1); }
  console.log('APPLIED ' + KEY + ' old_len=' + cur.length + ' old_sha256=' + sha(cur) + ' new_len=' + nv.length + ' new_sha256=' + sha(nv) + ' data_version=' + ((Number(String((db.prepare('SELECT v FROM settings WHERE k=?').get('data_version') || {}).v || '0').replace(/[^0-9-]/g, '')) || 0)));
  process.exit(0);
}
usage();
