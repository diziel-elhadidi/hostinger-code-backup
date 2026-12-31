'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/uj-docs-inprocess.test.js — مستودع المستندات من غير سيرفر.
//   node test/uj-docs-inprocess.test.js
//
// ليه: `test/documents.test.js` القديم بيفتح سيرفر HTTP محلي، والاستضافة بتمنع الـloopback،
// فكان بيتخطى على كل بيئة عندنا (SKIP) — يعني الرفع والتصنيف وسياسة الميديا والصلاحيات
// مكانوش مغطيين بأي فحص بيشتغل فعلًا. الاختبار ده بينادي الموديول مباشرة بنفس العقد.
const path = require('node:path');
const fs = require('node:fs');
const { Readable } = require('node:stream');

const EXT = process.env.DATA_DIR || null;
const DIR = EXT || path.join(__dirname, '..', '.testdata-uj-docs-inprocess');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
    exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
      testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
      check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const DOCS = require('../documents');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const admin = { id: 1, username: 'adm-ip', role: 'admin', name: 'أدمن' };
const sales = { id: 2, username: 'sls-ip', role: 'sales', name: 'سيلز' };
const ops = { id: 3, username: 'ops-ip', role: 'operations', name: 'تشغيل' };

function mk(p, { method = 'GET', qs = '', body = null, user = admin, headers = {}, stream = null } = {}) {
  const h = Object.assign({}, headers);
  let req;
  if (stream) { req = stream; req.headers = h; req.socket = {}; req.connection = {}; }
  else req = { headers: h, socket: {}, connection: {} };
  const url = new URL('http://x/api/' + p.join('/') + (qs ? '?' + qs : ''));
  let out = null;
  const send = (res, code, payload) => { out = { code, body: payload }; return true; };
  return {
    ctx: { req, res: {}, url, p, method, u: user, send, readBody: async () => body || {},
      bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
      nf: () => Object.assign(new Error('غير موجود'), { status: 404 }), ip: '10.2.2.2' },
    get: () => out
  };
}

// كل ملف ببصمة مختلفة — الرفع بيمنع التكرار بالـsha، فملف متطابق بيرجع المستند القديم
const pdfOf = (tag) => Buffer.from('%PDF-1.4\n%' + tag + '\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n', 'latin1');
const pngOf = (tag) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(String(tag).padEnd(64, '0'))]);
function up(name, buf, { qs = '', headers = {}, user = admin } = {}) {
  const hh = Object.assign({ 'x-doc-name': encodeURIComponent(name), 'content-length': String(buf.length) }, headers);
  return mk(['documents', 'upload'], { method: 'POST', qs, user, headers: hh, stream: Readable.from([buf]) });
}

