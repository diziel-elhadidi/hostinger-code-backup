'use strict';
// سعر الصرف المحفوظ مع العملية — قرار محمد ٢٩ ديسمبر ٢٠٢٦ (تليجرام 296693277):
//   • الجنيه هو عملة الأساس، وأي عملة تانية تتضاف من الإعدادات مش من الكود.
//   • كل عرض ونقلة وفاتورة (وكذلك حركة الدفتر اللي التقارير بتتجمّع منها) بياخد عملته،
//     وسعر الصرف بتاعه بيتحفظ على الصف نفسه **وقت العملية** — مش بيتحسب وقت العرض.
//   • التقارير بتحوّل للجنيه بالسعر المحفوظ. ولو مفيش سعر محفوظ بترجع لجدول fx_rates
//     وبتعلن إن الصف «غير مغطى» — ممنوع أي جمع بسعر ١ لعملة مش الجنيه.
//   • السعر المحفوظ ما بيتغيّرش بعد كده. العمود fx_cur بيقول السعر ده تابع لأنهي عملة،
//     فلو العملة اتغيّرت على المستند بيتعمل سناب شوت جديد بدل ما يفضل سعر عملة قديمة.
//   • الدالة دي بتكتب أعمدة السعر بس. أي مبلغ أو رقم في الداتا الحقيقية ما بتلمسهوش.

const D = require('./db');

// قاعدة البيانات بتتمرر من db.js وقت الإقلاع (الدورة: db.js → fxsnap → db.js لسه ما خلصتش)
let _bound = null;
function bind(d) { if (d) _bound = d; return _bound; }
function DBH() { return _bound || D.db; }

const BASE = 'EGP';
const EGP_SET = ['EGP', 'LE', 'L.E', 'جنيه', 'جنية', 'ج.م', 'ج.م.'];

function isBase(ccy) { return !ccy || EGP_SET.indexOf(String(ccy).trim().toUpperCase()) >= 0; }
function norm(ccy) { return String(ccy == null ? '' : ccy).trim().toUpperCase(); }

// العمود اللي فيه عملة المستند، وبادئة أعمدة السعر المحفوظ (rate / rate_date / cur)
const SPEC = {
  offers:     { key: 'code',       date: ['date'],                    pairs: [['currency', 'fx'], ['s_currency', 's_fx']] },
  operations: { key: 'code',       date: ['start_date', 'created_at'], pairs: [['c_cur', 'c_fx'], ['s_cur', 's_fx']] },
  invoices:   { key: 'invoice_no', date: ['issue_date', 'created_at'], pairs: [['currency', 'fx']] },
  ledger:     { key: 'code',       date: ['date'],                    pairs: [['currency', 'fx']] },
};

function today() {
  try { const z = require('./dzday'); if (z && typeof z.today === 'function') return z.today(); } catch (e) { /* fallback */ }
  return new Date().toISOString().slice(0, 10);
}

