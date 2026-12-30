'use strict';
// UJ-SCORE-08 — «الاعتماد قبل الاحتساب»: مسار POST /api/docscore/approve و/reject لازم يشتغل فعلًا.
// الشيت بيقول إن req مش في destructure فكل POST بيرجّع 400 — التيست ده بيشغّل المسار الحقيقي ويتأكد.
// (مفيش كوميت إصلاح للبند ده: التيست بيقيس الواقع الحالي.)
const { DatabaseSync } = require('node:sqlite');
const DS = require('../docscore');

let fails = 0;
const ok = (c, label, extra) => { if (!c) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE trucks(code TEXT PRIMARY KEY, head_plate TEXT, insurance_exp TEXT, head_exp TEXT, gps_no TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE drivers(code TEXT PRIMARY KEY, name TEXT, national_id TEXT, license_no TEXT, license_exp TEXT, face_ref_approved TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE parties(code TEXT PRIMARY KEY, name TEXT, commercial_reg TEXT, tax_no TEXT, national_id TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE attachments(id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT, ref_code TEXT, kind TEXT, name TEXT, created_at TEXT)");
db.exec("CREATE TABLE offers(code TEXT PRIMARY KEY, client TEXT, project TEXT)");
db.exec("CREATE TABLE operations(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, offer TEXT, truck TEXT, driver TEXT, status TEXT)");
db.prepare('INSERT INTO trucks(code,head_plate) VALUES(?,?)').run('TR-1', 'ط س 123');
db.prepare('INSERT INTO offers(code,client) VALUES(?,?)').run('OF-1', 'PT-1');
db.prepare('INSERT INTO operations(code,offer,truck,driver,status) VALUES(?,?,?,?,?)').run('OP-1', 'OF-1', 'TR-1', 'DR-1', 'في الطريق');

let settings = {}; const audits = [];
const D = { db, getSettings: () => settings, setSetting: (k, v) => { settings = Object.assign({}, settings, { [k]: v }); }, audit: (u, a, e, c, d) => audits.push({ u, a, e, c, d }) };
DS._use({ D });
const att = (entity, code, kind) => Number(db.prepare('INSERT INTO attachments(entity,ref_code,kind,name) VALUES(?,?,?,?)').run(entity, code, kind, kind).lastInsertRowid);

// ctx زي اللي السيرفر بيبعته فعلًا: فيه req، وreadBody بتقرا منه
function mk(p, method, role, body) {
  let out = null;
  const req = { __fake: true };
  const send = (res, code, b) => { out = { code, body: b }; return true; };
  const readBody = async (r) => { if (!r) throw new Error('req مش موجود'); return body; };
  return { ctx: { req, res: {}, url: new URL('http://x/api/' + p.join('/')), p, method, u: { id: 1, username: 'ops1', role }, send, nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }), readBody }, get: () => out };
}

(async () => {
  const a1 = att('trucks', 'TR-1', 'التأمين');
  const before = DS.compute('trucks', 'TR-1').score;
  ok(before === 0, 'قبل الاعتماد: النسبة صفر');

  // ---------- approve ----------
  let t = mk(['docscore', 'approve'], 'POST', 'operations', { entity: 'trucks', code: 'TR-1', kind: 'التأمين', attachment_id: a1, expires_at: '2027-06-30' });
  let threw = null; try { await DS.route(t.ctx); } catch (e) { threw = e; }
  ok(!threw, 'مسار approve بيرد من غير رمي', threw && (threw.message + ' · status=' + threw.status));
  ok(t.get() && t.get().code === 200, 'رد 200 مش 400', t.get() && t.get().code);
  const after = DS.compute('trucks', 'TR-1').score;
  ok(after > 0, 'بعد الاعتماد: النسبة زادت (' + before + ' → ' + after + ')', after);
  ok(audits.some((x) => x.a === 'doc_approved'), 'الاعتماد اتسجل في التدقيق');

  // ---------- reject ----------
  const a2 = att('trucks', 'TR-1', 'صورة العربية — أمامي');
  const scoreBeforeReject = DS.compute('trucks', 'TR-1').score;
  t = mk(['docscore', 'reject'], 'POST', 'operations', { entity: 'trucks', code: 'TR-1', kind: 'صور العربية', attachment_id: a2 });
  threw = null; try { await DS.route(t.ctx); } catch (e) { threw = e; }
  ok(!threw, 'مسار reject بيرد من غير رمي', threw && (threw.message + ' · status=' + threw.status));
  ok(t.get() && t.get().code === 200, 'reject رد 200', t.get() && t.get().code);
  ok(DS.compute('trucks', 'TR-1').score === scoreBeforeReject, 'الرفض مش بيزوّد النسبة');

  // ---------- الدور ----------
  const a3 = att('trucks', 'TR-1', 'التأمين');
  t = mk(['docscore', 'approve'], 'POST', 'portal', { entity: 'trucks', code: 'TR-1', kind: 'التأمين', attachment_id: a3 });
  threw = null; try { await DS.route(t.ctx); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'العميل ممنوع يعتمد', threw && threw.status);

  // ---------- لو req غايب فعلًا (الحالة اللي الشيت بيوصفها) ----------
  t = mk(['docscore', 'approve'], 'POST', 'operations', { entity: 'trucks', code: 'TR-1', kind: 'التأمين', attachment_id: a3 });
  t.ctx.req = undefined;
  threw = null; try { await DS.route(t.ctx); } catch (e) { threw = e; }
  ok(threw && threw.status === 400, 'لو req غايب: 400 «البيانات مش مقروءة» (الحالة اللي الشيت بيوصفها)', threw && threw.status);

  console.log(fails ? '\nFAILED (' + fails + ')' : '\nكل الفحوص نجحت');
  process.exit(fails ? 1 : 0);
})();
