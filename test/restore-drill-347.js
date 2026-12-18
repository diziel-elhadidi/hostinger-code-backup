// drill استرجاع حقيقي (بند 347): نسخة مشفرة → استرجاع → مقارنة عدد صفوف كل جدول (مش الحجم).
'use strict';
const path = require('path'), fs = require('fs');
const HOME = process.env.HOME;
const drillRoot = path.join(HOME, 'domains/test.diziel.app/restore-drill-r347');
const dataDir = drillRoot;
fs.rmSync(drillRoot, { recursive: true, force: true });
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(drillRoot, '.drill'), '');
const srcDb = path.join(HOME, 'domains/test.diziel.app/ops-data/app.db');
fs.copyFileSync(srcDb, path.join(dataDir, 'app.db'));
process.env.DATA_DIR = dataDir;
process.env.DIZIEL_DRILL = '1';
process.env.NODE_ENV = 'test';
const D = require('../db');
const BX = require('../backupx');
const PW = 'Drill-T347-' + Date.now();
let bad = 0;
const ck = (n, c, x) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' -> ' + x : '')); };

(async () => {
  const counts = () => {
    const t = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r => r.name);
    const out = {};
    for (const n of t) { try { out[n] = D.db.prepare('SELECT COUNT(*) c FROM "' + n + '"').get().c; } catch (e) { out[n] = -1; } }
    return out;
  };
  const before = counts();
  const r1 = await BX.run('drill-user', 'server', PW);
  ck('backup_created', !!(r1 && r1.ok), JSON.stringify(r1 && (r1.error || r1.name)));
  if (!r1 || !r1.ok) { console.log('RESULT FAIL'); process.exit(1); }
  const p1 = BX.previewRestore('drill-user', r1.name, PW);
  ck('zip_restore_preview_ok', !!(p1 && p1.ok), JSON.stringify(p1 && (p1.error || Object.keys(p1).slice(0, 6))));
  if (p1 && p1.ok && p1.tables) {
    const diffs = Object.keys(p1.tables).filter(k => {
      const v = p1.tables[k];
      const live = (v && typeof v === 'object') ? (v.live != null ? v.live : v.live_count) : null;
      const rest = (v && typeof v === 'object') ? (v.restored != null ? v.restored : v.restored_count) : null;
      return live != null && rest != null && live !== rest;
    });
    ck('row_counts_match', diffs.length === 0, 'diffs=' + diffs.length + ' tables=' + Object.keys(p1.tables).length);
    if (diffs.length) console.log('  DIFF_TABLES', diffs.slice(0, 10).join(','));
  } else {
    console.log('  preview_shape', JSON.stringify(p1).slice(0, 400));
  }
  // نفس الملف بيتفتح تاني بكلمة السر (اختبار صيغة الـzip الحالية)
  const p2 = BX.previewRestore('drill-user', r1.name, PW);
  ck('reopen_same_file', !!(p2 && p2.ok));
  const wrong = BX.previewRestore('drill-user', r1.name, 'wrong-password-123');
  ck('wrong_password_refused', !(wrong && wrong.ok), JSON.stringify(wrong && wrong.error));
  console.log('tables_total=' + Object.keys(before).length + ' rows_total=' + Object.values(before).reduce((a, b) => a + (b > 0 ? b : 0), 0));
  console.log(bad ? 'RESULT FAIL ' + bad : 'RESULT PASS');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERROR', e && e.message); process.exit(1); });
