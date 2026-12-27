'use strict';
// اختبار نسبة التوثيق (UJ-SCORE-03 · 03-1 · 03-2 · 04 · 05 · 05-1 · 06 · 07 · 08) — من غير اتصال بالسيرفر.
//   node test/docscore.test.js
const { DatabaseSync } = require('node:sqlite');
const DS = require('../docscore');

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
let c = DS.compute('trucks', 'TR-1');
eq(c.score, 0, 'عربية من غير أي مستند: النسبة صفر');
eq(c.missing.length, 4, 'الناقص ٤ بنود إجبارية');
// missing_codes[] جانب missing[] — الأسماء العربية زي ما هي، والمفاتيح لاتينية للاستخدام البرمجي
const reqMissing = c.items.filter((i) => i.state !== 'ok' && i.req);
ok(c.missing_codes && c.missing_codes.length === c.missing.length, 'missing_codes بنفس عدد missing — مش بديل عنه');
ok(JSON.stringify(c.missing_codes) === JSON.stringify(reqMissing.map((i) => i.k)), 'missing_codes = مفاتيح البنود الناقصة');
ok(JSON.stringify(c.missing) === JSON.stringify(reqMissing.map((i) => i.ar)), 'missing[] فضلت عربي زي ما كانت');
ok(c.missing_codes.every((x) => /^[a-z_]+$/.test(x)), 'المفاتيح لاتينية snake_case');
ok(c.gate && c.gate.ok === false, 'البوابة مقفولة عند صفر');

const a1 = att('trucks', 'TR-1', 'التأمين');
c = DS.compute('trucks', 'TR-1');
eq(c.score, 0, 'المرفق قبل الاعتماد ما بيتحسبش (الاعتماد قبل الاحتساب)');
ok(c.items.find((i) => i.k === 'insurance').state === 'pending', 'المرفق اللي مستني اعتماد حالته pending');

DS.approve({ entity: 'trucks', code: 'TR-1', kind: 'التأمين', attachment_id: a1, by: 'admin', expires_at: future });
c = DS.compute('trucks', 'TR-1');
eq(c.score, 30, 'بعد اعتماد التأمين: ٣٠٪ (وزن التأمين من الإعدادات)');
ok(audits.some((x) => x.a === 'doc_approved'), 'الاعتماد اتكتب في audit');

// مصدر حقل: تاريخ انتهاء ساري
db.prepare('UPDATE trucks SET head_exp=? WHERE code=?').run(future, 'TR-1');
c = DS.compute('trucks', 'TR-1');
ok(c.items.find((i) => i.k === 'truck_licence').state === 'ok', 'رخصة العربية بتتحسب من تاريخ الانتهاء المسجّل');
eq(c.score, 55, '٣٠ + ٢٥ = ٥٥٪');

// مستند اختياري بيزود النسبة
const a2 = att('trucks', 'TR-1', 'صورة العربية — أمامي');
DS.approve({ entity: 'trucks', code: 'TR-1', kind: 'صور العربية', attachment_id: a2, by: 'admin' });
c = DS.compute('trucks', 'TR-1');
eq(c.score, 65, 'المستند الإجباري الرابع زوّد ١٠٪ → ٦٥');
db.prepare('UPDATE trucks SET gps_no=? WHERE code=?').run('G-1', 'TR-1');
c = DS.compute('trucks', 'TR-1');
eq(c.score, 75, 'المستند الاختياري (GPS) زوّد ١٠٪ → ٧٥');
ok(c.gate.ok === true, 'البوابة اتفتحت عند ٧٥٪ (الحد من الإعدادات ٧٠)');

// رفض مستند
const a3 = att('trucks', 'TR-3', 'التأمين');
DS.reject({ entity: 'trucks', code: 'TR-3', kind: 'التأمين', attachment_id: a3, by: 'admin', note: 'صورة مش واضحة' });
c = DS.compute('trucks', 'TR-3');
ok(c.items.find((i) => i.k === 'insurance').state !== 'ok', 'المرفق المرفوض ما بيتحسبش');

// انتهاء صلاحية
DS.approve({ entity: 'trucks', code: 'TR-3', kind: 'التأمين', attachment_id: a3, by: 'admin', expires_at: past });
c = DS.compute('trucks', 'TR-3');
ok(c.items.find((i) => i.k === 'insurance').state === 'expired', 'المستند المنتهي حالته expired ومابيتحسبش');

