'use strict';
// 2026-12-15 (قرار محمد عبر main): تصفير التشغيلي بس — المرجعي يفضل.
// المسار: نسخة احتياطية إجبارية → معاينة (dry) → تصفير جوه معاملة → لقطة delete + صف action_log لكل صف (من D.wipeTable)
// → فحص تشغيل بعد التصفير (الصفحة، الأرقام، النقلات، الأدوار) → تقرير JSON + صف action_log واحد باسم العملية.
// مفيش تصفير من غير توكن تأكيد مكتوب في ملف التشغيل، ومفيش تصفير لو فيه جدول غير مصنّف فيه صفوف.
const fs = require('fs'), path = require('path'), https = require('https');
const D = require('./db');
const AL = require('./actionlog');

const ID = 'wipe-ops-2026-12-15';
const CONFIRM = 'I-CONFIRM-WIPE-OPERATIONAL-KEEP-REFERENCE';

// مرجعي: إعدادات وأنواع وأماكن وتراخيص وأدوار وحسابات — ما بيتلمسش
const REFERENCE = ['settings','ui_lists','axle_configs','trailer_types','cargo_types','cargo_trailers','cargo_safety',
  'places','geo_city','geo_places','place_geo','geo_crossing','geo_alias','geo_nocoords','geo_cache','place_distances','place_docs','client_places',
  'lic_services','lic_settings','gl_accounts','dept','dept_owners','dept_staff','dept_party','perm_grant','perm_shadow',
  'features','feature_proofs','guide_steps','contract_templates','check_rules','fx_rates','plan_weights','price_calibration','auto_rules',
  'app_items','app_stages','apps','app_builds','signup_docs','legal_docs','employees','users','agents_meta',
  'sessions','login_otp','trusted_devices','registered_devices','device_platforms','webauthn_chal','admin_login_log',
  'api_keys','api_idem','api_hook_log','api_audit','secrets_registry','secret_access_log','sec_confirm','sec_platforms','hq_grants',
  'action_log','audit','fin_audit','deleted_rows','alog_failures','backup_auto','backup_last_saved','backup_log',
  'seq','ref_seq','code_seq','driver_code_seq','bol_counters','invoice_counters','nlog','site_events','guide_events','user_guide_state',
  'prayer_sent','rate_hits','chg_tmp','dash_sample','room_log','demo_hidden','demo_pref','push_keys','push_tokens','agent_alias',
  'dev_plan','dev_plan_phases','dev_plan_proof','dev_plan_log','dev_plan_hist','dev_plans','dev_defects','dev_docs',
  'decisions','sys_decisions','dec_proofs','proj_tasks','projects','task','task_assign','tasks','landing_files','landing_snaps'];

// تشغيلي: بيتصفر بالكامل (كل صف بيتاخد له لقطة + صف delete قبل الحذف)
const OPS = ['operations','op_stage_events','offers','offer_prices','price_log','price_suggestions','price_calibration_log',
  'drivers','driver_unlinks','trucks','trailers','parties','agents','custody','invoices','installment_offers','installment_plans',
  'installment_schedule','gl_entries','gl_lines','bank_accounts','bank_statements','bank_statement_lines','fuel_wallets',
  'owner_accounts','supplier_quotes','supplier_change_requests','bols','bol_versions','fin_permits','license_alert_log',
  'referral_log','dz_requests','dz_request_events','notifications','agent_notifications','auto_log','auto_sent','attachments','track_links','translit_cache'];

// محتاج قرار محمد قبل التصفير (شغّل معاينة وشوف الأعداد)
const PENDING = ['leads','sales_quotes','doc_decision','sales_places','interactions','documents','doc_text','doc_point','document_access',
  'document_sections','document_variants','file_entries','file_groups','signups','signup_requests'];

