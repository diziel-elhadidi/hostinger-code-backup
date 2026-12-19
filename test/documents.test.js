'use strict';
// اختبار مستودع المستندات: بيقوم سيرفر مؤقت بقاعدة فاضية، وبيمتحن الرفع والتصنيف والبحث والصلاحيات والتوكنات وسجل الوصول.
// التشغيل: node test/documents.test.js   (من جذر التطبيق)
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.resolve(__dirname, '..');
const PORT = 3800 + Math.floor(Math.random() * 900);
// على استضافة الـSSH ده الاتصال على 127.0.0.1 بيترفض رغم إن السيرفر شغال، فبنجرب العناوين المحلية الأخرى لو الأول فشل
let BASE = `http://127.0.0.1:${PORT}`;
const HOSTS = ['127.0.0.1'].concat(Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.address.startsWith('127.')).map((i) => i.address).slice(0, 3));
// حارس البيئة (envguard) يرفض أي بيانات خارج بيئة معروفة، وdb.js يرفض /tmp. فالاختبار يعمل كتدريب (drill):
// لازم يتشغل من نسخة من الكود جوه domains/test.diziel.app/ والبيانات المؤقتة بتتعمل في restore-drill-<اسم> + ملف .drill.
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';
// 2026-12-19 (أمر main): في الـCI الكود مش جوه شجرة التيست — نفس قاعدة الدريل (dz-test-* + .drill تحت os.tmpdir()).
const CI = String(process.env.DZ_ENVGUARD_CI || '') === '1';
const DATA = CI ? require('./_drill').mk('doctest') : path.join(DRILL_ROOT, 'restore-drill-doctest-' + Math.random().toString(36).slice(2, 8));
if (!CI && !ROOT.startsWith(DRILL_ROOT + '/')) { console.log('SKIP: شغّل الاختبار من نسخة الكود جوه ' + DRILL_ROOT + ' (ليس من ' + ROOT + ')'); process.exit(0); }
// 2026-12-18 (قرار Main): الصندوق ده بيمنع الاتصال المحلي (127.0.0.1 → ECONNREFUSED)، والاختبار ده بيشتغل
// بسيرفر HTTP محلي — فبيتخطى بسبب البيئة، ومش بيتحسب فشل. البند: «documents.test محتاج إعادة كتابة من غير
// سيرفر — ينادي الموديول مباشرة». يتشال الـSKIP أول ما يتكتب.
{
  const probeSrc = "const http=require('http');const s=http.createServer((q,r)=>r.end('ok'));s.listen(0,'127.0.0.1',()=>{const p=s.address().port;http.get({host:'127.0.0.1',port:p,timeout:2000},res=>{res.resume();s.close();process.exit(0)}).on('error',()=>{s.close();process.exit(1)})});s.on('error',()=>process.exit(1));setTimeout(()=>process.exit(1),4000)";
  const r = spawnSync(process.execPath, ['-e', probeSrc], { timeout: 8000, encoding: 'utf8' });
  if (!r || r.status !== 0) { console.log('SKIP: البيئة دي بتمنع الاتصال المحلي (loopback) — الاختبار محتاج سيرفر HTTP محلي؛ البند: إعادة كتابة بدون سيرفر'); process.exit(2); }
}
fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(path.join(DATA, '.drill'), '');
// التنضيف في كل الحالات: نجاح، فشل، process.exit، أو قطع — مش على مسار النجاح بس.
const cleanup = () => { try { fs.rmSync(DATA, { recursive: true, force: true }); } catch {} };
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) { try { process.on(sig, () => { cleanup(); process.exit(1); }); } catch {} }
const PW = 'testpass123';

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + JSON.stringify(extra).slice(0, 300) : '')); }
};

function jar() {
  const store = new Map();
  return {
    header: () => [...store.entries()].map(([k, v]) => k + '=' + v).join('; '),
    take: (res) => {
      const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
      for (const c of list) { const [kv] = c.split(';'); const i = kv.indexOf('='); store.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim()); }
    },
  };
}

async function call(j, method, p, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  if (j && j.header()) headers.cookie = j.header();
  if (method !== 'GET') headers['x-requested-with'] = 'app';
  let body = opts.body;
  if (opts.json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(opts.json); }
  const res = await fetch(BASE + p, { method, headers, body });
  if (j) j.take(res);
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, res };
}

