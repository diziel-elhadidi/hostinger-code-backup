/* movegate-ui.js — UJ-DEP-28: منطق شاشة «تحرك للتحميل» (المرحلة ٥) في مكان واحد قابل للاختبار.
   بياخد رد GET /api/op-stages/<code>/move-ready ويرجّع:
   - الزر مقفول ولا لأ (أي شرط ok=false = مقفول)
   - ترتيب الشروط: شرط الديبوزيت أولًا لو ناقص، وبعده باقي الناقص، وبعده المتحقق
   - سطر الديبوزيت: المطلوب · المتحصل المعتمد · الناقص
   - زرار «استثناء بسبب» للمسؤول المالي (money_boss) بس — ومخفي لغيره
   - نص تنبيه وضع warn
   الاستخدام في المتصفح: window.dzMoveGate.state(mv, me) · ولو JS عادي: module.exports */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzMoveGate = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  var STAGE_MOVE_LOAD = 5;

  function num(v) { return (v == null || v === '' || isNaN(+v)) ? null : +v; }
  function fmt(v) {
    var n = num(v); if (n == null) return null;
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  // أرقام الديبوزيت: من الشرط نفسه، أو من mv.deposit، أو من نص why «ناقص X CUR»
  function depositNumbers(mv, dep) {
    var d = (mv && mv.deposit) || {};
    var req = num(dep && dep.required), col = num(dep && dep.collected), mis = num(dep && dep.missing);
    if (req == null) req = num(d.required);
    if (col == null) col = num(d.collected);
    if (mis == null) mis = num(d.missing);
    var cur = (dep && (dep.currency || dep.cur)) || d.currency || d.cur || 'EGP';
    if (mis == null && dep && dep.why) {
      var m = String(dep.why).match(/([-\d.,]+)\s*([A-Z]{2,3})?/);
      if (m) { mis = num(String(m[1]).replace(/,/g, '')); if (m[2]) cur = m[2]; }
    }
    return { required: req, collected: col, missing: mis, cur: cur };
  }

  // ---- UJ-DEP-27 (السيرفر f68b055): الاستثناء والنقلة القديمة ----
  // السيرفر بيرجّع مع move-ready: override {at, by, reason, blockers[]} · gate_since (تاريخ تفعيل البوابة).
  // النقلة الأقدم من gate_since بتعدّي بتحذير في التدقيق (warned) — مش بتتقفل.
  var OVERRIDE_ROLES = ['accountant', 'admin', 'executive'];   // نفس MOVE_GATE_ROLES في stages.js
  function canOverride(me) { me = me || {}; return !!me.money_boss || OVERRIDE_ROLES.indexOf(String(me.role || '')) > -1; }
  function fmtAt(at) { var s = String(at || ''); return s ? s.slice(0, 16).replace('T', ' ') : ''; }
  function overrideInfo(mv) {
    var o = (mv && mv.override) || null;
    if (!o || !(o.reason || o.by || o.at)) return null;
    var conds = Array.isArray(mv.conditions) ? mv.conditions : [];
    var byKey = {}; conds.forEach(function (c) { if (c && c.key) byKey[c.key] = c; });
    var waived = (Array.isArray(o.blockers) ? o.blockers : []).map(function (k) {
      var c = byKey[k]; return (c && (c.label || c.key)) || String(k);
    });
    var bits = [];
    if (o.reason) bits.push(String(o.reason));
    if (o.by) bits.push(String(o.by));
    if (o.at) bits.push(fmtAt(o.at));
    return { line: 'اتحركت باستثناء — ' + bits.join(' · '), waived: waived, reason: o.reason || null, by: o.by || null, at: o.at || null };
  }
  function isWarned(mv) {
    if (!mv) return false;
    if (mv.warned === true) return true;
    var since = String(mv.gate_since || '').slice(0, 10), created = String(mv.created || mv.created_at || '').slice(0, 10);
    if (!since || !created) return false;
    return created < since;
  }

  function state(mv, me) {
    mv = mv || {};
    me = me || {};
    var conds = Array.isArray(mv.conditions) ? mv.conditions : [];
    var blockers = conds.filter(function (c) { return !c.ok; });
    var dep = null;
    for (var i = 0; i < conds.length; i++) if (conds[i] && conds[i].key === 'deposit') { dep = conds[i]; break; }
    var others = blockers.filter(function (c) { return !dep || c.key !== dep.key; });
    var passed = conds.filter(function (c) { return c.ok; });
    var ordered = (dep && !dep.ok ? [dep] : []).concat(others, (dep && dep.ok ? [dep] : []), passed.filter(function (c) { return !dep || c.key !== dep.key; }));
    var nums = depositNumbers(mv, dep);
    var depLine = (nums.required != null || nums.collected != null || nums.missing != null)
      ? 'المطلوب: ' + (fmt(nums.required) == null ? '—' : fmt(nums.required)) + ' · المتحصل المعتمد: ' + (fmt(nums.collected) == null ? '—' : fmt(nums.collected)) + ' · الناقص: ' + (fmt(nums.missing) == null ? '—' : fmt(nums.missing)) + ' ' + nums.cur
      : null;
    // الوضع: deposit_mode فوق (العقد النهائي) وإلا من الشرط/الكائن
    var mode = mv.deposit_mode || (mv.deposit && mv.deposit.mode) || (dep && dep.mode) || null;
    var warnNotice = (mode === 'warn') ? 'الديبوزيت مش مكتمل — التنفيذ مسموح مع تسجيل' : null;
    // وضع off: مفيش شرط deposit خالص — لازم سطر يقول كده عشان محدش يفتكر فيه شرط مخفي
    var OFF_TEXT = 'بوابة الديبوزيت متوقفة';
    var offNotice = (mode === 'off') ? OFF_TEXT : null;   // UJ-DEP-28: النص المعتمد بالظبط — التفصيل في off_hint
    var offHint = (mode === 'off') ? OFF_TEXT + ' — مفيش شرط ديبوزيت على النقلة دي، فمش هيمنع التحرك' : null;
    var blocked = blockers.length > 0 || mv.can_move === false;
    var alreadyMoved = !!mv.already_moved || (+mv.stage_no || 0) >= STAGE_MOVE_LOAD;
    var ov = overrideInfo(mv);
    var warned = isWarned(mv) && blocked && !alreadyMoved;   // قديمة + شروط ناقصة = تعدّي بتحذير
    return {
      blocked: blocked && !alreadyMoved,
      already_moved: alreadyMoved,
      blockers: blockers,
      ordered: ordered,
      deposit: dep,
      deposit_numbers: nums,
      deposit_line: depLine,
      mode: mode,
      warn_notice: warnNotice,
      off_notice: offNotice,
      off_hint: offHint,
      percent: (dep && dep.percent != null) ? dep.percent : null,
      show_override: canOverride(me) && blocked && !alreadyMoved,
      override_hint: 'الاستثناء من مسؤول مالي',
      can_move: !blocked && !alreadyMoved,
      // UJ-DEP-27: الزرار بيظهر لما can_move، وبيرجع يظهر للنقلة القديمة (warned) مع تحذير التدقيق
      can_attempt: (!blocked || warned) && !alreadyMoved,
      warned: warned,
      warned_note: warned ? 'الشروط الناقصة — هتتسجل في التدقيق' : null,
      gate_since: mv.gate_since || null,
      override: ov,
      override_line: ov ? ov.line : null,
      override_waived: ov ? ov.waived : []
    };
  }

  // سبب الاستثناء: ٥ حروف على الأقل (بدون مسافات زايدة)
  function cleanReason(v) { return String(v == null ? '' : v).trim(); }
  function reasonOk(v) { return cleanReason(v).replace(/\s+/g, ' ').length >= 5; }

  function moveBody(code, opts) {
    opts = opts || {};
    var b = { code: String(code || ''), stage: STAGE_MOVE_LOAD };
    var note = cleanReason(opts.note); if (note) b.reason = note;
    var ov = cleanReason(opts.override);
    if (ov) b.move_gate_override = ov;   // stages.js f68b055 بيقرا move_gate_override (مش move_override)
    return b;
  }

  // رسالة الخطأ: MOVE_PAY_GATE بتتعرض زي ما السيرفر بعتها
  function errText(e) {
    if (!e) return '';
    var d = e.data || {};
    if (d.code === 'MOVE_PAY_GATE') return String(d.error || e.message || 'التحرك مقفول لحد تحصيل الديبوزيت');
    return String(e.message || d.error || e || '');
  }

  return { state: state, overrideInfo: overrideInfo, isWarned: isWarned, canOverride: canOverride, OVERRIDE_ROLES: OVERRIDE_ROLES, reasonOk: reasonOk, cleanReason: cleanReason, moveBody: moveBody, errText: errText, STAGE_MOVE_LOAD: STAGE_MOVE_LOAD };
});
