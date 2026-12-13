'use strict';
// أسعار النقل الدولي من شيت (Excel أو CSV) + حجز من الموقع من غير تسجيل.
//   GET  /api/intl-prices              (عام)  → الأسطر: من، الدولة، إلى، نوع التريلا، السعر، العملة
//   POST /api/intl-prices/parse        (الإدارة) { name, data(base64) | text } → الأسطر المقروءة + الأخطاء (معاينة قبل الحفظ)
//   PUT  /api/intl-prices              (الإدارة) { rows } → يستبدل الشيت كله
//   POST /api/intl-request             (عام)  { i, name, phone, cargo, tons, date, note } → عميل محتمل جديد بالخط والسعر + إشعار للسيلز
// الشيت متخزن في الإعدادات (intl_prices) لأنه صغير ومش محتاج جدول.
const zlib = require('zlib');
const D = require('./db');
const COLS = { from: ['من', 'مدينة التحميل', 'التحميل', 'from'], country: ['الدولة', 'البلد', 'country'], to: ['إلى', 'الى', 'مدينة التسليم', 'التسليم', 'to'], truck: ['نوع التريلا', 'نوع الشاحنة', 'التريلا', 'الشاحنة', 'truck', 'trailer'], price: ['السعر', 'price'], currency: ['العملة', 'currency'], note: ['ملاحظات', 'ملاحظة', 'notes', 'note'] };
const ORDER = ['from', 'country', 'to', 'truck', 'price', 'currency', 'note'];
const MGR = ['admin', 'executive'];
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const arNum = (s) => clean(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬\s]/g, '');
const xmlTxt = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');

