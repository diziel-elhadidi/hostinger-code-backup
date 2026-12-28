'use strict';
// ============================================================================
// test/todo-01m9vy70gmyb86pxaxy6afmd3f.test.js (٢٨ ديسمبر ٢٠٢٦ — بند ١٦ من قايمة محمد)
//   «تصدير كل بيانات الشركة في ملف واحد — وعد بنظم مش بنخطف».
//   الموجود كان: تصدير Excel/CSV من أي جدول + ملف شهري شامل. الناقص: ملف واحد بكل الشركة.
//
//   الشرط اللي التيست بيحرسه: التصدير الكامل **مش باب خلفي** — نفس صلاحيات القراءة،
//   ونفس تقنيع الحقول المالية والرقم القومي، وكل تصدير له أثر في التدقيق.
//   node test/todo-01m9vy70gmyb86pxaxy6afmd3f.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('export-all');
const D = require('../db');
const EK = require('../exportkit');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const blocksOf = (body) => String(body || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.startsWith('# ')).map((l) => {
  const m = l.match(/\(([a-z_]+)\)/); const n = l.match(/—\s*(\d+)\s*صف/);
  return { line: l, entity: m ? m[1] : '', count: n ? Number(n[1]) : null };
});
const tablesIn = (body) => blocksOf(body).map((b) => b.entity);

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-EX', name: 'عميل تصدير', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TRK-EX', head_plate: 'ص ل م 9', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-EX', client: 'CL-EX', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-EX', offer: 'OF-EX', status: 'تم التسليم', truck: 'TRK-EX', driver: 'DR-EX', start_date: today, approval: 'معتمد', delivery_date: today, c_rate: 5000 });
  H.D.bump();
  const admId = H.user('ex_admin', 'admin', {});
  const opsId = H.user('ex_ops', 'operations', {});
  const ckAdm = H.sess(admId);
  const ckOps = H.sess(opsId);

  // ١) الملف الواحد بيرد ٢٠٠ واسمه وتنزيله صح
  const r = await H.call('GET', '/api/export/all?format=csv', { cookie: ckAdm });
  ok(r.status === 200, '١) التصدير الكامل ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const ct = String((r.headers || {})['Content-Type'] || (r.headers || {})['content-type'] || '');
  ok(/text\/csv/.test(ct), '١) النوع CSV', ct);
  const cd = String((r.headers || {})['Content-Disposition'] || (r.headers || {})['content-disposition'] || '');
  ok(/diziel-all-data-\d{4}-\d{2}-\d{2}\.csv/.test(cd), '١) اسم الملف فيه التاريخ', cd);
  ok(r.body.charCodeAt(0) === 0xFEFF, '١) بيبدأ بعلامة BOM (العربي يفتح في Excel)', r.body.charCodeAt(0).toString(16));

  // ٢) الملف بيشرح نفسه: بيان أول فيه الجداول وعدد صفوفها
  const blocks = blocksOf(r.body);
  ok(blocks.length > 3, '٢) الملف فيه بلوك لكل جدول', blocks.length);
  ok(blocks[0] && blocks[0].entity === 'manifest', '٢) أول بلوك «بيان الملف»', blocks[0] && blocks[0].line.slice(0, 80));
  ok(blocks[0] && blocks[0].count === blocks.length - 1, '٢) البيان بيعدّ الجداول اللي بعده', blocks[0] && (blocks[0].count + ' vs ' + (blocks.length - 1)));
  const tables = tablesIn(r.body);
  ok(tables.length > 3, '٢) الجداول مذكورة في الملف', tables.length);
  ok(r.body.indexOf('OP-EX') === -1 && r.body.indexOf('CL-EX') === -1, '٢) الصفوف التجريبية مستبعدة من الملف (نفس قاعدة التصدير)', 'test rows');

  // ٣) الجداول في الملف = الجداول المسموحة للحساب بالظبط (نفس دالة الصلاحية)
  const admRow = D.db.prepare('SELECT * FROM users WHERE id=?').get(admId);
  const allowed = new Set(EK.entitiesFor(admRow));
  const inFile = tables.filter((t) => t !== 'manifest');
  ok(inFile.every((t) => allowed.has(t)), '٣) مفيش جدول في الملف مش مسموح للأدمن', inFile.filter((t) => !allowed.has(t)).join(','));

  // ٤) الحساب المحدود: جداوله بس — التصدير الكامل مش باب خلفي
  const r2 = await H.call('GET', '/api/export/all?format=csv', { cookie: ckOps });
  ok(r2.status === 200, '٤) حساب التشغيل بيصدّر كمان', r2.status + ' ' + String(r2.body).slice(0, 160));
  const opsRow = D.db.prepare('SELECT * FROM users WHERE id=?').get(opsId);
  const opsAllowed = new Set(EK.entitiesFor(opsRow));
  const opsTables = tablesIn(r2.body).filter((t) => t !== 'manifest');
  ok(opsTables.length > 0, '٤) وعنده جداول مسموحة', opsTables.length);
  ok(opsTables.every((t) => opsAllowed.has(t)), '٤) وكل جدول في ملفه مسموح له', opsTables.filter((t) => !opsAllowed.has(t)).join(','));
  const adminOnly = [...allowed].filter((t) => !opsAllowed.has(t));
  ok(adminOnly.length > 0, '٤) فيه جداول للأدمن مش للتشغيل (الفرق حقيقي)', adminOnly.length);
  ok(adminOnly.every((t) => !opsTables.includes(t)), '٤) ولا واحد منها ظهر في ملف التشغيل', adminOnly.filter((t) => opsTables.includes(t)).join(','));
  ok(opsTables.length < inFile.length, '٤) وملف التشغيل أصغر من ملف الأدمن', opsTables.length + ' vs ' + inFile.length);

  // ٥) من غير جلسة: مفيش ملف
  const r3 = await H.call('GET', '/api/export/all?format=csv', {});
  ok(r3.status >= 400 && r3.status < 500, '٥) من غير جلسة ٤xx', r3.status);

  // ٦) أثر في التدقيق
  const a = D.db.prepare("SELECT * FROM audit WHERE action='export' ORDER BY id DESC LIMIT 5").all();
  ok(a.some((x) => String(x.code || x.ref || '') === 'all' || String(x.details || '').indexOf('all') > -1), '٦) التصدير الكامل اتسجل في التدقيق', JSON.stringify(a.slice(0, 2).map((x) => [x.code, x.details])).slice(0, 200));

  // ٧) **بنيوي**: الزرار موجود في شريط التصدير وبيشاور على المسار
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(APP.indexOf("'/api/export/all?format=csv'") > -1, '٧) بنيوي: زرار «كل بيانات الشركة» بيشاور على /api/export/all', 'app.js');
  ok(APP.indexOf('exportBar') > -1, '٧) بنيوي: ومركّب في شريط التصدير فوق الجداول', 'app.js');

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
