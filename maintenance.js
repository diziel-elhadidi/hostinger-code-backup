'use strict';
// صيانة لمرة واحدة بقرار المالك (29 نوفمبر 2026): تصفير النظام الحي ما عدا العملاء المحتملين (CRM) وعروض الأسعار (sales_quotes).
// لا تعمل من نفسها: يجب ملف تشغيل في DATA_DIR/maintenance/ بالاسم والمحتوى بالضبط (المالك هو الذي يضعه)، وتعمل مرة واحدة فقط.
// قبل أي مسح: نسخة احتياطية كاملة before-reset-*.db (لا تُمسح تلقائيًا)، وبعد المسح: تقرير بالأعداد.
const fs = require('fs'), path = require('path');
const D = require('./db');

const ID = 'reset-2026-11-29';
const CONFIRM = 'I-CONFIRM-DELETE-LIVE-DATA-KEEP-LEADS-AND-SALES-QUOTES';
// جداول الكيانات التي تُمحى بالكامل
const ENTITIES = ['parties', 'offers', 'operations', 'trucks', 'drivers', 'trailers', 'ledger', 'treasuries', 'expenses', 'custody', 'rent_bills', 'tax_payments', 'shortages', 'incidents', 'supplier_change_requests', 'driver_moves'];
// جداول مساعدة بتتمسح بالكامل
const AUX = ['supplier_quotes', 'offer_prices', 'price_log', 'op_agent', 'op_extras', 'track_points', 'track_links', 'share_links', 'external_trips', 'car_entries', 'fx_exchanges', 'agent_payouts', 'agent_changes', 'agent_owner_links', 'agent_truck_requests', 'truck_agents', 'notifications', 'alert_seen', 'auto_log', 'auto_sent'];
// يبقى: leads, interactions, sales_quotes, sales_places, employees, users (الموظفين)، الإعدادات، الاشتراكات والتراخيص، المهام والمشاريع
const KEEP = ['leads', 'interactions', 'sales_quotes', 'sales_places', 'employees', 'subscriptions', 'projects', 'tasks'];

const has = (t) => !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const count = (t) => (has(t) ? D.db.prepare(`SELECT COUNT(*) n FROM "${t}"`).get().n : null);
const hasCol = (t, c) => has(t) && D.db.prepare(`PRAGMA table_info("${t}")`).all().some(r => r.name === c);

function triggerFile() { return path.join(D.DATA_DIR, 'maintenance', ID + '.json'); }