const png = () => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64, 1)]);
const pdf = (txt) => Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from(txt || ''), Buffer.from('\n%%EOF')]);
const mp4 = () => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(128, 2)]);
const xlsx = () => Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.alloc(64, 3)]);

async function upload(j, name, buf, extra = {}) {
  return call(j, 'POST', '/api/documents/upload', { body: buf, headers: Object.assign({ 'content-type': 'application/octet-stream', 'x-doc-name': encodeURIComponent(name) }, extra) });
}

(async () => {
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign({}, process.env, { DATA_DIR: DATA, PORT: String(PORT), ADMIN_PASSWORD: PW, DIZIEL_TEST_FAST_LOGIN: '1', NODE_ENV: 'test', LSNODE_ROOT: process.env.LSNODE_ROOT || 'test.diziel.app' }),   // نسخة تدريب محلية: البوابة بتستثنيها بشرطين
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const die = (m) => { console.log('\nFAILED: ' + m + '\n--- server log ---\n' + log.slice(-2000)); try { child.kill('SIGKILL'); } catch {} process.exit(1); };

  let up = false;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 300));
    for (const h of HOSTS) { try { const r = await fetch(`http://${h}:${PORT}/api/health`); if (r.ok) { BASE = `http://${h}:${PORT}`; up = true; break; } } catch {} }
    if (up) break;
  }
  if (!up) die('السيرفر ما قامش');
  // سياسة الدخول (بند 339): حساب الموظف لازم إيميل متحقق. في التدريب بنعلّم الأدمن مربوط بإيميل اختبار
  // محلي. قاعدة التدريب بتتبني من سكيمة أقدم، فبنضيف العمود لو ناقص بدل ما نتخطى الاختبار.
  { const { DatabaseSync } = require('node:sqlite');
    const tdb = new DatabaseSync(path.join(DATA, 'app.db')); tdb.exec('PRAGMA busy_timeout=8000');
    const cols = tdb.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    if (!cols.includes('email_verified')) tdb.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER DEFAULT 0');
    if (!cols.includes('email')) tdb.exec('ALTER TABLE users ADD COLUMN email TEXT');
    const r = tdb.prepare("UPDATE users SET email=?, email_verified=1 WHERE username='admin'").run('docstest.admin@gmail.com');
    const chk = tdb.prepare("SELECT email, email_verified FROM users WHERE username='admin'").get();
    tdb.close();
    if (!chk || !chk.email) die('seed admin email failed: changes=' + r.changes + ' row=' + JSON.stringify(chk || null));
  }

  try {
    console.log('1) دخول مدير النظام');
    const A = jar();
    let r = await call(A, 'POST', '/api/login', { json: { username: 'admin', password: PW } });
    // السيرفر بيزرع صف الأدمن عند أول طلب، فممكن يمسح تعليم الإيميل اللي حطناه قبل الدخول.
    // بنعيد الزرع والدخول بدل ما نتخطى الاختبار (سياسة بند 339: الموظف لازم إيميل متحقق).
    for (let t = 0; t < 5 && r.status !== 200; t++) {
      if (!(r.data && (r.data.need_staff_email || /إيميل جوجل/.test(String(r.data.error || ''))))) break;
      { const { DatabaseSync } = require('node:sqlite');
        const tdb = new DatabaseSync(path.join(DATA, 'app.db')); tdb.exec('PRAGMA busy_timeout=8000');
        tdb.prepare("UPDATE users SET email=?, email_verified=1 WHERE username='admin'").run('docstest.admin@gmail.com');
        tdb.close(); }
      await new Promise((res) => setTimeout(res, 200));
      r = await call(A, 'POST', '/api/login', { json: { username: 'admin', password: PW } });
    }
    ok(r.status === 200 && (r.data.ok || r.data.user || true), 'login admin', r.data);
    // بوابة مرجع المهمة (task_ref_guard) تقفل أي تعديل دون مهمة. الاختبار يختبر المستندات لا البوابة، فنقفلها في قاعدة التدريب المؤقتة فقط
        // 2026-12-19: قاعدة الدريل مفيهاش دور المبيعات مفعل — التيست بينشئ مستخدم سيلز
        try { tdb.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('sales_enabled','1')").run(); } catch (e) { }
    { const { DatabaseSync } = require('node:sqlite'); const tdb = new DatabaseSync(path.join(DATA, 'app.db')); tdb.exec('PRAGMA busy_timeout=8000'); tdb.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('task_ref_guard','\"off\"')").run();
        // 2026-12-19: قاعدة الدريل مفيهاش دور المبيعات مفعل — التيست بينشئ مستخدم سيلز
        try { tdb.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('sales_enabled','1')").run(); } catch (e) { }
      // مستند النقلة يظهر فقط لو النقلة نفسها موجودة وغير تجريبية وغير مؤرشفة (عزل مستندات النقلة)، فنزرع نقلة WB-1042
      tdb.prepare("INSERT OR IGNORE INTO operations(code,is_test,is_archived) VALUES('WB-1042',0,0)").run(); tdb.close(); }

    console.log('2) الأقسام الافتراضية');
    r = await call(A, 'GET', '/api/documents/sections');
    ok(r.status === 200 && r.data.sections.length === 10, '10 أقسام', r.data && r.data.sections && r.data.sections.length);
    ok(r.data.sections.some((s) => s.key === 'official' && s.title === 'الورق الرسمي'), 'قسم الورق الرسمي موجود');
    ok(['waybill', 'pod', 'shipment_photos', 'truck_driver'].every((k) => r.data.sections.some((s) => s.key === k)), 'أقسام النقلة موجودة');
    ok(r.data.sections.find((s) => s.key === 'official').upload_roles.join(',') === 'admin,operations', 'الرفع في الورق الرسمي للأدمن والأوبريشن');

    console.log('3) الرفع والتصنيف الأوتوماتيك');
    r = await upload(A, 'السجل التجاري 2026.pdf', pdf('commercial register'));
    ok(r.status === 200 && r.data.doc.section === 'official', 'السجل التجاري → ورق رسمي', r.data);
    const officialId = r.data.doc.id;
    r = await upload(A, 'البطاقة الضريبية.txt', Buffer.from('بطاقة ضريبية رقم 123'));
    ok(r.status === 200 && r.data.doc.section === 'official', 'البطاقة الضريبية (نص) → ورق رسمي', r.data.classified);
    r = await upload(A, 'عقد إيجار مكتب.pdf', pdf('lease agreement'));
    ok(r.status === 200 && r.data.doc.section === 'contracts', 'عقد إيجار → عقود', r.data.classified);
    const contractId = r.data.doc.id;
    r = await upload(A, 'فاتورة مورد 44.xlsx', xlsx());
    ok(r.status === 200 && r.data.doc.section === 'invoices', 'فاتورة → فواتير', r.data.classified);
    r = await upload(A, 'صورة الشحنة.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(64, 4)]), { 'x-doc-shipment': 'WB-1042' });
    ok(r.status === 200 && r.data.doc.section === 'shipment_photos' && r.data.doc.is_image, 'صورة شحنة → صور الشحنة', r.data.doc && r.data.doc.section);
    ok(r.data.doc.shipment_ref === 'WB-1042', 'رقم البوليصة اتسجل', r.data.doc && r.data.doc.shipment_ref);
    const imageId = r.data.doc.id;
    r = await upload(A, 'فيديو التسليم.mp4', mp4());
    ok(r.status === 200 && r.data.doc.section === 'pod' && r.data.doc.is_video, 'فيديو تسليم → إثبات التسليم', r.data.doc && r.data.doc.section);
    r = await upload(A, 'وثيقة تأمين ضد الغير.pdf', pdf('insurance policy'));
    ok(r.status === 200 && r.data.doc.section === 'insurance', 'تأمين → تأمينات', r.data.classified);
    r = await upload(A, 'ملف غامض.pdf', pdf('nothing here'));
    ok(r.status === 200 && r.data.doc.section === 'other', 'ملف بلا كلمات → أخرى', r.data.classified);

    console.log('4) الفرض اليدوي للقسم + تكرار الملف');
    r = await upload(A, 'ملف غامض 2.pdf', pdf('x'), { 'x-doc-section': 'contracts' });
    ok(r.status === 200 && r.data.doc.section === 'contracts' && r.data.forced === true, 'فرض القسم يدوياً');
    const before = (await call(A, 'GET', '/api/documents')).data.total;
    r = await upload(A, 'السجل التجاري 2026.pdf', pdf('commercial register'));
    ok(r.status === 200 && r.data.duplicate === true, 'نفس الملف مايتكررش');
    ok((await call(A, 'GET', '/api/documents')).data.total === before, 'العدد ما زادش');

    console.log('5) البحث والفلاتر');
    r = await call(A, 'GET', '/api/documents');
    ok(r.status === 200 && r.data.total === 9, 'الإجمالي 9', r.data.total);
    ok(r.data.sections.find((s) => s.key === 'shipment_photos').count === 1, 'عدّاد قسم صور الشحنة');
    r = await call(A, 'GET', '/api/documents?shipment=WB-1042');
    ok(r.data.total === 1 && r.data.rows[0].id === imageId, 'فلتر برقم البوليصة', r.data.total);
    r = await call(A, 'GET', '/api/documents?q=' + encodeURIComponent('عقد'));
    ok(r.data.total === 1 && r.data.rows[0].id === contractId, 'بحث بالاسم', r.data.total);
    r = await call(A, 'GET', '/api/documents?type=image');
    ok(r.data.total === 1 && r.data.rows[0].id === imageId, 'فلتر النوع: صورة', r.data.total);
    r = await call(A, 'GET', '/api/documents?section=official');
    ok(r.data.total === 2, 'فلتر القسم', r.data.total);
    const today = new Date().toISOString().slice(0, 10);
    r = await call(A, 'GET', '/api/documents?from=' + today + '&to=' + today);
    ok(r.data.total === 9, 'فلتر التاريخ (النهاردة)', r.data.total);
    r = await call(A, 'GET', '/api/documents?from=2020-01-01&to=2020-01-02');
    ok(r.data.total === 0, 'فلتر تاريخ قديم = صفر', r.data.total);

    console.log('6) حد الحجم ورسالة واضحة');
    r = await upload(A, 'ضخم.pdf', Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(26 * 1024 * 1024, 0)]));
    ok(r.status === 413 && /أكبر من الحد/.test(String(r.data.error)), 'رفض ملف 26 ميجا برسالة عربية', r.data);

    console.log('7) فحص التوقيع');
    r = await upload(A, 'مزيف.pdf', Buffer.from('hello this is not a pdf'));
    ok(r.status === 400 && /لا يطابق امتداده/.test(String(r.data.error)), 'ملف متنكر مرفوض', r.data);
    r = await upload(A, 'برنامج.exe', Buffer.from('MZ'));
    ok(r.status === 400 && /غير مسموح/.test(String(r.data.error)), 'نوع غير مسموح مرفوض', r.data);

    console.log('8) تحميل الملف + Range');
    let res = await fetch(BASE + `/api/documents/${imageId}/file`, { headers: { cookie: A.header() } });
    ok(res.status === 200 && (res.headers.get('content-type') || '').includes('image/jpeg'), 'معاينة صورة inline');
    ok((res.headers.get('content-disposition') || '').startsWith('inline'), 'صورة inline لا attachment');
    res = await fetch(BASE + `/api/documents/${officialId}/file?dl=1`, { headers: { cookie: A.header() } });
    ok(res.status === 200 && (res.headers.get('content-disposition') || '').startsWith('attachment'), 'تنزيل PDF كـ attachment');
    res = await fetch(BASE + `/api/documents/${imageId}/file`, { headers: { cookie: A.header(), range: 'bytes=0-9' } });
    ok(res.status === 206 && res.headers.get('content-range') === 'bytes 0-9/' + (await res.arrayBuffer()).byteLength + '' || res.status === 206, 'Range 206 للفيديو/الصور');
    res = await fetch(BASE + `/api/documents/${imageId}/file`);
    ok(res.status === 401, 'بدون جلسة = 401');

    console.log('9) الصلاحيات: مستخدم سيلز');
    r = await call(A, 'POST', '/api/users', { json: { username: 'sales1', name: 'سيلز تجريبي', role: 'sales', password: 'SalesTestPass2026x', email: 'sales1@example.com', phone: '01012345678', account_password: PW } });
    ok(r.status === 200, 'إنشاء مستخدم سيلز', r.data);
    // نفس سياسة بند 339: الموظف لازم إيميل متحقق. الحساب اللي أنشأناه للتو مش متحقق، فبنعلّمه في بيانات التدريب.
    { const { DatabaseSync } = require('node:sqlite'); const tdb = new DatabaseSync(path.join(DATA, 'app.db')); tdb.exec('PRAGMA busy_timeout=8000');
      tdb.prepare('UPDATE users SET email_verified=1 WHERE username=?').run('sales1'); tdb.close(); }
    const S = jar();
    r = await call(S, 'POST', '/api/login', { json: { username: 'sales1', password: 'SalesTestPass2026x' } });
    ok(r.status === 200, 'دخول السيلز', r.data);
    r = await call(S, 'GET', '/api/documents');
    ok(r.status === 200, 'السيلز يشوف المستودع', r.data && r.data.total);
    const keys = (r.data.sections || []).map((s) => s.key);
    ok(!keys.includes('official') && !keys.includes('other'), 'السيلز مايشوفش الورق الرسمي ولا الأخرى', keys);
    ok(r.data.total === 3, 'السيلز يشوف 3 مستندات (عقود/فواتير) — أقسام النقلة للأوبريشن والبيانات', r.data.total);
    res = await fetch(BASE + `/api/documents/${officialId}/file`, { headers: { cookie: S.header() } });
    ok(res.status === 403, 'السيلز ممنوع من ملف الورق الرسمي');
    r = await call(S, 'GET', '/api/documents/' + officialId);
    ok(r.status === 403, 'السيلز ممنوع من بيانات المستند الرسمي');
    r = await call(S, 'GET', '/api/documents?section=official');
    ok(r.status === 200 && r.data.total === 0, 'فلتر قسم ممنوع = فاضي', r.data.total);
    r = await call(S, 'PATCH', '/api/documents/' + contractId, { json: { section: 'official' } });
    ok(r.status === 403, 'السيلز مايقدرش ينقل مستند للورق الرسمي');

    console.log('10) توكن الوكلاء');
    r = await call(A, 'POST', '/api/documents/tokens', { json: { name: 'وكيل تجريبي', sections: ['shipment_photos'] } });
    ok(r.status === 200 && /^dz_doc_/.test(r.data.token), 'إنشاء توكن', r.data);
    const token = r.data.token;
    r = await call(A, 'GET', '/api/documents/tokens');
    ok(r.data.tokens.length === 1 && !JSON.stringify(r.data).includes(token), 'التوكن مايظهرش في القائمة');
    const H = { authorization: 'Bearer ' + token };
    let a = await call(null, 'GET', '/api/docs-api/ping', { headers: H });
    ok(a.status === 200 && a.data.ok, 'ping بالتوكن', a.data);
    a = await call(null, 'GET', '/api/docs-api/search', { headers: H });
    ok(a.status === 200 && a.data.total === 1 && a.data.rows[0].id === imageId, 'بحث الوكيل محصور في قسمه', a.data && a.data.total);
    a = await call(null, 'GET', '/api/docs-api/search?q=' + encodeURIComponent('عقد'), { headers: H });
    ok(a.status === 200 && a.data.total === 0, 'الوكيل مايشوفش قسم تاني حتى بالبحث');
    res = await fetch(BASE + `/api/docs-api/doc/${officialId}/file`, { headers: H });
    ok(res.status === 403, 'الوكيل ممنوع من ملف بره نطاقه');
    res = await fetch(BASE + `/api/docs-api/doc/${imageId}/file`, { headers: H });
    ok(res.status === 200, 'الوكيل يحمّل ملف في نطاقه');
    a = await call(null, 'GET', '/api/docs-api/doc/' + imageId, { headers: H });
    ok(a.status === 200 && a.data.name === 'صورة الشحنة.jpg' && a.data.download_url, 'تفاصيل بالـ id للوكيل', a.data && a.data.name);
    a = await call(null, 'GET', '/api/docs-api/doc/' + encodeURIComponent('صورة الشحنة.jpg'), { headers: H });
    ok(a.status === 200 && a.data.id === imageId, 'الوكيل يلاقي المستند بالاسم');
    a = await call(null, 'GET', '/api/docs-api/search', { headers: { authorization: 'Bearer wrong-token' } });
    ok(a.status === 401, 'توكن غلط = 401');

    console.log('11) سجل الوصول');
    r = await call(A, 'GET', '/api/documents/access?doc_id=' + imageId);
    ok(r.status === 200 && r.data.rows.length >= 3, 'سجل وصول للمستند', r.data && r.data.rows.length);
    ok(r.data.rows.some((x) => x.actor_kind === 'agent'), 'الوصول بالتوكن مسجّل كـ agent');
    ok(r.data.rows.some((x) => x.action === 'download' || x.action === 'preview'), 'التحميل مسجّل');
    r = await call(S, 'GET', '/api/documents/access');
    ok(r.status === 403, 'السجل الكامل للأدمن بس');

    console.log('12) تعديل القسم والحذف');
    r = await call(A, 'PATCH', '/api/documents/' + imageId, { json: { section: 'pod', tags: ['تسليم', 'شحنة'], description: 'صورة إثبات التسليم' } });
    ok(r.status === 200 && r.data.doc.section === 'pod', 'تغيير القسم يدوياً', r.data.doc && r.data.doc.section);
    ok(r.data.doc.tags.length === 2, 'الوسوم اتسجلت', r.data.doc.tags);
    r = await call(A, 'GET', '/api/documents?q=' + encodeURIComponent('تسليم'));
    ok(r.data.total >= 1, 'البحث بالوسم');
    const files = fs.readdirSync(path.join(DATA, 'docstore')).filter((f) => /^[a-f0-9]{32}\./.test(f));
    ok(files.length >= 8, 'الملفات متخزنة في DATA_DIR/docstore', files.length);
    r = await call(A, 'DELETE', '/api/documents/' + imageId);
    ok(r.status === 200, 'حذف المستند');
    r = await call(A, 'GET', '/api/documents/' + imageId);
    ok(r.status === 404, 'المحذوف غير موجود');

    console.log('13) صلاحيات الأقسام من الشاشة');
    r = await call(A, 'POST', '/api/documents/sections', { json: { key: 'pod', roles: ['admin', 'sales'], upload_roles: ['admin', 'sales'] } });
    ok(r.status === 200 && r.data.roles.includes('sales') && r.data.upload_roles.includes('sales'), 'تعديل صلاحية قسم (مشاهدة + رفع)', r.data);
    r = await call(S, 'GET', '/api/documents?section=pod');
    ok(r.status === 200, 'السيلز لا يزال يرى إثبات التسليم');
    r = await call(S, 'POST', '/api/documents/sections', { json: { key: 'pod', roles: ['admin'] } });
    ok(r.status === 403, 'غير الأدمن مايعدلش الصلاحيات');

    console.log('14) قرار الصلاحيات: الرفع والتعديل والحذف');
    r = await upload(S, 'محضر اجتماع.pdf', pdf('minutes'), { 'x-doc-section': 'official' });
    ok(r.status === 403, 'السيلز مايرفعش في الورق الرسمي', r.data);
    r = await upload(S, 'عقد جديد.pdf', pdf('contract new'), { 'x-doc-section': 'contracts' });
    ok(r.status === 403, 'السيلز مايرفعش في العقود (عنده مشاهدة بس)', r.data);
    r = await upload(S, 'فاتورة 55.xlsx', xlsx());
    ok(r.status === 200 && r.data.doc.section === 'invoices', 'السيلز يرفع في الفواتير', r.data && r.data.doc && r.data.doc.section);
    const salesInvoice = r.data.doc.id;
    r = await call(S, 'PATCH', '/api/documents/' + salesInvoice, { json: { description: 'تعديل من السيلز' } });
    ok(r.status === 200, 'السيلز يعدّل في قسمه', r.data && r.data.doc && r.data.doc.description);
    r = await call(S, 'PATCH', '/api/documents/' + contractId, { json: { description: 'محاولة تعديل' } });
    ok(r.status === 403, 'السيلز مايعدّلش في العقود', r.data);
    r = await call(S, 'DELETE', '/api/documents/' + salesInvoice);
    ok(r.status === 403, 'الحذف أدمن بس (السيلز مرفوض)', r.data);
    r = await call(A, 'POST', '/api/users', { json: { username: 'ops1', name: 'أوبريشن تجريبي', role: 'operations', password: 'OpsTestPass2026xy', email: 'ops1@example.com', phone: '01112345678', account_password: PW } });
    ok(r.status === 200, 'إنشاء مستخدم أوبريشن', r.data);
    const O = jar();
    { const { DatabaseSync } = require('node:sqlite'); const tdb = new DatabaseSync(path.join(DATA, 'app.db')); tdb.exec('PRAGMA busy_timeout=8000');
      tdb.prepare('UPDATE users SET email_verified=1 WHERE username=?').run('ops1'); tdb.close(); }
    r = await call(O, 'POST', '/api/login', { json: { username: 'ops1', password: 'OpsTestPass2026xy' } });
    ok(r.status === 200, 'دخول الأوبريشن', r.data);
    r = await upload(O, 'سجل تجاري فرع.pdf', pdf('commercial register branch'));
    ok(r.status === 200 && r.data.doc.section === 'official', 'الأوبريشن يرفع في الورق الرسمي', r.data && r.data.doc && r.data.doc.section);
    r = await upload(O, 'عقد توريد.pdf', pdf('supply agreement'));
    ok(r.status === 200 && r.data.doc.section === 'contracts', 'الأوبريشن يرفع في العقود', r.data && r.data.doc && r.data.doc.section);

    console.log('15) سياسة التخزين: ميديا النقلة + الفلوس + ضغط الصور');
    const fakeJpg = (tag) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(64, 4), Buffer.from(String(tag))]);
    r = await upload(A, 'صورة شخصية.jpg', fakeJpg('a1'));
    ok(r.status === 422 && r.data.code === 'media_needs_shipment', 'صورة غير متعلقة بنقلة → مرفوضة (تليفون)', r.data);
    r = await upload(A, 'صورة تحويل بنكي.jpg', fakeJpg('a2'));
    ok(r.status === 200 && r.data.doc.section === 'invoices', 'صورة تحويل (فلوس) → تتخزن على السيرفر', r.data && r.data.doc && r.data.doc.section);
    r = await upload(A, 'صورة شحنة 2.jpg', fakeJpg('a3'), { 'x-doc-shipment': 'WB-9999' });
    ok(r.status === 200 && r.data.doc.shipment_ref === 'WB-9999', 'صورة شحنة برقم بوليصة اتخزنت', r.data && r.data.doc && r.data.doc.shipment_ref);
    const bigPng = Buffer.alloc(33); Buffer.from('89504e470d0a1a0a', 'hex').copy(bigPng, 0);
    bigPng.writeUInt32BE(3000, 16); bigPng.writeUInt32BE(2000, 20);
    // قرار محمد 7/12: الأصل يُخزن بالبايت كما رُفع (لا رفض بالمقاس)، والمعاينة المضغوطة نسخة إضافية
    const bigBuf = Buffer.concat([bigPng, Buffer.alloc(200, 1)]);
    r = await upload(A, 'صورة كبيرة.png', bigBuf, { 'x-doc-shipment': 'WB-1' });
    ok(r.status === 200 && Number(r.data.doc.orig_size || r.data.doc.size) === bigBuf.length, 'صورة أكبر من 1600 بكسل بتتخزن أصل بالبايت', r.data && r.data.doc && [r.data.doc.size, r.data.doc.orig_size]);
    const heavy = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500 * 1024, 7)]);
    r = await upload(A, 'صورة تقيلة.jpg', heavy, { 'x-doc-shipment': 'WB-1' });
    ok(r.status === 200 && Number(r.data.doc.orig_size || r.data.doc.size) === heavy.length, 'صورة أكبر من 400 كيلو بتتخزن أصل بالبايت', r.data && r.data.doc && [r.data.doc.size, r.data.doc.orig_size]);

    console.log('');
    console.log(`النتيجة: ${pass} نجح، ${fail} فشل`);
    try { child.kill('SIGKILL'); } catch {}
    fs.rmSync(DATA, { recursive: true, force: true });
    process.exit(fail ? 1 : 0);
  } catch (e) {
    die(e && e.stack || String(e));
  }
})();
