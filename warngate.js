'use strict';
// warngate.js — وضع موحّد لكل بوابات التحقق: off / warn / block.
//   off   : البوابة مش شغالة — التطبيق يتصرف بالظبط زي ما كان. (مش الافتراضي بعد ٢٥ ديسمبر — الافتراضي warn)
//   warn  : البوابة ماتمنعش، بتسجل كل حالة كانت هتترفض في جدول dz_<name>_warn + سطر audit.
//   block : تمنع (السلوك الأصلي للبوابة).
// المفتاح لكل بوابة: <name>_gate_mode في الإعدادات (وبديل من البيئة <NAME>_GATE_MODE).
const D = require('./db');
const MODES = ['off', 'warn', 'block'];
// 2026-12-21 (بند ٣٦٦): بوابة التعاقد التزام مش تحذير — تقفل افتراضيًا، والباقي زي ما هو.
// ٢٥ ديسمبر: اتنقلت لمستوى الموديول عشان شاشة البوابات تقرا مصدر الوضع.
const HARD = { contractgate: 'block', closedocs: 'block' };
const DEF_MODE = 'warn';   // 313 (٢٥ ديسمبر): البوابات مايصحّ ترجع مطفية بالسكوت. warn = تسجل كل حالة كانت هتترفض في dz_<name>_warn + audit، ومش بتمنع. بعد ما الأرقام تتجمع القرار block بمحمد.
const NAMES = ['periodlock', 'ownerlock', 'linking_pay', 'priceapprove', 'customerowner', 'contractgate',
  'closeguard', 'closedocs', 'places_docs', 'ownergate', 'linking_owner', 'orgteam', 'axleload', 'axleweigh', 'credithold',
  'finclose'];   // 429-ب (٢٥ ديسمبر): الإقفال المالي من غير فاتورة — بوابة جديدة، وضعها من finclose_gate_mode
const key = (name) => String(name).replace(/[^a-z0-9_]/gi, '') + '_gate_mode';
const tbl = (name) => 'dz_' + String(name).replace(/[^a-z0-9_]/gi, '') + '_warn';
function mode(name) {
  let v = '';
  try { v = String((D.getSettings() || {})[key(name)] || '').trim().toLowerCase(); } catch (e) { v = ''; }
  if (!MODES.includes(v)) v = String(process.env[String(name).toUpperCase() + '_GATE_MODE'] || '').trim().toLowerCase();
  if (MODES.includes(v)) return v;
  return HARD[name] || DEF_MODE;
}
function log(name, ref, detail) {
  try {
    D.db.exec('CREATE TABLE IF NOT EXISTS "' + tbl(name) + '" (id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT, detail TEXT, at TEXT)');
    D.db.prepare('INSERT INTO "' + tbl(name) + '"(ref,detail,at) VALUES(?,?,?)').run(String(ref == null ? '' : ref), JSON.stringify(detail || {}), new Date().toISOString());
    D.audit('النظام', 'warngate_would_block', name, String(ref == null ? '' : ref), detail || {});
  } catch (e) { 
    console.error('[swallow-fixed] warngate.js:24 — الكتابة فشلت:', e && e.message);
}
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
// 313 (٢٥ ديسمبر): شاشة البوابات الموحدة — وضع كل بوابة في مكان واحد.
// قبل كده كل عائلة بوابات كان وضعها في موديول مختلف، فرقم «١٣ من ١٥» مكانش قابل للتحقق من مكان واحد.
// أمر-٢٧٧ (قرار محمد ٢٥ ديسمبر): «كل استخدام: سبب مكتوب + مسجّل» — والعرض جزء من الحكم.
// استثناءات البوابة من جدول audit (قراءة بس، مفيش كتابة ولا تعديل صلاحية من هنا). آخر ٣٠ يوم، الأحدث فوق.
// القسم بيظهر دايمًا في الشاشة حتى لو فاضي — «مفيش استثناءات» معلومة، مش فراغ.
function overrides() {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  try {
    const rows = D.db.prepare('SELECT at, "user" AS username, action, code, detail FROM audit WHERE action IN (?,?) AND at>=? ORDER BY id DESC LIMIT 200')
      .all('move_pay_gate_override', 'load_pay_gate_override', since);
    return {
      days: 30, count: rows.length,
      rows: rows.map((r) => {
        let d = {}; try { d = JSON.parse(r.detail || '{}') || {}; } catch (e) { d = {}; }
        return {
          at: r.at || null, username: r.username || d.username || '',
          gate: r.action === 'move_pay_gate_override' ? 'move' : 'load',
          op: r.code || d.op || d.operation || d.code || '',
          missing: d.missing != null ? d.missing : (d.missing_amount != null ? d.missing_amount : null),
          reason: d.reason || d.why || d.note || '',
          state: (() => { try { return require('./gateoverride').stateOf(r.username || d.username || ''); } catch (e) { return { active: false, status: 'unknown' }; } })(),
        };
      }),
    };
  } catch (e) {
    return { days: 30, count: 0, rows: [], error: String((e && e.message) || e).slice(0, 160) };
  }
}

function screen() {
  const S = (() => { try { return require('./db').getSettings() || {}; } catch (e) { return {}; } })();
  const sv = (k) => (S[k] == null || S[k] === '' ? null : String(S[k]));
  const gates = list().map((g) => Object.assign({}, g, { setting: sv(key(g.name)), source: sv(key(g.name)) ? 'settings' : (HARD[g.name] ? 'code_hard' : 'code_default') }));
  const fam = {};
  try { const pg = require('./paygate'); fam.load_move = { load: pg.mode(), move: pg.moveMode(), code_default: pg.DEF_MODE, load_setting: sv('load_pay_gate_mode'), move_setting: sv('move_pay_gate_mode') }; }
  catch (e) { fam.load_move = { error: String((e && e.message) || e).slice(0, 140) }; }
  try { fam.credit = { mode: require('./credit-gate').mode() }; }
  catch (e) { fam.credit = { error: String((e && e.message) || e).slice(0, 140) }; }
  const all = gates.map((g) => g.mode).concat([fam.load_move.load, fam.load_move.move, fam.credit.mode]).filter(Boolean);
  return {
    gates, families: fam, overrides: overrides(), code_default: DEF_MODE,
    counts: { total: all.length, blocking: all.filter((m) => m === 'block').length, warning: all.filter((m) => m === 'warn').length, off: all.filter((m) => m === 'off').length },
  };
}
async function route({ res, p, method, u, send, forbid, nf }) {
  if (!p || p[0] !== 'gates') return false;
  const FIN = ['admin', 'executive', 'accountant', 'fin_mgr', 'owner'];
  if (method === 'GET' && !p[1]) {
    if (!u || !FIN.includes(u.role)) throw forbid('شاشة البوابات للمالية والإدارة بس');
    return send(res, 200, screen()), true;
  }
  throw nf();
}

module.exports = { MODES, DEF_MODE, NAMES, mode, gate, log, count, list, key, tbl, screen, overrides, route };
