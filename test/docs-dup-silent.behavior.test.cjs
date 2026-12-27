'use strict';
// ============================================================================
// DOCS-DUP-SILENT — الرفع المكرر بيرد بالحقيقة: القسم ما اتغيّرش
//   العيب: رفع نفس الملف تاني مع طلب قسم مختلف كان بيرد {duplicate:true} بس،
//   فيبان كأن القسم اتنقل وهو مااتغيّرش.
//   الإصلاح: 6ab9b06d · الأب: 6ab9b06d^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('docsdup-');
const { Readable } = require('node:stream');
const DOCS = require('../documents');
let pass = 0, fail = 0;
const CODE = 'DOCS-DUP-SILENT';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : '')); } };
const u = { username: 'qa-adm', role: 'admin', name: 'ادمن' };
const upload = (buf, sec) => new Promise(async (resolve) => {
  const req = Readable.from([buf]);
  req.headers = { 'x-doc-name': encodeURIComponent('test-dup.pdf'), 'content-type': 'application/pdf', 'content-length': String(buf.length) };
  if (sec) req.headers['x-doc-section'] = sec;
  let out = null;
  try {
    await DOCS.route({ req, res: {}, u, send: (r, st, b) => { out = { st, b }; return true; }, ip: '127.0.0.1', url: new URL('http://x/api/documents/upload'), p: ['documents', 'upload'], method: 'POST', bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: () => { const e = new Error('nf'); e.status = 404; return e; } });
  } catch (e) { out = { err: e.message, status: e.status }; }
  resolve(out || {});
});
(async () => {
  try {
    const buf = Buffer.from('%PDF-1.4\n%dup-test\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
    const a = await upload(buf, null);
    const sec1 = a.b && a.b.doc && a.b.doc.section;
    ok('الرفع الأول نجح وقسم المستند معروف', a.st === 200 && !!sec1, { st: a.st, sec1 });
    const other = (DOCS.sections().map((s) => s.key).find((k) => k !== sec1)) || 'official';
    const b = await upload(buf, other);
    const body = (b.b || {});
    ok('الرفع التاني بيرد duplicate', body.duplicate === true, body.duplicate);
    ok('وبيقول القسم الحالي', body.current_section === sec1, { current_section: body.current_section, sec1 });
    ok('وبيقول إن القسم ما اتغيّرش', body.section_unchanged === true, body.section_unchanged);
    ok('والمستند فضل في قسمه الأول', body.doc && body.doc.section === sec1, body.doc && body.doc.section);
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
