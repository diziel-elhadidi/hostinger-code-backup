'use strict';
// ops/migrate-orgteam-principal.js — ORGTEAM-PRINCIPAL (٢٢ ديسمبر ٢٠٢٦)
// بيثبت السلوك الحالي قبل ما قاعدة «principal = owner بس» تتطبق:
// كل حساب كان principal (member !== true ومفيهوش owner:true) بياخد member:true + كل مفاتيحه true
// = نفس اللي كان بيشوفه بالحرف. الحسابات اللي فيها owner:true بتفضل principal ومابتتلمسش.
// التشغيل: node ops/migrate-orgteam-principal.js            (معاينة فقط)
//           node ops/migrate-orgteam-principal.js --apply    (يكتب + يحط العلامة)
// بيكتب نسخة من users.perms في ops/out/orgteam-users-backup-<ts>.json قبل أي كتابة.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
function plan(D, OT) {
const LABELS = Object.keys(OT.LABELS);

const rows = D.db.prepare('SELECT id, username, role, perms, active FROM users').all();
const out = { at: new Date().toISOString(), total: rows.length, skipOwner: [], migrate: [], unclassified: [] };
for (const r of rows) {
  let p = null, bad = false;
  try { p = r.perms ? JSON.parse(r.perms) : null; } catch (e) { p = null; bad = true; }
  if (!bad && p !== null && (typeof p !== 'object' || Array.isArray(p))) bad = true;
  if (p && p.owner === true) { out.skipOwner.push({ id: r.id, username: r.username }); continue; }
  if (OT.PRINCIPAL_ROLES.includes(String(r.role || ''))) { out.skipOwner.push({ id: r.id, username: r.username, role: r.role }); continue; }
  if (p && p.member === true) continue;                       // عضو بالفعل — مابتتلمسش
  // «مش قادر يصنّفه» = perms موجود ومش JSON كائن سليم (مش عارف كان principal ولا لأ).
  // perms=null مش غامض: مستحيل يكون فيه owner:true، فكان principal → يتحوّل عضو.
  if (bad) { out.unclassified.push({ id: r.id, username: r.username, why: 'perms مش JSON كائن: ' + String(r.perms).slice(0, 40) }); continue; }
  const next = Object.assign({}, p || {});
  next.member = true; for (const k of LABELS) next[k] = true;   // نفس السلوك: كان principal = كل حاجة
  out.migrate.push({ id: r.id, username: r.username, role: r.role, active: r.active, before: p, after_member: true });
}
return { out, LABELS };
}
function report(out, APPLY) {
console.log(JSON.stringify({ total: out.total, will_migrate: out.migrate.length, skip_owner: out.skipOwner.length, unclassified: out.unclassified.length }, null, 1));
for (const m of out.migrate) console.log('  MIGRATE', m.id, m.username, '(' + m.role + ')', 'active=' + m.active, 'before=' + JSON.stringify(m.before).slice(0, 60));
for (const s of out.skipOwner) console.log('  SKIP-OWNER', s.id, s.username, s.role || '');
for (const u of out.unclassified) console.log('  UNCLASSIFIED', u.id, u.username, u.why);
}
function apply(D, OT, out, LABELS) {
const dir = path.join(__dirname, 'out'); fs.mkdirSync(dir, { recursive: true });
const rows = D.db.prepare('SELECT id, username, perms FROM users').all();
const bak = path.join(dir, 'orgteam-users-backup-' + Date.now() + '.json');
fs.writeFileSync(bak, JSON.stringify(rows.map((r) => ({ id: r.id, username: r.username, perms: r.perms })), null, 1));
const upd = D.db.prepare('UPDATE users SET perms=? WHERE id=?');
D.tx(() => { for (const m of out.migrate) { const next = Object.assign({}, m.before || {}); next.member = true; for (const k of LABELS) next[k] = true; upd.run(JSON.stringify(next), m.id); } });
D.setSetting(OT.MIGRATED_KEY, { at: out.at, count: out.migrate.length, backup: path.basename(bak) });
console.log('\nتم: ' + out.migrate.length + ' حساب · نسخة: ' + path.basename(bak));
}
module.exports = { plan, apply };
if (require.main === module) {
  process.env.DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'ops-data');
  const D = require(path.join(ROOT, 'db')); const OT = require(path.join(ROOT, 'orgteam'));
  const APPLY = process.argv.includes('--apply');
  const { out, LABELS } = plan(D, OT); report(out, APPLY);
  if (APPLY) apply(D, OT, out, LABELS); else console.log('\nمعاينة فقط — مفيش كتابة. أضف --apply للتنفيذ.');
}
