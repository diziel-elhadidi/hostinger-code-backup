'use strict';
// scripts/credit-impact.js — قياس أثر بوابة الائتمان قبل النشر (CREDIT-GATE-IS-DOC-NOT-GATE)
//
// بيقرا قاعدة البيانات قراءة بس ويطلّع رقم: كام عرض/نقلة مفتوحة هتتقفل بالبوابة الجديدة
// (حد العميل NULL أو صفر + شروط دفع آجلة). الكاش/الدفع عند التسليم مابيتقفلش (نفس credit-gate.termsClass).
//
// الاستخدام:
//   DATA_DIR=/path/to/data node scripts/credit-impact.js
//   node scripts/credit-impact.js --db /path/to/db.sqlite
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const args = process.argv.slice(2);
const dbArg = (() => { const i = args.indexOf('--db'); return i >= 0 ? args[i + 1] : null; })();
const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
function findDb() {
  if (dbArg) return dbArg;
  const cands = ['diziel.db', 'app.db', 'data.db', 'diziel.sqlite', 'db.sqlite', 'main.db'];
  for (const c of cands) { const p = path.join(dir, c); if (fs.existsSync(p)) return p; }
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(db|sqlite|sqlite3)$/i.test(f)) : [];
  return files.length ? path.join(dir, files[0]) : null;
}
const file = findDb();
if (!file) { console.error('مفيش قاعدة بيانات — مرّر --db أو DATA_DIR'); process.exit(2); }
console.log('DB: ' + file);

const db = new DatabaseSync(file, { readOnly: true });
// CREDIT-IMPACT-SCRIPT-SILENT-CATCH (١ يناير ٢٠٢٧): كان الـcatch بيرجّع [] — عمود ناقص كان يطلّع
// «٠ عرض هيتقفل» بصمت وتقرير مطمئن كدب. بقى الفشل بيطبع الاستعلام والسبب ويخرج بكود ٣.
const qErrors = [];
const all = (sql, ...p) => { try { return db.prepare(sql).all(...p); } catch (e) { qErrors.push({ sql: String(sql).replace(/\s+/g, ' ').slice(0, 160), error: String((e && e.message) || e) }); return null; } };
function must(rows, what) {
  if (rows !== null) return rows;
  console.error('CREDIT-IMPACT: استعلام «' + what + '» فشل — الأرقام اللي تحت مش صالحة (عمود ناقص أو مخطط مختلف):');
  for (const e of qErrors) console.error('  - ' + e.error + ' :: ' + e.sql);
  process.exit(3);
}

const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const CASH = ['immediate', 'on_delivery', 'advance', 'cash', 'فوري', 'كاش', 'نقدي', 'عند التسليم', 'دفع عند التسليم', 'بعد التفريغ'];
const termsClass = (v) => { const s = String(v == null ? '' : v).trim(); if (!s) return 'unknown'; return CASH.includes(s) ? 'cash' : 'credit'; };

const clients = must(all("SELECT code, name, credit_limit, credit_days FROM parties WHERE (type IN ('عميل مباشر','عميل باطن') OR kind='client') AND (is_archived IS NULL OR is_archived<>'نعم')"), 'العملاء');
const noLimit = clients.filter((c) => N(c.credit_limit) <= 0);
const hasLimit = clients.filter((c) => N(c.credit_limit) > 0);
const noLimitSet = new Set(noLimit.map((c) => c.code));

const offers = must(all("SELECT code, client, status, pay_terms FROM offers WHERE status NOT IN ('مرفوض','ملغي','ملغاة','تم الاتفاق','منفذ','مكتمل')"), 'العروض');
const ops = must(all("SELECT code, client, status, pay_terms FROM operations WHERE status <> 'ملغاة'"), 'النقلات');

const offerHits = offers.filter((o) => noLimitSet.has(String(o.client || '')) && termsClass(o.pay_terms) !== 'cash');
const offerUnknown = offerHits.filter((o) => termsClass(o.pay_terms) === 'unknown');
const opHits = ops.filter((o) => noLimitSet.has(String(o.client || '')) && termsClass(o.pay_terms) !== 'cash');

const out = {
  db: file,
  clients: { total: clients.length, with_limit: hasLimit.length, no_limit: noLimit.length },
  offers_open: { total: offers.length, blocked_by_gate: offerHits.length, of_which_unknown_terms: offerUnknown.length },
  operations_open: { total: ops.length, blocked_by_gate: opHits.length },
  sample: offerHits.slice(0, 10).map((o) => ({ code: o.code, client: o.client, terms: o.pay_terms || '(فاضي)' })),
};
console.log(JSON.stringify(out, null, 2));
console.log('\nالخلاصة: ' + out.offers_open.blocked_by_gate + ' عرض مفتوح و' + out.operations_open.blocked_by_gate + ' نقلة مفتوحة هتتقفل بالبوابة الجديدة.');
console.log('منهم ' + out.offers_open.of_which_unknown_terms + ' عرض شروط دفعهم فاضية — محتاجين مراجعة قبل التحويل لـblock.');
