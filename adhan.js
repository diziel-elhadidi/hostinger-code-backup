// مواقيت الصلاة — تفضيلات المستخدم على السيرفر + إرسال إشعار الأذان من السيرفر (2026-12-07)
// الفكرة: نفس خوارزمية prayer.js في المتصفح (الهيئة المصرية العامة للمساحة: الفجر 19.5°، العشاء 17.5°،
// العصر الجمهور، وتقريب لأعلى دقيقة). السيرفر بيحسب بتوقيت المستخدم (إزاحة دقايق محفوظة في تفضيلاته)
// من إحداثياته، وبيرسل الإشعار من خلال notify() — يعني نفس مسار الويب (push_subs) والأندرويد (push_tokens).
// مفيش جدول إشعارات جديد: بنستخدم notifications/push_subs/push_tokens الموجودة.
const D = require('./db');
const NT = require('./notify');
const fs = require('fs'); const path = require('path');

const KAABA = { lat: 21.4225, lng: 39.8262 };
const NAMES = ['الفجر', 'الشروق', 'الظهر', 'العصر', 'المغرب', 'العشاء'];
const PRAY = ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'];
// القاهرة افتراضيًا
const DEF = { on: true, snd: true, before: 15, lat: 30.0444, lng: 31.2357, tz: 120, city: 'القاهرة' };

// ---------- تفضيلات المستخدم (جوه users.prefs الموجود، من غير أي ترحيل) ----------
function raw(u) { try { return JSON.parse(u.prefs || '{}') || {}; } catch (e) { return {}; } }
function get(u) {
  const p = raw(u), o = {};
  for (const k in DEF) o[k] = (p['pr_' + k] === undefined || p['pr_' + k] === null) ? DEF[k] : p['pr_' + k];
  o.on = !!o.on; o.snd = !!o.snd;
  o.before = Math.max(0, Math.min(60, Number(o.before) || 0));
  // 2026-12-16: قيمة برّه المدى تترفض والافتراضي القاهرة
  o.tz = (isFinite(Number(o.tz)) && Number(o.tz) >= -720 && Number(o.tz) <= 840) ? Number(o.tz) : DEF.tz;
  o.lat = Number(o.lat); o.lng = Number(o.lng);
  if (!isFinite(o.lat) || Math.abs(o.lat) > 90) o.lat = DEF.lat;
  if (!isFinite(o.lng) || Math.abs(o.lng) > 180) o.lng = DEF.lng;
  return o;
}
function save(u, patch) {
  const p = raw(u);
  for (const k of ['on', 'snd', 'before', 'lat', 'lng', 'tz', 'city']) {
    if (patch[k] === undefined) continue;
    if (k === 'tz') { const v = Number(patch[k]); if (!isFinite(v) || v < -720 || v > 840) continue; p['pr_tz'] = v; continue; }
    p['pr_' + k] = patch[k];
  }
  D.db.prepare('UPDATE users SET prefs=? WHERE id=?').run(JSON.stringify(p), u.id);
  return get(Object.assign({}, u, { prefs: JSON.stringify(p) }));
}

// ---------- فلك ----------
const dtr = (d) => d * Math.PI / 180, rtd = (r) => r * 180 / Math.PI;
const sin = (d) => Math.sin(dtr(d)), cos = (d) => Math.cos(dtr(d)), tan = (d) => Math.tan(dtr(d));
const acos = (x) => rtd(Math.acos(x));
function sunPos(jd) {
  const Dd = jd - 2451545.0;
  const g = (357.529 + 0.98560028 * Dd) % 360;
  const q = (280.459 + 0.98564736 * Dd) % 360;
  const L = (q + 1.915 * sin(g) + 0.020 * sin(2 * g)) % 360;
  const e = 23.439 - 0.00000036 * Dd;
  let RA = rtd(Math.atan2(cos(e) * sin(L), cos(L))) / 15; RA = (RA + 24) % 24;
  let eqt = q / 15 - RA; if (eqt > 12) eqt -= 24; if (eqt < -12) eqt += 24;
  return { dec: rtd(Math.asin(sin(e) * sin(L))), eqt };
}
function hourAngle(angle, lat, dec) {
  const x = (-sin(angle) - sin(dec) * sin(lat)) / (cos(dec) * cos(lat));
  if (x > 1 || x < -1) return null;
  return acos(x) / 15;
}
function asrAngle(factor, lat, dec) { const alt = rtd(Math.atan(1 / (factor + tan(Math.abs(lat - dec))))); return hourAngle(-alt, lat, dec); }

