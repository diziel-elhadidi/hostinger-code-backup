'use strict';
const _DELIVER_BY = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10); // آخر ميعاد تسليم محسوب من تاريخ النهارده — مفيش تاريخ مكتوب بإيد
// ============================================================================
// UJ-CLIENT-05 — آخر ميعاد تسليم من طلب ما قبل التفعيل بيعدّي للعرض عند الاعتماد
//   كان بيتكتب في signup_requests وبيضيع عند تحويل الطلب لعرض.
//   الإصلاح: 3cd4f040 · الأب: 3cd4f040^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('client05-');
const D = require('../db');
const O = require('../onboard');
let pass = 0, fail = 0;
const CODE = 'UJ-CLIENT-05';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
try {
  const r = D.db.prepare("INSERT INTO signups (user_id, name, phone, email, kind, client_class, no_account, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)").run(0, 'عميل قبل التفعيل', '01000001234', 'pend@example.com', 'client', 'شركة', 1, 'بانتظار', D.now());
  const sid = Number(r.lastInsertRowid);
  const s = D.db.prepare('SELECT * FROM signups WHERE id=?').get(sid);
  const cols = D.db.prepare('PRAGMA table_info(signup_requests)').all().map((c) => c.name);
  const row = { signup_id: sid, from_place: 'القاهرة', to_place: 'أسوان', cargo: 'بضاعة', tons: 10, trucks_needed: 1, notes: null, created_at: D.now(), status: 'بانتظار' };
  if (cols.includes('deliver_by')) row.deliver_by = _DELIVER_BY;
  const keys = Object.keys(row).filter((k) => cols.includes(k));
  D.db.prepare('INSERT INTO signup_requests (' + keys.join(',') + ') VALUES (' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => row[k]));
  ok('العمود deliver_by موجود على signup_requests', cols.includes('deliver_by'), cols.filter((c) => /deliver/.test(c)));
  O.convert(s, { type: 'عميل مباشر' }, { username: 'qa-admin', name: 'ادمن', role: 'admin' }, bad);
  const off = D.db.prepare("SELECT code, deliver_by, client FROM offers WHERE client=(SELECT party FROM users WHERE phone='01000001234')").get() || {};
  ok('العرض اتعمل من الطلب', !!off.code, off);
  ok('وآخر ميعاد التسليم عدّى للعرض', String(off.deliver_by || '').slice(0, 10) === _DELIVER_BY, off.deliver_by);
} catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