// محفّزات بتمنع الحذف — بتتشال جوه المعاملة وبترجع
const TRIGGERS = [['price_log','price_log_no_delete',"CREATE TRIGGER IF NOT EXISTS price_log_no_delete BEFORE DELETE ON price_log BEGIN SELECT RAISE(ABORT, 'price log is append-only'); END;"],
                  ['audit','audit_no_delete',"CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;"]];

const has = (t) => !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const count = (t) => (has(t) ? D.db.prepare('SELECT COUNT(*) n FROM "' + t + '"').get().n : null);
function triggerFile() { return path.join(D.DATA_DIR, 'maintenance', ID + '.json'); }

function plan() {
  const all = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
  const out = { reference: [], ops: [], pending: [], unclassified: [] };
  for (const t of all) {
    const n = count(t);
    const grp = REFERENCE.indexOf(t) >= 0 ? 'reference' : (OPS.indexOf(t) >= 0 ? 'ops' : (PENDING.indexOf(t) >= 0 ? 'pending' : 'unclassified'));
    if (grp === 'unclassified' && !n) continue;
    out[grp].push({ t: t, n: n });
  }
  const sum = (a) => a.reduce((x, y) => x + (y.n || 0), 0);
  const blocking = out.unclassified.filter(r => r.n > 0).map(r => r.t + '=' + r.n)
    .concat(out.pending.filter(r => r.n > 0).map(r => 'قرار:' + r.t + '=' + r.n));
  return { reference: out.reference, ops: out.ops.filter(r => r.n > 0), pending: out.pending.filter(r => r.n > 0),
    unclassified: out.unclassified, opsRows: sum(out.ops), blocking: blocking, referenceRows: sum(out.reference) };
}

