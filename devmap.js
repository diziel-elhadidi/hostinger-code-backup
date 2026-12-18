'use strict';
// خريطة الأجهزة داخل الداشبورد (شاشة داخلية) — موديول مستقل، غير مربوط بـserver.js.
// المصادر: 56477402 · 56488223 · 56503915
module.exports = function createDevMap(D) {
  const ROLE_COLORS = {
    admin: '#000000',
    executive: '#4A148C',
    sales: '#0E5E96', sales_mgr: '#0E5E96',
    operations: '#157347', ops_mgr: '#157347',
    accountant: '#8A6D00', acc_mgr: '#8A6D00',
    fleet_mgr: '#6D4C41', data: '#6D4C41',
    partner_owner: '#B3261E',
    portal: '#4AB3CB',
    driver: '#C77700',
    _default: '#6B7280',
  };
  const colorFor = (role) => ROLE_COLORS[role] || ROLE_COLORS._default;
  // حراسة: بعض صفوف الأجهزة بيكون فيها last_seen نص أو رقم بايظ — التاريخ الغلط ما يوقعش الشاشة كلها
  const iso = (v) => { const n = Number(v); if (!Number.isFinite(n) || n <= 0) return null; const d = new Date(n); return isNaN(d.getTime()) ? null : d.toISOString(); };

  // p86: كل مستخدم لديه جهاز يرسل موقعًا (device_locs) أو جلسة مفتوحة، بغض النظر عن دوره. وأجهزة المالك المسجلة تُضاف أيضًا.
  const uaLabel = (ua) => { const x = String(ua || ''); const os = /Android/i.test(x) ? 'أندرويد' : /iPhone|iPad|iOS/i.test(x) ? 'آيفون/آيباد' : /Windows/i.test(x) ? 'ويندوز' : /Mac OS|Macintosh/i.test(x) ? 'ماك' : /Linux/i.test(x) ? 'لينكس' : 'جهاز'; const br = /Edg\//.test(x) ? 'Edge' : /Chrome\//.test(x) ? 'Chrome' : /Safari\//.test(x) ? 'Safari' : /Firefox\//.test(x) ? 'Firefox' : ''; return br ? os + ' · ' + br : os; };
  function pins(o = {}) {
    const now = Date.now(), cut = now - 30 * 86400000, map = new Map();
    const userOf = D.db.prepare('SELECT id, username, name, role FROM users WHERE id=?');
    const mk = (uid, did, label, last_seen) => { const u = userOf.get(uid); if (!u) return null; const k = uid + '|' + did; if (!map.has(k)) map.set(k, { did, user: { id: u.id, username: u.username, name: u.name, role: u.role }, label: label || null, last_seen: last_seen || null, color: colorFor(u.role), lat: null, lng: null, acc: null, ts: null, age_min: null, stale: true }); return map.get(k); };
    for (const r of D.db.prepare("SELECT user_id, did, label, last_seen FROM registered_devices WHERE status='approved'").all()) mk(r.user_id, r.did, r.label, iso(r.last_seen));
    for (const r of D.db.prepare('SELECT user_id, did, ua, last_seen FROM sessions WHERE did IS NOT NULL AND expires > ?').all(now)) { const e = mk(r.user_id, r.did, null, iso(r.last_seen)); if (e && !e.label) e.label = uaLabel(r.ua); }
    for (const r of D.db.prepare('SELECT l.user_id, l.did, l.lat, l.lng, l.acc, l.ts FROM device_locs l WHERE l.ts >= ? AND l.id = (SELECT id FROM device_locs x WHERE x.user_id = l.user_id AND x.did = l.did ORDER BY x.ts DESC LIMIT 1)').all(cut)) {
      const e = mk(r.user_id, r.did, null, null); if (!e) continue; if (!e.label) e.label = 'جهاز';
      Object.assign(e, { lat: r.lat, lng: r.lng, acc: r.acc, ts: r.ts, age_min: Math.round((now - Number(r.ts)) / 60000), stale: Number(o.max_age_min || 0) ? (now - Number(r.ts)) / 60000 > Number(o.max_age_min) : false, last_seen: iso(r.ts) });
    }
    const out = [...map.values()].sort((a, b) => a.user.id - b.user.id || String(a.did).localeCompare(String(b.did)));
    return o.with_loc ? out.filter((p) => p.lat != null) : out;
  }

  return { ROLE_COLORS, colorFor, pins };
};
