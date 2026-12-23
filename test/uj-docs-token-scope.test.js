'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/uj-docs-token-scope.test.js — نطاق توكن الوكلاء في مستودع المستندات.
//   node test/uj-docs-token-scope.test.js
// البند: توكن مقيّد بأقسام لازم يشوف نطاقه بس — في الصفوف، وفي العدّاد، وفي الأرقام الوصفية (حجم/وسوم/مفضلة).
// الاختبار ده بينادي الموديول مباشرة (مفيش سيرفر ولا loopback) — عشان يشتغل على أي بيئة.
const path = require('node:path');
const fs = require('node:fs');

const EXT = process.env.DATA_DIR || null;
const DIR = EXT || path.join(__dirname, '..', '.testdata-uj-docs-token-scope');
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
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

// ---------- كونتكست وهمي: بنادي الموديول مباشرة ----------
function mk(p, { method = 'GET', qs = '', body = null, user = null, headers = {} } = {}) {
  const req = { headers: Object.assign({}, headers), socket: {}, connection: {} };
  const url = new URL('http://x/api/' + p.join('/') + (qs ? '?' + qs : ''));
  let out = null;
  const send = (res, code, payload) => { out = { code, body: payload }; return true; };
  const ctx = {
    req, res: {}, url, p, method, u: user, send,
    readBody: async () => body || {},
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: () => Object.assign(new Error('غير موجود'), { status: 404 }),
    ip: '10.1.1.1'
  };
  return { ctx, get: () => out };
}

