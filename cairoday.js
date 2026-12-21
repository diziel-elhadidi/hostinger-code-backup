'use strict';
// 2026-12-20 (PL-575): «النهاردة» بتوقيت القاهرة — واجهة بأسماء الباتش، والتنفيذ في dzday.js
// (نفس منطق Intl/Africa-Cairo الموجود في الفرع من قبل). مفيش نسخة تانية من الحساب هنا.
const D = require('./dzday');
const TZ = D.TZ;
function todayISO(d) { return D.today(d); }
const ymd = (d) => D.today(d);
function addDays(iso, n) { return D.addDays(iso, n); }
module.exports = { TZ, todayISO, ymd, addDays };
