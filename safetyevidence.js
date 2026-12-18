'use strict';
/**
 * safetyevidence.js — أرقام الإثبات لقواعد سلامة البضاعة (بند 194)
 *
 * مفيش في الشجرة الحالية أي حاجة بتطلّع الأرقام دي، والرقم اللي في الشيت
 * (22 نوع / 11 قاعدة / 37 ربط) كان مكتوب بإيد في features.js:191.
 * الموديول ده بيطلّع الأرقام من البيانات نفسها، نفس الشكل في الاختبار وعلى برود.
 *
 * مدخلات: { cargoTypes, trailerLinks, rules, i18n }
 *   cargoTypes   [{ code, name_ar, name_en }] أو [{ key, labelAr, labelEn }]
 *   trailerLinks عدد أو [{ cargo, trailer }]
 *   rules        [{ cargo, trailer, kind, docs, severity, active }]
 *   i18n         { cargo_types: { 'اسم عربي': ['CODE','English'] } }
 */

function isFilled(v) { return v !== undefined && v !== null && String(v).trim().length > 0; }

function nameArOf(t) {
  if (!t) return '';
  return String(t.name_ar || t.labelAr || t.name || t.key || '').trim();
}
function nameEnOf(t) {
  if (!t) return '';
  return String(t.name_en || t.labelEn || '').trim();
}

function countLinks(trailerLinks) {
  if (Array.isArray(trailerLinks)) return trailerLinks.length;
  if (typeof trailerLinks === 'number') return trailerLinks;
  if (trailerLinks && typeof trailerLinks === 'object') {
    let n = 0;
    for (const k of Object.keys(trailerLinks)) {
      const v = trailerLinks[k];
      n += Array.isArray(v) ? v.length : 1;
    }
    return n;
  }
  return 0;
}

function missingTranslations(cargoTypes, i18n) {
  const dict = (i18n && i18n.cargo_types) || {};
  const out = [];
  for (const t of cargoTypes || []) {
    const ar = nameArOf(t);
    if (!ar) continue;
    const hit = dict[ar];
    const hasEn = (hit && hit[1] && String(hit[1]).trim()) || nameEnOf(t);
    if (!hasEn) out.push(ar);
  }
  return out;
}

function evidence(deps) {
  const d = deps || {};
  const types = Array.isArray(d.cargoTypes) ? d.cargoTypes : [];
  const rules = (Array.isArray(d.rules) ? d.rules : []).filter(function (r) { return r && r.active !== false; });

  const byCargo = {};
  let trailerScoped = 0;
  let docsRules = 0;
  let blockRules = 0;
  for (const r of rules) {
    const c = String(r.cargo == null ? '' : r.cargo);
    byCargo[c] = (byCargo[c] || 0) + 1;
    if (isFilled(r.trailer)) trailerScoped++;
    if (r.kind === 'docs') docsRules++;
    if (r.kind === 'block') blockRules++;
  }

  const gaps = missingTranslations(types, d.i18n);
  const out = {
    cargoTypes: types.filter(function (t) { return isFilled(nameArOf(t)); }).length,
    trailerLinks: countLinks(d.trailerLinks),
    safetyRules: rules.length,
    rulesByCargo: byCargo,
    trailerScopedRules: trailerScoped,
    docsRules: docsRules,
    blockRules: blockRules,
    missingEnglish: gaps.length,
    missingEnglishNames: gaps
  };
  out.ok = out.cargoTypes > 0 && out.safetyRules > 0 && out.missingEnglish === 0;
  return out;
}

module.exports = { evidence, missingTranslations };
