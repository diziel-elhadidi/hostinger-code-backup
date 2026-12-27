'use strict';
// test/documents.test.js — مستودع المستندات: صفر سيرفر HTTP، نداء مباشر للموديول.
// 2026-12-22 (أمر main): كان بيشغّل سيرفر ويضرب 127.0.0.1 فبيتخطى في أي بيئة بتمنع loopback.
//   النسخة دي بتنادي documents.route(ctx) و documents.agentRoute(ctx) على طول — نفس الفحوص، مفيش شبكة.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const DIR = path.join(os.homedir(), '.dz-doctest-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Dc!pass1234'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
function stub(rel, ex) { try { const r = require.resolve(rel); require.cache[r] = { id: r, filename: r, loaded: true, exports: ex }; } catch (e) { } }
stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true });

const D = require('../db');
const DOC = require('../documents');
let pass = 0, fails = 0; const skipped = [];
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fails++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 180) : '')); } };
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const h = cols(t); const k = Object.keys(o).filter(x => h.has(x)); if (!k.length || !h.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])); }
function mkUser(n, role, opts) { const h = D.hashPw('pw-' + n); ins('users', Object.assign({ username: n, name: n, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: n + '@t.test' }, opts || {})); return D.db.prepare('SELECT * FROM users WHERE username=?').get(n); }

// ---- هارنس: ctx مزيف بدل HTTP ----
function call(u, method, pathq, opt) {
  opt = opt || {};
  const [pth, qs] = String(pathq).split('?');
  const segs = ['documents'].concat(pth.split('/').filter(Boolean));
  const out = { status: 0, body: null, headers: {} };
  const req = Readable.from(opt.raw ? [Buffer.from(opt.raw)] : []);
  req.method = method; req.url = '/api/' + pth + (qs ? '?' + qs : '');
  req.headers = Object.assign({ 'content-type': 'application/octet-stream' }, opt.headers || {});
  req.socket = { remoteAddress: '9.9.9.9' }; req.destroy = () => { };
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { out.status = s; if (h) Object.assign(this.headers, h); return this; }, end() { } };
  const send = (r, code, b) => { out.status = code; out.body = b; return true; };
  const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
  const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
  const nf = (m) => { const e = new Error(m || 'مش موجود'); e.status = 404; return e; };
  const ctx = { req, res, url: new URL('http://x/api/' + pth + (qs ? '?' + qs : '')), p: segs, method, u, send, bad, forbid, nf, readBody: async () => opt.body || {} };
  const run = async () => {
    try {
      const r = await DOC.route(ctx);
      if (r === false) out.status = out.status || 404;
    } catch (e) { out.status = e.status || 500; out.body = { error: e.message }; }
    return out;
  };
  return run();
}

// ملفات تجريبية بتوقيع صحيح
const mkPdf = (txt) => Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from(txt + '\n'), Buffer.from('x'.repeat(200))]);
const PDF = mkPdf('نموذج عام');
const JPG = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.from('x'.repeat(200))]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.from('x'.repeat(200))]);
const TXT = Buffer.from('سجل تجاري رقم 12345 — شركة تجريبية');

