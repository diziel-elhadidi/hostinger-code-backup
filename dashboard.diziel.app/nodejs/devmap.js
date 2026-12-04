'use strict';
// خريطة الأجهزة داخل الداشبورد (شاشة داخلية) — موديول مستقل، مش مربوط بـserver.js.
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

  function pins(o = {}) {
    const rows = D.db.prepare(`
      SELECT rd.user_id, rd.did, rd.label, rd.last_seen, u.username, u.name, u.role,
             l.lat, l.lng, l.acc, l.ts
        FROM registered_devices rd
        JOIN users u ON u.id = rd.user_id
        LEFT JOIN device_locs l ON l.id = (
          SELECT id FROM device_locs x WHERE x.did = rd.did ORDER BY x.ts DESC LIMIT 1
        )
       WHERE rd.status = 'approved'
       ORDER BY rd.user_id, rd.did`).all();
    const now = Date.now();
    const out = rows.map((r) => ({
      did: r.did,
      user: { id: r.user_id, username: r.username, name: r.name, role: r.role },
      label: r.label || null,
      color: colorFor(r.role),
      lat: r.lat, lng: r.lng, acc: r.acc, ts: r.ts,
      age_min: r.ts == null ? null : Math.round((now - Number(r.ts)) / 60000),
      stale: r.ts == null ? true : (Number(o.max_age_min || 0) ? (now - Number(r.ts)) / 60000 > Number(o.max_age_min) : false),
    }));
    return o.with_loc ? out.filter((p) => p.lat != null) : out;
  }

  return { ROLE_COLORS, colorFor, pins };
};
