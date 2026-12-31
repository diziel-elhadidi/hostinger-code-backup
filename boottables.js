'use strict';
// ============================================================================
// boottables.js — DEF-138 (MISSING-15-TABLES) · قرار محمد ٣١ ديسمبر ٢٠٢٦
//
// المشكلة: جداول موديولات كاملة (المحفظة · مسودة الطلب · التحويلات · إلغاء التتبع ·
// تفضيلات العميل · تنبيهات الطقس · الفيوين الماليين) كانت بتتعمل **كسول** جوه الموديول
// عند أول استخدام. يعني على قاعدة نضيفة الجدول مش موجود لحد ما أول نداء يوصله — وأي قراءة
// قبله بترمي «no such table». ده بيفسّر DEF-089 (مسودة الطلب ٤٠٤ والخطوات فاضية لأن
// request_steps مكانش موجود وقت النداء).
//
// الحل: خطوة واحدة وقت البوت بتعمل كل الجداول والفيوهات. الـDDL **مش مكرر هنا**:
// بننادي دالة ensure() بتاعة كل موديول — نفس المصدر الواحد اللي بيعمل الجدول في مكانه.
// (استثناء واحد: track_revocations، الـDDL بتاعه مش مُصدَّر من pubtrack.js — منسوخ هنا
// بنفس السطر، ومكتوب عليه.)
//
// كل الـDDL بـIF NOT EXISTS: آمنة ومتكررة ومابتلمسش داتا.
// ============================================================================
const D = require('./db');

const JOBS = [
  ['reqsteps', 'ensure', 'request_steps'],
  ['wallet', 'ensure', 'wallet_accounts · wallet_entries'],
  ['clientwallet', 'ensure', 'wallet_topups · wallet_refunds · wallet_moves'],
  ['shipmentno', 'ensure', 'shipments · shipment_seq'],
  ['diversions', 'ensure', 'trip_diversions'],
  ['clientprefs', 'ensure', 'user_prefs'],
  ['weather', 'ensure', 'weather_alerts'],
  ['referral', 'ensure', 'rewards · referral_log · ref_seq'],
  ['fxcenter', 'ensure', 'v_ledger_unified · v_fin_by_currency']
];

// موديولات بتعمل جداولها كسول برضه (اتقاست: ٣٢ جدول ناقص بعد البوت بدونها).
// بنحمّلها وقت البوت وبننادي ensure() لو مُصدَّرة — الـDDL بيفضل في مكانه في الموديول.
const EXTRA_MODULES = ['dbol', 'bolrecv', 'refundrule', 'clientsearch', 'contractplans', 'creditapproval',
  'custodyflow', 'depreciation', 'depositexempt', 'glaudit', 'ownerdash', 'orderflow', 'bolfee', 'contacts',
  'portal', 'clientprice', 'partnerreturn', 'stagevalues'];

// DEF-138: الجداول/الفيوهات اللي البوت لازم يضمن وجودها. التيست بيقارنها بالواقع.
const EXPECTED = ['request_steps', 'wallet_accounts', 'wallet_entries', 'wallet_topups', 'wallet_refunds',
  'wallet_moves', 'shipments', 'shipment_seq', 'trip_diversions', 'track_revocations', 'user_prefs',
  'weather_alerts', 'v_ledger_unified', 'v_fin_by_currency'];

function ensureAll() {
  const out = { ok: true, jobs: [], failed: [], missing: [] };
  for (const [mod, fn, covers] of JOBS) {
    try { const m = require('./' + mod); if (typeof m[fn] !== 'function') throw new Error(mod + '.' + fn + ' مش دالة'); m[fn](); out.jobs.push({ mod, fn, covers }); }
    catch (e) { out.ok = false; out.failed.push({ mod, fn, error: String((e && e.message) || e).slice(0, 200) }); }
  }
  // refundrule: الدالة اسمها ensurePenalties (مش ensure) — نفس الـDDL بتاعها
  try { require('./refundrule').ensurePenalties(); out.jobs.push({ mod: 'refundrule', fn: 'ensurePenalties', covers: 'client_penalties · penalty_collections' }); }
  catch (e) { out.failed.push({ mod: 'refundrule', fn: 'ensurePenalties', error: String((e && e.message) || e).slice(0, 160) }); }
  // refundrule: penalty_collections بيتعمل جوه collectPenalty (مفيش ensure ليه) — نفس السطر الحرفي من refundrule.js:161
  try { D.db.exec('CREATE TABLE IF NOT EXISTS penalty_collections(id INTEGER PRIMARY KEY AUTOINCREMENT, penalty_ref TEXT, receipt_ref TEXT UNIQUE, amount REAL, at TEXT, by TEXT)'); out.jobs.push({ mod: 'refundrule', fn: 'ddl', covers: 'penalty_collections' }); }
  catch (e) { out.failed.push({ mod: 'refundrule', fn: 'ddl', error: String((e && e.message) || e).slice(0, 160) }); }
  // pubtrack: ensureRevocations مش مُصدَّرة — نفس السطر الحرفي من pubtrack.js:70
  try { D.db.exec('CREATE TABLE IF NOT EXISTS track_revocations(track_no TEXT PRIMARY KEY, at TEXT, by TEXT)'); out.jobs.push({ mod: 'pubtrack', fn: 'ddl', covers: 'track_revocations' }); }
  catch (e) { out.ok = false; out.failed.push({ mod: 'pubtrack', fn: 'ddl', error: String((e && e.message) || e).slice(0, 200) }); }
  for (const mod of EXTRA_MODULES) {
    try { const m = require('./' + mod); if (typeof m.ensure === 'function') m.ensure(D.db); out.jobs.push({ mod, fn: typeof m.ensure === 'function' ? 'ensure' : 'require' }); }
    catch (e) { out.failed.push({ mod, fn: 'require', error: String((e && e.message) || e).slice(0, 160) }); }
  }
  out.missing = EXPECTED.filter((t) => !exists(t));
  if (out.missing.length) out.ok = false;
  return out;
}

function exists(name) {
  try { return !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE name=? AND type IN ('table','view')").get(String(name || '')); }
  catch (e) { return false; }
}

// جداول/فيوهات الكود اللي مش موجودة دلوقتي — بيستخدمها التيست الحارس.
function missingReferenced(refs) {
  return (refs || []).filter((t) => !exists(t));
}

module.exports = { ensureAll, exists, missingReferenced, EXPECTED, JOBS };