function backupNow(tag) {
  const dir = path.join(D.DATA_DIR, 'backups'); fs.mkdirSync(dir, { recursive: true });
  const stamp = D.now().replace(/[^0-9]/g, '').slice(0, 14);
  const f = path.join(dir, tag + '-' + stamp + '.db');
  D.db.exec("VACUUM INTO '" + f.replace(/'/g, "''") + "'");
  const ok = fs.existsSync(f) && fs.statSync(f).size > 1024 * 1024;
  let integrity = null;
  try { integrity = D.db.prepare("PRAGMA integrity_check").get(); } catch (e) { integrity = { error: e.message }; }
  return { file: f, size: ok ? fs.statSync(f).size : 0, ok: ok, integrity: integrity };
}

function httpProbe(url, cookie) {
  return new Promise((resolve) => {
    const req = https.get(url, { timeout: 8000, headers: cookie ? { Cookie: cookie, 'X-Requested-With': 'app' } : {} }, (res) => {
      let b = ''; res.on('data', (d) => { if (b.length < 2000) b += d; }); res.on('end', () => resolve({ url: url, code: res.statusCode, sample: b.slice(0, 120) }));
    });
    req.on('timeout', () => { try { req.destroy(); } catch (e) { } resolve({ url: url, code: 0, sample: 'timeout' }); });
    req.on('error', (e) => resolve({ url: url, code: 0, sample: String(e.message || e).slice(0, 120) }));
  });
}

async function smoke() {
  const base = 'https://dashboard.diziel.app';
  const res = [];
  for (const u of ['/', '/api/public/stats']) res.push(await httpProbe(base + u));
  // جلسة فحص مؤقتة على حساب إداري (بتتقفل في الآخر)
  let probe = null;
  try {
    const u = D.db.prepare("SELECT id, username, role FROM users WHERE role IN ('owner','admin') ORDER BY id LIMIT 1").get();
    if (u) {
      const tok = require('crypto').randomBytes(24).toString('hex');
      D.db.prepare('INSERT INTO sessions(token,user_id,expires,created,last_seen,demo) VALUES(?,?,?,?,?,0)')
        .run(tok, u.id, Date.now() + 10 * 60 * 1000, new Date().toISOString(), new Date().toISOString());
      probe = { token: tok, user: u.username };
      for (const u2 of ['/api/operations', '/api/drivers', '/api/trucks', '/api/parties', '/api/me']) res.push(await httpProbe(base + u2, 'sid=' + tok));
    }
  } catch (e) { res.push({ url: 'probe-session', code: 0, sample: 'session: ' + e.message }); }
  let roles = null;
  try { const P = require('./perms'); roles = { depts: P.depts().length, unregistered: (P.unregistered() || []).length, isOwner: !!P.isOwner(1) }; } catch (e) { roles = { error: e.message }; }
  const counts = { users: count('users'), employees: count('employees'), drivers: count('drivers'), trucks: count('trucks'), parties: count('parties'), operations: count('operations'), places: count('places'), lic_services: count('lic_services') };
  if (probe) { try { AL.purgeRows('sessions', [{ token: probe.token }], { reason: 'جلسة فحص بعد التصفير' }); } catch (e) { try { D.db.prepare('DELETE FROM sessions WHERE token=?').run(probe.token); } catch (e2) { } } }
  return { http: res, roles: roles, counts: counts };
}

function dryRun() {
  const p = plan();
  return { id: ID, mode: 'dry', opsTables: p.ops.length, opsRows: p.opsRows, referenceRows: p.referenceRows, blocking: p.blocking, ops: p.ops };
}

async function run(opts) {
  opts = opts || {};
  if (opts.confirm !== CONFIRM) throw new Error('توكن التأكيد غلط — مفيش تصفير');
  const done = (D.getSettings().wipe_done || []);
  if (done.indexOf(ID) >= 0 && !opts.force) return { ran: false, why: 'already done' };
  const p = plan();
  if (p.blocking.length) throw new Error('فيه جداول غير محسومة: ' + p.blocking.join(', '));
  const bk = backupNow('before-wipe');
  if (!bk.ok) throw new Error('النسخة الاحتياطية فشلت — مفيش مسح');
  const before = {}; for (const r of p.ops) before[r.t] = r.n;
  const wiped = [];
  D.db.exec('PRAGMA foreign_keys=OFF');
  try {
    for (const tg of TRIGGERS) { try { D.db.exec('DROP TRIGGER IF EXISTS ' + tg[1]); } catch (e) { } }
    D.tx(() => {
      for (const r of p.ops) {
        try { const res = D.wipeTable(r.t, { reason: 'تصفير التشغيلي — قرار محمد 2026-12-15', by: 'system:wipeops' }); wiped.push({ t: r.t, before: r.n, deleted: res.deleted }); }
        catch (e) { wiped.push({ t: r.t, before: r.n, error: e.message }); }
      }
    });
  } finally {
    for (const tg of TRIGGERS) { try { D.db.exec(tg[2]); } catch (e) { } }
    D.db.exec('PRAGMA foreign_keys=ON');
  }
  const after = {}; for (const t of Object.keys(before)) after[t] = count(t);
  const sm = await smoke();
  const report = { id: ID, at: D.now(), backup: bk, wiped: wiped, after: after, smoke: sm, opsRowsBefore: p.opsRows };
  const rf = path.join(D.DATA_DIR, 'backups', 'wipe-report-' + Date.now().toString(36) + '.json');
  try { fs.writeFileSync(rf, JSON.stringify(report, null, 1)); } catch (e) { }
  try {
    AL.log({ action: 'security_wipe', entity: 'system', entity_id: ID, detail: 'تصفير التشغيلي فقط: ' + p.opsRows + ' صف في ' + p.ops.length + ' جدول. نسخة احتياطية: ' + bk.file + '. تقرير: ' + rf, username: 'system:wipeops', role: 'system', surface: 'script', ip: '-', request_id: ID });
    D.setSetting('wipe_done', done.concat([ID]));
  } catch (e) { }
  return report;
}

module.exports = { ID: ID, CONFIRM: CONFIRM, REFERENCE: REFERENCE, OPS: OPS, PENDING: PENDING, plan: plan, dryRun: dryRun, run: run, backupNow: backupNow, smoke: smoke, triggerFile: triggerFile };
