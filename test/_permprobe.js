'use strict';
// test/_permprobe.js — لقطة قرارات الصلاحيات (fixture)
//
// الغرض: قبل توحيد الصلاحيات في جدول واحد ودالة واحدة (permissions.js) بنسجّل قرار كل
// دالة صلاحية موجودة على مصفوفة (حساب × صلاحية) ثابتة. بعد التوحيد، نفس اللقطة لازم تطلع
// بالحرف. أي فرق = تغيير سلوك، والتيست بيفشل.
//
// اللقطة مش اختبار وحدها: بتتولّد مرة واحدة من الكود قبل التغيير (tools: node test/_permprobe.js --write)
// وبتتقارن بعد كده (node test/_permprobe.js --check).
//
// القاعدة اللي بتحكم اللقطة: قاعدة معزولة تحت tmpdir + صفوف حقيقية، زي باقي التيستات.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const ROOT = path.join(__dirname, '..');
const SNAPSHOT = path.join(__dirname, 'fixtures', 'permissions-baseline.json');

function stub(mod, exports) {
  try { const p = require.resolve(path.join(ROOT, mod)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; } catch (e) { }
}

let _booted = null;
function setup(tag) {
  if (_booted) return _booted;
  const DIR = path.join(os.tmpdir(), 'dz-permprobe-' + String(tag || 'x').replace(/[^a-z0-9_-]/gi, ''));
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  fs.mkdirSync(DIR, { recursive: true });
  try { fs.writeFileSync(path.join(DIR, '.drill'), ''); } catch (e) { }
  process.env.DATA_DIR = DIR;
  process.env.NODE_ENV = 'test';
  process.env.DZ_ENVGUARD_TEST_ALLOW = '1';
  process.env.FEATURE_2FA = '0';

  stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
  stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { } });

  const D = require(path.join(ROOT, 'db'));
  try { require(path.join(ROOT, 'schemaboot')).applyOn(D.db); } catch (e) { throw new Error('schemaboot: ' + e.message); }

  const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
  const ins = (t, o) => {
    const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x));
    if (!k.length) throw new Error('no columns for ' + t);
    return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])).lastInsertRowid;
  };

  const ROLES = [
    ['owner1', 'admin'], ['admin2', 'admin'], ['exec1', 'executive'], ['sales1', 'sales'],
    ['ops1', 'operations'], ['acc1', 'accountant'], ['fin1', 'fin_mgr'], ['data1', 'data'],
    ['privacy1', 'privacy_officer'], ['review1', 'reviewer'], ['follow1', 'followup'],
    ['reports1', 'reports'], ['office1', 'office'], ['infosec1', 'infosec'],
    ['salesmgr1', 'sales_mgr'], ['opsmgr1', 'ops_mgr'], ['accmgr1', 'acc_mgr'], ['fleetmgr1', 'fleet_mgr'],
    ['mystery1', 'mystery_role'], ['norole1', ''], ['portal1', 'portal'], ['driver1', 'driver'], ['agent1', 'agent'],
  ];
  const ids = {};
  for (const [name, role] of ROLES) {
    const h = D.hashPw('pw-' + name);
    ids[name] = ins('users', {
      username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0,
      email: name + '@example.test', email_verified: 1,
      // التوثيق بخطوتين مطلوب لبعض الصلاحيات المالية: نجهّزه للأدوار المالية بس
      totp_enabled: ['accountant', 'fin_mgr', 'admin', 'executive', 'acc_mgr'].includes(role) ? 1 : 0,
      review_account: 0,
    });
  }
  // المالك: حساب أدمن معلَّم في owner_accounts
  ins('owner_accounts', { username: 'owner1', decision_txt: 'fixture', set_by: 'fixture', at: '2026-01-01T00:00:00.000Z' });
  // منح IT: acc1 له قسم backup، وadmin2 له mail (لازم يفضل مرفوض — للمالك وحده)
  const now = Date.now();
  ins('admin_grants', { username: 'acc1', section: 'backup', granted_by: 'owner1', granted_at: now, expires_at: now + 30 * 86400000 });
  ins('admin_grants', { username: 'admin2', section: 'mail', granted_by: 'owner1', granted_at: now + 1, expires_at: now + 30 * 86400000 });
  // منح caps: sales1 على شاشة leads (عرض)، وreview1 على شاشة ledger (عرض)
  D.db.prepare("INSERT INTO caps(subject,cap,granted_by,granted_at) VALUES(?,?,?,?)").run('sales1', 'screen:leads:view', 'owner1', new Date().toISOString());
  D.db.prepare("INSERT INTO caps(subject,cap,granted_by,granted_at) VALUES(?,?,?,?)").run('review1', 'screen:ledger:view', 'owner1', new Date().toISOString());
  // تصريح مالي: acc1 عنده paylink
  D.db.prepare("INSERT INTO fin_permits(username,capability,granted_by,granted_at,active) VALUES(?,?,?,?,1)").run('acc1', 'paylink', 'owner1', new Date().toISOString());

  const u = (name) => {
    const r = D.db.prepare('SELECT id,username,name,role,active,party,perms,totp_enabled FROM users WHERE id=?').get(ids[name]);
    return { id: r.id, username: r.username, name: r.name, role: r.role, active: r.active, party: r.party || null, perms: r.perms || null, totp_enabled: r.totp_enabled };
  };
  _booted = { D, ids, u, DIR, ROLES };
  return _booted;
}

