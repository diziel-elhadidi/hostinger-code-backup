'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/uj-docs-paging.test.js — عقد الترقيم في مستودع المستندات، من ناحية اللي الواجهة بتطلبه.
//   node test/uj-docs-paging.test.js
//
// ليه الاختبار ده: `total` كان بيرجع طول الصفحة، وبقى بيرجع عدد النتائج الحقيقي.
// أي واجهة بتقرا `total` عشان تعرف «فيه صفحة تانية ولا لأ» لازم تلاقي هنا العقد الصح:
//   limit/offset بيتطبقوا على نفس المجموعة المفلترة، و total ثابت مهما اتحركت الصفحة.
//
// ملاحظة صريحة (فجوة معروفة): `public/documents.js` بيطلب `limit=120` وبيبعتش `offset` خالص،
// يعني مفيش «المزيد» في الشاشة — اللي بيحصل إن المستخدم بيشوف أول ١٢٠ بس. العقد هنا جاهز
// للزرار ده، لكن الزرار نفسه مش متعمل.
const path = require('node:path');
const fs = require('node:fs');

const EXT = process.env.DATA_DIR || null;
const DIR = EXT || path.join(__dirname, '..', '.testdata-uj-docs-paging');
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

const admin = { id: 1, username: 'adm-pg', role: 'admin', name: 'أدمن' };
function mkList(qs) {
  const req = { headers: {}, socket: {}, connection: {} };
  const url = new URL('http://x/api/documents' + (qs ? '?' + qs : ''));
  let out = null;
  const send = (res, code, payload) => { out = { code, body: payload }; return true; };
  return {
    ctx: { req, res: {}, url, p: ['documents'], method: 'GET', u: admin, send, readBody: async () => ({}),
      bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
      nf: () => Object.assign(new Error('nf'), { status: 404 }), ip: '10.1.1.1' },
    get: () => out
  };
}

