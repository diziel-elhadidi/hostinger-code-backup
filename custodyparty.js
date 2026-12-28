'use strict';
// ============================================================================
// custodyparty.js — 2026-12-28
// العهدة: مين استلمها فعلًا — مش مين دفعها.
// قرار محمد (282504693): اللي عليه مديونية أو ليه فلوس يشوف رقمه هو.
// قرار main 2026-12-28: السواق يشوف العهدة اللي استلمها هو بس (received_by_party='driver')،
//   حتى لو الطرف الدافع عميل — لأنه بقى مسؤول عنها. والصفوف اللي مش محددة (null)
//   تظهر للتشغيل بعلامة «غير محدد» وتتعرض للسواق كتحذير مش كرقم.
// العمود جديد على custody؛ الـbackfill من received_by (نص حر) بقواعد واضحة، وأي صف
// مش متأكد منه يفضل null — مفيش تخمين.
// ============================================================================
const D = require('./db');

const VALUES = ['client', 'owner', 'driver', 'company'];
let ready = false;

function ensure() {
  if (ready) return true;
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info(custody)').all().map((r) => r.name));
    if (!have.has('received_by_party')) D.db.exec('ALTER TABLE custody ADD COLUMN received_by_party TEXT');
  } catch (e) { console.error('custodyparty.ensure', e.message); return false; }
  ready = true; return true;
}

// قواعد التصنيف: كلمة واحدة من كل فئة. أكتر من احتمال = null (مش تخمين).
const RULES = [
  ['driver', /(سواق|سائق|driver)/i],
  ['owner', /(مالك|مورد|عربية|owner)/i],
  ['client', /(عميل|شاحن|client)/i],
  ['company', /(شركة|ديزل|company|diziel)/i],
];
function classify(text, driverNames) {
  const t = String(text || '').trim();
  if (!t) return null;
  const names = Array.isArray(driverNames) ? driverNames : [];
  const byName = names.some((n) => n && n.length >= 3 && t.includes(n));
  const hits = RULES.filter(([, re]) => re.test(t)).map(([k]) => k);
  if (byName && (hits.length === 0 || hits.length === 1 && hits[0] === 'driver')) return 'driver';
  if (hits.length === 1) return hits[0];
  return null;                       // صفر أو أكتر من واحد = غير محدد
}

function driverNames() {
  try { return D.db.prepare('SELECT name FROM drivers').all().map((r) => String(r.name || '').trim()).filter(Boolean); } catch (e) { return []; }
}

// backfill مرة واحدة — آمن يتكرر: بيشتغل على الصفوف اللي received_by_party فاضية بس
function backfill() {
  ensure();
  const names = driverNames();
  let rows = [];
  try { rows = D.db.prepare("SELECT id, code, operation, received_by, side, received_by_party FROM custody WHERE COALESCE(received_by_party,'')=''").all(); } catch (e) { return { ok: false, error: e.message }; }
  const set = { client: 0, owner: 0, driver: 0, company: 0 };
  const unresolved = [];
  for (const r of rows) {
    const c = classify(r.received_by, names);
    if (!c) { unresolved.push({ code: r.code, operation: r.operation || null, received_by: r.received_by || '', side: r.side || '' }); continue; }
    try { D.db.prepare('UPDATE custody SET received_by_party=? WHERE id=?').run(c, r.id); set[c]++; } catch (e) { unresolved.push({ code: r.code, error: e.message }); }
  }
  try { D.audit('system', 'custody_party_backfill', 'custody', '', { scanned: rows.length, set, unresolved: unresolved.length }); } catch (e) { }
  return { ok: true, scanned: rows.length, set, unresolved };
}

// للسواق: عهدته هو بس + عدّاد اللي مش محدد (تحذير، مش رقم)
function forDriver(custodyRows, opCode) {
  const rows = (Array.isArray(custodyRows) ? custodyRows : []).filter((x) => x && x.operation === opCode && String(x.state || '') === 'سارية');
  const mine = rows.filter((x) => String(x.received_by_party || '') === 'driver');
  const unassigned = rows.filter((x) => !String(x.received_by_party || '').trim());
  const round2 = (n) => Math.round((+n || 0) * 100) / 100;
  return { amount: round2(mine.reduce((t, x) => t + (+x.amount || 0), 0)), unassigned: unassigned.length };
}

module.exports = { ensure, classify, backfill, forDriver, VALUES };

if (require.main === module) {
  const out = backfill();
  console.log(JSON.stringify(out, null, 1));
  process.exit(out && out.ok === false ? 1 : 0);
}
