'use strict';
// insure.js — تأمين الناقل (بند 14): أعمدة المبلغ/التغطية على trucks وtrailers + الفحص وقت بدء النقلة.
// القاعدة (قرار محمد عبر main 2026-12-17): مستند تأمين مربوط + تاريخ ساري وقت البدء + مبلغ > 0. ناقص أي واحد = النقلة مبتنطلقش.
// مفيش مساس بإنشاء الطلب ولا الإسناد.
const D = require('./db');

const COLS = [['insurance_amount_egp', 'REAL'], ['insurance_cover_egp', 'REAL']];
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
  if (!doc) return 'مفيش وثيقة تأمين مربوطة بـ' + code;
  const exp = day(r.insurance_exp || doc.expiry);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) return 'تاريخ انتهاء تأمين ' + code + ' مش مسجّل';
  if (exp < day(startISO)) return 'تأمين ' + code + ' منتهي في ' + exp;
  const amt = Number(r.insurance_amount_egp);
  if (!(amt > 0)) return 'مبلغ تأمين ' + code + ' مش مسجّل';
  return null;
}
function startCheck(o) {
  ensure();
  const start = (o && (o.start_date || o.created_at)) || new Date().toISOString();
  const why = [];
  const t = unitWhy('trucks', o && o.truck, start); if (t) why.push(t);
  const tr = unitWhy('trailers', o && o.trailer_code, start); if (tr) why.push(tr);
  return { ok: why.length === 0, why };
}
module.exports = { ensure, startCheck, unitWhy, COLS, TCOLS };
