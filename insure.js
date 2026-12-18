'use strict';
// insure.js — تأمين الناقل (بند 14): أعمدة المبلغ/التغطية على trucks وtrailers + الفحص وقت بدء النقلة.
// القاعدة (قرار محمد عبر main 2026-12-17): مستند تأمين مربوط + تاريخ ساري وقت البدء + مبلغ > 0. ناقص أي واحد = النقلة مبتنطلقش.
// مفيش مساس بإنشاء الطلب ولا الإسناد.
const D = require('./db');

// بند 525 (2026-12-18): رقم وثيقة تأمين الناقل وشركة التأمين — إضافة فقط، NULL على الصفوف القديمة.
// رقم الوثيقة لازم يطبع على كل بوليصة، فمكانه على الوحدة (عربية/قاطرة) اللي الوثيقة بتاعتها.
const COLS = [['insurance_amount_egp', 'REAL'], ['insurance_cover_egp', 'REAL'], ['insurance_policy_no', 'TEXT'], ['insurance_company', 'TEXT']];
const TCOLS = { trucks: COLS, trailers: COLS.concat([['insurance_doc_id', 'INTEGER']]) };   // القاطرة كمان: مبلغ + تغطية + مستند
let ready = false;

function ensure() {
  if (ready) return;
  for (const t of ['trucks', 'trailers']) {
    try {
      const have = new Set(D.db.prepare('PRAGMA table_info(' + t + ')').all().map((r) => r.name));
      for (const pair of (TCOLS[t] || COLS)) if (!have.has(pair[0])) D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + pair[0] + ' ' + pair[1]);
    } catch (e) {}
  }
  ready = true;
}

const day = (v) => String(v || '').slice(0, 10);
function rowOf(table, code) {
  try { return D.db.prepare('SELECT * FROM ' + table + ' WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; }
}
function docOf(table, row) {
  try {
    if (!row || !row.insurance_doc_id) return null;
    return D.db.prepare('SELECT id,kind,expiry,review FROM attachments WHERE id=? AND entity=?').get(+row.insurance_doc_id, table) || null;
  } catch (e) { return null; }
}
function unitWhy(table, code, startISO) {
  ensure();
  if (!code) return null;
  const r = rowOf(table, code);
  if (!r) return 'وحدة مش موجودة (' + code + ')';
  const doc = docOf(table, r);
  if (!doc) return 'لا توجد وثيقة تأمين مربوطة بـ' + code;
  const exp = day(r.insurance_exp || doc.expiry);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) return 'تاريخ انتهاء تأمين ' + code + ' مش مسجّل';
  if (exp < day(startISO)) return 'تأمين ' + code + ' منتهي في ' + exp;
  const amt = Number(r.insurance_amount_egp);
  if (!(amt > 0)) return 'مبلغ تأمين ' + code + ' مش مسجّل';
  return null;
}
// سطر تأمين الناقل على البوليصة: شركة · رقم الوثيقة · سارية حتى. الفاضي بيطلع «غير مسجّل» مش سطر مخفي.
function carrierLine(row) {
  const r = row || {};
  const no = String(r.insurance_policy_no || '').trim();
  const co = String(r.insurance_company || '').trim();
  const exp = day(r.insurance_exp);
  const okExp = /^\d{4}-\d{2}-\d{2}$/.test(exp);
  const parts = [];
  if (co) parts.push(co);
  if (no) parts.push('وثيقة رقم ' + no);
  if (okExp) parts.push('سارية حتى ' + exp);
  return {
    ok: !!(no && co && okExp), policy_no: no || null, company: co || null, expiry: okExp ? exp : null,
    text: parts.length ? parts.join(' · ') : 'غير مسجّل',
    missing: [no ? '' : 'رقم الوثيقة', co ? '' : 'شركة التأمين', okExp ? '' : 'تاريخ الانتهاء'].filter(Boolean),
  };
}
function startCheck(o) {
  ensure();
  const start = (o && (o.start_date || o.created_at)) || new Date().toISOString();
  const why = [];
  const t = unitWhy('trucks', o && o.truck, start); if (t) why.push(t);
  const tr = unitWhy('trailers', o && o.trailer_code, start); if (tr) why.push(tr);
  return { ok: why.length === 0, why };
}
// بند 525 (قرار محمد ١٨ ديسمبر): تقرير «مين ناقصه رقم وثيقة/شركة» — أرقام مش تقديرات.
// بيتشغل على قاعدة تيست أو برود من غير أي كتابة: node insure-policy-report.js
function policyReport() {
  ensure();
  const grab = (table, plateCol) => {
    const run = (extra) => {
      const noTest = typeof D.noTest === 'function' ? D.noTest(table) : '';
      return D.db.prepare('SELECT code, ' + plateCol + ' AS plate, status, insurance_policy_no, insurance_company, insurance_exp FROM ' + table + ' WHERE 1=1' + noTest + extra + " AND COALESCE(status,'') <> 'غير نشط' ORDER BY code").all() || [];
    };
    let rows;
    try { rows = run(' AND COALESCE(is_archived,0)=0'); }
    catch (e) { try { rows = run(''); } catch (e2) { return { total: 0, complete: 0, missing_policy: [], missing_company: [], missing_expiry: [], error: String((e2 && e2.message) || e2) }; } }
    const missing = (f) => rows.filter((r) => !String(r[f] == null ? '' : r[f]).trim()).map((r) => String(r.code));
    const complete = rows.filter((r) => String(r.insurance_policy_no || '').trim() && String(r.insurance_company || '').trim() && String(r.insurance_exp || '').trim()).length;
    return { total: rows.length, complete, missing_policy: missing('insurance_policy_no'), missing_company: missing('insurance_company'), missing_expiry: missing('insurance_exp') };
  };
  const t = grab('trucks', 'head_plate');
  const tr = grab('trailers', 'plate');
  return { at: new Date().toISOString(), trucks: t, trailers: tr, gate: policyGateOn(), totals: {
    units: (t.total || 0) + (tr.total || 0),
    complete: (t.complete || 0) + (tr.complete || 0),
    missing_policy: (t.missing_policy || []).length + (tr.missing_policy || []).length,
    missing_company: (t.missing_company || []).length + (tr.missing_company || []).length,
  } };
}
// مفتاح القفل: مقفول افتراضيًا (قرار محمد ١٨ ديسمبر) — يتفتح بـsettings.insure_policy_gate = 'on' لما البيانات تكتمل.
function policyGateOn() {
  try { const r = D.db.prepare("SELECT v FROM settings WHERE k='insure_policy_gate'").get(); if (!r) return false;
    let v = r.v; try { v = JSON.parse(v); } catch (e) {}
    return v === 'on' || v === true || v === 1 || v === '1' || v === 'true'; } catch (e) { return false; }
}
module.exports = { ensure, startCheck, unitWhy, carrierLine, policyReport, policyGateOn, COLS, TCOLS };