function run() {
  if (String(process.env.DIZIEL_ALLOW_WIPE || '') !== '1') { console.error('maintenance: refused - explicit order only (DIZIEL_ALLOW_WIPE=1)'); return { ran: false, why: 'explicit order required' }; }
  const f = triggerFile(); if (!fs.existsSync(f)) return { ran: false, why: 'no trigger file' };
  if ((D.getSettings().maintenance_done || []).includes(ID)) return { ran: false, why: 'already done' };
  let cmd; try { cmd = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { console.error('maintenance: trigger file is not valid JSON, nothing done'); return { ran: false, why: 'bad json' }; }
  if (!cmd || cmd.id !== ID || cmd.confirm !== CONFIRM) { console.error('maintenance: trigger file content does not match, nothing done'); return { ran: false, why: 'confirmation mismatch' }; }

  // 1) نسخة احتياطية كاملة قبل أي شيء (لو فشلت: لا مسح)
  const dir = path.join(D.DATA_DIR, 'backups'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); try { fs.chmodSync(dir, 0o700); } catch (e) { }
  const stamp = D.now().replace(/[^0-9]/g, '').slice(0, 14); const bk = path.join(dir, `before-reset-${stamp}.db`);
  D.db.exec(`VACUUM INTO '${bk.replace(/'/g, "''")}'`); try { fs.chmodSync(bk, 0o600); } catch (e) { }
  if (!fs.existsSync(bk) || fs.statSync(bk).size < 1024) { console.error('maintenance: backup failed, nothing deleted'); return { ran: false, why: 'backup failed' }; }

  const before = {}; for (const t of [...ENTITIES, ...AUX, ...KEEP, 'attachments', 'comments', 'activities', 'archived', 'audit', 'users']) before[t] = count(t);
  const removedFiles = [];
  D.db.exec('PRAGMA foreign_keys=OFF');
  try {
    D.tx(() => {
      // ملفات المرفقات الخاصة بالكيانات المتمسوحة (الصفوف والملفات الفعلية)
      if (has('attachments')) {
        const ph = ENTITIES.map(() => '?').join(',');
        for (const r of D.db.prepare(`SELECT stored FROM attachments WHERE entity IN (${ph})`).all(...ENTITIES)) removedFiles.push(r.stored);
        D.db.prepare(`DELETE FROM attachments WHERE entity IN (${ph})`).run(...ENTITIES);
      }
      for (const t of ['comments', 'activities', 'archived']) if (has(t)) { const ph = ENTITIES.map(() => '?').join(','); D.db.prepare(`DELETE FROM "${t}" WHERE ref_e IN (${ph})`).run(...ENTITIES); }
      // فك الروابط من المتبقي (الاسم النصي يبقى كما هو)
      for (const [t, c] of [['leads', 'client'], ['sales_quotes', 'client'], ['interactions', 'party'], ['agents', 'own_party'], ['agents', 'client_party']]) if (hasCol(t, c)) D.db.prepare(`UPDATE "${t}" SET "${c}"=NULL WHERE "${c}" IS NOT NULL`).run();
      // حسابات العملاء والموردين والسواقين الخارجية مربوطة بأطراف اتمسحت
      if (has('users')) { const ids = D.db.prepare("SELECT id FROM users WHERE role IN ('portal','driver')").all().map(r => r.id); for (const id of ids) { try { require('./sessionkill').killAll(D, id, 'test_data_cleanup'); } catch (e) { D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); } D.db.prepare('DELETE FROM users WHERE id=?').run(id); } }
      if (has('push_subs')) D.db.prepare('DELETE FROM push_subs WHERE user_id NOT IN (SELECT id FROM users)').run();
      // سجل الأسعار append-only بمحفّز في قاعدة البيانات: نزيله داخل نفس المعاملة ثم نعيده (وإن فشلت المعاملة يعود كل شيء كما كان)
      D.db.exec('DROP TRIGGER IF EXISTS price_log_no_delete');
      for (const t of [...ENTITIES, ...AUX]) if (has(t)) D.wipeTable(t, { reason: 'تنضيف بيانات تجريبية من شاشة الصيانة' });
      if (has('price_log')) D.db.exec("CREATE TRIGGER IF NOT EXISTS price_log_no_delete BEFORE DELETE ON price_log BEGIN SELECT RAISE(ABORT, 'price log is append-only'); END;");
      D.db.exec('DROP TRIGGER IF EXISTS audit_no_delete'); D.db.exec('DROP TRIGGER IF EXISTS audit_no_update');
      if (has('audit')) D.db.prepare('DELETE FROM audit').run();   // قرار المالك: مسح سجل التدقيق (جوه نفس المعاملة، والمحفّزات بترجع تحتها)
      D.db.exec("CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;"); D.db.exec("CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;");
    });
  } finally { D.db.exec('PRAGMA foreign_keys=ON'); }
  // الملفات الفعلية بعد ما الصفوف اتمسحت بنجاح
  const FILES = path.join(D.DATA_DIR, 'files'); let filesGone = 0;
  for (const s of removedFiles) { try { require('./actionlog').purgeFileSafe(path.join(FILES, path.basename(s)), 'صيانة: ملف مرفق يتيم', { by: 'system', role: 'system' }); filesGone++; } catch {} }

  const after = {}; for (const t of Object.keys(before)) after[t] = count(t);
  D.setSetting('maintenance_done', [...(D.getSettings().maintenance_done || []), ID]);
  D.audit('system', 'maintenance_reset', 'system', ID, { kept: KEEP, backup: path.basename(bk) }); D.bump();
  const report = { id: ID, at: D.now(), backup: path.basename(bk), before, after, attachments_files_deleted: filesGone };
  fs.writeFileSync(path.join(D.DATA_DIR, 'maintenance', ID + '.report.json'), JSON.stringify(report, null, 1));
  fs.renameSync(f, f + '.done');
  console.log('maintenance reset done:', JSON.stringify({ backup: report.backup, leads: after.leads, sales_quotes: after.sales_quotes, parties: after.parties, ledger: after.ledger }));
  return { ran: true, report };
}
module.exports = { run, ID, CONFIRM, ENTITIES, AUX, KEEP };
