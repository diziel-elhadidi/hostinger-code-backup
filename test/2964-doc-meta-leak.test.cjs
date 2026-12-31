'use strict';
// test/2964-doc-meta-leak.test.cjs — تسريب بيانات وصفية لمستند خارج نطاق صلاحية المستخدم (2964 DOC-META-LEAK)
// الفحص سلوكي على مسار البحث العام (list.js → search): بنعمل مستودع فيه قسم «الورق الرسمي» (مش من حق
// المبيعات) وقسم «العقود» (من حق المبيعات)، وبندوّر كمستخدم مبيعات على اسم مستند رسمي سري.
//   - الاسم/القسم/الوسوم/رقم النقلة ممنوع يظهروا للمبيعات.
//   - مستند العقود (من حقه) لازم يظهر — ده ضابط التيست إن الفلتر مش بيقفل كل حاجة.
//   - الأدمن لازم يشوف الاتنين.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-2964-doc-meta');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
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
const LIST = require('../list');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const nowIso = new Date().toISOString();
let seq = 0;
function seed(section, name, tags, shipment) {
  seq++;
  D.db.prepare('INSERT INTO documents(code,name,mime,ext,kind,size,stored,section,visible_roles,uploaded_by,uploaded_at,tags,shipment_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('DOC2964-' + seq, name, 'application/pdf', '.pdf', 'pdf', 100, 'stored-' + seq, section, '', 'adm', nowIso, tags || '', shipment || '');
  return 'DOC2964-' + seq;
}

const M = { entities: {} };
const comp = { R: {} };
const docsGroup = (u, q) => {
  const r = LIST.search(u, q, comp, M);
  return ((r.groups || []).find((g) => g.entity === 'documents') || {}).rows || [];
};

(async () => {
  // الأقسام الافتراضية لازم تكون متبنية
  DOCS.sections();
  const officialRoles = String((DOCS.sections().find((s) => s.key === 'official') || {}).roles || '');
  const contractRoles = String((DOCS.sections().find((s) => s.key === 'contracts') || {}).roles || '');
  ok(!officialRoles.split(',').includes('sales'), 'قسم «الورق الرسمي» مش من حق المبيعات (شرط التيست)', officialRoles);
  ok(contractRoles.split(',').includes('sales'), 'قسم «العقود» من حق المبيعات (ضابط التيست)', contractRoles);

  const secretCode = seed('official', 'قرار تعيين سري 2964.pdf', 'official-secret', 'OP-2026-999001');
  const okCode = seed('contracts', 'عقد عميل 2964.pdf', 'contracts-ok', '');

  const sales = { id: 5, username: 'sales-2964', role: 'sales', name: 'مبيعات' };
  const admin = { id: 1, username: 'adm-2964', role: 'admin', name: 'أدمن' };

  // ١) مبيعات بيدوّر على المستند الرسمي السري
  const s1 = docsGroup(sales, '2964');
  const names1 = s1.map((r) => r.title);
  ok(!names1.some((n) => /قرار تعيين سري/.test(String(n))), 'المبيعات مابيشوفش اسم مستند الورق الرسمي', JSON.stringify(names1));
  ok(!s1.some((r) => String(r.sub || '').includes('official')), 'ولا القسم ولا رقم النقلة بيتسرّبوا', JSON.stringify(s1.map((r) => r.sub)));
  ok(!JSON.stringify(s1).includes('OP-2026-999001'), 'رقم النقلة بتاع المستند الرسمي مش ظاهر');
  ok(!JSON.stringify(s1).includes('official-secret'), 'وسم المستند الرسمي مش ظاهر');

  // ٢) ضابط: مستند العقود لازم يظهر للمبيعات
  ok(s1.some((r) => /عقد عميل 2964/.test(String(r.title))), 'مستند العقود (من حقه) ظاهر للمبيعات', JSON.stringify(names1));

  // ٣) الأدمن لسه بيشوف الاتنين
  const a1 = docsGroup(admin, '2964');
  ok(a1.some((r) => /قرار تعيين سري/.test(String(r.title))), 'الأدمن بيشوف المستند الرسمي', JSON.stringify(a1.map((r) => r.title)));

  // ٤) البحث بالكود نفسه برضه محصور
  const s2 = docsGroup(sales, secretCode);
  ok(!s2.length, 'البحث بكود المستند الرسمي مابيرجّعش حاجة للمبيعات', JSON.stringify(s2));


  // ٥) توكن وكيل مقيّد بقسم: البحث بالكلمة نفسها مابيرجّعش حاجة من بره نطاقه
  const tk = (await (async () => {
    const req = { headers: {}, socket: {}, connection: {} };
    const url = new URL('http://x/api/documents/tokens');
    let out = null;
    const send = (res, code, payload) => { out = { code, body: payload }; return true; };
    await DOCS.route({ req, res: {}, url, p: ['documents', 'tokens'], method: 'POST', u: admin, send, readBody: async () => ({ name: 'وكيل 2964', sections: ['shipment_photos'] }), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: () => Object.assign(new Error('x'), { status: 404 }), ip: '10.1.1.1' });
    return out && out.body && out.body.token;
  })());
  ok(!!tk, 'توكن الوكيل اتعمل');
  const mkCtx = (p, qs) => {
    const req = { headers: { authorization: 'Bearer ' + tk }, socket: {}, connection: {} };
    const url = new URL('http://x/api/' + p.join('/') + (qs ? '?' + qs : ''));
    let out = null;
    const send = (res, code, payload) => { out = { code, body: payload }; return true; };
    return { ctx: { req, res: {}, url, p, method: 'GET', u: null, send, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: () => Object.assign(new Error('x'), { status: 404 }), ip: '10.1.1.1' }, get: () => out };
  };
  const tq = mkCtx(['docs-api', 'search'], 'q=' + encodeURIComponent('قرار تعيين سري') + '&limit=200');
  await DOCS.agentRoute(tq.ctx);
  const tqb = tq.get().body || {};
  ok((tqb.total || 0) === 0 && !(tqb.rows || []).length, 'بحث التوكن بالكلمة مابيرجّعش مستند بره نطاقه', JSON.stringify({ total: tqb.total, n: (tqb.rows || []).length }));
  ok(!JSON.stringify(tqb).includes('قرار تعيين سري'), 'اسم المستند مش في رد التوكن');

  console.log((fail ? 'FAIL ' : 'ALL PASS — ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
