'use strict';
// معايرة سياسة السعر على بيانات حقيقية.
//   node pricing-calibrate.js lines.json  [--out public/pricing-calib.json] [--min-trips 3]
//   node pricing-calibrate.js trips.csv   [--out /tmp/pricing-calib.json] [--min-trips 3] [--apply]
// CSV أعمدة: date,from,to,tons,sell,cost,km,truck,axles
// JSON: {source, method, finding, lines:[{line,sell,cost,trips,tons,unit,note}], unclear:[...]}
// الهامش بالجنيه لكل رحلة = سعر البيع − تكلفة العربية والسواق (الوزن مش داخل في الهامش — قرار محمد).
// بيكتب ملفين: <out>.json للقراءة الآلية، و<out>.js بيلود من الصفحة كسكربت (بوابة النسخة التجريبية بتسمح بـ.js وبتمنع .json).
const fs = require('fs'), path = require('path');
const P = require('./pricing'); const D = require('./db');

function csvRows(text) {
  const out = []; let cell = '', row = [], q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); out.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch; }
  if (cell !== '' || row.length) { row.push(cell); out.push(row); }
  return out.filter(r => r.some(c => String(c).trim() !== ''));
}
const num = (v) => { const n = parseFloat(String(v ?? '').replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : null; };
const med = (a) => { const s = a.slice().sort((x, y) => x - y); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r2 = (x) => x == null || !Number.isFinite(+x) ? null : Math.round((+x + Number.EPSILON) * 100) / 100;

function fromCsv(text) {
  const grid = csvRows(text); if (grid.length < 2) throw new Error('الملف فاضي');
  const head = grid[0].map(h => String(h).trim().toLowerCase()); const ix = (k) => head.indexOf(k);
  for (const need of ['to', 'sell', 'cost']) if (ix(need) < 0) throw new Error('عمود ناقص: ' + need);
  const byLine = new Map(); let skipped = 0;
  for (const r of grid.slice(1)) {
    const to = String(r[ix('to')] || '').trim(), from = ix('from') > -1 ? String(r[ix('from')] || '').trim() : '';
    const sell = num(r[ix('sell')]), cost = num(r[ix('cost')]), tons = ix('tons') > -1 ? num(r[ix('tons')]) : null;
    if (!to || sell == null || cost == null) { skipped++; continue; }
    const key = (from || '—') + ' → ' + to;
    if (!byLine.has(key)) byLine.set(key, { line: key, from, to, trips: [], tons: [], km: [] });
    const L = byLine.get(key); L.trips.push({ sell, cost }); if (tons) L.tons.push(tons);
    if (ix('km') > -1 && num(r[ix('km')])) L.km.push(num(r[ix('km')]));
  }
  const lines = [];
  for (const L of byLine.values()) {
    const sells = L.trips.map(t => t.sell), costs = L.trips.map(t => t.cost), margins = L.trips.map(t => t.sell - t.cost);
    lines.push({ line: L.line, from: L.from, to: L.to, trips: L.trips.length, tons: L.tons.length ? med(L.tons) : null,
      sell: med(sells), cost: med(costs), margin: med(margins), unit: 'جنيه/رحلة', km: L.km.length ? med(L.km) : null });
  }
  return { lines, unclear: [], skipped };
}

function main() {
  const args = process.argv.slice(2); const src = args.find(a => !a.startsWith('--'));
  const opt = (k, d) => { const i = args.indexOf(k); return i > -1 ? args[i + 1] : d; };
  const outPath = opt('--out', path.join(__dirname, 'public', 'pricing-calib.json'));
  const minTrips = +opt('--min-trips', 3), origin = opt('--origin', 'القاهرة');
  if (!src) { console.error('استخدم: node pricing-calibrate.js <trips.csv|lines.json> [--out file] [--min-trips 3]'); process.exit(2); }
  const cfg = P.get(); const bad = (m) => { throw new Error(m); };
  let data, method = '', finding = '', sourceName = path.basename(src);
  try {
    if (/\.json$/i.test(src)) {
      const d = JSON.parse(fs.readFileSync(src, 'utf8'));
      data = { lines: (d.lines || []).map(l => Object.assign({}, l)), unclear: d.unclear || [], skipped: 0 };
      method = d.method || ''; finding = d.finding || ''; sourceName = d.source || sourceName;
    } else {
      data = fromCsv(fs.readFileSync(src, 'utf8'));
      method = 'هامش كل خط = وسيط (سعر البيع − التكلفة) على رحلات الخط، بالجنيه. الوزن مش داخل في الهامش.';
    }
  } catch (e) { console.error('خطأ: ' + e.message); process.exit(2); }

  const minPct = +((cfg.margin || {}).min_pct || 0);
  for (const L of data.lines) {
    if (L.sell != null && L.cost != null) { L.margin = r2(L.sell - L.cost); L.pct = L.sell > 0 ? +(L.margin / L.sell).toFixed(4) : null; }
    L.trips = L.trips || 0;
    const low = L.trips < minTrips && L.trips > 0;
    L.flag = low ? 'low' : (L.margin == null ? 'unclear' : (L.margin < 0 ? 'neg' : (L.pct != null && L.pct < minPct ? 'red' : (L.margin === 0 ? 'zero' : 'pos'))));
    if (L.tons && (L.to || L.line)) {
      try { const q = P.quote(cfg, { from: L.from || origin, to: L.to || String(L.line).split('→').pop().trim(), tons: L.tons, km: L.km || undefined }, bad, { axles: 'ignore' });
        L.engine = { price: q.price, per_ton: q.per_ton, km: q.km_charged }; L.engine_why = null; }
      catch (e) { L.engine = null; L.engine_why = e.message.slice(0, 120); }
    } else { L.engine = null; L.engine_why = 'مفيش وزن'; }
  }
  data.lines.sort((a, b) => (a.margin == null ? 1 : 0) - (b.margin == null ? 1 : 0) || (a.margin ?? 0) - (b.margin ?? 0));
  const counted = data.lines.filter(l => l.flag !== 'low');
  const summary = {
    lines: data.lines.length, counted: counted.length, min_trips: minTrips, skipped_rows: data.skipped || 0,
    positive: counted.filter(l => l.margin > 0).length, negative: counted.filter(l => l.margin < 0).length,
    under_min_margin: counted.filter(l => l.pct != null && l.pct < minPct).length, zero_margin: counted.filter(l => l.margin === 0).length,
    low_sample: data.lines.filter(l => l.flag === 'low').length, unclear: (data.unclear || []).length,
    trips: data.lines.reduce((a, l) => a + (l.trips || 0), 0),
    engine_priced: data.lines.filter(l => l.engine).length,
    engine_negative: counted.filter(l => l.engine && l.margin != null && l.engine.price < l.cost).length
  };
  const doc = { generated_at: new Date().toISOString(), source: sourceName, method, finding, min_margin_pct: minPct, summary, lines: data.lines, unclear: data.unclear || [] };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(doc, null, 1));
  // --apply: يحفظ النتيجة جوه إعدادات التسعير في قاعدة البيانات، فتظهر في تاب المعايرة لأي موظف بيدخل (مش ملف عام)
  if (args.includes('--apply')) {
    const cur = P.get(); const next = Object.assign({}, cur, { calib: doc });
    D.setSetting('pricing', next);
    try { D.audit('pricing-calibrate', 'pricing_calib', 'settings', '', { lines: summary.lines, counted: summary.counted, positive: summary.positive, negative: summary.negative }); } catch (e) {}
    console.log('اتحفظت في إعدادات التسعير (calib) — هتظهر في الصفحة بعد تسجيل الدخول');
  }
  console.log('خطوط: ' + summary.lines + ' · متطابقة الوحدة: ' + summary.counted + ' · وحدة غير مؤكدة: ' + summary.unclear);
  console.log('موجب: ' + summary.positive + ' · سالب: ' + summary.negative + ' · صفر: ' + summary.zero_margin + ' · تحت الحد الأدنى: ' + summary.under_min_margin);
  console.log('اتكتب: ' + outPath + ' (+ .js)');
}
main();
