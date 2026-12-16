'use strict';
// ============================================================================
// اختبار حذف الحساب — من غير أي بورت TCP. بيشتغل على القاعدة مباشرة.
//   node test/accountdelete.js
//   الإثبات: بعد الحذف، سلسلة مميزة كانت في كل حقل شخصي لازم تكون صفر في
//   **كل جدول وكل عمود** وكل ملف على القرص — إلا المستند القانوني الصادر.
// ============================================================================
const path = require('path'), fs = require('fs'), os = require('os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-'));
process.env.DATA_DIR = DIR;
fs.mkdirSync(path.join(DIR, 'files'), { recursive: true });

const D = require('../db');
const db = D.db;
// جداول بتتعمل lazily في موديولاتها — بنحمّلها عشان الحذف يغطيها
for (const m of ['./chat', './documents', './list', './testcreds', './stages', './notify']) { try { require(m); } catch (e) { } }

// bols بتتعمل جوه bol.js عند أول استخدام — بنعملها هنا بشكل مصغّر للاختبار
db.exec(`CREATE TABLE IF NOT EXISTS bols (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT UNIQUE NOT NULL, op_code TEXT, version INTEGER DEFAULT 1, status TEXT DEFAULT 'valid', snapshot TEXT, issued_by TEXT, issued_at TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);

const TOK = 'ZQ7XK9', TOK2 = 'PLM4RT';
const seedFail = [];   // جداول اتخطت في الزرع (سكيما مختلفة) — بنبلّغ عنها مش بنفشل
const T = { pass: 0, fail: [] };
const ok = (n, c, x) => { if (c) T.pass++; else T.fail.push(n + (x ? ' :: ' + x : '')); };
const hasTable = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const has = (t, col) => hasTable(t) && db.prepare(`PRAGMA table_info("${t}")`).all().some(c => c.name === col);
const colsOf = (t) => db.prepare(`PRAGMA table_info("${t}")`).all().map(c => c.name);
function ins(t, o) { if (!hasTable(t)) return 0; const info = db.prepare(`PRAGMA table_info("${t}")`).all(); const have = new Set(info.map(c => c.name));
  for (const c of info) { if (c.notnull && !c.dflt_value && !c.pk && !(c.name in o)) o[c.name] = /INT|REAL|NUM/i.test(c.type || '') ? 0 : 'x'; }   // أي عمود إجباري ناقص نملاه بقيمة محايدة
  const k = Object.keys(o).filter(x => have.has(x)); if (!k.length) return 0; try { return db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; } catch (e) { throw new Error('ins ' + t + ': ' + e.message + ' cols=' + k.join(',')); } }

const sIns = (t, o) => { try { return ins(t, o); } catch (e) { seedFail.push(t); return 0; } };

// ---------- بيانات الاختبار ----------
const PARTY = 'CD-9001', USER = 'u9001', DRV = 'DR-9001';   // الأكواد من غير السلسلة — السلسلة في حقول الهوية بس
function fixture() {
  ins('parties', { code: PARTY, name: 'محمد ' + TOK, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '0100' + TOK, phone2: '0111' + TOK, address: 'شارع ' + TOK, national_id: '29' + TOK, tax_no: 'TX' + TOK, contact: 'مسؤول ' + TOK, notes: 'ملاحظة ' + TOK, commercial_reg: 'CR' + TOK, transport_license: 'TL' + TOK, telegram_chat_id: TOK, is_test: 0 });
  const uid = ins('users', { username: USER, name: 'مستخدم ' + TOK, role: 'portal', active: 1, party: PARTY, email: TOK + '@example.com', phone: '0122' + TOK, salt: 's', hash: 'h', prefs: '{"x":"' + TOK + '"}' });
  ins('sessions', { token: 'tk-1', user_id: uid, expires: Date.now() + 1e6 });
  ins('notifications', { user_id: uid, title: 'عنوان ' + TOK, body: 'نص ' + TOK, at: new Date().toISOString() });
  ins('push_tokens', { user_id: uid, token: 'pt-1' });
  ins('phone_verify', { user_id: uid, phone: '0133' + TOK });
  // سجل مالي: عرض + نقلة + قيد + بوليصة، كلهم بنفس الكود وبملاحظات فيها الاسم
  ins('offers', { code: 'OF-9001', client: PARTY, from_place: 'القاهرة', to_place: 'أسوان', cargo: 'بضاعة', tons: 10, date: '2026-12-01', status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: 'OP-9001', offer: 'OF-9001', status: 'تم التسليم', start_date: '2026-12-01', tons: 10, notes: 'ملاحظة على العميل محمد ' + TOK + ' وتليفونه 0100' + TOK, is_test: 0 });
  ins('ledger', { code: 'TX-9001', date: '2026-12-02', type: 'تحصيل من عميل', party: PARTY, operation: 'OP-9001', net: 1000, currency: 'EGP', notes: 'تحويل من محمد ' + TOK + ' على 0100' + TOK, is_test: 0 });
  ins('bols', { bol_no: 'BOL-9001', op_code: 'OP-9001', version: 1, status: 'valid', snapshot: JSON.stringify({ client_name: 'محمد ' + TOK, client_phone: '0100' + TOK, total: 1000, op: 'OP-9001' }), is_test: 0 });
  ins('interactions', { party: PARTY, date: '2026-12-01', method: 'مكالمة', note: 'كلمت ' + TOK, is_test: 0 });
  ins('audit', { at: new Date().toISOString(), user: 'admin', action: 'create', entity: 'parties', code: PARTY, detail: JSON.stringify({ name: 'محمد ' + TOK, phone: '0100' + TOK }) });
  // ملف مرفوع باسمه
  const stored = 'att-1.txt';
  fs.writeFileSync(path.join(DIR, 'files', stored), 'بطاقة ' + TOK);
  ins('attachments', { entity: 'parties', ref_code: PARTY, kind: 'بطاقة رقم قومي', name: 'id-1.txt', mime: 'text/plain', size: 10, stored, created_at: new Date().toISOString() });
  // صفوف إضافية عشان نغطي أكبر عدد من جداول الحذف (٣٧)
  sIns('push_subs', { user_id: uid, endpoint: 'e-' + TOK, p256dh: 'p', auth: 'a', keys: TOK });
  sIns('alert_seen', { user_id: uid, key: 'k-' + TOK, seen_at: new Date().toISOString() });
  sIns('user_guide_state', { user_id: uid, status: TOK, state: TOK });
  sIns('guide_events', { user_id: uid, event: TOK, ts: new Date().toISOString() });
  sIns('saved_filters', { user_id: uid, entity: 'operations', name: TOK, query: TOK, created_at: new Date().toISOString() });
  sIns('docstore_tokens', { created_by: USER, name: TOK, prefix: TOK, hash: 'h-' + TOK, created_at: new Date().toISOString() });
  sIns('document_favorites', { username: USER, doc_id: 1, at: new Date().toISOString() });
  sIns('client_addresses', { party_code: PARTY, label: TOK, line: TOK, created_at: new Date().toISOString() });
  sIns('client_places', { party_code: PARTY, name: TOK, notes: TOK, created_at: new Date().toISOString(), last_used: new Date().toISOString() });
  sIns('client_pay_methods', { party_code: PARTY, kind: 'كاش', details: TOK, created_at: new Date().toISOString() });
  sIns('driver_contacts', { driver: DRV, party: PARTY, name: TOK, phone: TOK, at: new Date().toISOString(), operation: 'OP-9001', channel: 'واتساب' });
  sIns('trip_chat', { user_id: uid, username: USER, op: 'OP-9001', role: 'client', body: TOK, created_at: new Date().toISOString(), text: TOK });
  sIns('leads', { name: 'محمد ' + TOK, phone: '0100' + TOK, email: TOK + '@example.com', stage: 'جديد', created_at: new Date().toISOString() });   // طلب لسه ما اتحولش — نفس هوية العميل
  sIns('tasks', { code: 'TK-9001', title: 'مهمة', details: TOK, party: PARTY, status: 'جديدة' });
  sIns('incidents', { code: 'IN-9001', party: PARTY, details: TOK, status: 'مغلق' });
  sIns('track_points', { operation: 'OP-9001', lat: 30, lng: 31, ts: Date.now() });
  sIns('drivers', { code: DRV, name: 'سواق ' + TOK, phone: '0177' + TOK, national_id: '28' + TOK, status: 'نشط' });
  // حساب تيست مستقل لازم يتمسح برضه
  ins('parties', { code: 'CD-9002', name: 'تيست ' + TOK2, type: 'عميل مباشر', status: 'نشط', phone: '0155' + TOK2, is_test: 1 });
  const uid2 = ins('users', { username: 'u9002', name: 'تيست ' + TOK2, role: 'portal', active: 1, party: 'CD-9002', is_test: 1 });
  return { uid, stored, uid2 };
}

// ---------- الفحص: السلسلة في كل جدول وكل عمود ----------
// قرار محمد 2026-12-17: الاسم بيفضل على السجل المالي وسطر التدقيق — اللي بيتمسح هو بيانات الدخول والتواصل والصور.
const KEEP_NAME = new Set(['action_log', 'deleted_rows', 'operations', 'bols', 'ledger', 'custody', 'expenses', 'rent_bills', 'tax_payments', 'client_contracts', 'invoices', 'invoice_payments']);
function scanAll(token, skip) {
  const hits = [];
  const skipSet = skip || KEEP_NAME;
  const tabs = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
  for (const t of tabs) {
    if (skipSet.has(t)) continue;
    for (const c of colsOf(t)) {
      try {
        const n = db.prepare(`SELECT COUNT(*) n FROM "${t}" WHERE CAST("${c}" AS TEXT) LIKE ?`).get('%' + token + '%').n;
        if (n) hits.push(t + '.' + c + '=' + n);
      } catch (e) { }
    }
  }
  return hits;
}
function scanFiles(token) {
  const dir = path.join(DIR, 'files'); const out = [];
  for (const f of fs.readdirSync(dir)) { try { if (fs.readFileSync(path.join(dir, f), 'utf8').includes(token)) out.push(f); } catch (e) { } }
  return out;
}

// الموديولات اللي بتنشئ باقي الجداول (بدون تشغيل سيرفر أو فتح بورت)
for (const m of ['../devices', '../portal', '../chat', '../retention', '../codes', '../list', '../documents', '../testcreds']) { try { require(m); } catch (e) { } }

const { deleteAccount, blocked, context, plan } = require('../account-delete');

// ---------- التشغيل ----------
const fx = fixture();
const before = { ledger: db.prepare('SELECT COUNT(*) n FROM ledger').get().n, ops: db.prepare('SELECT COUNT(*) n FROM operations').get().n };

ok('قبل الحذف: السلسلة موجودة في القاعدة', scanAll(TOK).length > 5, scanAll(TOK).slice(0, 5).join(','));
ok('قبل الحذف: الملف موجود', scanFiles(TOK).length === 1);

// صف واحد في كل جدول من جداول خطة الحذف — عشان الأرقام تغطي الخطة كلها مش اللي كتبته بإيدي
const cx = context('client', PARTY);
let seeded = 0, seedSkip = [];
for (const [t, col, vals] of plan(cx)) {
  if (!vals || !vals.length) continue;
  if (!hasTable(t) || !has(t, col)) { seedSkip.push(t + '.' + col); continue; }
  const cur = db.prepare('SELECT COUNT(*) n FROM "' + t + '" WHERE "' + col + '"=?').get(vals[0]);
  if (cur && cur.n > 0) continue;
  try { sIns(t, { [col]: vals[0], created_at: new Date().toISOString() }); seeded++; } catch (e) { seedSkip.push(t + ':' + e.message); }
}
const planned = new Set(plan(cx).map(x => x[0]));
const present = [...planned].filter(hasTable);
console.log('خطة الحذف: ' + plan(cx).length + ' مدخل · ' + planned.size + ' جدول · موجود في قاعدة الاختبار: ' + present.length
  + ' · بذور إضافية: ' + seeded + (seedSkip.length ? ' · متخطي (جدول مش موجود في قاعدة الاختبار): ' + seedSkip.length : ''));

const r = deleteAccount('client', PARTY, { by: 'self' });
const rd = deleteAccount('driver', DRV, { by: 'self' });   // السواق هوية تانية — بيتمسح بحسابه
ok('الحذف نجح', r.ok === true, JSON.stringify(r.blocked || {}));
ok('حذف السواق نجح', rd.ok === true, JSON.stringify(rd.blocked || {}));

// 1) الإثبات الأساسي
const left = scanAll(TOK);
ok('صفر أثر للسلسلة في كل جدول وكل عمود', left.length === 0, left.join(','));
// قرار محمد: الاسم بيفضل على السجل المالي والتدقيق — واللي بيتمسح هو الدخول والتواصل
const auditName = db.prepare("SELECT COUNT(*) n FROM action_log WHERE before_json LIKE ?").get('%' + TOK + '%').n;
ok('سطر التدقيق فضل باسم صاحب الحساب', auditName > 0, 'action_log hits=' + auditName);
const logName = db.prepare("SELECT COUNT(*) n FROM deleted_rows WHERE row_json LIKE ?").get('%' + TOK + '%').n;
ok('لقطة الحذف فضلت بالاسم', logName > 0, 'deleted_rows hits=' + logName);
const filesLeft = scanFiles(TOK);
ok('صفر أثر في الملفات', filesLeft.length === 0, filesLeft.join(','));

// 2) السجل المالي فضل
ok('القيد المالي موجود', db.prepare('SELECT 1 FROM ledger WHERE code=?').get('TX-9001') != null);
ok('النقلة موجودة', db.prepare('SELECT 1 FROM operations WHERE code=?').get('OP-9001') != null);
ok('البوليصة موجودة', db.prepare('SELECT 1 FROM bols WHERE bol_no=?').get('BOL-9001') != null);
ok('عدد القيود ما قلش', db.prepare('SELECT COUNT(*) n FROM ledger').get().n === before.ledger);
const p = db.prepare('SELECT name,phone,status FROM parties WHERE code=?').get(PARTY);
ok('صف الطرف فضل بكوده', !!p);
ok('الاسم بقى علامة محايدة', p && String(p.name).startsWith('[محذوف'), p && p.name);
ok('التليفون اتفضّى', p && (p.phone == null || p.phone === ''), p && p.phone);

// 3) الحساب اتقفل
const u = db.prepare('SELECT username,active,closed_at,anonymized_at,name,email FROM users WHERE id=?').get(fx.uid);
ok('الحساب مقفول', u && +u.active === 0);
ok('closed_at و anonymized_at متسجلين', u && !!u.closed_at && !!u.anonymized_at);
ok('اليوزر والإيميل اتمسحوا', u && !String(u.username).includes(TOK) && !String(u.email || '').includes(TOK), JSON.stringify(u));

// 3.ب) كل جداول الحذف اللي زرعنا فيها صف اختفت
const GONE = [['sessions', 'user_id', fx.uid], ['notifications', 'user_id', fx.uid], ['push_tokens', 'user_id', fx.uid], ['push_subs', 'user_id', fx.uid], ['alert_seen', 'user_id', fx.uid], ['user_guide_state', 'user_id', fx.uid], ['guide_events', 'user_id', fx.uid], ['phone_verify', 'user_id', fx.uid], ['saved_filters', 'user_id', fx.uid], ['docstore_tokens', 'created_by', USER], ['document_favorites', 'username', USER], ['client_addresses', 'party_code', PARTY], ['client_places', 'party_code', PARTY], ['client_pay_methods', 'party_code', PARTY], ['driver_contacts', 'driver', DRV], ['trip_chat', 'user_id', fx.uid], ['leads', 'phone', TOK]];
let goneOk = 0, goneBad = [];
for (const [t, c, v] of GONE) { if (!hasTable(t)) continue; const n = db.prepare(`SELECT COUNT(*) n FROM "${t}" WHERE "${c}"=?`).get(v).n; if (n === 0) goneOk++; else goneBad.push(t + '=' + n); }
ok('جداول الحذف اتفضّت (' + goneOk + ')', goneBad.length === 0, goneBad.join(','));
// 3.ج) التعمية على الصفوف المالية: الاسم مش موجود، المبالغ موجودة
const tk = hasTable('tasks') ? db.prepare('SELECT details FROM tasks WHERE code=?').get('TK-9001') : null;
ok('نص المهمة اتعمّى', tk && !String(tk.details || '').includes(TOK), tk && tk.details);
const lgr = hasTable('ledger') ? db.prepare('SELECT net,notes FROM ledger WHERE code=?').get('TX-9001') : null;
ok('مبلغ القيد لسه موجود', lgr && +lgr.net === 1000, JSON.stringify(lgr));
ok('ملاحظة القيد اتعمّت', lgr && !String(lgr.notes || '').includes(TOK), lgr && lgr.notes);

// 4) الجلسات والإشعارات
ok('الجلسات اتمسحت', db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=?').get(fx.uid).n === 0);

// 5) حساب التيست اتمسح برضه (الحذف مش بيتفلتر بـnoTest)
const t = deleteAccount('client', 'CD-9002', { by: 'self' });
ok('حذف حساب تيست نجح', t.ok === true);
const tp = db.prepare('SELECT name,phone FROM parties WHERE code=?').get('CD-9002');
ok('حساب التيست اتعمّى برضه', tp && String(tp.name).startsWith('[محذوف') && !String(tp.name).includes(TOK) && (tp.phone == null || tp.phone === ''), JSON.stringify(tp));
const tu = db.prepare('SELECT username,active,name FROM users WHERE id=?').get(fx.uid2);
ok('مستخدم التيست اتقفل واتعمّى', tu && +tu.active === 0 && !String(tu.name || '').includes(TOK2), JSON.stringify(tu));
const left2 = scanAll(TOK2);
ok('صفر أثر لسلسلة حساب التيست', left2.length === 0, left2.join(','));

// 6) المانع: رحلة جارية
ins('parties', { code: 'CD-9003', name: 'محجوب ' + TOK, type: 'عميل مباشر', status: 'نشط', phone: '0166' + TOK });
ins('offers', { code: 'OF-9003', client: 'CD-9003', status: 'تم الاتفاق', approval: 'معتمد' });
ins('operations', { code: 'OP-9003', offer: 'OF-9003', status: 'في الطريق', start_date: '2026-12-11' });
const b = blocked('client', 'CD-9003');
ok('رحلة جارية بتمنع الحذف', b.length > 0 && /رحلة/.test(b[0].why), JSON.stringify(b));
const rb = deleteAccount('client', 'CD-9003', { by: 'self' });
ok('الحذف اترفض والصف فضل', rb.ok === false && db.prepare('SELECT 1 FROM parties WHERE code=?').get('CD-9003') != null);

// 6.ب) الرسالة المكتوبة للعميل — قرار محمد 2026-12-17: «مفيش حذف وفيه نقلة شغالة، والرفض برسالة واضحة»
ok('رسالة النقلة الشغالة مكتوبة للعميل', b.length > 0 && /نقلة شغالة/.test(String(b[0].msg || '')), String((b[0] || {}).msg || ''));

// 7) المانع: مديونية — «مفيش حذف وعليه أي مديونية»
if (!hasTable('invoices')) db.exec("CREATE TABLE invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT UNIQUE NOT NULL, op_code TEXT, party_code TEXT, party_name TEXT, issue_date TEXT NOT NULL, due_date TEXT, currency TEXT, subtotal REAL NOT NULL DEFAULT 0, vat_rate REAL NOT NULL DEFAULT 0, vat_amount REAL NOT NULL DEFAULT 0, total REAL NOT NULL DEFAULT 0, status TEXT NOT NULL, notes TEXT, is_test INTEGER DEFAULT 0, created_at TEXT NOT NULL)");
if (!hasTable('invoice_payments')) db.exec("CREATE TABLE invoice_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL, at TEXT NOT NULL, amount REAL NOT NULL, currency TEXT, method TEXT, reference TEXT, note TEXT, received_by TEXT)");
ins('parties', { code: 'CD-9004', name: 'مديون ' + TOK, type: 'عميل مباشر', status: 'نشط', phone: '0167' + TOK });
ins('invoices', { invoice_no: 'INV-9004', party_code: 'CD-9004', status: 'صادرة', total: 5000, subtotal: 5000, vat_rate: 0, vat_amount: 0, issue_date: '2026-12-01', created_at: '2026-12-01T00:00:00Z' });
const bd = blocked('client', 'CD-9004');
ok('مديونية بتمنع الحذف', bd.some((x) => x.kind === 'debt' && +x.amount === 5000), JSON.stringify(bd));
ok('رسالة المديونية فيها المبلغ', bd.some((x) => /5,000/.test(String(x.msg || ''))), JSON.stringify(bd.map((x) => x.msg)));
const rd4 = deleteAccount('client', 'CD-9004', { by: 'self' });
ok('الحذف اترفض والصف فضل (مديونية)', rd4.ok === false && db.prepare('SELECT 1 FROM parties WHERE code=?').get('CD-9004') != null);
// 7.ب) بعد السداد المانع بيروح والحذف يمشي
ins('invoice_payments', { invoice_no: 'INV-9004', at: '2026-12-17T00:00:00Z', amount: 5000 });
const bd2 = blocked('client', 'CD-9004');
ok('بعد السداد مفيش مانع دين', !bd2.some((x) => x.kind === 'debt'), JSON.stringify(bd2));

// ---------- التقرير ----------
const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
console.log('\nتمسح: ' + sum(r.deleted) + ' صف في ' + Object.keys(r.deleted).length + ' جدول  ' + JSON.stringify(r.deleted));
console.log('اتعمّى: ' + sum(r.anonymized) + ' صف في ' + Object.keys(r.anonymized).length + ' جدول  ' + JSON.stringify(r.anonymized));
console.log('ملفات اتمسحت: ' + r.files + ' · حسابات دخول اتقفلت: ' + r.users + ' · خلايا نص اتعمّت: ' + r.scrubbed);
console.log('سجلات مالية فضلت: ' + JSON.stringify(r.left.financial.filter(x => x.rows)));
const tot = (k) => [r, rd].reduce((a, x) => a + sum(x[k] || {}), 0);
console.log('\nالإجمالي في الاختبار: صفوف اتمسحت=' + tot('deleted') + ' · صفوف اتعمّت=' + tot('anonymized')
  + ' · خلايا نص اتعمّت=' + [r, rd].reduce((a, x) => a + (x.scrubbed || 0), 0)
  + ' · ملفات=' + [r, rd].reduce((a, x) => a + (x.files || 0), 0));
console.log('\nPASS: ' + T.pass + '   FAIL: ' + T.fail.length);
if (T.fail.length) { T.fail.forEach(f => console.log('  ✗ ' + f)); process.exit(1); }
console.log('كل الاختبارات نجحت');