// ---------- البوابات ----------
const g = DS.gate('trucks', 'TR-1');
ok(g.ok === true && g.score === 75, 'بوابة العربية: مفتوحة عند ٧٥٪');
const g2 = DS.gate('trucks', 'TR-2');
ok(g2.ok === false && /٪/.test(g2.why), 'بوابة العربية المقفولة بتشرح السبب بالعربي', g2.why);
let threw = null; try { DS.assertGate('drivers', 'DR-2'); } catch (e) { threw = e; }
ok(threw && threw.status === 400, 'البوابة بترفض الإسناد بسجل مش موجود');

// ---------- المستندات الاختيارية ----------
c = DS.compute('trucks', 'TR-1');
eq(c.optional_done, 1, 'المستندات الاختيارية المتحققة = ١');
ok(c.optional_max >= 5, 'مجموع أوزان الاختياري متسجل في الإجابة');

// ---------- مين بيشوف ----------
eq(DS.levelOf('admin'), 'full', 'الأدمن بيشوف النسبة كاملة');
eq(DS.levelOf('operations'), 'score', 'التشغيل بيشوف النسبة والنواقص بس');
eq(DS.levelOf('agent'), 'none', 'الوكيل مش من ضمن اللي بيشوفوا');
eq(DS.levelOf('portal'), 'own_truck', 'العميل بيشوف عربيته بس');
const fullView = DS.view('admin', DS.compute('trucks', 'TR-1'));
const scoreView = DS.view('operations', DS.compute('trucks', 'TR-1'));
ok(fullView.items && fullView.items.length > 0, 'العرض الكامل فيه البنود');
ok(!scoreView.items, 'عرض التشغيل مفيهوش تفاصيل البنود (مستوى score)');

// ---------- العميل يشوف نسبة العربية المسندة له ----------
const cv = DS.clientView('PT-1');
eq(cv.trucks.length, 1, 'العميل بيشوف عربية واحدة مسندة له');
eq(cv.trucks[0].score, 75, 'العميل بيشوف نسبة التوثيق (٧٥٪)');
ok(Array.isArray(cv.trucks[0].missing) && cv.trucks[0].missing.length >= 1, 'العميل بيشوف الناقص (النسبة ٧٥٪ ⇒ عنصر ناقص واحد على الأقل)', JSON.stringify(cv.trucks[0].missing));
// التطبيق بيترجم بنفسه: كود لكل ناقص جانب النص العربي، والملاحظة بكود ومعاملات
ok(Array.isArray(cv.trucks[0].missing_codes), 'العميل بياخد missing_codes[] كمان');
eq(cv.trucks[0].missing_codes.length, cv.trucks[0].missing.length, 'نفس عدد العناصر الناقصة — كود + نص لكل واحد');
ok(cv.trucks[0].missing_codes.every((x) => /^[a-z_]+$/.test(x)), 'الأكواد لاتينية snake_case — جاهزة للترجمة');
ok(cv.trucks[0].missing.every((x) => /[\u0600-\u06FF]/.test(x)), 'والنص العربي فاضل زي ما هو (توافق)');
eq(cv.note_code, 'client_truck_score', 'الملاحظة ليها كود');
ok(cv.note_params && typeof cv.note_params === 'object', 'والملاحظة ليها معاملات');
ok(typeof cv.note === 'string' && cv.note.length > 0, 'والنص العربي للملاحظة فاضل زي ما هو');

// ---------- نسبة المشروع ----------
const ps = DS.projectScore('PJ-1');
eq(ps.trips, 1, 'المشروع فيه نقلة واحدة');
ok(ps.trucks.length === 1 && ps.trucks[0].code === 'TR-1', 'نسبة المشروع بتحسب عربيات نقلاته');
ok(ps.score === 80, 'نسبة المشروع = متوسط عربياته (٧٥) وسواقينه (٨٥) = ٨٠');

// ---------- تقرير النواقص ----------
const rep = DS.report({ limit: 50 });
ok(rep.total >= 1, 'تقرير النواقص فيه سجلات');
ok(rep.by_doc.length >= 1 && rep.by_doc[0].count >= 1, 'التقرير مجمّع بعدد كل مستند ناقص');
ok(rep.rows[0].score <= rep.rows[rep.rows.length - 1].score, 'التقرير مرتّب من الأقل توثيقًا');

// ---------- الرقم مربوط بالوزن: الإجباري لوحده ----------
// المتوقع بيتحسب من الأوزان اللي في الإعدادات — مش رقم مكتوب بالعافية
for (const kind of ['trucks', 'drivers', 'parties']) {
  const reqs = DS.DEFAULTS.requirements[kind] || [];
  const reqW = reqs.filter((r) => r.req).reduce((s, r) => s + (Number(r.w) || 0), 0);
  const optW = reqs.filter((r) => !r.req).reduce((s, r) => s + (Number(r.w) || 0), 0);
  eq(reqW + optW, 100, `أوزان ${kind} مجموعها ١٠٠ — والمقام في القسمة هو المجموع ده`);
  ok(reqW < 100, `الإجباري في ${kind} لوحده = ${reqW}٪ — الاختياري بيكمّل لـ١٠٠`);
}
const appr = (entity, code, kind, attId) => DS.approve({ entity, code, kind, attachment_id: attId, expires_at: null, by: 'adm' });

