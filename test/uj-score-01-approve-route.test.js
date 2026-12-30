'use strict';
// اختبار نسبة التوثيق (UJ-SCORE-03 · 03-1 · 03-2 · 04 · 05 · 05-1 · 06 · 07 · 08) — من غير اتصال بالسيرفر.
//   node test/docscore.test.js
const { DatabaseSync } = require('node:sqlite');
const DS = require(process.env.DOCSCORE_JS || '../docscore');

let fails = 0;
const ok = (c, label, extra) => { if (!c) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (g, w, label) => ok(String(g) === String(w), label, `متوقع ${w} · طلع ${g}`);

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE trucks(code TEXT PRIMARY KEY, head_plate TEXT, insurance_exp TEXT, head_exp TEXT, gps_no TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE drivers(code TEXT PRIMARY KEY, name TEXT, national_id TEXT, license_no TEXT, license_exp TEXT, face_ref_approved TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE parties(code TEXT PRIMARY KEY, name TEXT, commercial_reg TEXT, tax_no TEXT, national_id TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE attachments(id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT, ref_code TEXT, kind TEXT, name TEXT, created_at TEXT)");
// 2026-12-21: operations مفيهاش client ولا project في السكيما الحقيقية — العميل والمشروع على offers.
// الفيكستشر بقى على الموديل الحقيقي، والموديول أصلاً بيـJOIN على offers (projectScore/clientView).
db.exec("CREATE TABLE offers(code TEXT PRIMARY KEY, client TEXT, project TEXT)");
db.exec("CREATE TABLE operations(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, offer TEXT, truck TEXT, driver TEXT, status TEXT)");
const future = '2027-06-30', past = '2025-01-01';
db.prepare('INSERT INTO trucks(code,head_plate,insurance_exp,head_exp,gps_no) VALUES(?,?,?,?,?)').run('TR-1', 'ط س 123', null, null, null);
db.prepare('INSERT INTO trucks(code,head_plate,insurance_exp,head_exp,gps_no) VALUES(?,?,?,?,?)').run('TR-2', 'ط س 456', future, future, 'G-9');
db.prepare('INSERT INTO drivers(code,name,national_id,license_no,license_exp,face_ref_approved) VALUES(?,?,?,?,?,?)').run('DR-1', 'سامي', '29001011234567', 'L-1', future, 'admin 2026-01-01');
db.prepare('INSERT INTO parties(code,name,commercial_reg,tax_no,national_id) VALUES(?,?,?,?,?)').run('PT-1', 'شركة النور', 'CR-1', 'TX-1', '29001011234567');
db.prepare('INSERT INTO trucks(code,head_plate,insurance_exp,head_exp,gps_no) VALUES(?,?,?,?,?)').run('TR-3', 'ط س 789', null, null, null);
db.prepare('INSERT INTO offers(code,client,project) VALUES(?,?,?)').run('OF-1', 'PT-1', 'PJ-1');
db.prepare('INSERT INTO operations(code,offer,truck,driver,status) VALUES(?,?,?,?,?)').run('OP-1', 'OF-1', 'TR-1', 'DR-1', 'في الطريق');

let settings = {};
const audits = [];
const D = { db, getSettings: () => settings, setSetting: (k, v) => { settings = Object.assign({}, settings, { [k]: v }); }, audit: (u, a, e, c, d) => audits.push({ u, a, e, c, d }) };
DS._use({ D });
const att = (entity, code, kind) => Number(db.prepare('INSERT INTO attachments(entity,ref_code,kind,name) VALUES(?,?,?,?)').run(entity, code, kind, kind).lastInsertRowid);

// ---------- الحساب ----------

// ---------- UJ-SCORE-01 / 01-3 / 01-4: راوت الاعتماد (السلوك اللي الخطة قالت إنه مكسور) ----------
// العيب المزعوم: docscore.js:303 بينادي readBody(req) و req مش متفكّك في الراوت → ReferenceError → 400 دايمًا.
(async () => {
  const a4 = att('trucks', 'TR-2', 'التأمين');
  const sent = [];
  const ctx = {
    req: { headers: {}, socket: {}, method: 'POST', url: '/api/docscore/approve' },
    res: {},
    url: new URL('http://x/api/docscore/approve'),
    p: ['docscore', 'approve'],
    method: 'POST',
    u: { role: 'admin', username: 'verifier' },
    send: (r, code, body) => { sent.push({ code, body }); return true; },
    readBody: async () => ({ entity: 'trucks', code: 'TR-2', kind: 'التأمين', attachment_id: a4, expires_at: future }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }),
  };
  let err = null;
  try { await DS.route(ctx); } catch (e) { err = e; }
  ok(!err, '١) الاعتماد من الراوت ما رماش خطأ', err && err.message);
  ok(!err || String(err.message).indexOf('البيانات مش مقروءة') < 0, '٢) مفيش «البيانات مش مقروءة» — req متعرّف في الراوت');
  ok(sent.length === 1 && sent[0].code === 200, '٣) الراوت بيرجع 200 بعد الاعتماد', sent.length ? JSON.stringify(sent[0]).slice(0, 140) : 'مفيش رد');
  const c2 = DS.compute('trucks', 'TR-2');
  ok(c2.score > 0, '٤) النسبة اتغيرت بعد الاعتماد من الراوت (المرفق بقى محسوب)', String(c2.score));
  ok(c2.items.some((i) => i.k === 'insurance' && i.state === 'ok'), '٥) بند التأمين بقى ok مش pending', JSON.stringify((c2.items.find((i) => i.k === 'insurance') || {}).state));

  console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