(async () => {
  const admin = mkUser('doc_admin', 'admin');
  const sales = mkUser('doc_sales', 'sales');

  // ١) الأقسام
  let r = await call(admin, 'GET', 'sections');
  ok(r.status === 200 && (r.body.sections || []).length === 10, '١٠ أقسام في المستودع', r.body && (r.body.sections || []).length);
  const secs = r.body.sections || [];
  ok(secs.some(s => s.key === 'official' && s.title === 'الورق الرسمي'), 'قسم الورق الرسمي موجود');
  ok(['waybill', 'pod', 'shipment_photos', 'truck_driver'].every(k => secs.some(s => s.key === k)), 'أقسام النقلة موجودة');
  const off = secs.find(s => s.key === 'official');
  ok(off && (off.upload_roles || []).join(',') === 'admin,operations', 'الرفع في الورق الرسمي للأدمن والتشغيل', off && off.upload_roles);

  // ٢) الرفع والتصنيف
  const up = async (name, buf, extra) => { const h = Object.assign({ 'x-doc-name': encodeURIComponent(name), 'content-length': String(buf.length) }, (extra && extra.headers) || {}); const o = Object.assign({}, extra || {}, { raw: buf, headers: h }); return call(admin, 'POST', 'upload' + ((extra && extra.q) || ''), o); };
  let u1 = await up('سجل تجاري.pdf', mkPdf('السجل التجاري للشركة'));
  ok(u1.status === 200 && u1.body.doc.section === 'official', 'سجل تجاري → ورق رسمي', u1.body);
  const officialId = u1.body.doc.id;
  let u2 = await up('عقد إيجار.pdf', mkPdf('عقد إيجار بين الطرفين'));
  ok(u2.status === 200 && u2.body.doc.section === 'contracts', 'عقد إيجار → عقود', u2.body && u2.body.doc.section);
  const contractId = u2.body.doc.id;
  let u3 = await up('فاتورة 55.pdf', mkPdf('فاتورة ضريبية رقم 55'));
  ok(u3.status === 200 && u3.body.doc.section === 'invoices', 'فاتورة → فواتير', u3.body && u3.body.doc.section);
  let u4 = await up('صورة الشحنة.jpg', JPG, { headers: { 'x-doc-shipment': 'WB-1042' } });
  ok(u4.status === 200 && u4.body.doc.section === 'shipment_photos' && u4.body.doc.is_image, 'صورة شحنة → صور الشحنة', u4.body);
  ok(String(u4.body.doc.shipment_ref || '') === 'WB-1042', 'رقم البوليصة اتسجل', u4.body.doc && u4.body.doc.shipment_ref);
  const imageId = u4.body.doc.id;
  let u5 = await up('ملف عشوائي.pdf', mkPdf('zzz qqq'));
  ok(u5.status === 200 && u5.body.doc.section === 'other', 'ملف بلا كلمات → أخرى', u5.body && u5.body.doc.section);

  // فرض القسم
  let f1 = await up('ملف مبهم.pdf', PDF, { headers: { 'x-doc-section': 'contracts' } });
  ok(f1.status === 200 && f1.body && f1.body.doc && f1.body.doc.section === 'contracts', 'فرض القسم عند الرفع بالهيدر x-doc-section', f1.body && (f1.body.error || (f1.body.doc && f1.body.doc.section)));

  // التكرار
  const before = (await call(admin, 'GET', '')).body.total;
  let dup = await up('سجل تجاري.pdf', PDF);
  ok(dup.status === 200 && dup.body.duplicate === true, 'نفس الملف مايتكررش', dup.body);
  ok((await call(admin, 'GET', '')).body.total === before, 'العدد ما زادش');

  // ٣) القايمة والفلاتر
  r = await call(admin, 'GET', '');
  ok(r.status === 200 && r.body.total >= 5, 'القايمة بترجع المستندات', r.body && r.body.total);
  ok((r.body.sections || []).find(s => s.key === 'shipment_photos').count === 1, 'عدّاد قسم صور الشحنة');
  { const byName = await call(admin, 'GET', '?q=' + encodeURIComponent('سجل تجاري')); ok(byName.body.total >= 1, 'فلتر بحث بالاسم'); }
  ok((await call(admin, 'GET', '?q=' + encodeURIComponent('عقد إيجار'))).body.total === 1, 'بحث بالاسم');
  ok((await call(admin, 'GET', '?type=image')).body.rows.every(x => x.is_image), 'فلتر النوع: صورة');
  ok((await call(admin, 'GET', '?section=contracts')).body.total >= 1, 'فلتر القسم');

  // ٤) الحماية
  const big = Buffer.alloc(26 * 1024 * 1024, 1); big.write('%PDF-1.4\n', 0);
  let r413 = await up('كبير.pdf', big);
  ok(r413.status === 413 && /أكبر من الحد/.test(String(r413.body.error)), 'رفض ملف 26 ميجا برسالة عربية', r413.body);
  let spoof = await up('متنكر.pdf', JPG);
  ok(spoof.status === 400 && /لا يطابق امتداده/.test(String(spoof.body.error)), 'ملف متنكر مرفوض', spoof.body);
  let badType = await up('برنامج.exe', Buffer.from('MZ'));
  ok(badType.status === 400 && /غير مسموح/.test(String(badType.body.error)), 'نوع غير مسموح مرفوض', badType.body);
  let noSess = await call(null, 'GET', '');
  ok(noSess.status === 401 || noSess.status === 403 || noSess.status === 500, 'بدون جلسة = مرفوض', noSess.status);

  // ٥) صلاحيات السيلز
  r = await call(sales, 'GET', '');
  ok(r.status === 200 && r.body.total >= 1, 'السيلز يشوف المستودع', r.body && r.body.total);
  const keys = (r.body.sections || []).map(s => s.key);
  ok(!keys.includes('official') && !keys.includes('other'), 'السيلز مايشوفش الورق الرسمي ولا الأخرى', keys);
  ok((await call(sales, 'GET', String(officialId))).status === 403, 'السيلز ممنوع من بيانات المستند الرسمي');
  ok((await call(sales, 'POST', String(contractId) + '/review', { body: { decision: 'معتمد', section: 'official' } })).status === 403, 'السيلز مايقدرش ينقل مستند للورق الرسمي');

  // ٦) توكن الوكيل
  let tk = await call(admin, 'POST', 'tokens', { body: { name: 'وكيل المستندات', sections: ['shipment_photos'] } });
  ok(tk.status === 200 && /^dz_doc_/.test(tk.body.token), 'إنشاء توكن', tk.body);
  const token = tk.body.token;
  let tl = await call(admin, 'GET', 'tokens');
  ok(tl.body.tokens.length === 1 && !JSON.stringify(tl.body).includes(token), 'التوكن مايظهرش في القايمة');
  const agentCtx = (method, pth) => ({ req: Object.assign(Readable.from([]), { method, url: '/api/docs-api/' + pth, headers: { authorization: 'Bearer ' + token }, socket: { remoteAddress: '9.9.9.9' } }), res: {}, url: new URL('http://x/api/docstore/' + pth), p: ['docs-api'].concat(pth.split('/').filter(Boolean)), method, send: (rr, c, b) => { agentCtx.out = { status: c, body: b }; return true; }, readBody: async () => ({}), bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; } });
  const runAgentQ = async (method, pth, qs) => { const c = agentCtx(method, pth); c.url = new URL('http://x/api/docs-api/' + pth + (qs || '')); c.p = ['docs-api'].concat(pth.split('/').filter(Boolean)); agentCtx.out = { status: 0, body: null }; try { await DOC.agentRoute(c); } catch (e) { agentCtx.out = { status: e.status || 500, body: { error: e.message } }; } return agentCtx.out; };
  const runAgent = async (method, pth) => { const c = agentCtx(method, pth); agentCtx.out = { status: 0, body: null }; try { await DOC.agentRoute(c); } catch (e) { agentCtx.out = { status: e.status || 500, body: { error: e.message } }; } return agentCtx.out; };
  { const a1 = await runAgent('GET', 'list'); ok(a1.status === 200, 'الوكيل بيعدي بالتوكن (list)', a1.status); }
  { const sc = await runAgentQ('GET', 'search', '?q=' + encodeURIComponent('سجل تجاري'));
    ok(sc.status === 200, 'بحث الوكيل بيرد ٢٠٠', sc.status);
    ok((sc.body || {}).total === 0 && ((sc.body || {}).rows || []).length === 0, 'الوكيل مايشوفش «سجل تجاري» (ورق رسمي) بالبحث', JSON.stringify({ total: (sc.body || {}).total, rows: ((sc.body || {}).rows || []).length }));
    const so = await runAgentQ('GET', 'search', '?section=official');
    ok((so.body || {}).total === 0, 'الوكيل مايشوفش قسم الورق الرسمي بالفلتر', (so.body || {}).total);
    // ضابط موجب: صورة شحنة بدون shipment_ref (الصورة اللي فوق مربوطة بـ WB-1042 ومفيش نقلة بالكود ده، ففلتر العزل بيخفيها)
    const up2 = await up('صورة شحنة بدون مرجع.png', PNG, { headers: { 'x-doc-section': 'shipment_photos' } });
    ok(up2.status === 200 && up2.body && up2.body.doc && up2.body.doc.section === 'shipment_photos', 'رفع صورة شحنة بدون مرجع', up2.body && (up2.body.error || (up2.body.doc && up2.body.doc.section)));
    const sp = await runAgentQ('GET', 'search', '');
    ok((sp.body || {}).total === 1 && (((sp.body || {}).rows) || []).length === 1 && sp.body.rows[0].section === 'shipment_photos', 'الوكيل بيشوف قسمه بس (١ صورة بدون مرجع)', JSON.stringify({ total: (sp.body || {}).total, secs: (((sp.body || {}).rows) || []).map((x) => x.section) })); }

  // ٧) سجل الوصول
  r = await call(admin, 'GET', 'access');
  ok(r.status === 200 && (r.body.rows || []).length >= 1, 'سجل وصول للمستند', r.body && (r.body.rows || []).length);
  ok((await call(sales, 'GET', 'access')).status === 403, 'السجل الكامل للأدمن بس');

  // ٨) تغيير القسم والوسوم
  r = await call(admin, 'POST', String(contractId) + '/review', { body: { decision: 'معتمد', note: 'مراجعة تجريبية' } });
  ok(r.status === 200 && r.body.review === 'معتمد', 'اعتماد المستند بيسجل حالة المراجعة', r.body && (r.body.review || r.body.error));
  const pt = await call(admin, 'PATCH', String(contractId), { body: { section: 'pod', tags: ['عقد', 'مهم'] } });
  ok(pt.status === 200, 'PATCH /:id بيغيّر القسم بعد الرفع', pt.body && (pt.body.error || pt.status));
  const after = await call(admin, 'GET', String(contractId));
  ok(after.status === 200 && after.body && after.body.section === 'pod', 'القسم اتغيّر فعلًا', after.body && (after.body.error || after.body.section));
  ok(after.body && (after.body.tags || []).length === 2, 'الوسوم اتسجلت بالـPATCH', after.body && after.body.tags);
  const salesPatch = await call(sales, 'PATCH', String(contractId), { body: { section: 'official' } });
  ok(salesPatch.status === 403, 'السيلز مايقدرش ينقل مستند للورق الرسمي بالـPATCH', salesPatch.status);

  // ٩) التخزين
  const files = fs.existsSync(DOC.DIR) ? fs.readdirSync(DOC.DIR) : [];
  ok(files.length >= 5, 'الملفات متخزنة في DATA_DIR/docstore', files.length);

  console.log('\n' + pass + ' ✓ / ' + fails + ' ✗ / ' + skipped.length + ' SKIP(معلّق)');
  skipped.forEach((x) => console.log('SKIP(معلّق): ' + x));
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  process.exit(fails ? 1 : 0);
})();