// ---- قراءة Excel (.xlsx) من غير مكتبات: الملف zip جواه XML ----
function unzip(buf) {
  const sig = Buffer.from([0x50, 0x4b, 0x05, 0x06]); const e = buf.lastIndexOf(sig); if (e < 0) throw new Error('الملف مش Excel صالح');
  const n = buf.readUInt16LE(e + 10); let off = buf.readUInt32LE(e + 16); const out = {};
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(off + 10), csize = buf.readUInt32LE(off + 20), nl = buf.readUInt16LE(off + 28), xl = buf.readUInt16LE(off + 30), cl = buf.readUInt16LE(off + 32), lho = buf.readUInt32LE(off + 42);
    const name = buf.slice(off + 46, off + 46 + nl).toString('utf8'); const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
    if (/^xl\/(sharedStrings|workbook|worksheets\/sheet\d+)\.xml$|^xl\/_rels\/workbook\.xml\.rels$/.test(name)) { const data = buf.slice(start, start + csize); out[name] = (method === 0 ? data : zlib.inflateRawSync(data)).toString('utf8'); }
    off += 46 + nl + xl + cl;
  }
  return out;
}
function xlsxRows(buf) {
  const f = unzip(buf); const ss = [];
  for (const m of (f['xl/sharedStrings.xml'] || '').matchAll(/<si>([\s\S]*?)<\/si>/g)) ss.push(xmlTxt([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
  // أول شيت حسب ترتيب الـ workbook
  let sheet = null; const wb = f['xl/workbook.xml'] || '', rels = f['xl/_rels/workbook.xml.rels'] || '';
  const first = (wb.match(/<sheet\b[^>]*r:id="([^"]+)"/) || [])[1]; if (first) { const t = (rels.match(new RegExp(`<Relationship[^>]*Id="${first}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`<Relationship[^>]*Target="([^"]+)"[^>]*Id="${first}"`)) || [])[1]; if (t) sheet = f['xl/' + t.replace(/^\/?xl\//, '').replace(/^\//, '')]; }
  if (!sheet) sheet = f[Object.keys(f).filter(k => /worksheets\/sheet\d+\.xml$/.test(k)).sort()[0]];
  if (!sheet) throw new Error('مفيش شيت جوه الملف');
  const colIdx = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const rows = [];
  for (const r of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = c[1], body = c[2] || ''; const ref = (at.match(/r="([A-Z]+\d+)"/) || [])[1]; const t = (at.match(/t="([^"]+)"/) || [])[1];
      let v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1]; if (t === 's') v = ss[+v]; else if (t === 'inlineStr') v = [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => xmlTxt(x[1])).join(''); else if (v != null) v = xmlTxt(v);
      row[ref ? colIdx(ref) : row.length] = v == null ? '' : v;
    }
    rows.push(Array.from(row, x => x == null ? '' : x));
  }
  return rows;
}
// ---- كتابة Excel (.xlsx) من غير مكتبات: zip من غير ضغط (stored) جواه XML ----
const CRC = (() => { const tb = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; tb[n] = c; } return (buf) => { let c = -1; for (const b of buf) c = tb[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }; })();
function zip(files) {
  const parts = [], dir = []; let off = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text, 'utf8'), nm = Buffer.from(name, 'utf8'), crc = CRC(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8); h.writeUInt32LE(0, 10); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nm.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10); c.writeUInt32LE(0, 12); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, nm, data); dir.push(c, nm); off += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function xlsx(rows, sheetName = 'أسعار النقل الدولي') {   // rows: مصفوفة أسطر، أول سطر العناوين. الأرقام بتتكتب أرقام، والباقي نص
  const col = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const cell = (v, r, c) => { const ref = col(c) + (r + 1); const st = r === 0 ? ' s="1"' : ''; return typeof v === 'number' && isFinite(v) ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${esc(v == null ? '' : v)}</t></is></c>`; };
  const widths = (rows[0] || []).map((_, i) => [18, 14, 18, 18, 12, 10, 28][i] || 18);
  const sname = esc(String(sheetName || 'البيانات').replace(/[\\/?*\[\]:]/g, ' ').trim().slice(0, 31) || 'البيانات');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => cell(v, i, j)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="${sname}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B2240"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ['xl/worksheets/sheet1.xml', sheet]]);
}
const HEAD = ['من', 'الدولة', 'إلى', 'نوع التريلا', 'السعر', 'العملة', 'ملاحظات'];
const SAMPLE = [['القاهرة', 'السعودية', 'جدة', 'تريلا ستارة', 3200, 'دولار', 'شامل العبّارة'], ['الإسكندرية', 'ليبيا', 'بنغازي', 'تريلا فرش', 2400, 'دولار', ''], ['أسوان', 'السودان', 'الخرطوم', 'تريلا جوانب', 2800, 'دولار', '']];
// ---- CSV / لصق من Excel (فاصلة أو ; أو Tab) ----
function csvRows(text) {
  text = String(text || '').replace(/^﻿/, ''); const first = text.split(/\r?\n/)[0] || ''; const sep = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch; }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
// الأسطر الخام → أسطر أسعار (بيتعرف على العناوين بالعربي أو الإنجليزي، ولو مفيش عناوين بياخد الترتيب: من، الدولة، إلى، نوع التريلا، السعر، العملة، ملاحظات)
function toPrices(raw) {
  raw = raw.map(r => r.map(clean)).filter(r => r.some(Boolean)); if (!raw.length) return { rows: [], errors: ['الشيت فاضي'] };
  const norm = (s) => clean(s).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
  const head = raw[0].map(norm); const map = {};
  for (const [k, names] of Object.entries(COLS)) { const j = head.findIndex(hh => names.some(n => hh === norm(n) || hh.startsWith(norm(n)))); if (j >= 0) map[k] = j; }
  const hasHead = map.from != null && map.to != null && map.price != null; if (!hasHead) ORDER.forEach((k, j) => { map[k] = j; });
  const rows = [], errors = []; const body = hasHead ? raw.slice(1) : raw;
  body.forEach((r, i) => { const g = (k) => map[k] != null ? clean(r[map[k]]) : ''; const line = i + (hasHead ? 2 : 1);
    const x = { from: g('from'), country: g('country'), to: g('to'), truck: g('truck'), price: +arNum(g('price')), currency: g('currency') || 'جنيه', note: g('note') };
    if (!x.from && !x.to && !g('price')) return;
    if (!x.from || !x.to) return errors.push(`سطر ${line}: ناقص مدينة التحميل أو التسليم`);
    if (!x.country) return errors.push(`سطر ${line}: ناقص الدولة`);
    if (!(x.price > 0)) return errors.push(`سطر ${line}: السعر لازم يكون رقم أكبر من صفر`);
    rows.push(x); });
  if (rows.length > 2000) { errors.push('الشيت أكبر من 2000 سطر: اتاخد أول 2000 بس'); rows.length = 2000; }
  return { rows, errors };
}
function parse(b) {
  if (b.data) { const buf = Buffer.from(String(b.data), 'base64'); if (buf.length > 5e6) throw new Error('الملف أكبر من 5 ميجا'); const isZip = buf[0] === 0x50 && buf[1] === 0x4b; return toPrices(isZip ? xlsxRows(buf) : csvRows(buf.toString('utf8'))); }
  return toPrices(csvRows(b.text || ''));
}
const get = () => { const s = D.getSettings().intl_prices; return s && Array.isArray(s.rows) ? s : { rows: [], updated_at: null }; };
const pub = () => { const s = get(); return { updated_at: s.updated_at, rows: s.rows.map(({ from, country, to, truck, price, currency, note }) => ({ from, country, to, truck, price, currency, note })) }; };
// 2026-12-13: لو شيت الأسعار اليدوي فاضي، الشاشة الداخلية تقرا من جدول intl_rates
// (الأسعار الحقيقية المسجلة في القاعدة) بدل ما تفضل فاضية. الموقع العام مش بيتأثر: pub() زي ما هو.
function ratesRows() {
  try {
    const rs = D.db.prepare("SELECT destination,country,amount,amount_min,amount_max,currency,note,source,effective_date FROM intl_rates WHERE COALESCE(superseded_by,0)=0 AND is_test=0 ORDER BY country,destination").all();
    return rs.map(r => ({
      from: '—', country: r.country || '', to: r.destination || '', truck: '—',
      price: (r.amount_min && r.amount_max && r.amount_min !== r.amount_max) ? (r.amount_min + ' – ' + r.amount_max) : r.amount,
      currency: r.currency || '',
      note: [r.source, r.effective_date ? ('ساري من ' + r.effective_date) : ''].filter(Boolean).join(' · ')
    }));
  } catch (e) { return []; }
}
const hits = new Map();
function limited(ip) { const now = Math.floor(Date.now() / 600000); const h = hits.get(ip); if (!h || h[0] !== now) { hits.set(ip, [now, 1]); if (hits.size > 5000) hits.clear(); return false; } h[1]++; return h[1] > 6; }   // 6 طلبات لكل جهاز في 10 دقايق

async function route({ req, res, p, method, u, send, readBody, bad, forbid, ip }) {
  if (p[0] === 'intl-prices') {
    if (method === 'GET' && !p[1]) {
      const fromApp = String(req.headers['x-requested-with'] || '').toLowerCase() === 'app';
      if (fromApp) { const s0 = get(); if (!Array.isArray(s0.rows) || !s0.rows.length) { const rr = ratesRows(); if (rr.length) return send(res, 200, { updated_at: s0.updated_at || null, rows: rr, source: 'intl_rates' }), true; } }
      return send(res, 200, pub()), true;
    }
    if (method !== 'GET' && req.headers['x-requested-with'] !== 'app') throw forbid('طلب غير صالح');
    if (!u) throw forbid('سجّل الدخول'); if (!MGR.includes(u.role)) throw forbid('رفع أسعار النقل الدولي للإدارة فقط');
    if (method === 'GET' && (p[1] === 'template.xlsx' || p[1] === 'current.xlsx')) {
      const cur = p[1] === 'current.xlsx' ? get().rows.map(r => ORDER.map(k => k === 'price' ? +r.price : r[k] || '')) : SAMPLE;
      const buf = xlsx([HEAD].concat(cur.length ? cur : SAMPLE)); const fname = p[1] === 'current.xlsx' ? 'intl-prices-current.xlsx' : 'intl-prices-template.xlsx';
      res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${fname}"; filename*=UTF-8''${encodeURIComponent(p[1] === 'current.xlsx' ? 'أسعار-النقل-الدولي.xlsx' : 'نموذج-أسعار-النقل-الدولي.xlsx')}`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(buf); return true; }
    if (method === 'POST' && p[1] === 'parse') { const b = await readBody(req, 8e6); try { return send(res, 200, parse(b)), true; } catch (e) { throw bad(e.message || 'تعذر قراءة الملف'); } }
    if (method === 'PUT' && !p[1]) { const b = await readBody(req, 4e6); const { rows, errors } = toPrices([ORDER].concat((b.rows || []).map(r => ORDER.map(k => r[k])))); if (!rows.length) throw bad(errors[0] || 'مفيش أسعار صالحة');
      D.setSetting('intl_prices', { rows, updated_at: D.now(), updated_by: u.name || u.username }); return send(res, 200, { ok: true, count: rows.length, errors }), true; }
    return false;
  }
  if (p[0] === 'intl-request' && method === 'POST') {
    if (req.headers['x-requested-with'] !== 'app') throw forbid('طلب غير صالح');
    const b = await readBody(req, 20000); if (b.website) return send(res, 200, { ok: true }), true;   // خانة مخفية: لو اتملت يبقى روبوت
    if (limited(ip)) throw bad('طلبات كتير من نفس الجهاز، جرّب بعد شوية أو كلّمنا على الواتساب');
    const row = get().rows[+b.i]; if (!row) throw bad('هذا الخط غير موجود في الأسعار، اختره مرة أخرى');
    const name = clean(b.name).slice(0, 80), phone = clean(b.phone).replace(/[^\d+]/g, '').slice(0, 20);
    if (name.length < 2) throw bad('اكتب الاسم'); if (phone.replace(/\D/g, '').length < 8) throw bad('اكتب رقم موبايل صحيح');
    const extra = [['البضاعة', clean(b.cargo).slice(0, 120)], ['الوزن', b.tons ? clean(b.tons).slice(0, 20) + ' طن' : ''], ['الميعاد', clean(b.date).slice(0, 30)], ['ملاحظات العميل', clean(b.note).slice(0, 400)]].filter(([, v]) => v);
    const notes = [`طلب نقل دولي من الموقع: ${row.from} ← ${row.to} (${row.country})${row.truck ? ' · ' + row.truck : ''}`, `السعر من شيت الأسعار: ${row.price} ${row.currency}`].concat(extra.map(([k, v]) => `${k}: ${v}`)).join('\n');
    const code = D.insert('leads', { name, contact: name, phone, stage: 'جديدة', source: 'الموقع', tag: 'نقل دولي', address: row.from, next_action: 'التواصل مع العميل وتأكيد طلب النقل الدولي', notes }, 'الموقع');
    try { const N = require('./notify'); N.safe(() => N.notify(N.staff(['sales', 'admin', 'executive']), { title: 'طلب نقل دولي جديد من الموقع', body: `${name} · ${row.from} ← ${row.to} · ${row.price} ${row.currency}`, url: '/staff/#/leads/' + code, tag: 'intl-' + code })); } catch {}
    try { require('./site').bump('book_intl'); } catch {}
    return send(res, 200, { ok: true, code }), true;
  }
  return false;
}
module.exports = { route, parse, toPrices, xlsxRows, csvRows, xlsx };
