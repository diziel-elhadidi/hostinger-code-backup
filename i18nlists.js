'use strict';
// ============================================================================
// i18nlists.js — UJ-I18N-5 (2026-12-20): قيم قوايم meta المنسدلة بالإنجليزي.
// المشكلة: i18n.js بيترجم قوايم الشاحنات والحمولة والدفع… لكن قوايم meta (الحالات،
//   الأدوار، أنواع المستندات، قوايم المناقصات والنزاعات…) كانت عربي بس، فالمنسدلة
//   في الواجهة الإنجليزية بتفضل عربي.
// الحل: مصدر واحد للترجمة = i18n.js (T) الأول، وبعده i18n/lists-en.js للباقي.
//   كل قيمة ليها كود إنجليزي ثابت + إنجليزي معروض، والقيمة العربي تفضل كما هي
//   (إضافة لا استبدال — التطبيقات القديمة ما تتأثرش).
//   GET /api/i18n/lists            كل القوايم: { lists: { <list>: [{code,ar,en}] }, missing: [] }
//   GET /api/i18n/lists?list=op_status   قايمة واحدة + خريطة عربي→إنجليزي للواجهة
// ============================================================================
const M = require('./meta');
const I = require('./i18n');
const EXTRA = require('./i18n/lists-en');

const isArr = (v) => Array.isArray(v);
const valOf = (x) => String((x && (x.label || x.value || x.name)) || x || '').trim();

// فهرس عام من i18n.js: عربي → [كود, إنجليزي] (من كل الفئات)
let INDEX = null;
function index() {
  if (INDEX) return INDEX;
  const m = new Map();
  for (const cat of Object.keys(I.T || {})) {
    const map = I.T[cat] || {};
    for (const ar of Object.keys(map)) { const p = map[ar]; if (isArr(p) && p[0]) m.set(String(ar).trim(), [String(p[0]), String(p[1] || ar)]); }
  }
  INDEX = m; return m;
}

// كل القوايم المعروفة: FIXED + DEFAULT_LISTS + اللي المستخدم ضافه في settings.lists
function listsOf(lists) {
  const out = {};
  const put = (k, arr) => { if (isArr(arr) && arr.length) out[k] = arr.map(valOf).filter(Boolean); };
  for (const k of Object.keys(M.FIXED || {})) put(k, M.FIXED[k]);
  for (const k of Object.keys(M.DEFAULT_LISTS || {})) put(k, M.DEFAULT_LISTS[k]);
  for (const k of Object.keys(lists || {})) put(k, lists[k]);
  return out;
}

// ترجمة قيمة واحدة: قايمة معيّنة الأول، وبعدين الفهرس العام
function labelOf(list, value) {
  const v = valOf(value); if (!v) return null;
  const own = EXTRA[list];
  if (own && own[v]) return { code: own[v][0], ar: v, en: own[v][1] };
  const fromT = (I.T && I.T[list] && I.T[list][v]) ? I.T[list][v] : null;
  if (isArr(fromT) && fromT[0]) return { code: String(fromT[0]), ar: v, en: String(fromT[1] || v) };
  const g = index().get(v);
  if (g) return { code: g[0], ar: v, en: g[1] };
  return null;
}

// كل القوايم مترجمة + اللي ناقص (بند ٥: ما ينفعش قيمة تفضل من غير ترجمة)
function all(lists) {
  const src = listsOf(lists); const out = {}; const missing = [];
  for (const k of Object.keys(src)) {
    out[k] = src[k].map((v) => {
      const p = labelOf(k, v);
      if (!p) { missing.push({ list: k, value: v }); return { code: v, ar: v, en: v, missing: true }; }
      return p;
    });
  }
  return { lists: out, missing };
}

// نفس شكل i18n.js i18nFor: <list>_i18n — عشان التطبيقات تقرا من نفس المكان
function i18nFor(lists) {
  const a = all(lists); const out = {};
  for (const k of Object.keys(a.lists)) out[k + '_i18n'] = a.lists[k];
  return out;
}

// خريطة عربي→إنجليزي لقايمة واحدة (للواجهة والطباعة)
function labelsMap(list, values) {
  const src = values ? values.map(valOf) : (listsOf({})[list] || []);
  const o = {};
  for (const v of src) { const p = labelOf(list, v); if (p) o[v] = p.en; }
  return o;
}

// كل الأزواج عربي→إنجليزي (تتضاف لكتالوج الواجهة العام public/i18n-en.js من مصدره)
function uiPairs() {
  const a = all({}); const o = {};
  for (const k of Object.keys(a.lists)) for (const it of a.lists[k]) if (!it.missing && it.ar !== it.en) o[it.ar] = it.en;
  return o;
}

async function route(ctx) {
  const { p, method, send, u, forbid } = ctx;
  if (!p || p[0] !== 'i18n' || p[1] !== 'lists') return false;
  if (method !== 'GET') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  const list = ctx.url && ctx.url.searchParams.get('list');
  if (list) {
    const a = all({});
    if (!a.lists[list]) { send(ctx.res, 404, { error: 'قايمة غير معروفة: ' + list }); return true; }
    send(ctx.res, 200, { list, values: a.lists[list], labels: labelsMap(list, a.lists[list].map((x) => x.ar)) });
    return true;
  }
  const a = all((require('./db').getSettings() || {}).lists || {});
  send(ctx.res, 200, { lists: a.lists, missing: a.missing, count: Object.keys(a.lists).length });
  return true;
}

module.exports = { all, i18nFor, labelsMap, labelOf, listsOf, uiPairs, route, EXTRA };
