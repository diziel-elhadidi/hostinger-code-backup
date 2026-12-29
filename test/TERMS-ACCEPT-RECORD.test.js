'use strict';
// ============================================================================
// test/TERMS-ACCEPT-RECORD.test.js — البند: TERMS-ACCEPT-RECORD (صف ٢٩٢٨)
//   «الموافقة على الشروط مش بتتسجل في أي مكان» — الجمهور: عميل.
//   الحقيقة في الكود: الموافقة كانت بتتكتب في terms_accept فعلاً، بس (١) من غير الدور (kind)،
//   و(٢) مفيش أي حاجة بتقرا الجدول — فمكانش فيه دليل تقدر تشوفه أو تتحقق منه.
//   المطلوب: كل مسار موافقة يسجّل (المستخدم · النسخة · الدور · المصدر · IP · الوقت)،
//   والسجل يبقى مقروء: للإدارة (الكل) وللطرف نفسه (بتاعه بس).
//   node test/TERMS-ACCEPT-RECORD.test.js
// ============================================================================
const N = require('./_named')('TERMS-ACCEPT-RECORD');
const D = N.boot();
const OB = N.req('onboard');
const P = N.req('portal');
const db = D.db;

const mkRes = () => ({ code: null, body: '', writeHead(c) { this.code = c; }, end(b) { if (b) this.body += b; } });
const send = (res, c, o) => { res.writeHead(c); res.end(JSON.stringify(o)); };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const call = async (p, method, u, body, ip, qs) => {
  const res = mkRes();
  const out = await OB.route({ req: { headers: {} }, res, url: new URL('http://x/api/' + p.join('/') + (qs ? '?' + qs : '')), p, method, u, send, readBody: async () => body || {}, bad, forbid, nf, ip: ip || '203.0.113.7' });
  return { handled: out, status: res.code, body: res.body ? JSON.parse(res.body) : null };
};