const admin = { id: 1, username: 'adm-tok', role: 'admin', name: 'أدمن' };
const nowIso = new Date().toISOString();
let seq = 0;
function seed(section, name, size, tags) {
  seq++;
  const r = D.db.prepare('INSERT INTO documents(code,name,mime,ext,kind,size,stored,section,visible_roles,uploaded_by,uploaded_at,tags) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('DOC-' + seq, name, 'application/pdf', '.pdf', 'pdf', size, 'stored-' + seq, section, '', 'adm-tok', nowIso, tags || '');
  return Number(r.lastInsertRowid);
}

(async () => {
  // ---------- ١) توكن مقيّد بقسم واحد ----------
  const t = mk(['documents', 'tokens'], { method: 'POST', body: { name: 'وكيل الصور', sections: ['shipment_photos'] }, user: admin });
  await DOCS.route(t.ctx);
  const raw = t.get() && t.get().body && t.get().body.token;
  ok(!!raw, 'توكن بنطاق shipment_photos اتعمل', t.get() && JSON.stringify(t.get().body).slice(0, 120));
  eq(t.get().body.sections, 'shipment_photos', 'التوكن اتسجل بقسم واحد بس');

  const auth = { authorization: 'Bearer ' + raw };

  // ---------- ٢) بيانات: ١٠ في النطاق + ٣ بره النطاق ----------
  const inIds = [];
  for (let i = 1; i <= 10; i++) inIds.push(seed('shipment_photos', 'صورة شحنة ' + i + '.pdf', 100, 'photos-tag'));
  const outIds = [];
  for (let i = 1; i <= 3; i++) outIds.push(seed('contracts', 'عقد سري ' + i + '.pdf', 5000, 'contract-secret'));

  // ---------- ٣) مستند بره النطاق = ٤٠٣ ----------
  const d1 = mk(['docs-api', 'doc', String(outIds[0])], { headers: auth });
  await DOCS.agentRoute(d1.ctx);
  eq(d1.get().code, 403, 'doc/<id> لمستند في contracts = ٤٠٣');

  // ---------- ٤) البحث مابيرجّعش حاجة من بره النطاق ----------
  const s1 = mk(['docs-api', 'search'], { qs: 'limit=200', headers: auth });
  await DOCS.agentRoute(s1.ctx);
  const rows1 = (s1.get().body && s1.get().body.rows) || [];
  ok(rows1.length === 10, 'البحث بيرجّع الـ١٠ اللي في النطاق بس', 'طلع ' + rows1.length);
  ok(rows1.every((r) => r.section === 'shipment_photos'), 'كل صف من القسم المسموح');
  ok(!rows1.some((r) => /عقد سري/.test(r.name)), 'ولا مستند واحد من العقود ظهر');

  // ---------- ٥) الأرقام الوصفية على النطاق مش على المستودع ----------
  eq(s1.get().body.total, 10, 'total = ١٠ (عدد المطابق الحقيقي)');
  eq(s1.get().body.total_size, 1000, 'total_size = ١٠٠٠ (١٠×١٠٠) مش ١٦٠٠٠');
  const tagNames = ((s1.get().body.tags) || []).map((x) => x.tag);
  ok(!tagNames.includes('contract-secret'), 'وسم العقود مابيتسرّبش', JSON.stringify(tagNames));
  ok(tagNames.includes('photos-tag'), 'وسم القسم المسموح ظاهر');
  eq(s1.get().body.favorites, 0, 'المفضلة بتتحسب على النطاق (مفيش مفضلة = ٠)');
  const secKeys = ((s1.get().body.sections) || []).map((x) => x.key);
  ok(secKeys.length === 1 && secKeys[0] === 'shipment_photos', 'قايمة الأقسام = قسم واحد بس', JSON.stringify(secKeys));

  // ---------- ٦) الترقيم بعد الفلترة ----------
  const p1 = mk(['docs-api', 'search'], { qs: 'limit=3&offset=0&sort=new', headers: auth });
  await DOCS.agentRoute(p1.ctx);
  const page1 = (p1.get().body.rows) || [];
  eq(page1.length, 3, 'الصفحة الأولى = ٣ صفوف');
  eq(p1.get().body.total, 10, 'وtotal لسه ١٠ — مش طول الصفحة');
  const p2 = mk(['docs-api', 'search'], { qs: 'limit=3&offset=3&sort=new', headers: auth });
  await DOCS.agentRoute(p2.ctx);
  const page2 = (p2.get().body.rows) || [];
  eq(page2.length, 3, 'الصفحة التانية = ٣ صفوف');
  const ids1 = page1.map((r) => r.id), ids2 = page2.map((r) => r.id);
  ok(ids2.length > 0 && !ids2.some((id) => ids1.includes(id)), 'offset=3 بيرجّع غير اللي في الصفحة الأولى — مش فاضي ومش مكرر');
  const seen = new Set();
  for (let off = 0; off < 12; off += 3) {
    const px = mk(['docs-api', 'search'], { qs: 'limit=3&offset=' + off + '&sort=new', headers: auth });
    await DOCS.agentRoute(px.ctx);
    for (const r of (px.get().body.rows || [])) seen.add(r.id);
  }
  eq(seen.size, 10, 'لفّ الصفحات كلها بيجيب الـ١٠ كلهم مرة واحدة');

  // ---------- ٧) الـlist زي الـsearch ----------
  const l1 = mk(['docs-api', 'list'], { qs: 'limit=200', headers: auth });
  await DOCS.agentRoute(l1.ctx);
  eq(((l1.get().body.rows) || []).length, 10, 'list كمان محصور في النطاق');
  eq(l1.get().body.total_size, 1000, 'list: الحجم على النطاق');

  // ---------- ٨) التوكن العام (all) لسه شايف كل حاجة ----------
  const t2 = mk(['documents', 'tokens'], { method: 'POST', body: { name: 'وكيل كامل' }, user: admin });
  await DOCS.route(t2.ctx);
  const all = mk(['docs-api', 'search'], { qs: 'limit=200', headers: { authorization: 'Bearer ' + t2.get().body.token } });
  await DOCS.agentRoute(all.ctx);
  eq(((all.get().body.rows) || []).length, 13, 'توكن «all» بيشوف الـ١٣ كلهم');

  // ---------- ٩) تصحيح قسم مستند (PATCH) — المسار موجود ومحروس ----------
  const otherId = seed('other', 'مستند اتصنّف غلط.pdf', 200, '');
  const pt = mk(['documents', String(otherId)], { method: 'PATCH', body: { section: 'contracts' }, user: admin });
  await DOCS.route(pt.ctx);
  eq(pt.get() && pt.get().code, 200, 'PATCH قسم المستند بيرد ٢٠٠');
  eq(D.db.prepare('SELECT section FROM documents WHERE id=?').get(otherId).section, 'contracts', 'القسم اتغيّر فعلاً في القاعدة');
  eq(D.db.prepare('SELECT section_by FROM documents WHERE id=?').get(otherId).section_by, 'user', 'واتسجل إن التصنيف بيد المستخدم');

  // موظف مالوش صلاحية رفع في القسم ماينفعش يغيّر القسم ليه
  const sales = { id: 2, username: 'sls1', role: 'sales', name: 'مبيعات' };
  const pt2 = mk(['documents', String(otherId)], { method: 'PATCH', body: { section: 'contracts' }, user: sales });
  let threw = null;
  try { await DOCS.route(pt2.ctx); } catch (e) { threw = e; }
  ok(threw && threw.status === 403, 'موظف مبيعات مايقدرش يحط مستند في العقود (٤٠٣)');

  // ---------- ٩-ب) الرفع: ?section= بيتقرا، والهيدر له الأولوية ----------
  const { Readable } = require('node:stream');
  const pdf = () => Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n', 'latin1');
  const up = (qs, headers) => {
    const m = mk(['documents', 'upload'], { method: 'POST', qs, user: admin,
      headers: Object.assign({ 'x-doc-name': encodeURIComponent('ورقة.pdf'), 'content-length': String(pdf().length) }, headers || {}) });
    const stream = Readable.from([pdf()]);
    stream.headers = m.ctx.req.headers; stream.socket = {}; stream.connection = {};
    m.ctx.req = stream;
    return m;
  };
  const uq = up('section=contracts');
  await DOCS.route(uq.ctx);
  eq(uq.get() && uq.get().code, 200, 'الرفع بـ ?section=contracts بيرد ٢٠٠', uq.get() && JSON.stringify(uq.get().body).slice(0, 160));
  eq(uq.get().body.doc.section, 'contracts', '?section= اتحترم — المستند نزل في العقود');
  ok(uq.get().body.forced === true, 'واتسجل إن القسم مفروض مش مصنّف آلي');
  const uh = up('section=shipment_photos', { 'x-doc-section': 'contracts' });
  await DOCS.route(uh.ctx);
  eq(uh.get().body.doc.section, 'contracts', 'الهيدر له الأولوية على ?section=');

  // ---------- ١٠) التوكن الملغي ----------
  const tokId = D.db.prepare('SELECT id FROM docstore_tokens ORDER BY id DESC LIMIT 1').get().id;
  await DOCS.route(mk(['documents', 'tokens', String(tokId)], { method: 'DELETE', user: admin }).ctx);
  const dead = mk(['docs-api', 'search'], { headers: { authorization: 'Bearer ' + t2.get().body.token } });
  await DOCS.agentRoute(dead.ctx);
  eq(dead.get().code, 401, 'التوكن الملغي بيرفض (٤٠١)');

  console.log(fail ? `\nFAILED (${fail})` : `\nALL PASS — ${pass} فحص`);
  if (OWN) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
