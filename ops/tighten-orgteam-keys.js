'use strict';
// ops/tighten-orgteam-keys.js — ORGTEAM-TIGHTEN (٢٢ ديسمبر ٢٠٢٦)
// بعد ترحيل الحفاظ على السلوك (ops/migrate-orgteam-principal.js) بقى كل حساب عضو بمفاتيحه الخمسة كلها true.
// السكربت ده بيقصرها على مفاتيح الدور الصح — تغيير سلوك مقصود، منفصل عن الترحيل عن قصد.
// المصدر الوحيد للمفاتيح: orgteam.keysForAccount (نفس اللي الكود بيستخدمه وقت الطلب).
// التشغيل: node ops/tighten-orgteam-keys.js            (معاينة فقط)
//           node ops/tighten-orgteam-keys.js --apply    (يكتب + يحط العلامة)
// بيرفض يشتغل قبل ما ترحيل الحفاظ على السلوك يكون اشتغل (الترتيب مستحيل يتغلط).
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const KEYS = ['request', 'approve_shipment', 'accountant', 'finance_read', 'accounts'];

function plan(D, OT) {
  const rows = D.db.prepare('SELECT id, username, role, party, perms, active FROM users').all();
  const out = { at: new Date().toISOString(), total: rows.length, skip: [], change: [], same: 0, unclassified: [] };
  for (const r of rows) {
    let p = null; try { p = r.perms ? JSON.parse(r.perms) : null; } catch (e) { p = null; }
    if (!p || typeof p !== 'object' || Array.isArray(p)) p = {};
    if (OT.isPrincipal(r)) { out.skip.push({ id: r.id, username: r.username, role: r.role, why: 'صاحب حساب' }); continue; }
    if (String(r.role) === 'portal' && !OT.partyRoleFor(r)) { out.unclassified.push({ id: r.id, username: r.username, why: 'حساب بوابة من غير طرف معروف' }); continue; }
    const target = new Set(OT.keysForAccount(r));
    const lose = KEYS.filter((k) => p[k] === true && !target.has(k));
    const gain = KEYS.filter((k) => p[k] !== true && target.has(k));
    if (!lose.length && !gain.length) { out.same++; continue; }
    out.change.push({ id: r.id, username: r.username, role: r.role, active: r.active, lose, gain, target: KEYS.filter((k) => target.has(k)) });
  }
  return out;
}

function report(out) {
  console.log(JSON.stringify({ total: out.total, will_change: out.change.length, already_right: out.same, skip_principal: out.skip.length, unclassified: out.unclassified.length }, null, 1));
  const byRole = {};
  for (const c of out.change) { const k = c.role || '?'; byRole[k] = byRole[k] || { accounts: 0, lose: {} }; byRole[k].accounts++; for (const x of c.lose) byRole[k].lose[x] = (byRole[k].lose[x] || 0) + 1; }
  for (const [role, v] of Object.entries(byRole)) console.log('  ' + role + ' · ' + v.accounts + ' حساب · بيفقد: ' + JSON.stringify(v.lose));
  for (const c of out.change) console.log('  CHANGE ' + c.id + ' ' + c.username + ' (' + c.role + ') يفقد ' + JSON.stringify(c.lose) + ' · يفضل معاه ' + JSON.stringify(c.target));
  for (const u of out.unclassified) console.log('  UNCLASSIFIED ' + u.id + ' ' + u.username + ' — ' + u.why);
}

function apply(D, OT, out) {
  const dir = path.join(__dirname, 'out'); fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const bak = path.join(dir, 'orgteam-tighten-backup-' + stamp + '.json');
  fs.writeFileSync(bak, JSON.stringify(D.db.prepare('SELECT id, username, perms FROM users').all(), null, 1));
  const upd = D.db.prepare('UPDATE users SET perms=? WHERE id=?');
  let n = 0;
  for (const c of out.change) {
    const row = D.db.prepare('SELECT perms FROM users WHERE id=?').get(c.id);
    let p = {}; try { p = JSON.parse(row.perms) || {}; } catch (e) { p = {}; }
    for (const k of KEYS) p[k] = c.target.includes(k);
    upd.run(JSON.stringify(p), c.id); n++;
  }
  D.setSetting('orgteam_keys_tightened', { at: new Date().toISOString(), count: n, backup: path.basename(bak) });
  console.log('\nتم: ' + n + ' حساب · نسخة: ' + path.basename(bak));
}

function canRun(D, OT) { return OT.migrated(D) === true; }

module.exports = { plan, apply, report, canRun, KEYS };
if (require.main === module) {
  process.env.DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'ops-data');
  const D = require(path.join(ROOT, 'db')); const OT = require(path.join(ROOT, 'orgteam'));
  const APPLY = process.argv.includes('--apply');
  if (!canRun(D, OT)) { console.error('مرفوض: ترحيل الحفاظ على السلوك (ops/migrate-orgteam-principal.js) ماتشغّلش بعد. الترتيب: ترحيل أول، تشديد بعده.'); process.exit(2); }
  const out = plan(D, OT); report(out);
  if (APPLY) apply(D, OT, out); else console.log('\nمعاينة فقط — مفيش كتابة. أضف --apply للتنفيذ.');
}