const _colCache = new Map();
function cols(t) {
  if (_colCache.has(t)) return _colCache.get(t);
  let out = null;
  try { out = new Set(DBH().prepare('PRAGMA table_info("' + String(t).replace(/"/g, '') + '")').all().map((r) => r.name)); } catch (e) { out = null; }
  if (out) _colCache.set(t, out);
  return out;
}
function hasTable(t) { try { return !!DBH().prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(String(t)); } catch (e) { return false; } }

// إنشاء الأعمدة على أي قاعدة موجودة (برود/تيست) — IF NOT EXISTS بالمعنى: بنشوف الأعمدة الأول
function ensure(dbh) {
  bind(dbh);
  const added = [];
  for (const t of Object.keys(SPEC)) {
    if (!hasTable(t)) continue;
    const c = cols(t);
    if (!c) continue;
    for (const [, pfx] of SPEC[t].pairs) {
      for (const [suffix, type] of [['_rate', 'REAL'], ['_rate_date', 'TEXT'], ['_cur', 'TEXT']]) {
        const col = pfx + suffix;
        if (c.has(col)) continue;
        try { DBH().exec('ALTER TABLE "' + t + '" ADD COLUMN "' + col + '" ' + type); c.add(col); added.push(t + '.' + col); }
        catch (e) { console.error('fxsnap.ensure ' + t + '.' + col + ': ' + ((e && e.message) || e)); }
      }
    }
  }
  return { added };
}

// سعر الصرف المسجَّل لعملة في تاريخ (آخر سعر بتاريخ ≤ تاريخ المستند)
function rateFor(ccy, date, isTest) {
  const cur = norm(ccy);
  if (!cur || isBase(cur)) return { rate: 1, rate_date: date || today(), source: 'base' };
  const d = String(date || today()).slice(0, 10);
  const t = isTest ? 1 : 0;
  const q = (withTest) => DBH().prepare(
    'SELECT rate_to_egp AS rate, rate_date FROM fx_rates WHERE UPPER(TRIM(currency))=? AND rate_date<=?' + (withTest ? ' AND CAST(COALESCE(is_test,0) AS REAL)=?' : '') +
    ' ORDER BY rate_date DESC, id DESC LIMIT 1'
  ).get(...(withTest ? [cur, d, t] : [cur, d]));
  let r = null;
  try { r = q(true); } catch (e) { try { r = q(false); } catch (e2) { r = null; } }   // قاعدة قديمة من غير عمود is_test
  if (!r || !(Number(r.rate) > 0)) return { rate: null, rate_date: null, source: 'missing' };
  return { rate: Number(r.rate), rate_date: r.rate_date, source: 'fx_rates' };
}

// السناب شوت اللي بيتحفظ على المستند
function snap(ccy, date, isTest) {
  const s = rateFor(ccy, date, isTest);
  return { currency: isBase(ccy) ? BASE : norm(ccy), rate: s.rate, rate_date: s.rate_date, status: s.rate == null ? 'missing' : (s.source === 'base' ? 'base' : 'saved') };
}

function docDate(e, row) {
  for (const c of (SPEC[e] ? SPEC[e].date : [])) { const v = row && row[c]; if (v && String(v).trim()) return String(v).slice(0, 10); }
  return today();
}
function isTestOf(row) { return !!(row && (row.is_test === true || Number(row.is_test) === 1)); }

// ختم السعر على صف واحد. بيرجع اللي اتكتب، وما بيلمسش سعر محفوظ لعملة المستند الحالية.
function stamp(e, key) {
  const spec = SPEC[e];
  if (!spec || !key) return null;
  const c = cols(e);
  if (!c) return null;
  let row = null;
  try { row = DBH().prepare('SELECT * FROM "' + e + '" WHERE "' + spec.key + '"=?').get(key); } catch (err) { return null; }
  if (!row) return null;
  const out = {};
  const d = docDate(e, row);
  const tst = isTestOf(row) ? 1 : 0;
  for (const [curCol, pfx] of spec.pairs) {
    const rateCol = pfx + '_rate', dateCol = pfx + '_rate_date', curColS = pfx + '_cur';
    if (!c.has(curCol) || !c.has(rateCol)) continue;   // العمود مش موجود على الجدول ده
    const docCur = norm(row[curCol]);
    const storedCur = c.has(curColS) ? norm(row[curColS]) : null;
    const storedRate = row[rateCol];
    const alreadyRight = storedRate != null && String(storedRate) !== '' && (storedCur == null || storedCur === (docCur || BASE));
    if (alreadyRight) { out[pfx] = { currency: storedCur || docCur || BASE, rate: Number(storedRate), rate_date: row[dateCol] || null, status: 'kept' }; continue; }
    const s = snap(row[curCol], d, tst);
    if (s.rate == null) { out[pfx] = { currency: docCur || BASE, rate: null, rate_date: null, status: 'missing' }; continue; }
    const sets = ['"' + rateCol + '"=?', '"' + dateCol + '"=?'];
    const vals = [s.rate, s.rate_date];
    if (c.has(curColS)) { sets.push('"' + curColS + '"=?'); vals.push(s.currency); }
    try { DBH().prepare('UPDATE "' + e + '" SET ' + sets.join(', ') + ' WHERE "' + spec.key + '"=?').run(...vals, key); }
    catch (err) { console.error('fxsnap.stamp ' + e + ' ' + key + ': ' + ((err && err.message) || err)); continue; }
    out[pfx] = { currency: s.currency, rate: s.rate, rate_date: s.rate_date, status: s.status };
  }
  return out;
}

// نفس الحكاية للفاتورة (المفتاح invoice_no مش code)
function stampInvoice(invoiceNo) { return stamp('invoices', invoiceNo); }

// كل المستندات اللي عملتها مش الجنيه ومفيش عليها سعر محفوظ — دي اللي بتخلي رقم التقارير ناقص
function missing(opts) {
  const o = opts || {};
  const isTest = !!o.is_test;
  const out = [];
  for (const t of Object.keys(SPEC)) {
    const c = cols(t);
    if (!c) continue;
    for (const [curCol, pfx] of SPEC[t].pairs) {
      if (!c.has(curCol) || !c.has(pfx + '_rate')) continue;
      let rows = [];
      try {
        rows = DBH().prepare(
          'SELECT "' + SPEC[t].key + '" AS doc, "' + curCol + '" AS currency, "' + (SPEC[t].date[0]) + '" AS doc_date FROM "' + t + '"' +
          ' WHERE "' + pfx + '_rate" IS NULL AND COALESCE(TRIM("' + curCol + '"),\'\')<>\'\'' +
          ' AND UPPER(TRIM("' + curCol + '")) NOT IN (' + EGP_SET.map(() => '?').join(',') + ')' +
          (c.has('is_test') ? ' AND CAST(COALESCE(is_test,0) AS REAL)=?' : '') +
          ' ORDER BY id DESC LIMIT ?'
        ).all(...EGP_SET, ...(c.has('is_test') ? [isTest ? 1 : 0] : []), Math.max(1, Math.min(500, Number(o.limit) || 100)));
      } catch (e) { rows = []; }
      for (const r of rows) out.push({ table: t, doc: r.doc, currency: norm(r.currency), doc_date: r.doc_date || null });
    }
  }
  return out;
}

module.exports = { BASE, EGP_SET, isBase, norm, SPEC, ensure, cols, rateFor, snap, stamp, stampInvoice, missing, today };
