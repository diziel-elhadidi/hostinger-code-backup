'use strict';
// اختبار مكتبة الصور: المفضلة (نجمة + فلتر)، الوسوم والفلترة، البحث بالوصف/الوسم،
// والمقاسات الجاهزة لصفحة الهبوط (بتتخزن كنسخة مشتقة والأصل ما بيتغيرش).
// التشغيل: node test/documents-photos.test.js   (من جذر التطبيق)
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const PORT = 4800 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'docphotos-test-'));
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

// ---------- PNG حقيقي بأي مقاس (من غير أي مكتبة) ----------
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
function crc32(buf) { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function png(w, h, rgb = [200, 162, 74]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const off = y * (w * 3 + 1);
    raw[off] = 0;
    for (let x = 0; x < w; x++) { raw[off + 1 + x * 3] = rgb[0]; raw[off + 2 + x * 3] = rgb[1]; raw[off + 3 + x * 3] = rgb[2]; }
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function upload(j, name, buf, extra = {}) {
  return call(j, 'POST', '/api/documents/upload', { body: buf, headers: Object.assign({ 'content-type': 'application/octet-stream', 'x-doc-name': encodeURIComponent(name) }, extra) });
}
async function putPreset(j, id, key, buf) {
  return call(j, 'POST', `/api/documents/${id}/preset`, { body: buf, headers: { 'content-type': 'image/png', 'x-preset': key } });
}

(async () => {
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign({}, process.env, { DATA_DIR: DATA, PORT: String(PORT), ADMIN_PASSWORD: PW, DIZIEL_TEST_FAST_LOGIN: '1' }),
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const die = (m) => { console.log('\nFAILED: ' + m + '\n--- server log ---\n' + log.slice(-2000)); try { child.kill('SIGKILL'); } catch {} process.exit(1); };

  let up = false;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 300));
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) { up = true; break; } } catch {}
  }
  if (!up) die('السيرفر ما قامش');

  try {
    console.log('1) التجهيز: مدير + سيلز + أوبريشن');
    const A = jar(), S = jar(), O = jar();
    let res;
    let r = await call(A, 'POST', '/api/login', { json: { username: 'admin', password: PW } });
    ok(r.status === 200, 'دخول مدير النظام', r.data);
    r = await call(A, 'POST', '/api/users', { json: { username: 'sales1', name: 'سيلز تجريبي', role: 'sales', password: 'salespass1', email: 'sales1@example.com', account_password: PW } });
    ok(r.status === 200, 'إنشاء مستخدم سيلز', r.data);
    r = await call(S, 'POST', '/api/login', { json: { username: 'sales1', password: 'salespass1' } });
    ok(r.status === 200, 'دخول السيلز');
    r = await call(A, 'POST', '/api/users', { json: { username: 'ops1', name: 'أوبريشن تجريبي', role: 'operations', password: 'opspass1', email: 'ops1@example.com', account_password: PW } });
    ok(r.status === 200, 'إنشاء مستخدم أوبريشن', r.data);
    r = await call(O, 'POST', '/api/login', { json: { username: 'ops1', password: 'opspass1' } });
    ok(r.status === 200, 'دخول الأوبريشن');

    console.log('2) رفع صور للمكتبة');
    const pngA = png(1200, 800, [40, 90, 140]);
    const pngB = png(900, 1200, [190, 80, 60]);
    r = await upload(A, 'حاوية الميناء.png', pngA, { 'x-doc-section': 'shipment_photos', 'x-doc-shipment': 'WB-200' });
    ok(r.status === 200 && r.data.doc.is_image, 'رفع صورة أولى', r.data);
    const idA = r.data.doc.id;
    r = await upload(A, 'شاحنة على الطريق.png', pngB, { 'x-doc-section': 'shipment_photos', 'x-doc-shipment': 'WB-201' });
    ok(r.status === 200 && r.data.doc.is_image, 'رفع صورة تانية', r.data);
    const idB = r.data.doc.id;

    console.log('2ب) أصول الميديا: قسم الميديا + SVG + الشفافية');
    r = await call(A, 'GET', '/api/documents/sections');
    const mediaSec = (r.data.sections || []).find((s) => s.key === 'media');
    ok(!!mediaSec && mediaSec.title === 'الميديا', 'قسم الميديا موجود', r.data && r.data.sections.map((s) => s.key));
    const svg = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" fill="#0B2240"/><text x="10" y="60" fill="#fff">diziel</text></svg>');
    r = await upload(A, 'لوجو ديزل أبيض.svg', svg, { 'x-doc-section': 'media' });
    ok(r.status === 200 && r.data.doc.section === 'media', 'رفع SVG في قسم الميديا من غير رقم نقلة', r.data);
    const svgId = r.data.doc.id;
    ok(r.data.doc.is_image === true && r.data.doc.is_vector === true, 'SVG بيتعامل كصورة متجهة', r.data.doc && { is_image: r.data.doc.is_image, is_vector: r.data.doc.is_vector });
    ok(r.data.doc.mime === 'image/svg+xml', 'نوع SVG صح', r.data.doc && r.data.doc.mime);
    res = await fetch(`${BASE}/api/documents/${svgId}/file`, { headers: { cookie: A.header() } });
    ok(res.status === 200 && (res.headers.get('content-type') || '').includes('svg'), 'SVG بيتحمّل بنوعه الصح', res.headers.get('content-type'));
    r = await putPreset(A, svgId, 'cover', png(1600, 900));
    ok(r.status === 400 && /SVG/.test(r.data.error || ''), 'الأصل المتجه مايتحولش لمقاس (رسالة واضحة)', r.data);
    r = await upload(A, 'لوجو ديزل.png', png(600, 300, [11, 34, 64]), { 'x-doc-section': 'media' });
    ok(r.status === 200 && r.data.doc.section === 'media', 'PNG في قسم الميديا من غير رقم نقلة', r.data);
    r = await upload(A, 'صورة برة الأقسام.png', png(600, 300, [1, 2, 3]), { 'x-doc-section': 'other' });
    ok(r.status === 422 && r.data.code === 'media_needs_shipment', 'صورة في قسم مش ميديا من غير رقم نقلة مرفوضة', r.data);

    console.log('3) المفضلة (نجمة + فلتر)');
    r = await call(A, 'GET', '/api/documents');
    ok(r.status === 200 && r.data.rows.every((x) => x.favorite === false), 'المفضلة فاضية في الأول');
    ok(r.data.favorites === 0, 'عدّاد المفضلة = 0', r.data.favorites);
    r = await call(A, 'POST', `/api/documents/${idA}/favorite`);
    ok(r.status === 200 && r.data.favorite === true, 'تعليم صورة كمفضلة', r.data);
    r = await call(A, 'GET', '/api/documents?fav=1');
    ok(r.status === 200 && r.data.total === 1 && r.data.rows[0].id === idA, 'فلتر «المفضلة بس» بيرجّع الصورة المعلّمة بس', r.data && r.data.rows.map((x) => x.id));
    ok(r.data.favorites === 1, 'عدّاد المفضلة = 1');
    r = await call(A, 'GET', `/api/documents/${idA}`);
    ok(r.data.favorite === true, 'تفاصيل المستند فيها حالة المفضلة');
    r = await call(A, 'DELETE', `/api/documents/${idA}/favorite`);
    ok(r.status === 200 && r.data.favorite === false, 'شيل النجمة', r.data);
    r = await call(A, 'GET', '/api/documents?fav=1');
    ok(r.data.total === 0, 'الفلتر فاضي بعد الشيل');

    console.log('4) المفضلة لكل مستخدم لوحده');
    r = await call(A, 'POST', '/api/documents/sections', { json: { key: 'shipment_photos', roles: ['admin', 'executive', 'operations', 'data', 'sales'], upload_roles: ['admin', 'executive', 'operations', 'data'] } });
    ok(r.status === 200, 'فتح قسم صور الشحنة للسيلز (مشاهدة)', r.data);
    r = await call(S, 'POST', `/api/documents/${idB}/favorite`);
    ok(r.status === 200 && r.data.favorite === true, 'السيلز علّم صورة عنده', r.data);
    r = await call(A, 'GET', '/api/documents?fav=1');
    ok(r.data.total === 0, 'مفضلة السيلز ما ظهرتش عند المدير', r.data && r.data.total);
    r = await call(S, 'GET', '/api/documents?fav=1');
    ok(r.data.total === 1 && r.data.rows[0].id === idB, 'مفضلة السيلز عنده بس', r.data && r.data.total);
    r = await call(S, 'GET', `/api/documents/${idA}`);
    ok(r.status === 200 && r.data.favorite === false, 'صورة المدير مش مفضلة عند السيلز');

    console.log('5) الوسوم وفلتر الوسم');
    r = await call(A, 'PATCH', `/api/documents/${idA}`, { json: { tags: 'ميناء, تحميل', description: 'صورة تحميل الحاوية في الميناء' } });
    ok(r.status === 200 && r.data.doc.tags.includes('ميناء'), 'حفظ الوسوم والوصف', r.data.doc && r.data.doc.tags);
    r = await call(A, 'PATCH', `/api/documents/${idB}`, { json: { tags: 'طريق, تحميل' } });
    ok(r.status === 200, 'وسوم الصورة التانية');
    r = await call(A, 'GET', '/api/documents?tag=' + encodeURIComponent('ميناء'));
    ok(r.status === 200 && r.data.total === 1 && r.data.rows[0].id === idA, 'فلتر الوسم بيرجّع الصورة الصح', r.data && r.data.total);
    r = await call(A, 'GET', '/api/documents?tag=' + encodeURIComponent('تحميل'));
    ok(r.data.total === 2, 'وسم مشترك بيرجّع الاتنين', r.data && r.data.total);
    r = await call(A, 'GET', '/api/documents?tag=' + encodeURIComponent('مفيش'));
    ok(r.data.total === 0, 'وسم مش موجود = فاضي');
    r = await call(A, 'GET', '/api/documents/tags');
    const tagHit = (r.data.tags || []).find((t) => t.tag === 'تحميل');
    ok(r.status === 200 && tagHit && tagHit.count === 2, 'قايمة الوسوم بعدّادها', r.data && r.data.tags);

    console.log('6) البحث بالوصف والوسم');
    r = await call(A, 'GET', '/api/documents?q=' + encodeURIComponent('الحاوية'));
    ok(r.data.total === 1 && r.data.rows[0].id === idA, 'البحث بالوصف', r.data && r.data.total);
    r = await call(A, 'GET', '/api/documents?q=' + encodeURIComponent('طريق'));
    ok(r.data.total === 1 && r.data.rows[0].id === idB, 'البحث بالوسم', r.data && r.data.total);
    r = await call(A, 'GET', '/api/documents?q=' + encodeURIComponent('ميناء') + '&type=image');
    ok(r.data.total === 1, 'البحث + فلتر النوع', r.data && r.data.total);

    console.log('7) المقاسات الجاهزة لصفحة الهبوط');
    r = await call(A, 'GET', `/api/documents/${idA}/presets`);
    ok(r.status === 200 && r.data.presets.length === 4, '٤ مقاسات متاحة', r.data && r.data.presets && r.data.presets.length);
    const keys = (r.data.presets || []).map((p) => p.key).join(',');
    ok(keys === 'cover,card,icon,social', 'المقاسات: غلاف، بطاقة، أيقونة، مربعة', keys);
    ok((r.data.variants || []).length === 0, 'مفيش نسخ متجهزة لسه');

    const before = await fetch(`${BASE}/api/documents/${idA}/file`, { headers: { cookie: A.header() } });
    const beforeBytes = Buffer.from(await before.arrayBuffer());

    r = await putPreset(A, idA, 'cover', png(1600, 900, [40, 90, 140]));
    ok(r.status === 200 && r.data.preset === 'cover' && r.data.w === 1600 && r.data.h === 900, 'تجهيز مقاس الغلاف', r.data);
    res = await fetch(`${BASE}/api/documents/${idA}/file?preset=cover`, { headers: { cookie: A.header() } });
    const coverBytes = Buffer.from(await res.arrayBuffer());
    ok(res.status === 200 && (res.headers.get('content-type') || '').startsWith('image/'), 'ملف المقاس بيتحمّل كصورة', res.headers.get('content-type'));
    ok(coverBytes.length > 0, 'ملف المقاس فيه بيانات');

    r = await putPreset(A, idA, 'icon', png(512, 512, [40, 90, 140]));
    ok(r.status === 200 && r.data.w === 512, 'تجهيز الأيقونة 512×512', r.data);
    res = await fetch(`${BASE}/api/documents/${idA}/file?preset=icon`, { headers: { cookie: A.header() } });
    ok(res.status === 200 && (res.headers.get('content-type') || '').includes('png'), 'الأيقونة PNG', res.headers.get('content-type'));

    const after = await fetch(`${BASE}/api/documents/${idA}/file`, { headers: { cookie: A.header() } });
    const afterBytes = Buffer.from(await after.arrayBuffer());
    ok(afterBytes.equals(beforeBytes), 'الأصل ما اتغيرش بعد تجهيز المقاسات');
    r = await call(A, 'GET', `/api/documents/${idA}`);
    ok(r.data.size === beforeBytes.length, 'حجم الأصل زي ما هو');

    r = await putPreset(A, idA, 'card', png(800, 600, [40, 90, 140]));
    ok(r.status === 200 && r.data.w === 800 && r.data.h === 600, 'تجهيز بطاقة الخدمة', r.data);
    r = await putPreset(A, idA, 'social', png(1080, 1080, [40, 90, 140]));
    ok(r.status === 200 && r.data.w === 1080, 'تجهيز المربعة للسوشيال', r.data);
    r = await call(A, 'GET', `/api/documents/${idA}/presets`);
    ok((r.data.variants || []).length === 4, '٤ نسخ متجهزة للصورة', r.data && r.data.variants.length);
    ok(r.data.variants.every((v) => v.url && v.url.includes('preset=')), 'كل نسخة ليها رابط');

    console.log('8) رفض المقاسات الغلط');
    r = await putPreset(A, idA, 'cover', png(800, 600, [0, 0, 0]));
    ok(r.status === 400 && /1600×900/.test(r.data.error || ''), 'مقاس غلط مرفوض بالتوضيح', r.data);
    r = await putPreset(A, idA, 'banner', png(1600, 900));
    ok(r.status === 400, 'مقاس غير معروف مرفوض', r.data);
    r = await call(A, 'POST', `/api/documents/${idA}/preset`, { body: Buffer.from('not an image at all'), headers: { 'content-type': 'image/png', 'x-preset': 'cover' } });
    ok(r.status === 400, 'محتوى مش صورة مرفوض', r.data);
    r = await upload(A, 'عقد تجريبي.pdf', Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('x'), Buffer.from('\n%%EOF')]));
    const pdfId = r.data.doc.id;
    r = await putPreset(A, pdfId, 'cover', png(1600, 900));
    ok(r.status === 400, 'المقاسات للصور بس (مش PDF)', r.data);

    console.log('9) إعادة التجهيز بتستبدل النسخة');
    r = await putPreset(A, idA, 'cover', png(1600, 900, [10, 10, 10]));
    ok(r.status === 200 && r.data.replaced === true, 'إعادة التجهيز استبدلت النسخة', r.data);
    r = await call(A, 'GET', `/api/documents/${idA}/presets`);
    ok((r.data.variants || []).length === 4, 'مفيش نسخة مكررة بعد الاستبدال', r.data && r.data.variants.length);

    console.log('10) الصلاحيات على المفضلة والمقاسات');
    r = await upload(A, 'السجل التجاري 2026.pdf', Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('commercial register'), Buffer.from('\n%%EOF')]));
    const officialId = r.data.doc.id;
    r = await call(S, 'POST', `/api/documents/${officialId}/favorite`);
    ok(r.status === 403, 'السيلز مايعلمش مستند مش مسموح له', r.data);
    r = await call(S, 'GET', `/api/documents/${officialId}/presets`);
    ok(r.status === 403, 'السيلز مايشوفش مقاسات مستند ممنوع', r.data);
    r = await putPreset(S, idA, 'cover', png(1600, 900));
    ok(r.status === 200, 'السيلز يجهّز مقاس لصورة يشوفها', r.data);

    console.log('10ب) الأصل بالبايت: صورة مسحوبة/كاميرا أكبر من 1600 بكسل');
    const scanBytes = png(2400, 1800, [230, 228, 220]);
    const scanSha = crypto.createHash('sha256').update(scanBytes).digest('hex');
    r = await upload(A, 'بوليصة مسحوبة.png', scanBytes, { 'x-doc-section': 'shipment_photos', 'x-doc-shipment': 'WB-777', 'content-type': 'image/png' });
    const scanId = r.data && r.data.doc && r.data.doc.id;
    ok(r.status === 200 && r.data.doc.orig_size === scanBytes.length && r.data.doc.orig_sha256 === scanSha,
      'الرفع بيحفظ الأصل بالبايت + بصمة sha256', r.data && r.data.doc && { orig: r.data.doc.orig_size, want: scanBytes.length });
    ok(!!(r.data.preview_hint && r.data.preview_hint.wanted), 'صورة 2400 بكسل بتطلب معاينة مشتقة (مفيش رفض)', r.data && r.data.preview_hint);
    let gres = await fetch(`${BASE}/api/documents/${scanId}/file?original=1`, { headers: { cookie: A.header() } });
    let gbytes = Buffer.from(await gres.arrayBuffer());
    ok(gres.status === 200 && gbytes.length === scanBytes.length && gbytes.equals(scanBytes),
      'تنزيل الأصل قبل أي معالجة = نفس البايتات', { got: gbytes.length, want: scanBytes.length });

    r = await call(A, 'POST', `/api/documents/${scanId}/preview`, { body: png(1200, 900, [230, 228, 220]), headers: { 'content-type': 'image/png' } });
    ok(r.status === 200 && r.data.preview && r.data.preview.size > 0, 'عمل معاينة مضغوطة للعرض', r.data);
    ok(r.data.original && r.data.original.sha256 === scanSha, 'رد المعاينة بيأكد إن بصمة الأصل ما اتغيرتش', r.data && r.data.original);
    gres = await fetch(`${BASE}/api/documents/${scanId}/file?original=1`, { headers: { cookie: A.header() } });
    gbytes = Buffer.from(await gres.arrayBuffer());
    ok(gbytes.equals(scanBytes), 'بعد المعاينة: الأصل لسه نفس البايتات', { got: gbytes.length });
    gres = await fetch(`${BASE}/api/documents/${scanId}/file`, { headers: { cookie: A.header() } });
    const pvBytes = Buffer.from(await gres.arrayBuffer());
    ok(pvBytes.length !== scanBytes.length && !pvBytes.equals(scanBytes), 'اللي بيتعرض هو المعاينة (نسخة تانية مش الأصل)', { preview: pvBytes.length, orig: scanBytes.length });
    r = await call(A, 'GET', `/api/documents/${scanId}`);
    ok(r.data.original && r.data.original.sha256 === scanSha && r.data.original.size === scanBytes.length,
      'شاشة المستند بتعرض الأصل بحجمه وبصمته', r.data && r.data.original);
    ok(r.data.preview_separate === true, 'الشاشة بتفرّق بين الأصل والمعاينة', r.data && r.data.preview_separate);

    for (const [k, w, h] of [['cover', 1600, 900], ['card', 800, 600], ['icon', 512, 512], ['social', 1080, 1080]]) {
      r = await putPreset(A, scanId, k, png(w, h, [12, 34, 56]));
      ok(r.status === 200, 'مقاس ' + k + ' اتجهّز من غير ما يمس الأصل', r.data);
    }
    gres = await fetch(`${BASE}/api/documents/${scanId}/file?original=1`, { headers: { cookie: A.header() } });
    gbytes = Buffer.from(await gres.arrayBuffer());
    ok(gbytes.equals(scanBytes), 'بعد الأربع مقاسات: الأصل لسه نفس البايتات',
      { got: gbytes.length, sha: crypto.createHash('sha256').update(gbytes).digest('hex').slice(0, 12), want: scanSha.slice(0, 12) });
    ok(crypto.createHash('sha256').update(gbytes).digest('hex') === scanSha, 'بصمة الأصل بعد كل المعالجة = بصمة الملف اللي اترفع');

    console.log('10ج) ورقة ممسوحة PDF: مفيش تحويل صيغة');
    const scanPdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(4000, 3), Buffer.from('\n%%EOF')]);
    r = await upload(A, 'إيصال استلام ممسوح.pdf', scanPdf);
    const scanPdfId = r.data && r.data.doc && r.data.doc.id;
    ok(r.status === 200 && r.data.doc.orig_size === scanPdf.length, 'PDF ممسوح بيتخزن بحجمه الأصلي', r.data && r.data.doc && r.data.doc.orig_size);
    gres = await fetch(`${BASE}/api/documents/${scanPdfId}/file?original=1`, { headers: { cookie: A.header() } });
    gbytes = Buffer.from(await gres.arrayBuffer());
    ok(gbytes.equals(scanPdf), 'PDF بيتنزّل بالبايت زي ما اترفع (مفيش تحويل)', { got: gbytes.length, want: scanPdf.length });

    console.log('10د) رفع من الموبايل/الكاميرا (كلاينت مش الويب): الأصل زي ما هو');
    const camJpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), Buffer.from('Exif\u0000\u0000'), Buffer.alloc(700 * 1024, 9), Buffer.from([0xff, 0xd9])]);
    const camSha = crypto.createHash('sha256').update(camJpg).digest('hex');
    r = await upload(A, 'صورة من كاميرا السواق.jpg', camJpg, { 'x-doc-section': 'shipment_photos', 'x-doc-shipment': 'WB-888', 'content-type': 'image/jpeg', 'user-agent': 'DizielMobile/1.0 (Android 14; Camera)' });
    const camId = r.data && r.data.doc && r.data.doc.id;
    ok(r.status === 200 && r.data.doc.orig_size === camJpg.length && r.data.doc.orig_sha256 === camSha,
      'رفع من الموبايل: الأصل 700 كيلو محفوظ بالبايت', r.data && r.data.doc && { orig: r.data.doc.orig_size, want: camJpg.length });
    ok(!!(r.data.preview_hint && r.data.preview_hint.wanted), 'السيرفر بيطلب معاينة للكلاينت (اختيارية)', r.data && r.data.preview_hint);
    gres = await fetch(`${BASE}/api/documents/${camId}/file?original=1`, { headers: { cookie: A.header() } });
    gbytes = Buffer.from(await gres.arrayBuffer());
    ok(gbytes.equals(camJpg), 'تنزيل الأصل من الموبايل = نفس البايتات (مفيش إعادة ترميز)', { got: gbytes.length, want: camJpg.length });
    // الكلاينت لو ماعملش معاينة، المستند بيفضل شغال والأصل هو اللي بيتعرض
    r = await call(A, 'GET', `/api/documents/${camId}`);
    ok(r.status === 200 && r.data.preview_separate === false, 'من غير معاينة: الأصل هو اللي بيتعرض (مفيش نسخة بديلة)', r.data && r.data.preview_separate);
    ok(r.data.original && r.data.original.sha256 === camSha, 'بصمة الأصل ظاهرة للكلاينت للمراجعة', r.data && r.data.original);

    console.log('11) الحذف بينضّف النسخ والمفضلة');
    r = await call(A, 'DELETE', `/api/documents/${idA}`);
    ok(r.status === 200, 'حذف الصورة');
    r = await call(A, 'GET', `/api/documents/${idA}/presets`);
    ok(r.status === 404, 'نسخ المستند المحذوف مش متاحة');
    res = await fetch(`${BASE}/api/documents/${idA}/file?preset=cover`, { headers: { cookie: A.header() } });
    ok(res.status === 404, 'ملف المقاس اتمسح');
    res = await fetch(`${BASE}/api/documents/${idA}/file?original=1`, { headers: { cookie: A.header() } });
    ok(res.status === 404, 'ملف الأصل اتمسح كمان من السيرفر');

    console.log('');
    console.log(`النتيجة: ${pass} نجح، ${fail} فشل`);
    try { child.kill('SIGKILL'); } catch {}
    fs.rmSync(DATA, { recursive: true, force: true });
    process.exit(fail ? 1 : 0);
  } catch (e) {
    die(e && e.stack || String(e));
  }
})();