(async () => {
  // ---------- ١) الرفع والتصنيف ----------
  const u1 = up('فاتورة نوفمبر.pdf', pdfOf('inv-nov'));
  await DOCS.route(u1.ctx);
  eq(u1.get() && u1.get().code, 200, 'رفع PDF بيرد ٢٠٠', u1.get() && JSON.stringify(u1.get().body).slice(0, 160));
  const doc1 = u1.get().body.doc;
  ok(!!doc1 && !!doc1.id, 'الرد فيه المستند');
  eq(doc1.section, 'invoices', 'التصنيف الآلي حطّ الفاتورة في قسم الفواتير');
  eq(u1.get().body.forced, false, 'واتسجل إنه تصنيف آلي مش يدوي');
  eq(doc1.size, pdfOf('inv-nov').length, 'الحجم المسجّل = حجم الملف');

  // ---------- ٢) فرض القسم من الهيدر ----------
  const u2 = up('ورقة.pdf', pdfOf('official-1'), { headers: { 'x-doc-section': 'official' } });
  await DOCS.route(u2.ctx);
  eq(u2.get().body.doc.section, 'official', 'الهيدر x-doc-section فرض القسم');
  eq(u2.get().body.forced, true, 'واتسجل إن القسم مفروض');

  // ---------- ٢-ب) نفس الملف تاني = مش مستند جديد ----------
  const u2b = up('نسخة تانية.pdf', pdfOf('official-1'), { headers: { 'x-doc-section': 'contracts' } });
  await DOCS.route(u2b.ctx);
  eq(u2b.get().body.duplicate, true, 'نفس البايتات = مكرر، مش مستند جديد');
  eq(u2b.get().body.doc.id, u2.get().body.doc.id, 'وبيرجع نفس المستند القديم');
  eq(u2b.get().body.doc.section, 'official', 'والقسم القديم زي ما هو — الرفع التاني مش بينقل المستند');
  eq(u2b.get().body.section_unchanged, true, 'والرد بيقول صريح إن القسم ما اتغيّرش');
  eq(u2b.get().body.current_section, 'official', 'وبيقول القسم الحالي بالمفتاح');
  eq(u2b.get().body.current_section_title, 'الورق الرسمي', 'وبعنوانه العربي كمان للواجهة');
  const u2c = up('نفس القسم.pdf', pdfOf('official-1'), { headers: { 'x-doc-section': 'official' } });
  await DOCS.route(u2c.ctx);
  eq(u2c.get().body.duplicate, true, 'نفس الملف في نفس القسم = مكرر برضه');
  eq(u2c.get().body.section_unchanged, false, 'بس section_unchanged = false لأن مفيش طلب نقل');

  // ---------- ٣) سياسة الميديا: صورة من غير نقلة بره أقسام الشحنات ----------
  const u3 = up('صورة.png', pngOf('img-1'));
  await DOCS.route(u3.ctx);
  eq(u3.get() && u3.get().code, 422, 'صورة من غير نقلة بره أقسام الشحنات = ٤٢٢');
  eq(u3.get().body && u3.get().body.code, 'media_needs_shipment', 'وكود الخطأ بيقول السبب للواجهة');
  const u4 = up('صورة شحنة.png', pngOf('img-2'), { headers: { 'x-doc-section': 'shipment_photos' } });
  await DOCS.route(u4.ctx);
  eq(u4.get() && u4.get().code, 200, 'نفس الصورة في «صور الشحنة» = ٢٠٠');

  // ---------- ٤) اسم الملف إجباري ----------
  const u5 = mk(['documents', 'upload'], { method: 'POST', stream: Readable.from([pdfOf('no-name')]), headers: { 'content-length': '80' } });
  await DOCS.route(u5.ctx);
  eq(u5.get().code, 400, 'رفع من غير x-doc-name = ٤٠٠');

  // ---------- ٥) المراجعة: مش أي حد يعتمد ----------
  const rv1 = mk(['documents', String(doc1.id), 'review'], { method: 'POST', body: { decision: 'معتمد' }, user: sales });
  let threw = null; try { await DOCS.route(rv1.ctx); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'موظف مبيعات مايعتمدش مستند فاتورة (٤٠٣)');
  const rv2 = mk(['documents', String(doc1.id), 'review'], { method: 'POST', body: { decision: 'معتمد' }, user: admin });
  await DOCS.route(rv2.ctx);
  eq(rv2.get() && rv2.get().code, 200, 'الأدمن بيعتمد (٢٠٠)');
  eq(D.db.prepare('SELECT review FROM documents WHERE id=?').get(doc1.id).review, 'معتمد', 'الحالة اتسجلت في القاعدة');

  // ---------- ٦) سجل الوصول: الأدمن أو اللي رفع ----------
  const acc1 = mk(['documents', 'access'], { qs: 'doc_id=' + doc1.id, user: sales });
  threw = null; try { await DOCS.route(acc1.ctx); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'سجل وصول مستند مش بتاعه = ٤٠٣ للموظف التاني');
  const acc2 = mk(['documents', 'access'], { qs: 'doc_id=' + doc1.id, user: admin });
  await DOCS.route(acc2.ctx);
  eq(acc2.get() && acc2.get().code, 200, 'الأدمن بيقرا سجل الوصول (٢٠٠)');
  ok(Array.isArray(acc2.get().body.rows) && acc2.get().body.rows.length >= 1, 'وفيه صف واحد على الأقل');

  // ---------- ٧) المفضلة ----------
  const fav = mk(['documents', String(doc1.id), 'favorite'], { method: 'POST', user: sales });
  await DOCS.route(fav.ctx);
  ok(fav.get() && fav.get().code === 200, 'إضافة للمفضلة بترد ٢٠٠');
  const favList = mk(['documents'], { qs: 'fav=1&limit=50', user: sales });
  await DOCS.route(favList.ctx);
  ok((favList.get().body.rows || []).some((r) => r.id === doc1.id), 'والمستند ظاهر في قايمة المفضلة');

  // ---------- ٨) الحذف: أدمن بس ----------
  const del1 = mk(['documents', String(doc1.id)], { method: 'DELETE', user: ops });
  threw = null; try { await DOCS.route(del1.ctx); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'التشغيل مايقدرش يحذف (٤٠٣)');
  // ٢٥ ديسمبر ٢٠٢٦ (UJ-DOCS-02 · قرار المالك 110220055): الحذف العام مقفول — حتى مدير النظام.
  //   البديل المعتمد هو الأرشفة، فالتيست بقى بيثبت القفل + مسار الأرشفة بدل الحذف.
  const del2 = mk(['documents', String(doc1.id)], { method: 'DELETE', user: admin });
  threw = null; try { await DOCS.route(del2.ctx); } catch (e) { threw = e; }
  ok(threw && threw.status === 403 && /110220055/.test(String(threw.message)), 'الأدمن كمان مايقدرش يحذف — قرار المالك 110220055 (٤٠٣)');
  ok(!D.db.prepare('SELECT deleted_at FROM documents WHERE id=?').get(doc1.id).deleted_at, 'مفيش حذف ناعم — deleted_at فاضي');
  const arc = mk(['documents', String(doc1.id), 'archive'], { method: 'POST', user: admin });
  await DOCS.route(arc.ctx);
  eq(arc.get() && arc.get().code, 200, 'الأرشفة هي البديل — بترد ٢٠٠');
  ok(!!D.db.prepare('SELECT archived_at FROM documents WHERE id=?').get(doc1.id).archived_at, 'archived_at اتسجل');
  const after = mk(['documents'], { qs: 'limit=200' });
  await DOCS.route(after.ctx);
  ok(!(after.get().body.rows || []).some((r) => r.id === doc1.id), 'المستند المؤرشف مش ظاهر في القائمة');
  const arcList = mk(['documents'], { qs: 'archived=1&limit=200' });
  await DOCS.route(arcList.ctx);
  ok((arcList.get().body.rows || []).some((r) => r.id === doc1.id), 'وبيظهر في الأرشيف ?archived=1');

  // ---------- ٩) فلتر قسم مش مسموح ----------
  const badSec = mk(['documents'], { qs: 'section=media', user: sales });
  await DOCS.route(badSec.ctx);
  eq(badSec.get().code, 200, 'فلتر قسم مش مسموح بيرد ٢٠٠');
  ok(badSec.get().body.forbidden === true || (badSec.get().body.rows || []).length === 0, 'ومابيسرّبش صفوف من قسم مش مسموح');

  console.log(fail ? `\nFAILED (${fail})` : `\nALL PASS — ${pass} فحص`);
  if (OWN) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
