'use strict';
const { clientIp } = require('./netip');
// سياسة الصور (قرار محمد 6/12): الضغط يحدث في المتصفح (أقصى 1600 بكسل و~300 كيلو) والأصل لا يُرسَل للسيرفر.
// الـEXIF الذي يُحفظ: التاريخ والكاميرا والتوجيه والأبعاد فقط — الموقع (GPS) لا يُحفظ ولا يُرسَل، والسيرفر بيستقبل
// النسخة المضغوطة الجديدة التي تُبنى من غير GPS. لا تُضف حقن GPS في أي مسار هنا.
// مستودع مستندات ديزل (طلب المالك 66003189 + 66007684): كل ورق/صورة/فيديو في مكان واحد، مصنّف أوتوماتيك،
// بصلاحية لكل قسم، وبحث بالاسم والوسوم والقسم والنوع والتاريخ، وسجل وصول لكل مستند، وواجهة للوكلاء بتوكن.
//
// مبادئ الأمان:
//  - الملفات بتتخزن في DATA_DIR/docstore (برة public_html تماماً) وباسم عشوائي، ومفيش أي مسار بيرجّعها كملف ثابت.
//  - كل قراءة/تحميل يمر على فحص صلاحية القسم + سجل وصول. لا ملف يُحمَّل من غير جلسة أو توكن.
//  - فحص توقيع الملف (magic bytes) لكل الأنواع، وحد حجم واضح برسالة عربية.
//  - التوكنات تُخزَّن hash فقط، والمقارنة timing-safe، والتوكن نفسه يظهر مرة واحدة وقت الإنشاء.
//
// المسارات:
//   GET    /api/documents                 قائمة/بحث (q, section, type, from, to, sort, limit, offset)
//   POST   /api/documents/upload          رفع (body خام + هيدر x-doc-name)
//   GET    /api/documents/sections        الأقسام وصلاحياتها
//   POST   /api/documents/sections        تعديل صلاحيات قسم (أدمن)
//   GET    /api/documents/tokens          توكنات الوكلاء (أدمن)
//   POST   /api/documents/tokens          إنشاء توكن (أدمن) — يظهر مرة واحدة
//   DELETE /api/documents/tokens/:id      إلغاء توكن (أدمن)
//   GET    /api/documents/access          سجل الوصول (أدمن، أو صاحب المستند)
//   GET    /api/documents/:id             تفاصيل مستند
//   GET    /api/documents/:id/file        الملف (inline للصور والفيديو، ?dl=1 للتنزيل، بيدعم Range)
//   GET    /api/documents/tags            الوسوم المستخدمة وعددها (لفلتر الوسم)
//   POST   /api/documents/:id/favorite    نجمة المفضلة (لكل مستخدم) — DELETE بيشيلها
//   GET    /api/documents/:id/presets     المقاسات الجاهزة المتاحة + التي جُهّزت فعلًا
//   POST   /api/documents/:id/preset      تخزين نسخة بمقاس جاهز (الأصل ما بيتغيرش)
//   POST   /api/documents/:id/preview     معاينة مضغوطة للعرض بس (الأصل البايتات محفوظ زي ما اترفع)
//   GET    /api/documents/:id/file?original=1   تنزيل الأصل بالبايت زي ما اترفع
//   PATCH  /api/documents/:id             تعديل القسم/الوصف/الوسوم/الاسم
//   DELETE /api/documents/:id             حذف (يتحول لسجل + الملف يُزال)
//   واجهة الوكلاء (توكن، لا جلسة): /api/docs-api/ping | search | list | doc/:key | doc/:key/file
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { PassThrough } = require('node:stream');
const D = require('./db');
const { sendErr } = require('./httperr');   // بند تدقيق النصوص ٣
const EX = require('./docextract');   // محرك اقتراح الحقول (نص → حقول، من غير أي كتابة)
const OCR = require('./dococr');       // قراءة الصور (Tesseract CLI أو tesseract.js)
const DR = require('./docrender');     // رندر صفحات الـPDF لصور — نفس مسار gs الذي تستخدمه القراءة

const DIR = path.join(D.DATA_DIR, 'docstore');
const TMP = path.join(DIR, 'tmp');
fs.mkdirSync(DIR, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const MB = 1024 * 1024;
const UL = require('./uploadlimits');   // مصدر واحد لحدود الرفع (ADMIN-UPLOAD-LIMIT-MISMATCH)
const LIMIT_NORMAL = UL.NORMAL;   // صور / PDF / Word / Excel / نص / أرشيف
const LIMIT_VIDEO = UL.VIDEO;   // فيديو
const MAX_IMG_SIDE = 1600;          // أقصى ضلع للصورة بعد الضغط (قرار محمد 6/12: صور 1600 بكسل / ~300 كيلو)
const MAX_IMG_BYTES = 400 * 1024;   // سقف أمان للصورة بعد الضغط (الواجهة بتضغط لحد ~300 كيلو)
const SHIPMENT_SECTIONS = ['waybill', 'pod', 'shipment_photos', 'truck_driver'];
const MEDIA_SECTION = 'media';   // أصول الميديا والتسويق (لوجو/هوية/صور صفحة الهبوط) — غير مرتبطة بنقلة
const MEDIA_KINDS = ['image', 'video'];
const MONEY_SECTIONS = ['invoices'];   // أي شيء فيه مال (إيصال/فاتورة/تحويل/محضر تحصيل) يُخزن على السيرفر
const MEDIA_OK_SECTIONS = SHIPMENT_SECTIONS.concat(MONEY_SECTIONS, [MEDIA_SECTION]);   // الأقسام التي تُخزن فيها الميديا من غير رقم نقلة
const ERR_MEDIA_POLICY = 'الصور والفيديوهات بتتخزن على السيرفر بس لو متعلقة بنقلة (بوليصة / إثبات تسليم / صور شحنة / أوراق العربية والسائق) أو مستند فيه فلوس (إيصال / فاتورة / تحويل / محضر تحصيل) أو أصل ميديا (لوجو/هوية/صور صفحة الهبوط). اكتب رقم البوليصة، أو حطها في قسم الميديا أو الفواتير، أو سيب الملف على تليفونك.';
const ERR_IMG_BIG = `الصور بتتضغط قبل التخزين: أقصى ${MAX_IMG_SIDE} بكسل وأقصى ${Math.round(MAX_IMG_BYTES / 1024)} كيلو للصورة. ارفعها من شاشة المستندات وهي هتتضغط أوتوماتيك.`;
const MAX_TAGS = 20;
const MAX_DESC = 2000;
// ---------- المقاسات الجاهزة لصفحة الهبوط (طلب المالك 7/12) ----------
// كل مقاس يُولَّد في المتصفح (canvas) ويُخزَّن كنسخة مشتقة بجوار الأصل في docstore.
// الأصل نفسه ما بيتلمسش ولا بيتستبدل — النسخة ليها صف لوحدها في document_variants.
const PRESETS = {
  cover: { key: 'cover', title: 'غلاف الصفحة', w: 1600, h: 900, mime: 'image/jpeg', ext: '.jpg', fit: 'cover', note: '16:9 — هيرو صفحة الهبوط' },
  card: { key: 'card', title: 'بطاقة الخدمة', w: 800, h: 600, mime: 'image/jpeg', ext: '.jpg', fit: 'cover', note: '4:3 — كارت الخدمة' },
  icon: { key: 'icon', title: 'أيقونة', w: 512, h: 512, mime: 'image/png', ext: '.png', fit: 'contain', note: '512×512 — بخلفية شفافة' },
  social: { key: 'social', title: 'مربعة للسوشيال', w: 1080, h: 1080, mime: 'image/jpeg', ext: '.jpg', fit: 'cover', note: '1:1 — بوست سوشيال' },
};
const PRESET_KEYS = Object.keys(PRESETS);
const VARIANT_MAX_BYTES = 4 * MB;   // سقف نسخة المقاس الجاهز

// ---------- الأنواع ----------
const TYPES = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.html': 'text/html; charset=utf-8',
  '.zip': 'application/zip',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg',
};
const VIDEO_EXT = ['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi'];
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.svg'];   // SVG للوجوهات والهوية
const TEXT_EXT = ['.txt', '.csv', '.md', '.json', '.xml', '.html'];
const KIND_OF = { '.pdf': 'pdf', '.doc': 'word', '.docx': 'word', '.xls': 'excel', '.xlsx': 'excel', '.ppt': 'slides', '.pptx': 'slides', '.zip': 'archive' };
const KIND_LABEL = { image: 'صورة', video: 'فيديو', audio: 'صوت', pdf: 'PDF', word: 'Word', excel: 'Excel', slides: 'عرض تقديمي', archive: 'أرشيف', text: 'نص', other: 'ملف' };

const kindOf = (ext) => VIDEO_EXT.includes(ext) ? 'video' : IMAGE_EXT.includes(ext) ? 'image' : (KIND_OF[ext] || (['.mp3', '.wav', '.m4a', '.ogg'].includes(ext) ? 'audio' : TEXT_EXT.includes(ext) ? 'text' : 'other'));
const isVideo = (ext) => VIDEO_EXT.includes(ext);
const limitFor = (ext) => isVideo(ext) ? LIMIT_VIDEO : LIMIT_NORMAL;
const mbTxt = (n) => (n / MB).toFixed(n % MB ? 1 : 0);

// توقيع بداية الملف لازم يطابق الامتداد (يمنع ملف متنكر بامتداد تاني)
function magicOk(ext, head) {
  const h = head;
  const ascii = (a, b) => h.subarray(a, b).toString('latin1');
  const hex = (a, b) => h.subarray(a, b).toString('hex');
  if (ext === '.pdf') return ascii(0, 5) === '%PDF-';
  if (ext === '.png') return hex(0, 4) === '89504e47';
  if (ext === '.jpg' || ext === '.jpeg') return h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff;
  if (ext === '.gif') return ascii(0, 4) === 'GIF8';
  if (ext === '.webp') return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
  if (ext === '.svg') { const head = ascii(0, 400).trim(); return head.startsWith('<') && /<svg[\s>]/i.test(ascii(0, 4096)); }
  if (ext === '.heic') return ascii(4, 8) === 'ftyp' && /^(heic|heix|hevc|mif1|msf1)$/.test(ascii(8, 12));
  if (ext === '.docx' || ext === '.xlsx' || ext === '.pptx' || ext === '.zip') return hex(0, 4) === '504b0304';
  if (ext === '.doc' || ext === '.xls' || ext === '.ppt') return hex(0, 4) === 'd0cf11e0';
  if (ext === '.mp4' || ext === '.m4v' || ext === '.mov') return ascii(4, 8) === 'ftyp';
  if (ext === '.webm' || ext === '.mkv') return hex(0, 4) === '1a45dfa3';
  if (ext === '.avi') return ascii(0, 4) === 'RIFF' && ascii(8, 11) === 'AVI';
  if (ext === '.wav') return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE';
  if (ext === '.mp3') return ascii(0, 3) === 'ID3' || (h[0] === 0xff && (h[1] & 0xe0) === 0xe0);
  if (ext === '.ogg' || ext === '.m4a') return ascii(0, 4) === 'OggS' || ascii(4, 8) === 'ftyp';
  // نص: ممنوع أي بايت صفر في أول 4 كيلو
  return !h.subarray(0, 4096).includes(0);
}

// أبعاد الصورة من الهيدر (JPEG/PNG/WebP) — من غير أي مكتبة
function imgSize(buf) {
  try {
    if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1]; i += 2;
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) continue;
        const len = buf.readUInt16BE(i);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 3), w: buf.readUInt16BE(i + 5) };
        i += len;
      }
    }
    if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
      const t = buf.toString('latin1', 12, 16);
      if (t === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
      if (t === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
      if (t === 'VP8L') { const b = buf.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }; }
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:152' }); /* مش صورة مقروءة */ }
  return null;
}