// مواقيت يوم محلي معيّن. بيرجّع [{name, at}] حيث at = ميلي ثانية UTC
function times(localDate, tzMin, lat, lng) {
  const y = localDate.getUTCFullYear(), m = localDate.getUTCMonth(), d = localDate.getUTCDate();
  const base = Date.UTC(y, m, d);
  const jd = base / 86400000 + 2440587.5;
  const sp = sunPos(jd);
  const dhuhrUT = 12 - sp.eqt - lng / 15;
  // لأعلى دقيقة: الوقت ما يبقاش قبل الأذان
  const mk = (h) => base + Math.ceil(h * 60) * 60000;
  const tFajr = hourAngle(19.5, lat, sp.dec), tIsha = hourAngle(17.5, lat, sp.dec), tRise = hourAngle(0.833, lat, sp.dec), tAsr = asrAngle(1, lat, sp.dec);
  return [
    { name: 'الفجر', at: tFajr == null ? null : mk(dhuhrUT - tFajr) },
    { name: 'الشروق', at: tRise == null ? null : mk(dhuhrUT - tRise) },
    { name: 'الظهر', at: mk(dhuhrUT) },
    { name: 'العصر', at: tAsr == null ? null : mk(dhuhrUT + tAsr) },
    { name: 'المغرب', at: tRise == null ? null : mk(dhuhrUT + tRise) },
    { name: 'العشاء', at: tIsha == null ? null : mk(dhuhrUT + tIsha) }
  ];
}
function qibla(lat, lng) { const dL = KAABA.lng - lng; return (rtd(Math.atan2(sin(dL), cos(lat) * tan(KAABA.lat) - sin(lat) * cos(dL))) + 360) % 360; }
function hhmm(at, tzMin) { const d = new Date(at + tzMin * 60000); const h = d.getUTCHours(), mi = d.getUTCMinutes(); const ap = h < 12 ? 'ص' : 'م'; const h12 = h % 12 || 12; return h12 + ':' + (mi < 10 ? '0' : '') + mi + ' ' + ap; }
function dayKey(at, tzMin) { const d = new Date(at + tzMin * 60000); return d.getUTCFullYear() + '-' + (d.getUTCMonth() + 1) + '-' + d.getUTCDate(); }

// ---------- سجل الإرسال (عشان ما يتبعتش مرتين) ----------
let sentReady = false;
function sentTable() {
  if (sentReady) return;
  D.db.exec('CREATE TABLE IF NOT EXISTS prayer_sent (user_id INTEGER NOT NULL, day TEXT NOT NULL, ev TEXT NOT NULL, at TEXT, PRIMARY KEY(user_id, day, ev))');
  sentReady = true;
}
function alreadySent(uid, day, ev) { sentTable(); return !!D.db.prepare('SELECT 1 FROM prayer_sent WHERE user_id=? AND day=? AND ev=?').get(uid, day, ev); }
function markSent(uid, day, ev) { sentTable(); try { D.db.prepare('INSERT OR REPLACE INTO prayer_sent(user_id,day,ev,at) VALUES(?,?,?,?)').run(uid, day, ev, D.now()); } catch (e) {} }

