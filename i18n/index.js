'use strict';
/**
 * i18n/index.js — واجهة القاموس المرجعي الواحد (i18n/catalog.json).
 *
 * المفتاح ثابت (id) ومش مبني على النص العربي، عشان تصحيح الصياغة العربية
 * (فحص العامية) ما يكسرش أي ترجمة.
 *
 *   const T = require('./i18n');
 *   T.t('err.0001')            → النص العربي
 *   T.t('err.0001', 'en')      → النص الإنجليزي
 *   T.en('حساب مراجعة للقراءة فقط')  → 'Read-only review account' (احتياطي للنص العربي القديم)
 *   T.idOf('حساب مراجعة للقراءة فقط') → 'err.0042'
 */
const path = require('path');

let _catalog = null;
let _byAr = null;

function catalog() {
  if (!_catalog) _catalog = require(path.join(__dirname, 'catalog.json'));
  return _catalog;
}

function entries() {
  return catalog().entries || {};
}

function buildIndex() {
  if (_byAr) return _byAr;
  _byAr = new Map();
  for (const [id, e] of Object.entries(entries())) {
    if (!e || !e.ar) continue;
    if (e.src === 'enum') continue; // قوائم النظام ليها مفاتيحها بالكود، مش بحث بالنص
    if (!_byAr.has(e.ar)) _byAr.set(e.ar, id);
  }
  return _byAr;
}

function t(id, lang) {
  const e = entries()[id];
  if (!e) return null;
  if (lang === 'en') return e.en || e.ar || null;
  return e.ar || e.en || null;
}

function idOf(ar) {
  const s = String(ar == null ? '' : ar).trim();
  if (!s) return null;
  return buildIndex().get(s) || null;
}

function en(ar) {
  const id = idOf(ar);
  return id ? (entries()[id].en || null) : null;
}

function errorMap() {
  // كل نصوص القاموس (أخطاء + واجهة) — مش قسم الأخطاء بس: الرسالة ممكن تكون مسجّلة كنص واجهة
  const out = Object.create(null);
  for (const e of Object.values(entries())) {
    if (e && e.src !== 'enum' && e.ar && e.en) out[e.ar] = e.en;
  }
  return out;
}

function stats() {
  const list = Object.values(entries());
  const bySrc = {};
  for (const e of list) bySrc[e.src || '?'] = (bySrc[e.src || '?'] || 0) + 1;
  const noEn = list.filter((e) => !e.en).length;
  return { total: list.length, by_src: bySrc, missing_en: noEn };
}

module.exports = { t, en, idOf, errorMap, stats, catalog, entries };