// ---------- التصنيف الأوتوماتيك ----------
// توحيد الحروف العربية حتى يعمل البحث بالكلمات مع كل صيغ الكتابة
function norm(s) {
  return String(s || '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s._-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    // «ال» التعريف تُزال من أول الكلمة حتى تساوي «السجل التجاري» «سجل تجاري» في البحث
    .split(' ').map((w) => (w.length > 3 && w.startsWith('ال') ? w.slice(2) : w)).join(' ');
}
const KW = {
  official: ['سجل تجاري', 'بطاقه ضريبيه', 'بطاقه ضريبية', 'ترخيص', 'رخصه', 'تاسيس', 'عقد التاسيس', 'كود ضريبي', 'رقم ضريبي', 'شهاده', 'فيش', 'تصريح', 'صحيفه الحاله الجنائيه', 'utra', 'gafi', 'commercial register', 'tax card', 'tax id', 'incorporation', 'articles of association', 'license', 'licence', 'certificate'],
  contracts: ['عقد', 'اتفاقيه', 'اتفاق', 'contract', 'agreement', 'nda', 'ايجار', 'تمليك', 'lease', 'mou', 'بروتوكول'],
  insurance: ['تامين', 'وثيقه تامين', 'بوليصه تامين', 'ضد الغير', 'تغطيه', 'insurance', 'policy', 'coverage'],
  invoices: ['فاتوره', 'ايصال', 'ايصال دفع', 'سداد', 'تحصيل', 'محضر تحصيل', 'تحويل', 'حواله', 'دفعه', 'مطالبه', 'invoice', 'receipt', 'bill', 'vat', 'payment', 'transfer', 'قيمه مضافه', 'خصم وتحصيل'],
  waybill: ['بوليصة', 'بوليصه', 'بوالص', 'بوليصه شحن', 'waybill', 'bill of lading', 'bol', 'شحنه رقم', 'نقله رقم'],
  pod: ['اثبات تسليم', 'إثبات التسليم', 'تسليم', 'استلام', 'توقيع العميل', 'proof of delivery', 'pod', 'delivery note'],
  shipment_photos: ['صور الشحنه', 'صور شحنه', 'صوره شحنه', 'شحنه', 'تحميل', 'تفريغ', 'shipment photo'],
  truck_driver: ['اوراق العربيه', 'أوراق العربية', 'رخصه عربيه', 'رخصه القياده', 'رخصة القيادة', 'دفتر العربيه', 'السائق', 'driver', 'vehicle papers', 'truck papers'],
  media: ['صوره', 'صور', 'photo', 'image', 'pic', 'screenshot', 'لقطه'],
  brand: ['لوجو', 'شعار', 'هويه', 'براند', 'logo', 'brand', 'identity', 'icon', 'ايقونه', 'banner', 'بانر', 'cover', 'غلاف'],
  videos: ['فيديو', 'مقطع', 'video', 'clip', 'reel'],
};
const SECTION_ORDER = ['waybill', 'pod', 'shipment_photos', 'truck_driver', 'official', 'contracts', 'insurance', 'invoices', 'other'];
// [key, title, أدوار المشاهدة, أدوار الرفع/التعديل, الترتيب] — قرار محمد 6/12: الورق الرسمي والعقود الرفع فيها للأدمن والأوبريشن بس،
// والباقي كل قسم يرفع في قسمه. الحذف أدمن بس في كل الأقسام (سيرفر-سايد).
const DEFAULT_SECTIONS = [
  ['official', 'الورق الرسمي', 'admin,executive,accountant,operations', 'admin,operations', 1],
  ['contracts', 'العقود', 'admin,executive,sales,accountant,operations', 'admin,operations', 2],
  ['invoices', 'الفواتير', 'admin,executive,accountant,sales', 'admin,executive,accountant,sales', 3],
  ['insurance', 'التأمينات', 'admin,executive,operations,accountant', 'admin,executive,operations,accountant', 4],
  ['waybill', 'البوالص', 'admin,executive,operations,data', 'admin,executive,operations,data', 5],
  ['pod', 'إثبات التسليم', 'admin,executive,operations,data', 'admin,executive,operations,data', 6],
  ['shipment_photos', 'صور الشحنة', 'admin,executive,operations,data', 'admin,executive,operations,data', 7],
  ['truck_driver', 'أوراق العربية والسائق', 'admin,executive,operations,data', 'admin,executive,operations,data', 8],
  ['media', 'الميديا', 'admin,executive,sales,operations', 'admin,executive,sales', 9],
  ['other', 'مستندات أخرى', 'admin,executive', 'admin,executive', 10],
];

// نص من ملفات النص (كامل) ومن PDF (أفضل جهد: نفك ضغط الـ streams ونلم ما بين الأقواس)
function textOf(ext, buf) {
  try {
    if (TEXT_EXT.includes(ext)) return buf.subarray(0, 64 * 1024).toString('utf8');
    if (ext !== '.pdf') return '';
    const s = buf.toString('latin1');
    let out = '';
    const re = /stream\r?\n?([\s\S]{20,200000}?)\r?\n?endstream/g;
    let m, n = 0;
    while ((m = re.exec(s)) && n < 40) {
      n++;
      let chunk = null;
      try { chunk = zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:209' }); chunk = null; }
      if (!chunk) continue;
      out += ' ' + (chunk.match(/\((?:\\.|[^()\\]){1,200}\)/g) || []).map((t) => t.slice(1, -1)).join(' ');
      if (out.length > 64 * 1024) break;
    }
    return out;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:215' }); return ''; }
}

// يرجّع { section, confidence, reason, by }
function classify({ name, ext, buffer }) {
  const kind = kindOf(ext);
  if (kind === 'image' || kind === 'video') {
    const n0 = norm(name);
    for (const section of SHIPMENT_SECTIONS) {
      for (const kw of (KW[section] || [])) if (n0.includes(norm(kw))) return { section, confidence: 80, reason: 'اسم الملف بيقول: ' + kw, by: 'name' };
    }
    for (const kw of (KW.invoices || [])) if (n0.includes(norm(kw))) return { section: 'invoices', confidence: 75, reason: 'مستند فيه مبالغ: ' + kw, by: 'name' };
    // أصول الميديا بالكلمات الدالة فقط (لوجو/هوية/بانر) — «صورة» وحدها ليست دليلًا على أنها أصل تسويقي
    for (const kw of KW.brand) if (n0.includes(norm(kw))) return { section: MEDIA_SECTION, confidence: 70, reason: 'أصل ميديا: ' + kw, by: 'name' };
    return { section: 'shipment_photos', confidence: 40, reason: 'ميديا — تُخزَّن على السيرفر فقط إن كانت متعلقة بنقلة أو فيها مبالغ', by: 'ext' };
  }
  const nameN = norm(name);
  const textN = norm(textOf(ext, buffer || Buffer.alloc(0)));
  let best = { section: 'other', score: 0, reason: 'لا كلمات دالة', by: 'none' };
  for (const section of SECTION_ORDER) {
    if (section === 'other') continue;
    let score = 0, reason = '';
    for (const kw of KW[section]) {
      const k = norm(kw);
      if (!k) continue;
      if (nameN.includes(k)) { score += 3; if (!reason) reason = 'الاسم فيه «' + kw + '»'; }
      else if (textN && textN.includes(k)) { score += 1; if (!reason) reason = 'المحتوى فيه «' + kw + '»'; }
    }
    if (score > best.score) best = { section, score, reason, by: nameN.includes(norm(KW[section][0])) ? 'name' : 'text' };
  }
  if (!best.score) return { section: 'other', confidence: 30, reason: 'لا كلمات دالة — راجعه واختر القسم', by: 'none' };
  const confidence = Math.min(95, 55 + best.score * 10);
  return { section: best.section, confidence, reason: best.reason, by: best.by };
}

// ---------- قاعدة البيانات ----------
D.db.exec(`CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  mime TEXT,
  ext TEXT,
  kind TEXT,
  size INTEGER NOT NULL DEFAULT 0,
  stored TEXT NOT NULL,
  sha256 TEXT,
  orig_stored TEXT,
  orig_sha256 TEXT,
  orig_size INTEGER,
  orig_mime TEXT,
  orig_ext TEXT,
  orig_name TEXT,
  section TEXT NOT NULL DEFAULT 'other',
  section_by TEXT,
  shipment_ref TEXT,
  classify_note TEXT,
  description TEXT,
  tags TEXT,
  visible_roles TEXT,
  uploaded_by TEXT,
  uploaded_by_name TEXT,
  uploaded_at TEXT NOT NULL,
  updated_at TEXT,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS documents_section ON documents(section, id);
CREATE INDEX IF NOT EXISTS documents_at ON documents(uploaded_at);
CREATE INDEX IF NOT EXISTS documents_hash ON documents(sha256);
CREATE TABLE IF NOT EXISTS document_sections (
  key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  roles TEXT NOT NULL,
  upload_roles TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 99
);
CREATE TABLE IF NOT EXISTS document_access (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_id INTEGER,
  action TEXT NOT NULL,
  actor TEXT,
  actor_name TEXT,
  actor_kind TEXT NOT NULL DEFAULT 'user',
  ip TEXT,
  detail TEXT,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS document_access_doc ON document_access(doc_id, id);
CREATE INDEX IF NOT EXISTS document_access_at ON document_access(at);
CREATE TABLE IF NOT EXISTS docstore_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  sections TEXT NOT NULL DEFAULT 'all',
  created_by TEXT,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  last_ip TEXT,
  uses INTEGER NOT NULL DEFAULT 0,
  revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS document_favorites (
  doc_id INTEGER NOT NULL,
  username TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (doc_id, username)
);
CREATE INDEX IF NOT EXISTS document_favorites_user ON document_favorites(username, doc_id);
CREATE TABLE IF NOT EXISTS document_variants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_id INTEGER NOT NULL,
  preset TEXT NOT NULL,
  stored TEXT NOT NULL,
  mime TEXT,
  ext TEXT,
  w INTEGER,
  h INTEGER,
  size INTEGER,
  created_by TEXT,
  created_at TEXT,
  UNIQUE(doc_id, preset)
);
CREATE TABLE IF NOT EXISTS document_fields (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  value TEXT,
  confidence INTEGER,
  source TEXT NOT NULL DEFAULT 'approved',
  evidence TEXT,
  approved_by TEXT,
  approved_by_name TEXT,
  approved_at TEXT NOT NULL,
  UNIQUE(doc_id, key)
);
CREATE TABLE IF NOT EXISTS document_suggestions (
  doc_id INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending',
  engine TEXT,
  doc_type TEXT,
  text_len INTEGER NOT NULL DEFAULT 0,
  fields TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  ocr_engine TEXT,
  ocr_conf REAL,
  reviewed_by TEXT,
  reviewed_at TEXT
);
`);

{
  const ins = D.db.prepare('INSERT OR IGNORE INTO document_sections(key,title,roles,upload_roles,sort) VALUES(?,?,?,?,?)');
  for (const s of DEFAULT_SECTIONS) ins.run(s[0], s[1], s[2], s[3], s[4]);
  // ترقية قواعد قديمة (لو الجداول كانت موجودة قبل قرار الصلاحيات/النقلة)
  const cols = (t) => { try { return D.db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:370' }); return []; } };
  if (!cols('documents').includes('shipment_ref')) D.db.exec('ALTER TABLE documents ADD COLUMN shipment_ref TEXT');
  // الأصل بالبايت (قرار محمد 7/12): كل ملف جديد بيتخزن زي ما اترفع، والمعاينة المضغوطة نسخة إضافية.
  // الصفوف القديمة orig_stored = NULL معناها إن stored هو نفسه الأصل.
  for (const [c, t] of [['orig_stored', 'TEXT'], ['orig_sha256', 'TEXT'], ['orig_size', 'INTEGER'], ['orig_mime', 'TEXT'], ['orig_ext', 'TEXT'], ['orig_name', 'TEXT']]) {
    if (!cols('documents').includes(c)) D.db.exec('ALTER TABLE documents ADD COLUMN ' + c + ' ' + t);
  }
  if (!cols('document_sections').includes('upload_roles')) {
    D.db.exec("ALTER TABLE document_sections ADD COLUMN upload_roles TEXT NOT NULL DEFAULT ''");
    D.db.exec("UPDATE document_sections SET upload_roles=roles WHERE upload_roles=''");
    D.db.prepare("UPDATE document_sections SET upload_roles='admin,operations' WHERE key IN ('official','contracts')").run();
  }
  if (!cols('document_fields').includes('ocr_conf')) D.db.exec('ALTER TABLE document_fields ADD COLUMN ocr_conf REAL');
}

const now = () => new Date().toISOString();
const sections = () => D.db.prepare('SELECT * FROM document_sections ORDER BY sort, key').all();
const sectionOf = (key) => sections().find((s) => s.key === key) || null;
const rolesOf = (key) => { const s = sectionOf(key); return s ? String(s.roles || '').split(',').map((x) => x.trim()).filter(Boolean) : []; };
// الأدمن دائمًا يرى كل شيء، وباقي الأدوار حسب صلاحية القسم
const canSection = (u, key) => !!u && (u.role === 'admin' || rolesOf(key).includes(u.role));
// الرفع والتعديل: أدوار الرفع الخاصة بالقسم (لا أدوار المشاهدة) — قرار محمد 6/12
const uploadRolesOf = (key) => { const s = sectionOf(key); return s ? String(s.upload_roles || '').split(',').map((x) => x.trim()).filter(Boolean) : []; };
const canUploadSec = (u, key) => !!u && (u.role === 'admin' || uploadRolesOf(key).includes(u.role));
const canDeleteDoc = (u) => !!u && u.role === 'admin';   // الحذف أدمن بس في كل الأقسام
// ٢٥ ديسمبر ٢٠٢٦ (UJ-DOCS-02): الحذف مقفول بقرار المالك 110220055 — الأرشفة هي البديل، وبرضه أدمن بس.
const canArchiveDoc = (u) => !!u && u.role === 'admin';
const visibleSections = (u) => sections().filter((s) => canSection(u, s.key)).map((s) => s.key);

const normIp = (ip) => String(ip || '').replace(/^::ffff:/, '').replace(/^::1$/, '127.0.0.1');
function logAccess({ docId, action, u, ip, detail, kind }) {
  try {
    D.db.prepare('INSERT INTO document_access(doc_id,action,actor,actor_name,actor_kind,ip,detail,at) VALUES(?,?,?,?,?,?,?,?)')
      .run(docId || null, action, (u && (u.username || u.actor)) || null, (u && (u.name || u.actor_name)) || null, kind || 'user', normIp(ip) || null, detail ? String(detail).slice(0, 400) : null, now());
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:404' }); /* السجل ما يعطّلش العملية */ }
}

const tagsOf = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
const cleanTags = (v) => {
  const list = Array.isArray(v) ? v : String(v || '').split(',');
  return [...new Set(list.map((x) => String(x).trim().replace(/[,#]/g, ' ').slice(0, 30)).filter(Boolean))].slice(0, MAX_TAGS);
};
const row = (r) => r && Object.assign({}, r, {
  tags: tagsOf(r.tags),
  kind_label: KIND_LABEL[r.kind] || 'ملف',
  is_image: r.kind === 'image',
  is_vector: String(r.ext || '') === '.svg',
  has_original: !!r.orig_stored,
  orig_size: r.orig_size != null ? r.orig_size : r.size,
  preview_separate: !!r.orig_stored && r.orig_stored !== r.stored,   // المعاينة نسخة غير الأصل
  is_video: r.kind === 'video',
  is_pdf: r.kind === 'pdf',
  section_title: (sectionOf(r.section) || {}).title || r.section,
  review: r.review || DEF_REVIEW, review_by: r.review_by || null, review_at: r.review_at || null, review_note: r.review_note || null,
  roles: String(r.visible_roles || '').split(',').filter(Boolean),
});
// ٢٥ ديسمبر ٢٠٢٦ (UJ-DOCS-02): الأرشفة بديل الحذف — عمود مستقل، مش deleted_at.
try { D.db.exec('ALTER TABLE documents ADD COLUMN archived_at TEXT'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:427' }); /* العمود موجود */ }
const getDoc = (id) => D.db.prepare('SELECT * FROM documents WHERE id=? AND deleted_at IS NULL').get(+id);

// ---------- اقتراح الحقول (قراءة آلية — اقتراحات فقط، لا كتابة على السجل) ----------
const FIELD_KEYS = new Set(EX.FIELDS.map((f) => f.key));
const labelOf = (k) => ((EX.FIELDS.find((f) => f.key === k) || {}).label || k);
const fieldsOf = (id) => D.db.prepare('SELECT key,value,confidence,source,evidence,approved_by_name,approved_at,ocr_conf FROM document_fields WHERE doc_id=? ORDER BY id').all(+id).map((f) => Object.assign({}, f, { state: 'confirmed' }));
function suggestionOf(id) {
  const r = D.db.prepare('SELECT * FROM document_suggestions WHERE doc_id=?').get(+id);
  if (!r) return { status: 'none', fields: [], notes: [], engine: null, created_at: null };
  let fields = [], notes = [];
  try { fields = JSON.parse(r.fields || '[]'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:438' }); fields = []; }
  try { notes = JSON.parse(r.notes || '[]'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:439' }); notes = []; }
  let docType = null;
  try { docType = r.doc_type ? JSON.parse(r.doc_type) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:441' }); docType = null; }
  return { status: r.status, engine: r.engine, doc_type: docType, text_len: r.text_len, fields, notes, created_at: r.created_at, reviewed_at: r.reviewed_at, ocr_engine: r.ocr_engine || null, ocr_conf: r.ocr_conf != null ? r.ocr_conf : null };
}
function docText(d) {
  try {
    const full = fs.readFileSync(path.join(DIR, path.basename(String(d.stored || ''))));
    return textOf(d.ext, full) || '';
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:448' }); return ''; }
}
// ينفّذ القراءة ويخزّن الاقتراح كـ pending — لا يمس document_fields أصلًا
// كل حقل يرجع بـsource (ocr|text) وstate (suggested)، والأرقام القادمة من قراءة آلية
// تُوضع عليها needs_manual: لا رقم مقروء آليًا يُحفظ حتى يؤكده الموظف.
const NUMERIC_KEYS = new Set(['national_id', 'tax_id', 'commercial_register', 'license_no', 'waybill', 'amount', 'issue_date', 'expiry_date']);

async function runSuggest(d) {
  let text = docText(d);
  let ocr = null;
  const st = OCR.status();
  if (!text && (d.kind === 'image' || d.kind === 'pdf')) {
    const full = path.join(DIR, path.basename(String(d.stored || '')));
    const o = await OCR.read(full, d.kind === 'pdf' ? { maxPages: OCR.PDF_MAX_PAGES } : undefined);
    if (o && o.ok && String(o.text || '').trim()) {
      text = o.text;
      ocr = { engine: o.engine, conf: o.meanConf != null ? o.meanConf : null, ms: o.ms || null, psm: o.psm || null, pages: o.pages || null, rotated: o.rotated || (o.page_detail && o.page_detail[0] ? o.page_detail[0].rotated : 0) || 0 };
    } else if (o && !o.ok) {
      return { ok: false, needs_ocr: true, engine: null, fields: [], notes: [], text_len: 0, message: 'القراءة على الملف ما نجحتش: ' + (o.reason || 'سبب غير معروف') };
    }
  }
  const ocrKinds = ['image', 'pdf', 'video', 'other', 'slides', 'archive', 'excel', 'word'];
  if (!String(text || '').trim() && ocrKinds.includes(d.kind)) {
    return {
      ok: false, needs_ocr: true, engine: null, fields: [], notes: [], text_len: 0,
      message: st.ok
        ? 'ما طلعش نص من الملف. جرّب صورة أوضح أو صفحة أوضح.'
        : ('قراءة الصور غير مفعَّلة على السيرفر بعد. ' + (st.reason || '')),
    };
  }
  const r = EX.extract(text, { section: d.section, name: d.name });
  const notes = (r.notes || []).slice();
  if (ocr) {
    notes.push('القراءة الآلية: ' + ocr.engine + (ocr.conf != null ? ' — ثقة ' + ocr.conf + '٪' : '') + (ocr.pages ? ' — ' + ocr.pages + ' صفحة' : '') + (ocr.rotated ? ' — الصفحة كانت مايلة ' + ocr.rotated + '° واتعدّلت' : ''));
    notes.push('الأرقام الآتية من القراءة الآلية تحتاج تأكيدًا من الصورة قبل الحفظ.');
  }
  const fields = (r.fields || []).map((f) => {
    const o = Object.assign({}, f, { source: ocr ? 'ocr' : 'text', state: 'suggested' });
    if (ocr && NUMERIC_KEYS.has(f.key)) { o.needs_manual = true; o.hint = 'رقم مقروء آليًا — راجعه في الصورة وأكده'; }
    if (String(f.value || '').length > 60 || (f.confidence || 0) < 65) o.needs_review = true;
    return o;
  });
  const out = {
    ok: r.ok, engine: ocr ? ocr.engine : r.engine, fields, notes,
    doc_type: r.doc_type, text_len: r.text_len, ocr,
    message: r.ok ? null : 'لا توجد حقول واضحة في النص. ويمكنك كتابتها بيدك من «تعديل البيانات».',
  };
  D.db.prepare(`INSERT INTO document_suggestions(doc_id,status,engine,doc_type,text_len,fields,notes,created_at,ocr_engine,ocr_conf)
    VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(doc_id) DO UPDATE SET status='pending',engine=excluded.engine,doc_type=excluded.doc_type,
      text_len=excluded.text_len,fields=excluded.fields,notes=excluded.notes,created_at=excluded.created_at,reviewed_by=NULL,reviewed_at=NULL,
      ocr_engine=excluded.ocr_engine,ocr_conf=excluded.ocr_conf`)
    .run(d.id, 'pending', out.engine, r.doc_type ? JSON.stringify(r.doc_type) : null, r.text_len, JSON.stringify(fields), JSON.stringify(notes), now(), ocr ? ocr.engine : null, ocr && ocr.conf != null ? ocr.conf : null);
  return out;
}

// ---------- قراءة في الخلفية ----------
// الصفحة الممسوحة بتاخد من ١٠ لـ٤٠ ثانية (تحويل + تدوير + قراءة)، فالـPDF بيتقرا في الخلفية
// والواجهة تسأل «هل ما زال يقرأ؟» بدل أن يعلّق الـrequest.
const JOBS = new Map();
const JOB_TIMEOUT_MS = 10 * 60 * 1000;
function jobReading(id) {
  const t = JOBS.get(+id);
  if (!t) return false;
  if (Date.now() - t > JOB_TIMEOUT_MS) { JOBS.delete(+id); return false; }
  return true;
}
function startSuggestJob(d) {
  JOBS.set(+d.id, Date.now());
  runSuggest(d).catch(() => {}).finally(() => JOBS.delete(+d.id));
}
// الملف بطيء إن كان PDF من غير طبقة نص (سكانر) — هذا ما يُقرأ بالصور
const isSlowRead = (d) => d.kind === 'pdf' && !String(docText(d) || '').trim();


// ---------- الرفع ----------
function errTooBig(ext) {
  return { tooBig: true, error: `حجم الملف أكبر من الحد المسموح (${mbTxt(limitFor(ext))} ميجا ${isVideo(ext) ? 'للفيديو' : 'للملفات'}). قلّل الحجم أو اضغط الفيديو وجرّب تاني.` };
}
function receiveToFile(req, limit) {
  return new Promise((resolve, reject) => {
    const tmp = path.join(TMP, crypto.randomBytes(12).toString('hex') + '.part');
    const out = fs.createWriteStream(tmp, { mode: 0o600 });
    const pt = new PassThrough();
    let n = 0, failed = false;
    const fail = (err) => {
      if (failed) return; failed = true;
      try { pt.unpipe(out); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:535' });}
      try { out.destroy(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:536' });}
      try { fs.unlinkSync(tmp); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:537' });}
      reject(err);
    };
    req.on('data', (c) => { n += c.length; if (n > limit) { fail(Object.assign(new Error('too big'), { tooBig: true })); try { req.destroy(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:540' });} } });
    req.on('error', fail);
    out.on('error', fail);
    pt.on('error', fail);
    out.on('finish', () => { if (!failed) resolve({ tmp, size: n }); });
    req.pipe(pt).pipe(out);
  });
}

async function doUpload({ req, res, u, send, ip, forcedSection, agent }) {
  const rawName = String(req.headers['x-doc-name'] || '').trim();
  let name = '';
  try { name = decodeURIComponent(rawName); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:552' }); name = rawName; }
  name = path.basename(String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')).trim().slice(0, 180);
  if (!name) return send(res, 400, { error: 'لا يوجد اسم ملف. أرسله في الهيدر x-doc-name.' }), true;
  const dec = (v) => { try { return decodeURIComponent(String(v || '')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:555' }); return String(v || ''); } };
  const ext = path.extname(name).toLowerCase();
  if (!TYPES[ext]) return send(res, 400, { error: `نوع الملف (${ext || 'بدون امتداد'}) غير مسموح. المسموح: PDF، صور، Word، Excel، PowerPoint، فيديو، صوت، نص، ZIP.` }), true;
  const limit = limitFor(ext);
  const cl = +req.headers['content-length'] || 0;
  if (cl && cl > limit) return send(res, 413, errTooBig(ext)), true;
  let got;
  try { got = await receiveToFile(req, limit); } catch (e) { if (e && e.tooBig) return send(res, 413, errTooBig(ext)), true; throw e; }
  const cleanup = () => { try { fs.unlinkSync(got.tmp); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:563' });} };
  if (!got.size) { cleanup(); return send(res, 400, { error: 'الملف فاضي.' }), true; }
  // فحص التوقيع
  const fd = fs.openSync(got.tmp, 'r'); const head = Buffer.alloc(4096); const hn = fs.readSync(fd, head, 0, 4096, 0); fs.closeSync(fd);
  if (!magicOk(ext, head.subarray(0, hn))) { cleanup(); return send(res, 400, { error: 'محتوى الملف لا يطابق امتداده. اتأكد إن الملف سليم وإن الامتداد صح.' }), true; }
  // التصنيف: بالنوع أولاً، وبعدين الاسم/المحتوى. المستخدم يقدر يفرض قسماً من الأول.
  const full = fs.readFileSync(got.tmp);
  const cls = classify({ name, ext, buffer: full });
  const sec = forcedSection && sectionOf(forcedSection) ? forcedSection : cls.section;
  if (forcedSection && !sectionOf(forcedSection)) { cleanup(); return send(res, 400, { error: 'القسم غير معروف.' }), true; }
  if (!canSection(u, sec)) { cleanup(); return send(res, 403, { error: 'غير مسموح لك بالرفع في هذا القسم.' }), true; }
  if (!canUploadSec(u, sec)) { cleanup(); return send(res, 403, { error: 'الرفع في هذا القسم للأدمن والتشغيل فقط.', code: 'upload_forbidden' }), true; }
  const upKind = kindOf(ext);
  const shipment = dec(req.headers['x-doc-shipment']).trim().slice(0, 60) || null;
  // الميديا تتخزن على السيرفر بس لو: فيه رقم بوليصة/رحلة، أو القسم متعلق بنقلة/فلوس واتحدد بكلمة دالة أو اختاره المستخدم
  const mediaSecOk = MEDIA_OK_SECTIONS.includes(sec) && (cls.by === 'name' || !!forcedSection);
  if (MEDIA_KINDS.includes(upKind) && !shipment && !mediaSecOk) {
    cleanup(); return send(res, 422, { error: ERR_MEDIA_POLICY, code: 'media_needs_shipment' }), true;
  }
  // قرار محمد 7/12: لا ضغط ولا تحويل صيغة عند الرفع. ما يصل يُخزَّن بالبايت كما هو،
  // والمعاينة المضغوطة تأتي بعد ذلك كنسخة إضافية (POST /:id/preview) — الأصل لا يتغير.
  const dim = upKind === 'image' ? imgSize(full) : null;
  const sha = crypto.createHash('sha256').update(full).digest('hex');
  const stored = crypto.randomBytes(16).toString('hex') + ext;
  const dest = path.join(DIR, stored);
  try { fs.renameSync(got.tmp, dest); } catch (e) { cleanup(); throw e; }
  try { fs.chmodSync(dest, 0o600); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:589' });}
  // نفس الملف بالظبط؟ نرجّع الموجود بدل التكرار
  const dup = D.db.prepare('SELECT * FROM documents WHERE sha256=? AND deleted_at IS NULL').get(sha);
  if (dup) {
    try { fs.unlinkSync(dest); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:593' });}
    // الرد لازم يقول الحقيقة: الملف موجود، والقسم ما اتغيّرش حتى لو الطلب طلب قسم تاني.
    // النقل الحقيقي من PATCH /api/documents/:id — الرفع التاني مش طلب نقل واضح.
    const wantSec = forcedSection && sectionOf(forcedSection) ? forcedSection : null;
    const secRow = sectionOf(dup.section) || {};
    return send(res, 200, { ok: true, duplicate: true, doc: row(dup),
      current_section: dup.section, current_section_title: secRow.title || dup.section,
      section_unchanged: !!(wantSec && wantSec !== dup.section) }), true;
  }
  const desc = dec(req.headers['x-doc-desc']).trim().slice(0, MAX_DESC) || null;
  const tags = cleanTags(dec(req.headers['x-doc-tags']));
  const info = D.db.prepare(`INSERT INTO documents(code,name,mime,ext,kind,size,stored,sha256,orig_stored,orig_sha256,orig_size,orig_mime,orig_ext,orig_name,section,section_by,shipment_ref,classify_note,description,tags,visible_roles,uploaded_by,uploaded_by_name,uploaded_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(null, name, TYPES[ext], ext, kindOf(ext), got.size, stored, sha,
    stored, sha, got.size, TYPES[ext], ext, name, sec, forcedSection ? 'user' : 'auto', shipment,
    (forcedSection ? 'اختاره المستخدم' : cls.reason), desc, tags.join(','), rolesOf(sec).join(','), u.username, u.name || u.username, now(), now());
  const id = Number(info.lastInsertRowid);
  const code = 'DOC-' + String(id).padStart(5, '0');
  D.db.prepare('UPDATE documents SET code=? WHERE id=?').run(code, id);
  logAccess({ docId: id, action: 'upload', u, ip, kind: agent ? 'agent' : 'user', detail: `${name} (${sec})` });
  // اقتراح حقول أوتوماتيك بعد الرفع — اقتراحات بس، document_fields مابتتلمسش هنا
  let suggested = null;
  try {
    const doc0 = getDoc(id);
    if (isSlowRead(doc0)) {
      suggested = { status: 'needs_read', count: 0, ocr: null, message: 'الملف PDF من غير طبقة نص — اضغط «اقرأ المستند» لقراءته بالصور.' };
    } else {
      const s = await runSuggest(doc0);
      suggested = { status: s.needs_ocr ? 'needs_ocr' : (s.ok ? 'pending' : 'empty'), count: (s.fields || []).length, ocr: s.ocr || null };
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:622' }); suggested = null; }
  try { D.audit(u.username || u.actor, 'doc_upload', 'documents', code, { name, section: sec, size: got.size, auto: !forcedSection, via: agent ? 'agent' : 'ui' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:623' });}
  const out = row(getDoc(id));
  return send(res, 200, { ok: true, doc: out, classified: { section: cls.section, reason: cls.reason, confidence: cls.confidence }, forced: !!forcedSection, shipment_ref: shipment,
    original: { stored: true, size: got.size, sha256: sha, mime: TYPES[ext] },
    preview_hint: upKind === 'image' && ((dim && Math.max(dim.w, dim.h) > MAX_IMG_SIDE) || got.size > MAX_IMG_BYTES) ? { wanted: true, max_side: MAX_IMG_SIDE, max_bytes: MAX_IMG_BYTES } : { wanted: false }, suggested }), true;
}

// ---------- التحميل ----------
function sendFile(req, res, doc, url, inline) {
  const full = path.join(DIR, path.basename(String(doc.stored || '')));
  if (!doc.stored || !fs.existsSync(full)) { return sendErr(res, 404, 'الملف غير موجود على الخادم', 'The file is not on the server.'); }
  const st = fs.statSync(full);
  const type = TYPES[doc.ext] || 'application/octet-stream';
  const disp = inline ? 'inline' : 'attachment';
  const headers = {
    'Content-Type': type,
    'Content-Disposition': `${disp}; filename*=UTF-8''${encodeURIComponent(doc.name || 'file')}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    'Accept-Ranges': 'bytes',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; object-src 'self'",
  };
  // Range: ضروري لتشغيل الفيديو من المتصفح (سحب/تقديم)
  const range = String(req.headers.range || '');
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (m && (m[1] || m[2])) {
    let start = m[1] ? +m[1] : null;
    let end = m[2] ? +m[2] : null;
    if (start === null) { start = Math.max(0, st.size - end); end = st.size - 1; }
    else if (end === null || end >= st.size) end = st.size - 1;
    if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, Object.assign(headers, { 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 }));
    return fs.createReadStream(full, { start, end }).pipe(res);
  }
  res.writeHead(200, Object.assign(headers, { 'Content-Length': st.size }));
  fs.createReadStream(full).pipe(res);
}

// ---------- حالة مراجعة المستند (doc-review, قرار محمد 2026-12-10 عبر Main) ----------
const DEF_REVIEW = 'بانتظار المراجعة';
const REVIEW_STATES = ['بانتظار المراجعة', 'معتمد', 'مرفوض'];
try {
  const have = new Set(D.db.prepare('PRAGMA table_info(documents)').all().map((c) => c.name));
  for (const [c, t] of [['review', 'TEXT'], ['review_by', 'TEXT'], ['review_at', 'TEXT'], ['review_note', 'TEXT']]) {
    if (!have.has(c)) D.db.exec('ALTER TABLE documents ADD COLUMN ' + c + ' ' + t);
  }
} catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:669' });}

// ---------- البحث والقائمة ----------
function query(u, params, onlySections) {
  const q = String(params.get('q') || '').trim().slice(0, 120);
  const section = String(params.get('section') || '').trim();
  const shipment = String(params.get('shipment') || '').trim().slice(0, 60);
  const type = String(params.get('type') || '').trim();
  const from = String(params.get('from') || '').trim();
  const to = String(params.get('to') || '').trim();
  const sort = String(params.get('sort') || 'new').trim();
  const fav = String(params.get('fav') || '') === '1';           // المفضلة بس
  const tag = String(params.get('tag') || '').trim().slice(0, 40); // وسم واحد بالظبط
  const review = String(params.get('review') || '').trim();   // doc-review: فلتر حالة المراجعة
  const limit = Math.min(200, Math.max(1, +params.get('limit') || 60));
  const offset = Math.max(0, +params.get('offset') || 0);
  // نطاق التوكن (إن وُجد) بيدخل من هنا بدل نطاق الدور — فالصفوف والعدّاد والحجم والوسوم
  // والمفضلة كلهم بيتحسبوا على نفس النطاق، مش على كل المستودع.
  const vis = Array.isArray(onlySections) && onlySections.length ? onlySections.filter((k) => sectionOf(k)) : visibleSections(u);
  if (!vis.length) return { rows: [], total: 0, sections: [], hidden: true };
  const where = ['d.deleted_at IS NULL', `d.section IN (${vis.map(() => '?').join(',')})`];
  // ٢٥ ديسمبر ٢٠٢٦: المؤرشف بيتشال من القائمة الافتراضية، وبيظهر بـ?archived=1
  if (String(params.get('archived') || '') !== '1') where.push('d.archived_at IS NULL');
  const args = [...vis];
  if (section) { if (!vis.includes(section)) return { rows: [], total: 0, sections: [], forbidden: true }; where.push('d.section=?'); args.push(section); }
  if (review && REVIEW_STATES.includes(review)) { where.push('COALESCE(d.review,?) = ?'); args.push(DEF_REVIEW, review); }
  if (fav) { where.push('d.id IN (SELECT doc_id FROM document_favorites WHERE username=?)'); args.push(u.username || ''); }
  if (tag) { where.push("(',' || lower(d.tags) || ',') LIKE ?"); args.push('%,' + tag.toLowerCase() + ',%'); }
  if (q) {
    const like = '%' + q.replace(/[%_]/g, '') + '%';
    where.push('(d.name LIKE ? OR d.description LIKE ? OR d.tags LIKE ? OR d.code LIKE ? OR d.section LIKE ? OR d.shipment_ref LIKE ?)');
    args.push(like, like, like, like, like, like);
  }
  if (shipment) { where.push('d.shipment_ref LIKE ?'); args.push('%' + shipment.replace(/[%_]/g, '') + '%'); }
  if (type) {
    const kinds = { image: ['image'], video: ['video'], pdf: ['pdf'], word: ['word'], excel: ['excel'], audio: ['audio'], text: ['text'], archive: ['archive'], slides: ['slides'] }[type];
    if (kinds) { where.push(`d.kind IN (${kinds.map(() => '?').join(',')})`); args.push(...kinds); }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { where.push('d.uploaded_at >= ?'); args.push(from + 'T00:00:00.000Z'); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { where.push('d.uploaded_at <= ?'); args.push(to + 'T23:59:59.999Z'); }
  // الترتيب لازم يبقى حاسم: الترقيم بـ LIMIT/OFFSET بلا ترتيب حاسم بيخلي الصفوف تكرر أو تضيع بين الصفحات.
  const order = sort === 'old' ? 'd.uploaded_at ASC, d.id ASC'
    : sort === 'name' ? 'd.name COLLATE NOCASE ASC, d.id ASC'
      : sort === 'size' ? 'd.size DESC, d.id DESC'
        : 'd.uploaded_at DESC, d.id DESC';
  // 2026-12-14: فلتر عزل المستندات المربوطة بنقلة — داخل نفس شرط الـSQL حتى يعدّ العدّاد بعد الفلتر
  try {
    const _SC = require('./scope');
    const _raw = new Map(D.db.prepare('SELECT code,is_test,is_archived FROM operations').all().map((r) => [r.code, r]));
    const _testEnv = D.isTestEnv();
    const _refs = D.db.prepare("SELECT DISTINCT shipment_ref FROM documents WHERE coalesce(shipment_ref,'')<>'' AND deleted_at IS NULL").all().map((r) => r.shipment_ref).filter((r) => {
      const o = _raw.get(r); if (!o) return false;
      if (!_testEnv && (Number(o.is_test) === 1 || Number(o.is_archived) === 1)) return false;   // صفوف التيست/المؤرشفة لا تظهر لمستخدم حقيقي
      try { return _SC.seeCode('operations', r, u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:722' }); return false; }
    });
    where.push(`(coalesce(d.shipment_ref,'')='' OR d.shipment_ref IN (${_refs.length ? _refs.map(() => '?').join(',') : "''"}))`);
    args.push(..._refs);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:726' }); }
  const w = where.join(' AND ');
  const total = D.db.prepare(`SELECT COUNT(*) n FROM documents d WHERE ${w}`).get(...args).n;
  const rows = D.db.prepare(`SELECT d.* FROM documents d WHERE ${w} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, limit, offset).map(row);
  // المفضلة والنسخ الجاهزة للصفوف المعروضة (استعلامين بس مهما كان عدد الصفوف)
  const favSet = new Set(D.db.prepare('SELECT doc_id FROM document_favorites WHERE username=?').all(u.username || '').map((x) => x.doc_id));
  for (const r of rows) r.favorite = favSet.has(r.id);
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    const vs = D.db.prepare(`SELECT doc_id,preset,w,h,size FROM document_variants WHERE doc_id IN (${ids.map(() => '?').join(',')})`).all(...ids);
    const byDoc = new Map();
    for (const v of vs) { if (!byDoc.has(v.doc_id)) byDoc.set(v.doc_id, []); byDoc.get(v.doc_id).push({ preset: v.preset, w: v.w, h: v.h, size: v.size }); }
    for (const r of rows) r.variants = byDoc.get(r.id) || [];
  }
  const counts = Object.fromEntries(D.db.prepare(`SELECT section, COUNT(*) n FROM documents WHERE deleted_at IS NULL GROUP BY section`).all().map((r) => [r.section, r.n]));
  const secs = sections().filter((s) => vis.includes(s.key)).map((s) => ({ key: s.key, title: s.title, count: counts[s.key] || 0, roles: String(s.roles || '').split(',').filter(Boolean), upload_roles: uploadRolesOf(s.key), can_upload: canUploadSec(u, s.key) }));
  const totalSize = D.db.prepare(`SELECT COALESCE(SUM(size),0) n FROM documents d WHERE ${w}`).get(...args).n;
  // عدد المفضلة عند المستخدم الحالي (جوّه الأقسام المسموحة له)
  const favorites = D.db.prepare(`SELECT COUNT(*) n FROM documents d WHERE d.deleted_at IS NULL AND d.section IN (${vis.map(() => '?').join(',')}) AND d.id IN (SELECT doc_id FROM document_favorites WHERE username=?)`).get(...vis, u.username || '').n;
  // الوسوم المتاحة للفلتر (من كل ما يراه المستخدم، لا من نتيجة الفلتر)
  const tagRows = D.db.prepare(`SELECT tags FROM documents WHERE deleted_at IS NULL AND section IN (${vis.map(() => '?').join(',')}) AND tags IS NOT NULL AND tags<>''`).all(...vis);
  const tagMap = new Map();
  for (const tr of tagRows) for (const t of tagsOf(tr.tags)) tagMap.set(t, (tagMap.get(t) || 0) + 1);
  const tags = [...tagMap.entries()].map(([t, n]) => ({ tag: t, count: n })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ar')).slice(0, 80);
  return { rows, total, sections: secs, total_size: totalSize, favorites, tags, limit, offset };
}

// ---------- التوكنات ----------
const hashTok = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const tokenList = () => D.db.prepare('SELECT id,name,prefix,sections,created_by,created_at,last_used_at,last_ip,uses,revoked_at FROM docstore_tokens ORDER BY id DESC').all();
function tokenFind(raw) {
  const h = hashTok(raw);
  const rows = D.db.prepare('SELECT * FROM docstore_tokens WHERE revoked_at IS NULL').all();
  const hb = Buffer.from(h, 'hex');
  for (const r of rows) {
    const rb = Buffer.from(String(r.hash), 'hex');
    if (rb.length === hb.length && crypto.timingSafeEqual(rb, hb)) return r;
  }
  return null;
}
function tokenScope(t) {
  const list = String(t.sections || 'all').split(',').map((x) => x.trim()).filter(Boolean);
  return list.includes('all') ? visibleSections({ role: 'admin' }) : list;
}

// ---------- المسارات ----------
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'documents') return false;
  const ip = clientIp(req);
  const isAdmin = u.role === 'admin';
  if (!visibleSections(u).length && !isAdmin) throw forbid('مالكش صلاحية على أي قسم في المستودع. كلّم مدير النظام.');

  // الأقسام
  if (p[1] === 'sections') {
    if (method === 'GET') return send(res, 200, { sections: sections().map((s) => ({ key: s.key, title: s.title, roles: String(s.roles || '').split(',').filter(Boolean), upload_roles: uploadRolesOf(s.key), can: canSection(u, s.key), can_upload: canUploadSec(u, s.key), sort: s.sort })), roles: require('./meta').BASE_ROLES }), true;
    if (method === 'POST') {
      if (!isAdmin) throw forbid('تعديل صلاحيات الأقسام لمدير النظام فقط');
      const b = await readBody(req); const key = String(b.key || '');
      if (!sectionOf(key)) throw bad('القسم غير موجود');
      const roles = (Array.isArray(b.roles) ? b.roles : []).map(String).filter((r) => r in require('./meta').BASE_ROLES);
      if (!roles.includes('admin')) roles.push('admin');
      const title = String(b.title || sectionOf(key).title).trim().slice(0, 60) || sectionOf(key).title;
      let up = null;
      if (b.upload_roles !== undefined) {
        up = (Array.isArray(b.upload_roles) ? b.upload_roles : []).map(String).filter((r) => r in require('./meta').BASE_ROLES);
        if (!up.includes('admin')) up.push('admin');
      }
      D.db.prepare('UPDATE document_sections SET roles=?, title=? WHERE key=?').run(roles.join(','), title, key);
      if (up) D.db.prepare('UPDATE document_sections SET upload_roles=? WHERE key=?').run(up.join(','), key);
      D.db.prepare('UPDATE documents SET visible_roles=? WHERE section=? AND deleted_at IS NULL').run(roles.join(','), key);
      try { D.audit(u.username, 'doc_section_roles', 'documents', key, { roles, upload_roles: up }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:797' });}
      return send(res, 200, { ok: true, key, roles, upload_roles: up || uploadRolesOf(key), title }), true;
    }
    throw nf();
  }

  // التوكنات (أدمن)
  if (p[1] === 'tokens') {
    if (!isAdmin) throw forbid('توكنات الوكلاء لمدير النظام فقط');
    if (method === 'GET') return send(res, 200, { tokens: tokenList() }), true;
    if (method === 'POST') {
      const b = await readBody(req); const name = String(b.name || '').trim().slice(0, 80);
      if (name.length < 2) throw bad('اكتب اسم التوكن (مثلاً: وكيل المستندات)');
      const raw = 'dz_doc_' + crypto.randomBytes(24).toString('hex');
      const secs = Array.isArray(b.sections) && b.sections.length ? b.sections.filter((s) => sectionOf(s)).join(',') : 'all';
      D.db.prepare('INSERT INTO docstore_tokens(name,prefix,hash,sections,created_by,created_at) VALUES(?,?,?,?,?,?)').run(name, raw.slice(0, 14), hashTok(raw), secs, u.username, now());
      try { D.audit(u.username, 'doc_token_create', 'documents', name, { sections: secs }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:813' });}
      return send(res, 200, { ok: true, token: raw, name, sections: secs, note: 'هذا التوكن يظهر مرة واحدة فقط. احفظه في الخزنة.' }), true;
    }
    if (method === 'DELETE' && p[2]) {
      const t = D.db.prepare('SELECT * FROM docstore_tokens WHERE id=?').get(+p[2]); if (!t) throw nf();
      D.db.prepare('UPDATE docstore_tokens SET revoked_at=? WHERE id=?').run(now(), t.id);
      try { D.audit(u.username, 'doc_token_revoke', 'documents', t.name, {}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:819' });}
      return send(res, 200, { ok: true }), true;
    }
    throw nf();
  }

  // حالة محرك قراءة الصور (أدمن) — حتى يعرف من ينشر إن كان Tesseract مثبتًا أم لا
  if (p[1] === 'ocr' && p[2] === 'status') {
    if (!isAdmin) throw forbid('حالة محرك القراءة لمدير النظام فقط');
    return send(res, 200, OCR.status()), true;
  }

  // سجل الوصول
  if (p[1] === 'access') {
    const docId = +url.searchParams.get('doc_id') || 0;
    if (docId) {
      const d = getDoc(docId); if (!d) throw nf();
      if (!isAdmin && d.uploaded_by !== u.username) throw forbid('سجل الوصول لمدير النظام أو للي رفع المستند');
      const rows = D.db.prepare('SELECT id,doc_id,action,actor,actor_name,actor_kind,ip,detail,at FROM document_access WHERE doc_id=? ORDER BY id DESC LIMIT 200').all(docId);
      return send(res, 200, { rows }), true;
    }
    if (!isAdmin) throw forbid('سجل الوصول الكامل لمدير النظام فقط');
    const rows = D.db.prepare('SELECT a.id,a.doc_id,d.name,a.action,a.actor,a.actor_name,a.actor_kind,a.ip,a.detail,a.at FROM document_access a LEFT JOIN documents d ON d.id=a.doc_id ORDER BY a.id DESC LIMIT 300').all();
    return send(res, 200, { rows }), true;
  }

  // الرفع
  if (p[1] === 'upload' && method === 'POST') {
    // القسم يتفرض من الهيدر، ولو مش موجود من ?section= — الهيدر له الأولوية.
    const forced = String(req.headers['x-doc-section'] || url.searchParams.get('section') || '').trim();
    return doUpload({ req, res, u, send, ip, forcedSection: forced });
  }

  // القائمة والبحث
  // doc-review: اعتماد/رفض مستند (مين راجعه وامتى وليه)
  if (p[1] && p[2] === 'review' && method === 'POST') {
    const doc = getDoc(+p[1]); if (!doc) throw nf('المستند غير موجود');
    if (!canSection(u, doc.section)) throw forbid('ليس لك صلاحية على قسم هذا المستند');
    const boss = ['admin', 'executive'].includes(u.role) || !!u.lead;
    if (!boss) throw forbid('اعتماد المستندات للإدارة ومدير القسم');
    const b = await readBody(req); const dec = String(b.decision || '').trim();
    if (!REVIEW_STATES.includes(dec)) throw bad('الحالة لازم تكون: ' + REVIEW_STATES.join(' / '));
    const note = String(b.note || '').trim().slice(0, 300);
    if (dec === 'مرفوض' && note.length < 5) throw bad('اكتب سبب الرفض (٥ أحرف على الأقل)');
    D.db.prepare('UPDATE documents SET review=?, review_by=?, review_at=?, review_note=?, updated_at=? WHERE id=?')
      .run(dec, u.username, D.now(), note || null, D.now(), doc.id);
    try { D.audit(u.username, 'doc_review', 'documents', String(doc.id), { decision: dec, note }); } catch (err) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:865' });}
    D.bump();
    return send(res, 200, { ok: true, review: dec, review_by: u.username, review_at: D.now(), review_note: note || null }), true;
  }

  if (!p[1] && method === 'GET') {
    const out = query(u, url.searchParams);
    logAccess({ docId: null, action: 'search', u, ip, detail: JSON.stringify({ q: url.searchParams.get('q') || '', section: url.searchParams.get('section') || '', type: url.searchParams.get('type') || '' }) });
    return send(res, 200, Object.assign(out, { can_upload: visibleSections(u).length > 0, can_manage: isAdmin, limits: { normal: LIMIT_NORMAL, video: LIMIT_VIDEO } })), true;
  }

  // الوسوم (لفلتر الوسم)
  if (p[1] === 'tags' && method === 'GET') {
    const vis = visibleSections(u);
    if (!vis.length) return send(res, 200, { tags: [] }), true;
    const rows = D.db.prepare(`SELECT tags FROM documents WHERE deleted_at IS NULL AND section IN (${vis.map(() => '?').join(',')}) AND tags IS NOT NULL AND tags<>''`).all(...vis);
    const m = new Map();
    for (const r of rows) for (const t of tagsOf(r.tags)) m.set(t, (m.get(t) || 0) + 1);
    const tags = [...m.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ar')).slice(0, 80);
    return send(res, 200, { tags }), true;
  }

  // مستند واحد
  if (p[1] && /^\d+$/.test(p[1])) {
    const d = getDoc(p[1]); if (!d) throw nf('المستند غير موجود');
    if (!canSection(u, d.section)) throw forbid('غير مسموح لك برؤية هذا المستند');
    //     ---------- المفضلة (نجمة لكل مستخدم، لا تغيّر المستند) ----------
    if (p[2] === 'favorite' && (method === 'POST' || method === 'DELETE')) {
      const on = method === 'POST';
      if (on) D.db.prepare('INSERT OR IGNORE INTO document_favorites(doc_id,username,at) VALUES(?,?,?)').run(d.id, u.username || '', now());
      else D.db.prepare('DELETE FROM document_favorites WHERE doc_id=? AND username=?').run(d.id, u.username || '');
      logAccess({ docId: d.id, action: on ? 'favorite' : 'unfavorite', u, ip });
      return send(res, 200, { ok: true, favorite: on }), true;
    }

    // ---------- المقاسات الجاهزة ----------
    if (p[2] === 'presets' && method === 'GET') {
      const variants = D.db.prepare('SELECT preset,stored,mime,w,h,size,created_by,created_at FROM document_variants WHERE doc_id=? ORDER BY id').all(d.id)
        .map((v) => ({ preset: v.preset, w: v.w, h: v.h, size: v.size, mime: v.mime, created_by: v.created_by, created_at: v.created_at, url: `/api/documents/${d.id}/file?preset=${v.preset}` }));
      return send(res, 200, { presets: PRESET_KEYS.map((k) => PRESETS[k]), variants, original: { name: d.name, size: d.size, is_image: d.kind === 'image' } }), true;
    }
    if (p[2] === 'preset' && method === 'POST') {
      if (d.kind !== 'image') return send(res, 400, { error: 'المقاسات الجاهزة للصور بس.' }), true;
      if (String(d.ext || '') === '.svg') return send(res, 400, { error: 'الأصل SVG (متجه) ويُحفظ كما هو. إن احتجت مقاسًا جاهزًا، ارفع نسخة PNG من اللوجو وجهّز منها المقاسات.' }), true;
      const key = String(req.headers['x-preset'] || '').trim();
      const spec = PRESETS[key];
      if (!spec) return send(res, 400, { error: 'مقاس غير معروف. المتاح: ' + PRESET_KEYS.join(', ') }), true;
      let got;
      try { got = await receiveToFile(req, VARIANT_MAX_BYTES); }
      catch (e) { if (e && e.tooBig) return send(res, 413, { error: `نسخة المقاس أكبر من ${Math.round(VARIANT_MAX_BYTES / MB)} ميجا.` }), true; throw e; }
      const cleanupV = () => { try { fs.unlinkSync(got.tmp); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:915' });} };
      if (!got.size) { cleanupV(); return send(res, 400, { error: 'نسخة المقاس فاضية.' }), true; }
      const vfd = fs.openSync(got.tmp, 'r'); const vhead = Buffer.alloc(4096); const vhn = fs.readSync(vfd, vhead, 0, 4096, 0); fs.closeSync(vfd);
      // النسخة يجب أن تكون صورة حقيقية (JPEG أو PNG) — وتُخزَّن بنوعها الحقيقي لا بالامتداد الموجود في الهيدر
      const vIsJpg = magicOk('.jpg', vhead.subarray(0, vhn)), vIsPng = magicOk('.png', vhead.subarray(0, vhn));
      if (!vIsJpg && !vIsPng) { cleanupV(); return send(res, 400, { error: 'نسخة المقاس لازم تكون صورة JPEG أو PNG.' }), true; }
      const vExt = vIsJpg ? '.jpg' : '.png';
      const vMime = vIsJpg ? 'image/jpeg' : 'image/png';
      const dim = imgSize(fs.readFileSync(got.tmp));
      if (!dim) { cleanupV(); return send(res, 400, { error: 'تعذر قراءة أبعاد النسخة. جرّب توليدها مرة أخرى من الشاشة.' }), true; }
      if (dim.w !== spec.w || dim.h !== spec.h) { cleanupV(); return send(res, 400, { error: `مقاس «${spec.title}» لازم يكون ${spec.w}×${spec.h} بالظبط (وصل ${dim.w}×${dim.h}).` }), true; }
      const vstored = 'v-' + crypto.randomBytes(16).toString('hex') + vExt;
      try { fs.renameSync(got.tmp, path.join(DIR, vstored)); } catch (e) { cleanupV(); throw e; }
      try { fs.chmodSync(path.join(DIR, vstored), 0o600); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:928' });}
      const old = D.db.prepare('SELECT * FROM document_variants WHERE doc_id=? AND preset=?').get(d.id, key);
      D.db.prepare(`INSERT INTO document_variants(doc_id,preset,stored,mime,ext,w,h,size,created_by,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(doc_id,preset) DO UPDATE SET stored=excluded.stored,mime=excluded.mime,ext=excluded.ext,w=excluded.w,h=excluded.h,size=excluded.size,created_by=excluded.created_by,created_at=excluded.created_at`)
        .run(d.id, key, vstored, vMime, vExt, spec.w, spec.h, got.size, u.username || '', now());
      if (old && old.stored && old.stored !== vstored) { try { require('./actionlog').purgeFileSafe(path.join(DIR, path.basename(old.stored)), 'استبدال نسخة مستند', { by: 'system', role: 'system' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:934' });} }
      try { D.audit(u.username, 'doc_preset', 'documents', d.code, { preset: key, w: spec.w, h: spec.h, size: got.size }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:935' });}
      logAccess({ docId: d.id, action: 'preset', u, ip, detail: `${key} ${spec.w}x${spec.h}` });
      return send(res, 200, { ok: true, preset: key, w: spec.w, h: spec.h, size: got.size, url: `/api/documents/${d.id}/file?preset=${key}`, replaced: !!old }), true;
    }

    // ---------- معاينة مضغوطة (نسخة عرض) — الأصل ما بيتغيرش ----------
    if (p[2] === 'preview' && method === 'POST') {
      if (d.kind !== 'image') return send(res, 400, { error: 'المعاينة المضغوطة للصور بس.' }), true;
      if (String(d.ext || '') === '.svg') return send(res, 400, { error: 'الأصل SVG ويُحفظ كما هو — لا معاينة مضغوطة له.' }), true;
      let got;
      try { got = await receiveToFile(req, VARIANT_MAX_BYTES); }
      catch (e) { if (e && e.tooBig) return send(res, 413, { error: `حجم المعاينة أكبر من ${Math.round(VARIANT_MAX_BYTES / MB)} ميجا.` }), true; throw e; }
      const cleanP = () => { try { fs.unlinkSync(got.tmp); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:947' });} };
      if (!got.size) { cleanP(); return send(res, 400, { error: 'المعاينة فاضية.' }), true; }
      const pfd = fs.openSync(got.tmp, 'r'); const phead = Buffer.alloc(4096); const phn = fs.readSync(pfd, phead, 0, 4096, 0); fs.closeSync(pfd);
      const pIsJpg = magicOk('.jpg', phead.subarray(0, phn)), pIsPng = magicOk('.png', phead.subarray(0, phn));
      if (!pIsJpg && !pIsPng) { cleanP(); return send(res, 400, { error: 'المعاينة لازم تكون صورة JPEG أو PNG.' }), true; }
      const pDim = imgSize(fs.readFileSync(got.tmp));
      if (pDim && Math.max(pDim.w, pDim.h) > MAX_IMG_SIDE) { cleanP(); return send(res, 413, { error: `المعاينة أكبر من ${MAX_IMG_SIDE} بكسل.` }), true; }
      if (got.size > MAX_IMG_BYTES) { cleanP(); return send(res, 413, { error: `المعاينة أكبر من ${Math.round(MAX_IMG_BYTES / 1024)} كيلو.` }), true; }
      const pExt = pIsJpg ? '.jpg' : '.png';
      const pStored = 'p-' + crypto.randomBytes(16).toString('hex') + pExt;
      try { fs.renameSync(got.tmp, path.join(DIR, pStored)); } catch (e) { cleanP(); throw e; }
      try { fs.chmodSync(path.join(DIR, pStored), 0o600); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:958' });}
      const oldStored = d.stored;
      D.db.prepare('UPDATE documents SET stored=?, mime=?, ext=?, size=?, updated_at=? WHERE id=?')
        .run(pStored, pIsJpg ? 'image/jpeg' : 'image/png', pExt, got.size, now(), d.id);
      // بنشيل ملف العرض القديم بس لو مكانش هو نفسه الأصل
      if (oldStored && oldStored !== d.orig_stored) { try { require('./actionlog').purgeFileSafe(path.join(DIR, path.basename(String(oldStored))), 'استبدال الملف الأصلي لمستند', { by: 'system', role: 'system' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:963' });} }
      logAccess({ docId: d.id, action: 'preview_make', u, ip, detail: `${pDim ? pDim.w + 'x' + pDim.h : ''} ${got.size}` });
      return send(res, 200, { ok: true, preview: { size: got.size, w: pDim && pDim.w, h: pDim && pDim.h, mime: pIsJpg ? 'image/jpeg' : 'image/png' }, original: { size: d.orig_size != null ? d.orig_size : d.size, sha256: d.orig_sha256 || d.sha256 } }), true;
    }

    // صفحة الـPDF كصورة — اللوحة بتعرض الصفحة نفسها بدل iframe فاضي (طلب محمد ٨/١٢)
    if (p[2] === 'page') {
      if (d.kind !== 'pdf') return send(res, 400, { error: 'معاينة الصفحة للملفات الممسوحة (PDF) بس.' }), true;
      const pg = Math.max(1, Math.min(20, +url.searchParams.get('p') || 1));
      // اسم الكاش عشوائي (hash) غير متوقّع — من المستند والصفحة وبصمة الملف، فلو المستند تغيّر الاسم يتغير معه
      const pgHash = require('node:crypto').createHash('sha256')
        .update(d.id + '|' + pg + '|' + String(d.orig_stored || d.stored || '') + '|' + String(d.updated_at || '')).digest('hex').slice(0, 32);
      const cached = path.join(DIR, 'pg-' + pgHash + '.png');
      let pbuf = null;
      if (fs.existsSync(cached)) { try { pbuf = fs.readFileSync(cached); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:977' }); pbuf = null; } }
      if (!pbuf) {
        const psrc = path.join(DIR, path.basename(String(d.orig_stored || d.stored)));
        const pr = DR.renderPdf(psrc, { dpi: 170, maxPages: pg });
        if (!pr.ok || !pr.pages.length) {
          return send(res, 503, { error: 'تعذر إخراج صورة الصفحة الآن: ' + (pr.reason || 'لا يوجد محرك رندر') }), true;
        }
        const phit = pr.pages.find((x) => x.page === pg);
        if (!phit) {
          DR.cleanup(pr.pages.map((x) => x.path));
          return send(res, 404, { error: `المستند فيه ${pr.pages.length} صفحة — لا صفحة ${pg}.`, pages: pr.pages.length }), true;
        }
        try { pbuf = fs.readFileSync(phit.path); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:989' }); pbuf = null; }
        DR.cleanup(pr.pages.map((x) => x.path));
        if (!pbuf) return send(res, 503, { error: 'الرندر طلع من غير ملف صورة.' }), true;
        try { fs.writeFileSync(cached, pbuf); fs.chmodSync(cached, 0o600); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:992' });}
      }
      logAccess({ docId: d.id, action: 'page_view', u, ip, detail: 'p' + pg });
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': pbuf.length, 'Cache-Control': 'private, max-age=600' });
      return res.end(pbuf), true;
    }

    if (p[2] === 'file') {
      if (String(url.searchParams.get('original') || '') === '1') {
        const oStored = d.orig_stored || d.stored;
        const oExt = d.orig_ext || d.ext;
        logAccess({ docId: d.id, action: 'download_original', u, ip });
        return sendFile(req, res, { stored: oStored, ext: oExt, name: d.orig_name || d.name }, url, false), true;
      }
      const pv = String(url.searchParams.get('preset') || '').trim();
      if (pv) {
        const v = D.db.prepare('SELECT * FROM document_variants WHERE doc_id=? AND preset=?').get(d.id, pv);
        if (!v) return send(res, 404, { error: 'لا توجد نسخة بهذا المقاس بعد. ولّدها من شاشة المستند.' }), true;
        logAccess({ docId: d.id, action: 'preset_view', u, ip, detail: pv });
        return sendFile(req, res, { stored: v.stored, ext: v.ext, name: String(d.name || 'image').replace(/\.[^.]+$/, '') + '-' + pv + v.ext }, url, true), true;
      }
      logAccess({ docId: d.id, action: url.searchParams.get('dl') === '1' ? 'download' : 'preview', u, ip });
      const inline = url.searchParams.get('dl') !== '1' && ['image', 'video', 'pdf', 'audio', 'text'].includes(d.kind);
      return sendFile(req, res, d, url, inline), true;
    }
    // اقتراح الحقول (قراءة آلية) والموافقة عليها — لا حقل يُحفظ إلا بـ approved:true
    if (p[2] === 'suggestions' || p[2] === 'suggest' || p[2] === 'fields') {
      if (p[2] === 'suggestions' && method === 'GET') {
        return send(res, 200, Object.assign({ doc_id: d.id, code: d.code }, suggestionOf(d.id), { reading: jobReading(d.id), approved: fieldsOf(d.id) })), true;
      }
      if (p[2] === 'suggest' && method === 'POST') {
        if (isSlowRead(d)) {
          if (!jobReading(d.id)) startSuggestJob(d);
          logAccess({ docId: d.id, action: 'suggest', u, ip, detail: 'reading (background)' });
          return send(res, 202, { doc_id: d.id, status: 'reading', reading: true, message: 'القراءة شغالة على الصفحات… الاقتراح هيظهر لوحده.' }), true;
        }
        const r = await runSuggest(d);
        logAccess({ docId: d.id, action: 'suggest', u, ip, detail: r.needs_ocr ? 'needs_ocr' : (r.fields || []).length + ' حقل' });
        if (!r.needs_ocr) { try { D.audit(u.username, 'doc_suggest', 'documents', d.code, { fields: (r.fields || []).length, engine: r.engine }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:1030' });} }
        return send(res, 200, Object.assign({ doc_id: d.id }, r)), true;
      }
      if (p[2] === 'fields') {
        if (method === 'GET') return send(res, 200, { doc_id: d.id, fields: fieldsOf(d.id) }), true;
        if (!canUploadSec(u, d.section)) throw forbid('الموافقة على بيانات المستند في هذا القسم للأدمن والتشغيل فقط.');
        if (method === 'DELETE' && p[3]) {
          const k = String(p[3]);
          D.db.prepare('DELETE FROM document_fields WHERE doc_id=? AND key=?').run(d.id, k);
          try { D.audit(u.username, 'doc_field_delete', 'documents', d.code, { key: k }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:1039' });}
          logAccess({ docId: d.id, action: 'field_delete', u, ip, detail: k });
          return send(res, 200, { ok: true, fields: fieldsOf(d.id) }), true;
        }
        if (method === 'POST') {
          const b = await readBody(req);
          if (b.approved !== true) throw bad('لا يُحفظ أي حقل دون موافقتك. راجع الحقول ثم أرسل approved:true.');
          const list = Array.isArray(b.fields) ? b.fields : [];
          if (!list.length) throw bad('لا توجد حقول موافَق عليها.');
          const sug = suggestionOf(d.id);
          const sugByKey = new Map((sug.fields || []).map((f) => [f.key, f]));
          const clean = [];
          for (const it of list) {
            const key = String((it && it.key) || '');
            if (!FIELD_KEYS.has(key)) throw bad('حقل غير معروف: ' + key);
            const value = String((it && it.value) !== undefined ? it.value : '').trim().slice(0, 300);
            if (!value) continue;
            const vv = EX.verifyField(key, value);
            if (!vv.ok) throw bad(`«${labelOf(key)}» غير متحقق: ${vv.reason || 'قيمة غير مقبولة'}. صحّحه أو امسحه قبل الحفظ.`);
            const s = sugByKey.get(key) || {};
            // رقم جاي من قراءة آلية: لازم الموظف يأكده صراحةً (checked:true) قبل الحفظ
            if ((s.needs_manual || s.source === 'ocr') && it.checked !== true) {
              throw bad(`«${labelOf(key)}» اتقرأ آليًا ومحتاج تأكيدك من الصورة قبل الحفظ. راجعه في الصورة وبعدين علّم عليه.`);
            }
            // السجل يفرّق بين «ما قُرئ آليًا» و«ما كتبه الموظف أو صحّحه»
            const src = s.source === 'ocr'
              ? ((s.value != null && String(s.value).trim() !== value) ? 'manual' : 'ocr')
              : (s.source || 'manual');
            clean.push({ key, value, conf: s.confidence != null ? s.confidence : null, ev: s.evidence || null, src, ocrConf: s.confidence != null && s.source === 'ocr' ? s.confidence : null });
          }
          if (!clean.length) throw bad('لا توجد حقول بقيمة.');
          // القاعدة ٢ (قرار محمد 2026-12-11): رخصة بتنتهي خلال ٣٠ يوم = تحذير + إقرار، والحفظ مسموح بعد الإقرار.
          {
            const exp = clean.find((x) => x.key === 'expiry_date');
            if (exp) {
              const today0 = require('./cairoday').todayISO();   // PL-575: تاريخ القاهرة مش UTC
              const days = Math.round((Date.parse(exp.value + 'T00:00:00Z') - Date.parse(today0 + 'T00:00:00Z')) / 86400000);
              if (Number.isFinite(days) && days >= 0 && days <= 30 && b.expiry_ack !== true) {
                throw bad('«' + labelOf(exp.key) + '» بينتهي خلال ' + days + ' يوم (' + exp.value + '). هذا تحذير لا منع — راجع التاريخ في الصورة وأكّد أنك رأيته قبل الحفظ.');
              }
            }
          }
          const up = D.db.prepare(`INSERT INTO document_fields(doc_id,key,value,confidence,source,evidence,approved_by,approved_by_name,approved_at,ocr_conf)
            VALUES(?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(doc_id,key) DO UPDATE SET value=excluded.value,confidence=excluded.confidence,source=excluded.source,
              evidence=excluded.evidence,approved_by=excluded.approved_by,approved_by_name=excluded.approved_by_name,approved_at=excluded.approved_at,ocr_conf=excluded.ocr_conf`);
          const at = now();
          for (const c of clean) up.run(d.id, c.key, c.value, c.conf, c.src, c.ev, u.username, u.name || u.username, at, c.ocrConf);
          D.db.prepare("UPDATE document_suggestions SET status='approved',reviewed_by=?,reviewed_at=? WHERE doc_id=?").run(u.username, at, d.id);
          try { D.audit(u.username, 'doc_fields_approve', 'documents', d.code, { keys: clean.map((c) => c.key), expiry_ack: b.expiry_ack === true }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:1088' });}
          logAccess({ docId: d.id, action: 'fields_approve', u, ip, detail: clean.map((c) => c.key).join(',') });
          return send(res, 200, { ok: true, fields: fieldsOf(d.id) }), true;
        }
        throw nf();
      }
    }
    if (method === 'GET') {
      logAccess({ docId: d.id, action: 'view', u, ip });
      const acc = isAdmin || d.uploaded_by === u.username ? D.db.prepare('SELECT COUNT(*) n FROM document_access WHERE doc_id=?').get(d.id).n : null;
      const full = row(d);
      full.original = { stored: !!(d.orig_stored), size: d.orig_size != null ? d.orig_size : d.size, sha256: d.orig_sha256 || d.sha256, mime: d.orig_mime || d.mime, name: d.orig_name || d.name };
      full.favorite = !!D.db.prepare('SELECT 1 FROM document_favorites WHERE doc_id=? AND username=?').get(d.id, u.username || '');
      full.variants = D.db.prepare('SELECT preset,w,h,size,created_at FROM document_variants WHERE doc_id=? ORDER BY id').all(d.id)
        .map((v) => ({ preset: v.preset, w: v.w, h: v.h, size: v.size, created_at: v.created_at, url: `/api/documents/${d.id}/file?preset=${v.preset}` }));
      return send(res, 200, Object.assign(full, { access_count: acc, fields: fieldsOf(d.id), suggestion: suggestionOf(d.id) })), true;
    }
    if (method === 'PATCH') {
      const b = await readBody(req);
      if (!canSection(u, d.section)) throw forbid('غير مسموح لك بتعديل هذا المستند');
      if (!canUploadSec(u, d.section)) throw forbid('التعديل في هذا القسم للأدمن والتشغيل فقط.', 403);
      const patch = {};
      if (b.section !== undefined) {
        if (!sectionOf(String(b.section))) throw bad('القسم غير معروف');
        if (!canSection(u, String(b.section))) throw forbid('غير مسموح لك بتحويل المستند إلى هذا القسم');
        if (!canUploadSec(u, String(b.section))) throw forbid('الرفع في هذا القسم للأدمن والتشغيل فقط.');
        patch.section = String(b.section); patch.section_by = 'user'; patch.visible_roles = rolesOf(patch.section).join(',');
      }
      if (b.name !== undefined) { const n = path.basename(String(b.name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')).trim().slice(0, 180); if (!n) throw bad('اسم المستند فاضي'); patch.name = n; }
      if (b.description !== undefined) patch.description = String(b.description || '').slice(0, MAX_DESC) || null;
      if (b.tags !== undefined) patch.tags = cleanTags(b.tags).join(',');
      if (b.shipment_ref !== undefined) patch.shipment_ref = String(b.shipment_ref || '').trim().slice(0, 60) || null;
      {
        const k = d.kind, sec = patch.section || d.section, ref = patch.shipment_ref !== undefined ? patch.shipment_ref : d.shipment_ref;
        if (MEDIA_KINDS.includes(k) && !ref && !MEDIA_OK_SECTIONS.includes(sec)) throw bad(ERR_MEDIA_POLICY);
      }
      if (!Object.keys(patch).length) throw bad('لا يوجد ما يُعدَّل');
      patch.updated_at = now();
      const keys = Object.keys(patch);
      D.db.prepare(`UPDATE documents SET ${keys.map((k) => k + '=?').join(',')} WHERE id=?`).run(...keys.map((k) => patch[k]), d.id);
      try { D.audit(u.username, 'doc_update', 'documents', d.code, patch); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:1128' });}
      logAccess({ docId: d.id, action: 'update', u, ip, detail: keys.join(',') });
      return send(res, 200, { ok: true, doc: row(getDoc(d.id)) }), true;
    }
    if (p[2] === 'archive' && (method === 'POST' || method === 'DELETE')) {
      if (!canArchiveDoc(u)) throw forbid('أرشفة المستندات لمدير النظام بس.');
      const at = method === 'POST' ? now() : null;
      D.db.prepare('UPDATE documents SET archived_at=?, updated_at=? WHERE id=?').run(at, now(), d.id);
      try { D.audit(u.username, at ? 'doc_archive' : 'doc_unarchive', 'documents', d.code, { name: d.name, section: d.section }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:1136' });}
      logAccess({ docId: d.id, action: at ? 'archive' : 'unarchive', u, ip });
      return send(res, 200, { ok: true, archived_at: at }), true;
    }
    if (method === 'DELETE') {
      // ٢٥ ديسمبر ٢٠٢٦ (UJ-DOCS-02): الحذف العام مقفول بقرار المالك 110220055، والقفل ماكانش واصل للمستندات
      //   لأن ليها راوت حذف خاص (كان بيسمح للأدمن يمسح أي مستند من أي قسم). مفيش deleted_at ومفيش مسح ملفات.
      if (!canDeleteDoc(u)) throw forbid('الحذف لمدير النظام بس.');
      throw forbid('حذف المستندات مقفول بقرار المالك 110220055 — استخدم الأرشفة بدل الحذف (POST /api/documents/:id/archive)، والأرشيف بيتشاف بـ?archived=1.');
      try { require('./actionlog').purgeFileSafe(path.join(DIR, path.basename(String(d.stored))), 'حذف مستند', { by: 'system', role: 'system' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:1145' });}
      if (d.orig_stored && d.orig_stored !== d.stored) { try { require('./actionlog').purgeFileSafe(path.join(DIR, path.basename(String(d.orig_stored))), 'حذف نسخة أصلية لمستند', { by: 'system', role: 'system' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:1146' });} }
      for (const v of D.db.prepare('SELECT stored FROM document_variants WHERE doc_id=?').all(d.id)) { try { require('./actionlog').purgeFileSafe(path.join(DIR, path.basename(String(v.stored))), 'حذف نسخة مستند', { by: 'system', role: 'system' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:1147' });} }
      D.db.prepare('DELETE FROM document_variants WHERE doc_id=?').run(d.id);
      D.db.prepare('DELETE FROM document_favorites WHERE doc_id=?').run(d.id);
      try { D.audit(u.username, 'doc_delete', 'documents', d.code, { name: d.name }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'documents.js:1150' });}
      logAccess({ docId: d.id, action: 'delete', u, ip });
      return send(res, 200, { ok: true }), true;
    }
    throw nf();
  }
  throw nf();
}

// ---------- واجهة الوكلاء (توكن) ----------
const RL = new Map();   // حد طلبات بسيط لكل توكن
function rateOk(t) {
  const k = t.id; const nowMs = Date.now();
  const cur = RL.get(k) || { n: 0, t: nowMs };
  if (nowMs - cur.t > 60000) { cur.n = 0; cur.t = nowMs; }
  cur.n++; RL.set(k, cur);
  if (RL.size > 500) RL.clear();
  return cur.n <= 240;
}
async function agentRoute(ctx) {
  const { req, res, url, p, method, send } = ctx;
  if (p[0] !== 'docs-api') return false;
  const ip = clientIp(req);
  const auth = String(req.headers.authorization || '');
  const raw = (auth.replace(/^Bearer\s+/i, '') || String(req.headers['x-doc-token'] || '')).trim();
  if (!raw) return send(res, 401, { error: 'محتاج توكن. ابعت Authorization: Bearer <token> أو X-Doc-Token.' }), true;
  const tok = tokenFind(raw);
  if (!tok) { logAccess({ docId: null, action: 'auth_fail', u: { actor: 'token:' + raw.slice(0, 8) }, ip, kind: 'agent' }); return send(res, 401, { error: 'التوكن غير صحيح أو ملغي.' }), true; }
  if (!rateOk(tok)) return send(res, 429, { error: 'طلبات كتير. استنى دقيقة.' }), true;
  const scope = tokenScope(tok);
  const actor = { username: 'token:' + tok.name, name: tok.name, actor: tok.name };
  D.db.prepare('UPDATE docstore_tokens SET last_used_at=?, last_ip=?, uses=uses+1 WHERE id=?').run(now(), ip, tok.id);

  if (p[1] === 'ping' && method === 'GET') return send(res, 200, { ok: true, name: tok.name, sections: scope, actions: ['search', 'list', 'doc', 'file'] }), true;

  if ((p[1] === 'search' || p[1] === 'list') && method === 'GET') {
    const sp = new URLSearchParams(url.searchParams);
    // النطاق بيدخل في الاستعلام نفسه: الصفوف والعدّاد والحجم والوسوم والمفضلة كلهم
    // بيتحسبوا على أقسام التوكن بس، و LIMIT/OFFSET بيتطبقوا بعد الفلترة (مش قبلها).
    const out = query({ role: 'admin' }, sp, scope);
    logAccess({ docId: null, action: 'agent_' + p[1], u: actor, ip, kind: 'agent', detail: JSON.stringify({ q: sp.get('q') || '', section: sp.get('section') || '', type: sp.get('type') || '', n: out.rows.length }) });
    return send(res, 200, Object.assign(out, { token: tok.name })), true;
  }

  if (p[1] === 'doc' && p[2]) {
    const key = decodeURIComponent(p[2]);
    let d = null;
    if (/^\d+$/.test(key)) d = getDoc(key);
    if (!d) d = D.db.prepare('SELECT * FROM documents WHERE code=? AND deleted_at IS NULL').get(key);
    if (!d) {
      const cands = D.db.prepare('SELECT * FROM documents WHERE deleted_at IS NULL AND name LIKE ? ORDER BY id DESC LIMIT 10').all('%' + key.replace(/[%_]/g, '') + '%').filter((r) => scope.includes(r.section));
      if (cands.length === 1) d = cands[0];
      else if (cands.length > 1) return send(res, 300, { error: 'أكتر من مستند بنفس الاسم. اختار بالـ id.', candidates: cands.map((r) => ({ id: r.id, code: r.code, name: r.name, section: r.section, uploaded_at: r.uploaded_at })) }), true;
    }
    if (!d) return send(res, 404, { error: 'المستند غير موجود.' }), true;
    if (!scope.includes(d.section)) return send(res, 403, { error: 'هذا التوكن ليس له صلاحية على قسم «' + ((sectionOf(d.section) || {}).title || d.section) + '».' }), true;
    if (p[3] === 'file') {
      logAccess({ docId: d.id, action: 'agent_download', u: actor, ip, kind: 'agent', detail: d.name });
      return sendFile(req, res, d, url, url.searchParams.get('dl') !== '1'), true;
    }
    if (method === 'GET') {
      logAccess({ docId: d.id, action: 'agent_view', u: actor, ip, kind: 'agent' });
      return send(res, 200, Object.assign(row(d), { download_url: `/api/docs-api/doc/${d.id}/file` })), true;
    }
  }
  return send(res, 404, { error: 'مسار غير معروف. المسارات: ping, search, list, doc/:id, doc/:id/file' }), true;
}

module.exports = { route, agentRoute, classify, canSection, canUploadSec, canDeleteDoc, uploadRolesOf, visibleSections, sections, DIR, LIMIT_NORMAL, LIMIT_VIDEO, MAX_IMG_SIDE, MAX_IMG_BYTES, KIND_LABEL, PRESETS, PRESET_KEYS, fieldsOf, suggestionOf, runSuggest, extract: EX.extract, FIELD_KEYS, ocrStatus: OCR.status };