(async () => {
try {
  const cols = db.prepare('PRAGMA table_info(terms_accept)').all().map((c) => c.name);
  N.ok(cols.includes('kind'), '١) جدول الموافقات فيه عمود الدور (kind)', cols);

  db.prepare("INSERT INTO users(username,name,role,active,is_test,terms_need) VALUES(?,?,?,?,?,?)").run('tcli1', 'عميل أ', 'client', 1, 0, 1);
  db.prepare("INSERT INTO users(username,name,role,active,is_test,terms_need) VALUES(?,?,?,?,?,?)").run('tcli2', 'عميل ب', 'client', 1, 0, 1);
  db.prepare("INSERT INTO users(username,name,role,active,is_test,terms_need) VALUES(?,?,?,?,?,?)").run('tadm', 'أدمن', 'admin', 1, 0, 0);
  const u1 = db.prepare("SELECT * FROM users WHERE username='tcli1'").get();
  const u2 = db.prepare("SELECT * FROM users WHERE username='tcli2'").get();
  const adm = db.prepare("SELECT * FROM users WHERE username='tadm'").get();

  // ١) الموافقة من أول دخول بتتسجل بكل حقولها
  const r1 = await call(['terms', 'accept'], 'POST', u1, { accept: true, source: 'first-login' });
  N.ok(r1.handled === true && r1.status === 200, '٢) مسار الموافقة بيرد ٢٠٠');
  const row1 = db.prepare('SELECT * FROM terms_accept WHERE user_id=? ORDER BY id DESC LIMIT 1').get(u1.id);
  N.ok(!!row1, '٣) الموافقة اتسجلت في الجدول');
  N.ok(row1 && row1.version === OB.TERMS_VERSION, '٤) النسخة متسجلة', row1 && row1.version);
  N.ok(row1 && row1.kind === 'client', '٥) الدور (عميل) متسجل', row1 && row1.kind);
  N.ok(row1 && row1.source === 'first-login', '٦) المصدر متسجل', row1 && row1.source);
  N.ok(row1 && row1.ip === '203.0.113.7', '٧) الـIP متسجل', row1 && row1.ip);
  N.ok(row1 && !!row1.accepted_at, '٨) الوقت متسجل', row1 && row1.accepted_at);
  N.ok(db.prepare('SELECT terms_need FROM users WHERE id=?').get(u1.id).terms_need === 0, '٩) علامة «محتاج موافقة» اتشالت');
  const aud = db.prepare("SELECT detail FROM audit WHERE action='terms_accept' AND code='tcli1' ORDER BY id DESC LIMIT 1").get();
  N.ok(!!aud && /2026-12-19/.test(aud.detail), '١٠) التدقيق فيه نسخة الشروط', aud && aud.detail);

  // ٢) من غير موافقة صريحة: مفيش تسجيل
  let rej = null;
  try { await call(['terms', 'accept'], 'POST', u2, { accept: false }); } catch (e) { rej = e; }
  N.ok(!!rej, '١١) accept:false مرفوض');
  N.ok(!db.prepare('SELECT 1 FROM terms_accept WHERE user_id=?').get(u2.id), '١٢) ومفيش صف اتكتب');

  // ٣) الطرف بيشوف سجله هو بس
  const mine1 = await call(['terms', 'mine'], 'GET', u1);
  N.ok(mine1.status === 200 && mine1.body.accepts.length === 1 && mine1.body.accepts[0].kind === 'client', '١٣) المستخدم بيشوف موافقته', mine1.body && mine1.body.accepts);
  N.ok(mine1.body.current_version === OB.TERMS_VERSION && mine1.body.need === false, '١٤) الرد فيه النسخة الحالية وحالة الاحتياج');
  const mine2 = await call(['terms', 'mine'], 'GET', u2);
  N.ok(mine2.status === 200 && mine2.body && mine2.body.accepts.length === 0, '١٥) اللي ماعندوش موافقة بيشوف قايمة فاضية', { status: mine2.status, body: mine2.body });

  // ٤) الإدارة بتشوف الكل وبتفلتر
  const all = await call(['terms', 'accepts'], 'GET', adm);
  N.ok(all.status === 200 && all.body.accepts.length >= 1, '١٦) الإدارة بتشوف السجل كله', all.body && all.body.accepts.length);
  N.ok(all.body.accepts[0].username === 'tcli1', '١٧) السجل مربوط باسم المستخدم', all.body && all.body.accepts[0]);
  const byUser = await call(['terms', 'accepts'], 'GET', adm, null, null, 'user=tcli1');
  N.ok(byUser.body.accepts.length === 1 && byUser.body.accepts.every((x) => x.username === 'tcli1'), '١٨) الفلترة بالمستخدم شغالة');
  const byKind = await call(['terms', 'accepts'], 'GET', adm, null, null, 'kind=client');
  N.ok(byKind.body.accepts.length >= 1 && byKind.body.accepts.every((x) => x.kind === 'client'), '١٩) الفلترة بالدور شغالة');

  // ٤ب) بوابة العميل: /api/portal/terms/accept (كان بيرد ٤٠٤) و/app/me فيه حالة الشروط
  db.prepare("INSERT INTO parties(code,name,type,phone,is_test) VALUES(?,?,?,?,?)").run('PT-TC1', 'عميل البوابة', 'client', '0100', 0);
  db.prepare("INSERT INTO users(username,name,role,active,is_test,terms_need,party) VALUES(?,?,?,?,?,?,?)").run('tpcl', 'عميل بوابة', 'portal', 1, 0, 1, 'PT-TC1');
  const pu = db.prepare("SELECT * FROM users WHERE username='tpcl'").get();
  const portalCall = async (p2, method, body, qs) => {
    const res = mkRes();
    const out = await P.route({ req: { headers: {}, url: '/api/portal/' + p2.join('/') }, res, url: new URL('http://x/api/portal/' + p2.join('/') + (qs ? '?' + qs : '')), p: ['portal'].concat(p2), method, u: pu, send, readBody: async () => body || {}, bad, forbid, nf, ip: '198.51.100.9' });
    return { handled: out, status: res.code, body: res.body ? JSON.parse(res.body) : null };
  };
  const pr = await portalCall(['terms', 'accept'], 'POST', { accept: true, source: 'portal-app' });
  N.ok(pr.handled === true && pr.status === 200 && pr.body.ok === true, '٢١) /api/portal/terms/accept بيرد ٢٠٠ (كان ٤٠٤)', pr);
  const prow = db.prepare('SELECT * FROM terms_accept WHERE user_id=? ORDER BY id DESC LIMIT 1').get(pu.id);
  N.ok(!!prow && prow.version === OB.TERMS_VERSION && prow.kind === 'client' && prow.source === 'portal-app', '٢٢) موافقة البوابة اتسجلت بالنسخة والدور والمصدر', prow);
  N.ok(db.prepare('SELECT terms_need FROM users WHERE id=?').get(pu.id).terms_need === 0, '٢٣) علامة «محتاج موافقة» اتشالت لحساب البوابة');
  let prBad = null;
  try { await portalCall(['terms', 'accept'], 'POST', { accept: false }); } catch (e) { prBad = e; }
  N.ok(!!prBad && prBad.status === 400, '٢٤) موافقة غير صريحة على البوابة مرفوضة');
  const me = await portalCall(['me'], 'GET');
  N.ok(me.status === 200 && me.body.terms && me.body.terms.version === OB.TERMS_VERSION, '٢٥) /api/portal/me بيرجّع حالة الشروط', me.body && me.body.terms);
  N.ok(me.body.terms.needed === false && me.body.terms.accepted_version === OB.TERMS_VERSION, '٢٦) الحالة: مش محتاج موافقة والنسخة المقبولة هي الحالية', me.body && me.body.terms);

  // ٥) غير الإدارة مايشوفش سجل الناس
  let fbd = null;
  try { await call(['terms', 'accepts'], 'GET', u1); } catch (e) { fbd = e; }
  N.ok(!!fbd && fbd.status === 403, '٢٠) سجل الموافقات للإدارة بس');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
})();
