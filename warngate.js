'use strict';
// warngate.js — وضع موحّد لكل بوابات التحقق: off / warn / block.
//   off   : البوابة مش شغالة — التطبيق يتصرف بالظبط زي ما كان.
//   warn  : البوابة ماتمنعش، بتسجل كل حالة كانت هتترفض في جدول dz_<name>_warn + سطر audit.
//   block : تمنع (السلوك الأصلي للبوابة).
// 2026-12-25 (قرار محمد — PAYMENT-GATES-13-OF-15-WARN): **الافتراضي بقى block لكل البوابات**.
//   قبل كده كان off، وكان في استثناءين بس (contractgate و closedocs) بيقفلوا — يعني ١٣ من ١٥
//   كانوا مفتوحين عمليًا. المفتاح لكل بوابة في الإعدادات (<name>_gate_mode) لسه بيغيّر سلوكها،
//   والبديل من البيئة (<NAME>_GATE_MODE) لسه شغال — التغيير في الافتراضي بس.
// المفتاح لكل بوابة: <name>_gate_mode في الإعدادات (وبديل من البيئة <NAME>_GATE_MODE).
const D = require('./db');
const MODES = ['off', 'warn', 'block'];
const DEF_MODE = 'block';   // PAYMENT-GATES-13-OF-15-WARN (قرار محمد ٢٥ ديسمبر ٢٠٢٦): المنع هو الافتراضي مش التحذير
const NAMES = ['periodlock', 'ownerlock', 'linking_pay', 'priceapprove', 'customerowner', 'contractgate',
  'closeguard', 'closedocs', 'places_docs', 'ownergate', 'linking_owner', 'orgteam', 'axleload', 'axleweigh', 'credithold'];
const key = (name) => String(name).replace(/[^a-z0-9_]/gi, '') + '_gate_mode';
const tbl = (name) => 'dz_' + String(name).replace(/[^a-z0-9_]/gi, '') + '_warn';
function mode(name) {
  let v = '';
  try { v = String((D.getSettings() || {})[key(name)] || '').trim().toLowerCase(); } catch (e) { v = ''; }
  if (!MODES.includes(v)) v = String(process.env[String(name).toUpperCase() + '_GATE_MODE'] || '').trim().toLowerCase();
  if (MODES.includes(v)) return v;
  // 2026-12-21 (بند ٣٦٦): بوابة التعاقد التزام مش تحذير — تقفل افتراضيًا، والباقي زي ما هو.
  const HARD = { contractgate: 'block', closedocs: 'block' };
  return HARD[name] || DEF_MODE;
}
function log(name, ref, detail) {
  try {
    D.db.exec('CREATE TABLE IF NOT EXISTS "' + tbl(name) + '" (id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT, detail TEXT, at TEXT)');
    D.db.prepare('INSERT INTO "' + tbl(name) + '"(ref,detail,at) VALUES(?,?,?)').run(String(ref == null ? '' : ref), JSON.stringify(detail || {}), new Date().toISOString());
    D.audit('النظام', 'warngate_would_block', name, String(ref == null ? '' : ref), detail || {});
  } catch (e) { }
}
function count(name) { try { return D.db.prepare('SELECT COUNT(*) c FROM "' + tbl(name) + '"').get().c; } catch (e) { return 0; } }
// gate: blocked=true يعني «الحالة دي كانت هتترفض». بيرجّع ok:false بس في وضع block.
function gate(name, blocked, ref, detail) {
  const md = mode(name);
  if (!blocked || md === 'off') return { ok: true, mode: md };
  if (md === 'warn') { log(name, ref, detail); return { ok: true, mode: md, would_block: true }; }
  return { ok: false, mode: md };
}
function list() { return NAMES.map((n) => ({ name: n, mode: mode(n), warns: count(n) })); }
module.exports = { MODES, DEF_MODE, NAMES, mode, gate, log, count, list, key, tbl };
