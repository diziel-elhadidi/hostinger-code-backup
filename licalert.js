'use strict';
// بند ٢ — إشعارات انتهاء التراخيص: ٣٠ / ١٥ / ٧ / ١ يوم قبل التاريخ، لكل ترخيص مرة واحدة في كل مرحلة.
// المرسل لهم: مدير النظام + التنفيذي + مدير الأسطول (بيستقبلوا إشعارات داخلية). التكرار ممنوع عبر جدول lic_alert_log.
const D = require('./db');
const K = require('./compute');
const N = require('./notify');
const LG = require('./licgate');
const MS = LG.MS;
function log() { D.db.prepare('CREATE TABLE IF NOT EXISTS lic_alert_log(sig TEXT PRIMARY KEY, at TEXT)').run(); }
// بند ١٩٦: تنبيه رخصة السواق — نفس مراحل التراخيص (٣٠/١٥/٧/١). كان ناقص تمامًا: الشاحنة والمقطورة ورخصة الناقل بس.
function driverAlerts(drivers, ms, daysLeft) {
  const out = [];
  for (const d of drivers || []) {
    if (String((d && d.status) || '').trim() === 'غير نشط') continue;
    const exp = String((d && d.license_exp) || '').slice(0, 10);
    const dl = daysLeft(d && d.license_exp);
    if (dl == null || !ms.includes(dl)) continue;
    out.push({ sig: 'drv:' + d.code + ':' + exp + ':' + dl, title: 'رخصة سائق تنتهي بعد ' + dl + ' يوم', body: (d.code + (d.name ? ' (' + d.name + ')' : '') + ' — رخصة القيادة تنتهي ' + exp + '. بعد التاريخ ده السواق ما بيتسندش لنقلة.'), url: '/staff/#/drivers/' + encodeURIComponent(d.code) });
  }
  return out;
}
function tick() {
  const out = { scanned: 0, due: 0, sent: 0, skipped: 0 };
  let c; try { c = K.computeAll(); } catch (e) { return Object.assign(out, { error: e.message }); }
  log();
  const items = [];
  for (const t of c.R.trucks) {
    if (String(t.status || '') === 'خارج الخدمة') continue;
    out.scanned++;
    // بند 498 (2026-12-17): رخصة المقطورة ليها تنبيهها في حلقة المقطورات — كانت بتتبعت مرتين (ترخيص شاحنة + ترخيص مقطورة) لنفس الورقة
    const _own = [t.head_exp, t.insurance_exp].filter((x) => x != null && String(x).trim() !== '').sort()[0] || null;
    const dl = _own ? LG.daysLeft(_own) : null, exp = _own ? String(_own).slice(0, 10) : '';
    if (dl == null || !MS.includes(dl)) continue;
    items.push({ sig: `trk:${t.code}:${exp}:${dl}`, title: `ترخيص شاحنة ينتهي بعد ${dl} يوم`, body: `${t.code}${t.head_plate ? ' (' + t.head_plate + ')' : ''} — ينتهي ${exp}. مفيش مهلة سماح: بعد التاريخ ده الشاحنة ما تتسندش لنقلة.`, url: '/staff/#/trucks/' + encodeURIComponent(t.code) });
  }
  for (const tr of (c.R.trailers || [])) {
    const dl = LG.daysLeft(tr.license_exp); if (dl == null || !MS.includes(dl)) continue;
    out.scanned++;
    items.push({ sig: `trl:${tr.code}:${String(tr.license_exp).slice(0, 10)}:${dl}`, title: `ترخيص مقطورة ينتهي بعد ${dl} يوم`, body: `${tr.code}${tr.plate ? ' (' + tr.plate + ')' : ''} — ينتهي ${String(tr.license_exp).slice(0, 10)}.`, url: '/staff/#/trailers/' + encodeURIComponent(tr.code) });
  }
  for (const p of c.R.parties) {
    if (String(p.supplier_class || '') !== 'عام') continue;
    const dl = LG.daysLeft(p.transport_license_exp); if (dl == null || !MS.includes(dl)) continue;
    out.scanned++;
    items.push({ sig: `car:${p.code}:${String(p.transport_license_exp).slice(0, 10)}:${dl}`, title: `رخصة نقل بري لناقل تنتهي بعد ${dl} يوم`, body: `${p.code} (${p.name || ''}) — رخصة النقل البري تنتهي ${String(p.transport_license_exp).slice(0, 10)}. مفيش مهلة سماح.`, url: '/staff/#/parties/' + encodeURIComponent(p.code) });
  }
  for (const it of driverAlerts(c.R.drivers || [], MS, LG.daysLeft)) { out.scanned++; items.push(it); }
  out.due = items.length;
  const ids = N.staff(['admin', 'executive', 'fleet_mgr']);
  for (const it of items) {
    let ins; try { ins = D.db.prepare('INSERT OR IGNORE INTO lic_alert_log(sig,at) VALUES(?,?)').run(it.sig, D.now()); } catch (e) { continue; }
    if (!ins.changes) { out.skipped++; continue; }
    N.notify(ids, { title: it.title, body: it.body, url: it.url, tag: it.sig, type: 'lic_expiry', kind: 'lic_expiry' });
    out.sent++;
  }
  return out;
}
function start() { setTimeout(() => { try { tick(); } catch (e) { console.error('licalert:', e.message); } }, 20000).unref(); setInterval(() => { try { tick(); } catch (e) { console.error('licalert:', e.message); } }, 6 * 3600 * 1000).unref(); }
module.exports = { tick, start, MS, driverAlerts };