// عربية بالإجباري بس: النسبة لازم تساوي مجموع أوزان الإجباري بالظبط
db.prepare('INSERT INTO trucks(code,head_plate,insurance_exp,head_exp) VALUES(?,?,?,?)').run('TR-REQ', 'ط س ٩', future, future);
appr('trucks', 'TR-REQ', 'إثبات ملكية', att('trucks', 'TR-REQ', 'إثبات ملكية'));
appr('trucks', 'TR-REQ', 'صورة العربية — أمامي', att('trucks', 'TR-REQ', 'صورة العربية — أمامي'));
const cReq = DS.compute('trucks', 'TR-REQ');
eq(cReq.score, 80, 'عربية بالإجباري كله = ٨٠٪ (٣٠+٢٥+١٥+١٠) ÷ ١٠٠');
eq(cReq.required_done, 4, 'الأربعة الإجباري متحققين');
eq(cReq.optional_done, 0, 'ولا بند اختياري متحقق');
eq(cReq.missing.length, 0, 'ومفيش أي نقص إجباري');
ok(!cReq.missing.some((m) => /مقطورة|تتبع/.test(m)), 'الاختياري الناقص مش داخل قايمة النواقص');
ok(!cReq.missing_codes.some((k) => k === 'gps' || k === 'trailer_licence'), 'ولا داخل أكواد النواقص');
eq(cReq.items.filter((i) => i.state !== 'ok').length, 2, 'بس لسه ظاهرين كبندين مش متحققين في التفاصيل');
eq(cReq.badge.ar, 'موثق', 'الشارة على ٨٠٪ = موثق');

// سواق بالإجباري بس: ٢٥+٢٥+٢٠+١٥ = ٨٥
db.prepare('INSERT INTO drivers(code,name,national_id,license_no,license_exp,face_ref_approved) VALUES(?,?,?,?,?,?)').run('DR-REQ', 'سامي ٢', '29001011234567', 'L-2', future, '1');
const dReq = DS.compute('drivers', 'DR-REQ');
eq(dReq.score, 85, 'سواق بالإجباري كله = ٨٥٪ (٢٥+٢٥+٢٠+١٥) ÷ ١٠٠');
eq(dReq.missing.length, 0, 'ومفيش نواقص إجبارية');
eq(dReq.items.filter((i) => !i.req && i.state !== 'ok').length, 2, 'الجنائي والطبي لسه مش متحققين — اختياري');

// ---------- المسارات ----------
const mk = (p, method, role, party) => { const u = { id: 1, username: 'x', role, party }; let out = null; const send = (res, code, body) => { out = { code, body }; return true; }; return { ctx: { res: {}, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }), readBody: async () => ({}) }, get: () => out }; };
(async () => {
  let t = mk(['docscore', 'trucks', 'TR-1'], 'GET', 'admin'); ok(await DS.route(t.ctx), 'مسار /api/docscore/trucks/TR-1 بيرد'); eq(t.get().body.score, 75, 'المسار بيرجّع نفس النسبة');
  t = mk(['docscore', 'trucks', 'TR-1'], 'GET', 'portal', 'PT-1'); threw = null; try { await DS.route(t.ctx); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'العميل ممنوع من مسار الإدارة');
  t = mk(['docscore', 'client'], 'GET', 'portal', 'PT-1'); ok(await DS.route(t.ctx), 'مسار العميل /api/docscore/client بيرد'); eq(t.get().body.trucks.length, 1, 'العميل بيرجّع له عربيته');
  t = mk(['docscore', 'report'], 'GET', 'operations'); ok(await DS.route(t.ctx), 'مسار تقرير النواقص بيرد للتشغيل');
  t = mk(['docscore', 'summary'], 'GET', 'admin'); ok(await DS.route(t.ctx), 'مسار الملخص بيرد'); ok(t.get().body.kinds.trucks.total >= 2, 'الملخص بيعد العربيات');
  t = mk(['docscore', 'gate', 'trucks', 'TR-1'], 'GET', 'operations'); ok(await DS.route(t.ctx), 'مسار البوابة بيرد'); eq(t.get().body.ok, true, 'البوابة مفتوحة في المسار');
  console.log(fails ? `\nFAILED (${fails})` : '\nكل الاختبارات نجحت');
  process.exit(fails ? 1 : 0);
})();
