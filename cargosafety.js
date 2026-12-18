'use strict';
/**
 * cargosafety.js — موتور قواعد السلامة للبضاعة (بند 194 · FM-30)
 *
 * موديول مستقل بحقن تبعيات: مفيش require للسيرفر ولا لقاعدة بيانات،
 * ولا بيقرا process، ولا بيعدّل مدخلاته. بياخد القواعد والمستندات من بره
 * وبيرجع قرار واحد واضح.
 *
 * شكل القاعدة:
 *   { id, cargo, trailer|null, kind:'docs'|'block', docs:[], condition, action,
 *     severity:'block'|'warn', active:true }
 *   - cargo: كود نوع البضاعة (أو '*' لكل الأنواع).
 *   - trailer: كود نوع المقطورة لو القاعدة مربوطة بمقطورة معينة، أو null.
 *   - kind 'docs': القاعدة بتطلب مستندات، والناقص منها بيمنع.
 *   - kind 'block': القاعدة بتمنع الحالة نفسها (زي صهريج لأسمدة).
 *
 * القرار:
 *   { ok, blocked:[ruleId], warnings:[ruleId], missing:[{ruleId, docs:[]}],
 *     messages:[{code, ar, en}], rulesChecked }
 */

const POLICY = { docsEnforced: true, warningsDoNotBlock: true };

function isFilled(v) {
  return v !== undefined && v !== null && String(v).trim().length > 0;
}

function normalizeDoc(d) {
  return String(d == null ? '' : d).trim().toLowerCase();
}

// قاعدة معطّلة = false أو 0 أو '0' (صفوف القاعدة بترجع 0 مش false).
// الفحص بـ=== false لوحده كان بيخلّي القواعد المعطّلة في القاعدة تتنفذ.
function isActive(rule) {
  if (!rule) return false;
  const a = rule.active;
  if (a === false || a === 0 || a === '0') return false;
  return true;
}

function appliesTo(rule, cargo, trailer) {
  if (!isActive(rule)) return false;
  const rc = String(rule.cargo == null ? '' : rule.cargo);
  if (rc !== '*' && rc !== String(cargo)) return false;
  if (rule.trailer != null && isFilled(rule.trailer)) {
    return String(rule.trailer) === String(trailer == null ? '' : trailer);
  }
  return true;
}

function docsOf(rule) {
  if (Array.isArray(rule.docs)) return rule.docs.map(String);
  if (typeof rule.docs === 'string' && rule.docs.trim()) {
    try {
      const parsed = JSON.parse(rule.docs);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch (e) {
      return rule.docs.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    }
  }
  return [];
}

// رسالة المستخدم: لازم تقول إيه المطلوب يتعمل، مش بس إنه ممنوع.
function msg(rule) {
  const cond = rule.condition ? String(rule.condition) : '';
  const act = rule.action ? String(rule.action) : '';
  const en = rule.action_en ? String(rule.action_en) : act;
  return {
    code: String(rule.id == null ? (rule.cargo + ':' + rule.kind) : rule.id),
    ar: cond && act ? (cond + ': ' + act) : (act || cond),
    en: en
  };
}

/**
 * القرار: الطلب يمشي ولا يتوقف.
 * input: { cargo, trailer, documents:[codes] }
 * deps:  { rules:[...], policy:{...} }
 */
function evaluate(input, deps) {
  const req = input || {};
  const d = deps || {};
  const policy = Object.assign({}, POLICY, d.policy || {});
  const rules = Array.isArray(d.rules) ? d.rules : [];
  const have = new Set((Array.isArray(req.documents) ? req.documents : []).map(normalizeDoc));

  const out = { ok: true, blocked: [], warnings: [], missing: [], messages: [], rulesChecked: 0 };
  if (!isFilled(req.cargo)) {
    out.ok = false;
    out.messages.push({ code: 'CARGO_MISSING', ar: 'لازم نوع البضاعة قبل ما الطلب يمشي.', en: 'Cargo type is required.' });
    return out;
  }

  for (const rule of rules) {
    if (!appliesTo(rule, req.cargo, req.trailer)) continue;
    out.rulesChecked++;

    if (rule.kind === 'block') {
      if (rule.severity === 'warn') { out.warnings.push(rule.id); out.messages.push(msg(rule)); continue; }
      out.blocked.push(rule.id);
      out.messages.push(msg(rule));
      continue;
    }

    if (rule.kind === 'docs') {
      const need = docsOf(rule).map(normalizeDoc).filter(Boolean);
      const lack = need.filter(function (x) { return !have.has(x); });
      if (!lack.length) continue;
      out.missing.push({ ruleId: rule.id, docs: docsOf(rule).filter(function (x) { return lack.indexOf(normalizeDoc(x)) !== -1; }) });
      if (rule.severity === 'warn') { out.warnings.push(rule.id); out.messages.push(msg(rule)); continue; }
      if (policy.docsEnforced) out.blocked.push(rule.id);
      out.messages.push(msg(rule));
      continue;
    }
  }

  out.ok = out.blocked.length === 0;
  return out;
}

/**
 * قواعد نوع بضاعة معينة — للعرض في الشاشة وللإدارة.
 */
function rulesFor(cargo, rules) {
  return (Array.isArray(rules) ? rules : []).filter(function (r) {
    if (!isActive(r)) return false;
    const rc = String(r.cargo == null ? '' : r.cargo);
    return rc === '*' || rc === String(cargo);
  }).map(function (r) {
    return { id: r.id, cargo: r.cargo, trailer: r.trailer || null, kind: r.kind, docs: docsOf(r), condition: r.condition, action: r.action, severity: r.severity || 'block' };
  });
}

/**
 * عدّ القواعد الحقيقية — الرقم اللي بيتقال لازم يطلع من هنا، مش من الشيت.
 */
function ruleStats(rules) {
  const list = (Array.isArray(rules) ? rules : []).filter(function (r) { return isActive(r); });
  const byCargo = {};
  let docsRules = 0;
  let blockRules = 0;
  let trailerScoped = 0;
  for (const r of list) {
    const c = String(r.cargo == null ? '' : r.cargo);
    byCargo[c] = (byCargo[c] || 0) + 1;
    if (r.kind === 'docs') docsRules++;
    if (r.kind === 'block') blockRules++;
    if (isFilled(r.trailer)) trailerScoped++;
  }
  return { total: list.length, docsRules: docsRules, blockRules: blockRules, trailerScoped: trailerScoped, byCargo: byCargo };
}

module.exports = { evaluate, rulesFor, ruleStats, isActive, POLICY };
