'use strict';
// dzlabels.js — طبقة العرض للقيم التي تبقى كما هي في البيانات.
// قاعدة محمد 2026-12-18: قيم البيانات بتفضل زي ما هي، والفصحى في طبقة العرض.
// لا تُستخدم هذه الخريطة في أي مقارنة أو فلترة أو كتابة في القاعدة.
const AR = {
  'لم يتم بعد': 'لم يُحسب بعد'
};
const EN = {
  'لم يتم بعد': 'Not settled yet'
};
function ar(v) { const s = String(v == null ? '' : v); return Object.prototype.hasOwnProperty.call(AR, s) ? AR[s] : s; }
function en(v) { const s = String(v == null ? '' : v); return Object.prototype.hasOwnProperty.call(EN, s) ? EN[s] : s; }
module.exports = { ar, en, AR, EN };