// ---------- بيانات: ١٣٠ مستند في قسم واحد + ٧ في قسم تاني ----------
const nowIso = new Date().toISOString();
const ins = D.db.prepare('INSERT INTO documents(code,name,mime,ext,kind,size,stored,section,visible_roles,uploaded_by,uploaded_at,tags) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
for (let i = 1; i <= 130; i++) ins.run('PG-' + i, 'مستند ' + String(i).padStart(3, '0') + '.pdf', 'application/pdf', '.pdf', 'pdf', 10, 's-pg-' + i, 'invoices', '', 'adm-pg', nowIso, 'paging');
for (let i = 1; i <= 7; i++) ins.run('PGX-' + i, 'عقد ' + i + '.pdf', 'application/pdf', '.pdf', 'pdf', 10, 's-pgx-' + i, 'contracts', '', 'adm-pg', nowIso, '');

(async () => {
  // ---------- ١) نفس اللي الواجهة بتطلبه دلوقتي: limit=120 بلا offset ----------
  const a = mkList('limit=120&sort=new');
  await DOCS.route(a.ctx);
  const A = a.get().body;
  eq(A.rows.length, 120, 'الصفحة الأولى = ١٢٠ صف (زي ما الواجهة بتطلب)');
  eq(A.total, 137, 'total = ١٣٧ — عدد النتائج الحقيقي مش طول الصفحة');
  ok(A.total > A.rows.length, 'وده اللي بيخلّي «فيه المزيد» سؤال ليه معنى');

  // ---------- ٢) الصفحة التانية: offset=120 ----------
  const b = mkList('limit=120&offset=120&sort=new');
  await DOCS.route(b.ctx);
  const B = b.get().body;
  eq(B.rows.length, 17, 'الصفحة التانية = ١٧ صف (١٣٠ + ٧ − ١٢٠)');
  eq(B.total, 137, 'total لسه ١٣٧ في الصفحة التانية — مش بيتغيّر مع الترقيم');
  const idsA = A.rows.map((r) => r.id), idsB = B.rows.map((r) => r.id);
  ok(!idsB.some((id) => idsA.includes(id)), 'مفيش صف متكرر بين الصفحتين');

  // ---------- ٣) لف كل الصفحات: كل مستند بيظهر مرة واحدة ----------
  const seen = new Set();
  for (let off = 0; off < 200; off += 40) {
    const px = mkList('limit=40&offset=' + off + '&sort=new');
    await DOCS.route(px.ctx);
    eq(px.get().body.total, 137, `total ثابت عند offset=${off}`);
    for (const r of px.get().body.rows) seen.add(r.id);
  }
  eq(seen.size, 137, 'لف الصفحات جاب الـ١٣٧ كلهم مرة واحدة بالظبط');

  // ---------- ٤) الترقيم مع فلتر: العدّاد بيتحسب بعد الفلترة ----------
  const f1 = mkList('section=invoices&limit=120&sort=new');
  await DOCS.route(f1.ctx);
  eq(f1.get().body.rows.length, 120, 'فلتر قسم + الصفحة الأولى = ١٢٠');
  eq(f1.get().body.total, 130, 'total للقسم المفلتر = ١٣٠');
  const f2 = mkList('section=invoices&limit=120&offset=120&sort=new');
  await DOCS.route(f2.ctx);
  eq(f2.get().body.rows.length, 10, 'الصفحة التانية للقسم = ١٠');
  ok(f2.get().body.rows.every((r) => r.section === 'invoices'), 'كل صف في الصفحة التانية من نفس القسم');

  // ---------- ٥) بحث نصي + ترقيم ----------
  const q1 = mkList('q=عقد&limit=5&sort=new');
  await DOCS.route(q1.ctx);
  eq(q1.get().body.rows.length, 5, 'بحث نصي: الصفحة الأولى = ٥');
  eq(q1.get().body.total, 7, 'و total للبحث = ٧');
  const q2 = mkList('q=عقد&limit=5&offset=5&sort=new');
  await DOCS.route(q2.ctx);
  eq(q2.get().body.rows.length, 2, 'والصفحة التانية للبحث = ٢');

  // ---------- ٦) الترتيب حاسم: كل الأنواع، بمفاتيح ترتيب متطابقة ----------
  // ٢٥ مستند بنفس uploaded_at ونفس size ونفس الاسم — أسوأ حالة للترقيم
  const ins2 = D.db.prepare('INSERT INTO documents(code,name,mime,ext,kind,size,stored,section,visible_roles,uploaded_by,uploaded_at,tags) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
  for (let i = 1; i <= 25; i++) ins2.run('EQ-' + i, 'نفس الاسم.pdf', 'application/pdf', '.pdf', 'pdf', 777, 's-eq-' + i, 'pod', '', 'adm-pg', '2026-12-01T00:00:00.000Z', '');
  for (const sort of ['new', 'old', 'name', 'size']) {
    const got = [];
    for (let off = 0; off < 40; off += 5) {
      const px = mkList('section=pod&sort=' + sort + '&limit=5&offset=' + off);
      await DOCS.route(px.ctx);
      eq(px.get().body.total, 25, `ترتيب ${sort}: total=٢٥ عند offset=${off}`);
      for (const r of px.get().body.rows) got.push(r.id);
    }
    eq(got.length, 25, `ترتيب ${sort}: ٥ صفحات × ٥ = ٢٥ صف`);
    eq(new Set(got).size, 25, `ترتيب ${sort}: مفيش صف متكرر ومفيش صف ضايع بين الصفحات`);
  }

  // ---------- ٧) آخر الصفحة: offset بعد النهاية ----------
  const z = mkList('limit=120&offset=500&sort=new');
  await DOCS.route(z.ctx);
  eq(z.get().body.rows.length, 0, 'offset بعد النهاية = صفر صفوف (مش خطأ)');
  eq(z.get().body.total, 162, 'و total لسه صح (١٣٧ + ٢٥ اللي اتضافوا في اختبار الترتيب)');

  console.log(fail ? `\nFAILED (${fail})` : `\nALL PASS — ${pass} فحص`);
  if (OWN) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