// ---------- الإرسال ----------
function appUrl(u) {
  const role = String(u.role || '');
  if (role === 'driver') return '/driver/';
  if (role === 'agent') return '/agent/';
  if (role === 'portal') return /^SP-/.test(String(u.party || '')) ? '/supplier/' : '/client/';
  return '/staff/';
}
const _tickLog = (() => { let done = false; return (n) => { if (done) return; done = true; try { require('fs').appendFileSync(require('path').join(require('./db').DATA_DIR, 'boot-jobs.log'), new Date().toISOString() + ' TICK ' + n + '\n'); } catch (e) {} }; })();
function tick(nowMs) { _tickLog('adhan');
  const now = nowMs || Date.now();
  let rows = [];
  try { rows = D.db.prepare("SELECT id,username,name,role,party,prefs FROM users WHERE active=1 AND prefs LIKE '%\"pr_%'").all(); } catch (e) { return 0; }
  let sent = 0;
  for (const u of rows) {
    const c = get(u);
    // الخاصية مقفولة = صفر إرسال
    if (!c.on) continue;
    const localNow = new Date(now + c.tz * 60000);
    const list = times(localNow, c.tz, c.lat, c.lng);
    for (const x of list) {
      if (!x.at || PRAY.indexOf(x.name) < 0) continue;
      const day = dayKey(x.at, c.tz);
      const preAt = x.at - c.before * 60000;
      if (c.before > 0 && now >= preAt && now < preAt + 90000) {
        const ev = x.name + '|pre';
        if (!alreadySent(u.id, day, ev)) {
          markSent(u.id, day, ev);
          NT.safe(() => NT.notify([u.id], { type: 'adhan', title: 'مواقيت الصلاة — ' + x.name, body: 'بعد ' + c.before + ' دقيقة أذان ' + x.name + ' (' + hhmm(x.at, c.tz) + ').', url: appUrl(u), tag: 'adhan-' + x.name }));
          sent++;
        }
      }
      if (now >= x.at && now < x.at + 90000) {
        const ev = x.name + '|on';
        if (!alreadySent(u.id, day, ev)) {
          markSent(u.id, day, ev);
          NT.safe(() => NT.notify([u.id], { type: 'adhan', title: 'مواقيت الصلاة — ' + x.name, body: 'حان الآن وقت أذان ' + x.name + ' (' + hhmm(x.at, c.tz) + ').', url: appUrl(u), tag: 'adhan-' + x.name }));
          sent++;
        }
      }
    }
  }
  return sent;
}