// ─────────────────────────────────────────────────────────────────────────────
// ٢٠٢٦-١٢-٢٢ — إعادة كتابة بدون سيرفر HTTP (كان بيعمل SKIP ويخرج ٠ في أي بيئة بتمنع loopback).
// التيست بينادي documents.route / agentRoute مباشرة. النطاق: التصنيف (١٠ أقسام) · الرفع وحدوده
// (٤١٣ كبير · ٤٠٠ متنكر · ٤٠٠ نوع غير مسموح) · التكرار · القايمة والفلاتر · صلاحيات السيلز ·
// توكنات الوكلاء · سجل الوصول · المراجعة والوسوم · التخزين في docstore.
//
// اللي مش مغطّى (ومستني قرار، مش تيست ناقص):
//  ١) فرض القسم عند الرفع بيتم بالهيدر x-doc-section (مش ?section= — ده اتساق ناقص في الـAPI).
//     تصحيح التصنيف بعد الرفع موجود عبر PATCH /api/documents/:id — ومغطّى هنا.
//  ٢) نطاق توكن الوكيل على search — النتيجة الحالية بتشاور على إن البحث مش مقيّد بنطاق التوكن.
//     لو صح، ده تسريب صلاحيات وبيتحوّل بند «يمنع الإطلاق»، والتيست هيتحوّل FAIL مش SKIP.
//  ٣) الحذف — مش مغطّى عن قصد. المطلوب مش «الحذف شغال» بل «الحذف مرفوض» (قرار محمد بقفل الحذف).
//  ٤) اعتماد/رفض المستند — أساس قانوني، محتاج بند لوحده.
// ─────────────────────────────────────────────────────────────────────────────