// ---- اللقطة ----
function probe() {
  const B = setup('permprobe');
  const { u, ROLES } = B;
  const M = require(path.join(ROOT, 'meta'));
  const P = require(path.join(ROOT, 'perms'));
  const C = require(path.join(ROOT, 'caps'));
  const IT = require(path.join(ROOT, 'itperms'));
  const FP = require(path.join(ROOT, 'finpermit'));
  const PR = require(path.join(ROOT, 'partyroles'));
  const MR = require(path.join(ROOT, 'moneyroles'));
  const TR = require(path.join(ROOT, 'teamroles')).create({ db: B.D.db, audit: () => { }, now: () => new Date('2026-01-01T00:00:00Z') });

  const out = { screens: {}, it: {}, fin: {}, caps: {}, party: {}, team: {}, money: {}, partyPerms: {} };
  const users = ROLES.map(([n]) => n);

  // ١) شاشات الكيانات: كل دور × كل كيان × {view, edit, approve}
  for (const n of users) for (const e of Object.keys(M.entities)) for (const a of ['view', 'edit', 'approve']) {
    let v; try { v = P.can(u(n), e, a) ? 1 : 0; } catch (err) { v = 'THROW'; }
    out.screens[n + '|' + e + '|' + a] = v;
  }
  // ٢) أقسام IT
  for (const n of users) for (const s of Object.keys(IT.SECTIONS)) {
    let v; try { v = IT.has(u(n), s) ? 1 : 0; } catch (err) { v = 'THROW'; }
    out.it[n + '|' + s] = v;
  }
  // ٣) الصلاحيات المالية (بترمي بكود — نسجّل الكود)
  for (const n of users) for (const c of Object.values(FP.CAPS).concat([FP.ALL])) {
    let v; try { FP.check(u(n), c); v = 'OK'; } catch (err) { v = 'ERR:' + (err && err.code ? err.code : 'NOCODE'); }
    out.fin[n + '|' + c] = v;
  }
  // ٤) caps الصريحة
  for (const n of users) for (const cap of ['screen:leads:view', 'screen:ledger:view', 'it:backup', 'fin:paylink', 'terms_edit']) {
    let v; try { v = C.can(u(n), cap) ? 1 : 0; } catch (err) { v = 'THROW'; }
    out.caps[n + '|' + cap] = v;
  }
  // ٥) مصفوفة أدوار الطرف (نقية — مش محتاجة قاعدة)
  const PARTY_ROLES = ['client', 'owner', 'supplier', 'agent', 'broker', 'driver'];
  const KEYS = ['driver_phone', 'map', 'request', 'approve_truck', 'fleet', 'quote', 'offers', 'fuel_wallet', 'approve_shipment', 'accountant', 'finance_read', 'accounts', 'trusted', 'owner'];
  for (const r of PARTY_ROLES) for (const k of KEYS) out.party[r + '|' + k] = PR.roleHas(r, k) ? 1 : 0;
  // ٦) صلاحيات الحساب المحسوبة (permsFor) على أشكال مختلفة من users.perms
  const SHAPES = {
    'holder': {}, 'member': { member: true }, 'member-full': { member: true, fleet: true, accounts: true, offers: true, request: true },
    'owner-flag-false': { owner: false }, 'owner-flag-true': { owner: true },
    'trusted': { trusted: true }, 'explicit-all': { fleet: true, accounts: true, offers: true },
    'closed': { request: false, map: false }, 'pending': { pending: true },
  };
  for (const r of PARTY_ROLES) for (const [sn, raw] of Object.entries(SHAPES)) out.partyPerms[r + '|' + sn] = PR.permsFor(r, raw);
  // ٧) أدوار الفريق
  for (const r of TR.ROLES) for (const s of ['followups', 'clients', 'leads', 'reports', 'tasks', 'operations', 'docs', 'notes', 'audit', 'sessions', 'devices', 'security', 'ledger']) out.team[r + '|' + s] = TR.can(r, s) ? 1 : 0;
  // ٨) قوايم المال (لازم تفضل بنفس المحتوى بالحرف)
  for (const k of ['APPROVE', 'READ', 'PRICING', 'FINANCE', 'TRANSFER_APPROVE', 'TRANSFER_SEE', 'PAY_CHANNEL', 'MONEY_ENTITIES', 'MONEY_2FA']) out.money[k] = MR[k];
  return out;
}

function main() {
  const mode = process.argv[2] || '--check';
  const got = probe();
  const sorted = JSON.parse(JSON.stringify(got));
  if (mode === '--write') {
    fs.mkdirSync(path.dirname(SNAPSHOT), { recursive: true });
    fs.writeFileSync(SNAPSHOT, JSON.stringify(sorted, null, 1) + '\n');
    const n = Object.keys(got.screens).length + Object.keys(got.it).length + Object.keys(got.fin).length + Object.keys(got.caps).length + Object.keys(got.party).length + Object.keys(got.team).length;
    console.log('WROTE ' + SNAPSHOT + ' probes=' + n);
    return;
  }
  let base; try { base = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8')); } catch (e) { console.log('FAIL no snapshot: ' + e.message); process.exitCode = 1; return; }
  const diffs = [];
  const walk = (a, b, p) => {
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], p ? p + '.' + k : k);
      return;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push({ at: p, before: a, after: b });
  };
  walk(base, got, '');
  if (!diffs.length) { console.log('OK PERM-SNAPSHOT unchanged probes=' + Object.keys(base.screens || {}).length); return; }
  const widened = diffs.filter((d) => (d.before === 0 || d.before === 'ERR:FIN_NO_APPROVAL' || d.before === 'ERR:FIN_ROLE') && (d.after === 1 || d.after === 'OK'));
  console.log('FAIL PERM-SNAPSHOT diffs=' + diffs.length + ' widened=' + widened.length);
  for (const d of diffs.slice(0, 40)) console.log('  ' + d.at + ': ' + JSON.stringify(d.before) + ' → ' + JSON.stringify(d.after));
  process.exitCode = 1;
}

if (require.main === module) main();
module.exports = { setup, probe, SNAPSHOT };