// ---------- الراوت (لكل الحسابات: موظف، عميل، سائق، شريك، وكيل) ----------
// ---------- القراء (قرار محمد 2026-12-15): المستخدم يختار القارئ، والملف بيتنزّل مرة ويتخزن على الجهاز ----------
// الصوت مش جوه التطبيق ومش جوه الريبو: بيتحط على السيرفر في <DATA_DIR>/media/audio/quran/<code>.mp3
// والقايمة بتحكي الحقيقة: ملف موجود = available:true وليه url؛ مش موجود = available:false و url:null (مفيش لينك ميت)
// 2026-12-15 (قرار محمد): أنماط أذان مرخّصة CC0 فقط — مفيش تسجيلات قرآن أو أسماء قراء (حقوقها مش متاحة).
// كل نمط: الترخيص والمصدر متسجلين معاه، والملف على السيرفر مش في التطبيق ولا في الريبو.
const RECITERS = [
  { code: 'adhan_full', ar: 'أذان كامل', en: 'Full adhan', license: 'CC0 1.0', source_url: 'https://commons.wikimedia.org/wiki/File:Beautiful_adhan.ogg', attribution: 'Adam-synagda, Wikimedia Commons, CC0 1.0' },
  { code: 'adhan_short', ar: 'أذان قصير', en: 'Short adhan', license: 'CC0 1.0', source_url: 'https://commons.wikimedia.org/wiki/File:Adhan.ogg', attribution: 'Aishatu98, Wikimedia Commons, CC0 1.0' },
  { code: 'adhan_amman', ar: 'أذان من عمّان', en: 'Adhan from Amman', license: 'CC0 1.0', source_url: 'https://freesound.org/s/534968/', attribution: 'hashoil, Freesound #534968, CC0 1.0 — field recording, Amman, Jordan (via masmaa.org)' },
  { code: 'adhan_marrakech', ar: 'أذان من مراكش', en: 'Adhan from Marrakech', license: 'CC0 1.0', source_url: 'https://freesound.org/s/583206/', attribution: 'Redalemage, Freesound #583206, CC0 1.0 — Call of Prayer, Marrakech (Freesound preview file)' },
];const REC_DEFAULT = 'adhan_full';
// سقف حجم الملف الواحد: 1.2 جيجا (تلاوة كاملة عالية الجودة بتوصل ~1 جيجا)
const REC_MAX_MB = 1200;
const REC_DIR = path.join(D.DATA_DIR, 'media', 'audio', 'adhan');
const MP3_BR = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
function recFile(code) {
  const r = RECITERS.filter(x => x.code === String(code || '')).pop();
  return r ? { rec: r, file: path.join(REC_DIR, r.code + '.mp3') } : null;
}
// طول الملف من ترويسة أول فريم MP3 (CBR) — مفيش مكتبات صوت على السيرفر، والتقدير كفاية للتطبيق
function mp3Meta(file) {
  try {
    const st = fs.statSync(file);
    const fd = fs.openSync(file, 'r');
    const n = Math.min(65536, st.size);
    const head = Buffer.alloc(n);
    fs.readSync(fd, head, 0, n, 0);
    fs.closeSync(fd);
    let off = 0;
    if (head.length >= 10 && head.toString('latin1', 0, 3) === 'ID3') {
      off = 10 + (((head[6] & 0x7f) << 21) | ((head[7] & 0x7f) << 14) | ((head[8] & 0x7f) << 7) | (head[9] & 0x7f));
    }
    let br = 0;
    for (let i = Math.max(0, off); i + 3 < head.length; i++) {
      if (head[i] !== 0xff || (head[i + 1] & 0xe0) !== 0xe0) continue;
      const ver = (head[i + 1] >> 3) & 3, layer = (head[i + 1] >> 1) & 3, bi = (head[i + 2] >> 4) & 15;
      if (layer !== 1 || bi === 0 || bi === 15) continue;
      br = ver === 3 ? MP3_BR[bi] : Math.round(MP3_BR[bi] * (ver === 2 ? 0.5 : 0.25));
      off = i; break;
    }
    return { size: st.size, duration: br > 0 ? Math.round((st.size - off) * 8 / (br * 1000)) : null, bitrate: br || null, mtime: st.mtime.toISOString() };
  } catch (e) { return null; }
}
function recView(r) {
  const m = mp3Meta(path.join(REC_DIR, r.code + '.mp3'));
  const ok = !!m && m.size > 0;
  return { code: r.code, kind: 'adhan', name: { ar: r.ar, en: r.en }, available: ok, url: ok ? '/api/prayer/reciters/' + r.code + '/file' : null,
    license: r.license || null, source_url: r.source_url || null, attribution: r.attribution || null,
    size_bytes: ok ? m.size : null, duration_sec: ok ? m.duration : null, bitrate_kbps: ok ? m.bitrate : null,
    updated_at: ok ? m.mtime : null, default: r.code === REC_DEFAULT };
}
// تنزيل الملف مع Content-Length و Range (استكمال التنزيل لو النت قطع) — نفس أسلوب documents.js
function sendRec(req, res, file, rec) {
  const st = fs.statSync(file);
  const headers = {
    'Content-Type': 'audio/mpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400',
    'Accept-Ranges': 'bytes', 'Content-Disposition': 'attachment; filename="' + rec.code + '.mp3"',
    'ETag': '"' + rec.code + '-' + st.size + '-' + Math.floor(st.mtimeMs) + '"',
  };
  const range = String(req.headers.range || '').trim();
  const m = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (m && (m[1] || m[2])) {
    let start = m[1] ? +m[1] : null, end = m[2] ? +m[2] : null;
    if (start === null) { start = Math.max(0, st.size - end); end = st.size - 1; }
    else if (end === null || end >= st.size) end = st.size - 1;
    if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }); return res.end(); }
    res.writeHead(206, Object.assign(headers, { 'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size, 'Content-Length': end - start + 1 }));
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, Object.assign(headers, { 'Content-Length': st.size }));
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

async function route(c) {
  const { p, method, u, send, readBody, bad } = c;
  if (p[0] !== 'prayer') return false;
  // قايمة القراء — code إنجليزي للمقارنة، name للعرض
  if (p[1] === 'reciters' && !p[2] && method === 'GET') {
    const list = RECITERS.map(recView);
    send(c.res, 200, { kind: 'adhan', default: REC_DEFAULT, max_file_mb: REC_MAX_MB, count: list.length, available: list.filter(x => x.available).length, reciters: list, styles: list });
    return true;
  }
  if (p[1] === 'reciters' && p[2] && p[3] === 'file' && (method === 'GET' || method === 'HEAD')) {
    if (!c.u) throw bad('سجّل الدخول الأول');
    const hit = recFile(p[2]);
    if (!hit) throw bad('القارئ غير معروف');
    if (!fs.existsSync(hit.file)) { c.res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' }); c.res.end(JSON.stringify({ error: 'ملف القارئ مش متاح على السيرفر دلوقتي', error_en: 'This reciter file is not available on the server yet', code: 'RECITER_FILE_MISSING' })); return true; }
    sendRec(c.req, c.res, hit.file, hit.rec);
    return true;
  }
  if (p[1] === 'prefs') {
    if (method === 'GET') {
      const c2 = get(u); const localNow = new Date(Date.now() + c2.tz * 60000);
      const list = times(localNow, c2.tz, c2.lat, c2.lng).map(x => ({ name: x.name, at: x.at ? new Date(x.at).toISOString() : null, hhmm: x.at ? hhmm(x.at, c2.tz) : null }));
      send(c.res, 200, { prefs: c2, times: list, qibla: Math.round(qibla(c2.lat, c2.lng)), tz: c2.tz, saved: ('pr_on' in raw(u)) });
      return true;
    }
    if (method === 'PUT' || method === 'POST') {
      const b = await readBody(c.req);
      const patch = {};
      if ('on' in b) patch.on = !!b.on;
      if ('snd' in b) patch.snd = !!b.snd;
      if ('before' in b) { const n = Number(b.before); if (!isFinite(n) || n < 0 || n > 60) throw bad('عدد الدقايق غير صحيح'); patch.before = Math.round(n); }
      if ('lat' in b) { const n = Number(b.lat); if (!isFinite(n) || Math.abs(n) > 90) throw bad('الإحداثيات غير صحيحة'); patch.lat = n; }
      if ('lng' in b) { const n = Number(b.lng); if (!isFinite(n) || Math.abs(n) > 180) throw bad('الإحداثيات غير صحيحة'); patch.lng = n; }
      if ('tz' in b) { const n = Number(b.tz); if (!isFinite(n) || n < -720 || n > 840) throw bad('المنطقة الزمنية غير صحيحة'); patch.tz = Math.round(n); }
      if ('city' in b) patch.city = String(b.city || '').slice(0, 40);
      const out = save(u, patch);
      send(c.res, 200, { ok: true, prefs: out });
      return true;
    }
  }
  // اختبار: إشعار فوري للمستخدم نفسه
  if (p[1] === 'test' && method === 'POST') {
    const c2 = get(u); const localNow = new Date(Date.now() + c2.tz * 60000);
    const list = times(localNow, c2.tz, c2.lat, c2.lng);
    const nx = list.filter(x => x.at && x.at > Date.now() && PRAY.indexOf(x.name) >= 0)[0] || list[2];
    const n = NT.notify([u.id], { type: 'adhan', title: 'اختبار مواقيت الصلاة', body: 'الإشعار شغال. الصلاة الجاية: ' + nx.name + ' (' + hhmm(nx.at, c2.tz) + ').', url: appUrl(u), tag: 'adhan-test' });
    let dev = 0; try { dev = require('./fcm').count(u.id); } catch (e) {}
    let web = 0; try { web = D.db.prepare('SELECT COUNT(*) c FROM push_subs WHERE user_id=?').get(u.id).c; } catch (e) {}
    send(c.res, 200, { ok: true, notified: n, devices: dev, web_push: web });
    return true;
  }
  return false;
}

let started = false;
function start() {
  if (started) return; started = true;
  const run = () => { try { tick(); } catch (e) { console.error('adhan:', e && e.message); } };
  setTimeout(run, 20000).unref();
  setInterval(run, 60000).unref();
}

module.exports = { route, start, tick, times, get, save, qibla, hhmm, appUrl };
