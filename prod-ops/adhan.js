// مواقيت الصلاة — تفضيلات المستخدم على السيرفر + إرسال إشعار الأذان من السيرفر (2026-12-07)
// الفكرة: نفس خوارزمية prayer.js في المتصفح (الهيئة المصرية العامة للمساحة: الفجر 19.5°، العشاء 17.5°،
// العصر الجمهور، وتقريب لأعلى دقيقة). السيرفر بيحسب بتوقيت المستخدم (إزاحة دقايق محفوظة في تفضيلاته)
// من إحداثياته، وبيرسل الإشعار من خلال notify() — يعني نفس مسار الويب (push_subs) والأندرويد (push_tokens).
// مفيش جدول إشعارات جديد: بنستخدم notifications/push_subs/push_tokens الموجودة.
const D = require('./db');
const NT = require('./notify');

const KAABA = { lat: 21.4225, lng: 39.8262 };
const NAMES = ['الفجر', 'الشروق', 'الظهر', 'العصر', 'المغرب', 'العشاء'];
const PRAY = ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'];
const DEF = { on: true, snd: true, before: 15, lat: 30.0444, lng: 31.2357, tz: 120, city: 'القاهرة' };   // القاهرة افتراضيًا

// ---------- تفضيلات المستخدم (جوه users.prefs الموجود، من غير أي ترحيل) ----------
function raw(u) { try { return JSON.parse(u.prefs || '{}') || {}; } catch (e) { return {}; } }
function get(u) {
  const p = raw(u), o = {};
  for (const k in DEF) o[k] = (p['pr_' + k] === undefined || p['pr_' + k] === null) ? DEF[k] : p['pr_' + k];
  o.on = !!o.on; o.snd = !!o.snd;
  o.before = Math.max(0, Math.min(60, Number(o.before) || 0));
  o.tz = Math.max(-720, Math.min(840, Number(o.tz) || 0));
  o.lat = Number(o.lat); o.lng = Number(o.lng);
  if (!isFinite(o.lat) || Math.abs(o.lat) > 90) o.lat = DEF.lat;
  if (!isFinite(o.lng) || Math.abs(o.lng) > 180) o.lng = DEF.lng;
  return o;
}
function save(u, patch) {
  const p = raw(u);
  for (const k of ['on', 'snd', 'before', 'lat', 'lng', 'tz', 'city']) if (patch[k] !== undefined) p['pr_' + k] = patch[k];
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
  const mk = (h) => base + Math.ceil(h * 60) * 60000;   // لأعلى دقيقة: الوقت ما يبقاش قبل الأذان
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
    if (!c.on) continue;                                  // الخاصية مقفولة = صفر إرسال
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
async function route(c) {
  const { p, method, u, send, readBody, bad } = c;
  if (p[0] !== 'prayer') return false;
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
  if (p[1] === 'test' && method === 'POST') {   // اختبار: إشعار فوري للمستخدم نفسه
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
