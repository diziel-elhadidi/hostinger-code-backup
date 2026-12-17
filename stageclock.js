'use strict';
// 368 — «كل نقلة على خطوات ثابتة: لكل خطوة مسؤول ومدة، وأي خطوة تعدّي مدتها تنبيه».
// موديول مستقل: مفيش قاعدة ولا سيرفر. بياخد أحداث المراحل + جدول المدد والمسؤولين، ويرجّع مين واقف فوق مدته.
// ملاحظة: أرقام المراحل من stages.js الحقيقي (١٥ مرحلة، NUM). المدد والمسؤولين **إعداد** بيتقرا من الشيت/الإعدادات،
//   مش مكتوبة هنا — عشان أي تعديل يبقى في مكان واحد ومش في الكود.
// create({ listEvents, sla }) — listEvents بترجّع [{ op, stage, at }]، وsla = { [stage]: { minutes, owner, name } }.

const MIN = 60000;

function parseTs(v) {
  if (v == null) return null;
  const t = Date.parse(String(v));
  return isFinite(t) ? t : null;
}

// آخر مرحلة لكل نقلة
function latestByOp(events) {
  const out = new Map();
  for (const e of (Array.isArray(events) ? events : [])) {
    const t = parseTs(e && e.at);
    const st = e && e.stage != null ? +e.stage : null;
    if (t == null || st == null) continue;
    const cur = out.get(e.op);
    if (!cur || t > cur.at || (t === cur.at && st > cur.stage)) out.set(e.op, { op: e.op, stage: st, at: t });
  }
  return out;
}

// تقييم نقلة واحدة مقابل جدول المدد
function evaluate(opState, sla, nowMs) {
  const s = opState || {};
  const rule = (sla && sla[s.stage]) || null;
  if (!rule || rule.minutes == null) return { op: s.op, stage: s.stage, known: false, minutes_in_stage: null, over: false, owner: rule ? (rule.owner || null) : null, name: rule ? (rule.name || null) : null, limit: rule ? rule.minutes : null };
  const mins = Math.max(0, Math.round((nowMs - s.at) / MIN));
  return {
    op: s.op, stage: s.stage, known: true,
    minutes_in_stage: mins, limit: rule.minutes, over: mins > rule.minutes,
    over_by: mins > rule.minutes ? mins - rule.minutes : 0,
    owner: rule.owner || null, name: rule.name || null
  };
}

function scan(events, sla, opts) {
  const o = opts || {};
  const nowMs = parseTs(o.now) || Date.now();
  const states = latestByOp(events);
  const rows = [...states.values()].map((s) => evaluate(s, sla, nowMs));
  const over = rows.filter((r) => r.over).sort((a, b) => b.over_by - a.over_by);
  const by_owner = {};
  for (const r of over) { const k = r.owner || 'غير محدد'; by_owner[k] = (by_owner[k] || 0) + 1; }
  return {
    now: new Date(nowMs).toISOString(),
    ops: rows.length,
    known: rows.filter((r) => r.known).length,
    no_rule: rows.filter((r) => !r.known).length,
    over_count: over.length,
    over_list: over.slice(0, 20),
    by_owner: by_owner,
    rows: rows
  };
}

// نص تنبيه واحد — سطر لكل نقلة متأخرة، بيتوجه لمسؤول الخطوة
function message(r) {
  if (!r || !r.over) return '';
  return 'النقلة ' + r.op + ' واقفة على «' + (r.name || ('مرحلة ' + r.stage)) + '» من ' + r.minutes_in_stage + ' دقيقة (المدة ' + r.limit + ') — المسؤول: ' + (r.owner || 'غير محدد') + '.';
}

function create(deps) {
  const d = deps || {};
  const listEvents = d.listEvents || (() => []);
  const slaOf = typeof d.sla === 'function' ? d.sla : (() => d.sla || {});
  const notify = d.notify || (() => {});
  return {
    scan: (opts) => scan(listEvents(), slaOf(), opts),
    // بيبعت تنبيه لكل نقلة واقفة فوق مدتها — بيرجّع اللي اتبعت
    run: (opts) => {
      const rep = scan(listEvents(), slaOf(), opts);
      let sent = 0;
      for (const r of rep.over_list) { try { notify(r, message(r)); sent++; } catch (e) { /* صف واحد ما يوقفش الباقي */ } }
      return { report: rep, sent: sent };
    }
  };
}

module.exports = { create, scan, latestByOp, evaluate, message, parseTs };
