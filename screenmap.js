'use strict';
// 2026-12-12 — خريطة الشاشات: مرحلة أولى (تسجيل فقط، مفيش منع).
// كل راوت في server.js/الوحدات بيتصنّف: public (بلا جلسة) | self (بيانات صاحب الجلسة) | screen (شاشة مسجلة في perm_grant) | gap (لسه محتاج قرار).
// المرحلة التانية: تحويل screen → perms.can(u, screen, action) وبعدها المنع. مفيش منع قبل ما الفجوات تتصفّر.
const D = require('./db');

const PUBLIC = new Set([
  'health', 'version', 'login', 'logout', 'pwreset', 'public', 'catalog', 'bol-verify',
  'track-share', 'pay', 'sheet-export', 'signup', 'weigh'
]);

const SELF = new Set([
  'password', 'prefs', 'my-name', 'my-photo', 'my-username', '2fa', 'twofa', 'sessions', 'me',
  'notify', 'search', 'savedfilters', 'prayer', 'geo', 'devicepos', 'meta', 'home', 'dashboard',
  'guide', 'refs', 'attachments', 'states', 'comments'
]);

// p[0] → اسم الشاشة المسجلة في perm_grant
const SCREEN = {
  'accounts-import': 'accounts-import', actlog: 'actlog', agents: 'agents', apikeys: 'apikeys',
  approvals: 'approvals', audit: 'audit', 'audit-export': 'audit', automation: 'automation',
  'automation-mail': 'automation', backup: 'backup', 'backup-x': 'backup', 'backup-key': 'backup',
  'backup-script': 'backup', 'backup-status': 'backup', cashproj: 'cashproj', decisions: 'decisions',
  'dec-log': 'decisions', 'depts-overview': 'depts', devdocs: 'devdocs', 'devdocs-staff': 'devdocs',
  documents: 'documents', features: 'features-hub', 'it-perms': 'itperms', 'it-grant-request': 'itperms',
  it: 'itperms', leads: 'leads', 'leads-import': 'leads-import', ledger: 'ledger', liccalc: 'liccalc',
  links: 'links', nlog: 'nlog', offers: 'offers', operations: 'operations', 'open-items': 'openitems',
  places: 'places', pricing: 'pricing', quotes: 'quotes', 'sales-quotes': 'squotes', settings: 'settings',
  'sys-decisions': 'sysdec', tasks: 'tasks', tax: 'tax', tracking: 'tracking', trucks: 'trucks',
  users: 'users', workorders: 'workorders', statement: 'statement', statements: 'statement',
  journal: 'journal', custody: 'custody', drivers: 'drivers', clients: 'clients', partners: 'partners',
  suppliers: 'suppliers', fleet: 'fleet', employees: 'employees', expenses: 'expenses',
  incidents: 'incidents', reviews: 'reviews', ratings: 'ratings', rent_bills: 'rent_bills',
  shortages: 'shortages', waybills: 'waybills', trailers: 'trailers', trialbal: 'trialbal',
  balancesheet: 'balancesheet', cashbook: 'cashbook', income: 'income', 'intl-prices': 'intlprices',
  'price-log': 'pricelog', 'price-analysis': 'pricing', 'place-profiles': 'placeshub',
  'supplier_change_requests': 'supplier_change_requests', convo: 'conversation'
};

function classify(p0) {
  const k = String(p0 || '').trim();
  if (!k) return { kind: 'gap', route: k };
  if (PUBLIC.has(k)) return { kind: 'public', route: k };
  const s = SCREEN[k];
  if (s) return { kind: 'screen', route: k, screen: s, action: 'view' };
  if (SELF.has(k)) return { kind: 'self', route: k };
  return { kind: 'gap', route: k };
}

let ensured = false;
function ensureGap() {
  if (ensured) return;
  D.db.exec('CREATE TABLE IF NOT EXISTS perm_gap (route TEXT, kind TEXT, hits INTEGER DEFAULT 0, first_at TEXT, last_at TEXT, PRIMARY KEY(route, kind))');
  ensured = true;
}

// تسجيل فقط: بيرجع التصنيف ومبيمنعش أي حاجة.
function probe(p) {
  try {
    const c = classify(p && p[0]);
    if (c.kind !== 'gap') return c;
    ensureGap();
    const now = new Date().toISOString();
    D.db.prepare('INSERT INTO perm_gap(route,kind,hits,first_at,last_at) VALUES(?,?,1,?,?) ON CONFLICT(route,kind) DO UPDATE SET hits=hits+1, last_at=excluded.last_at')
      .run(c.route, c.kind, now, now);
    return c;
  } catch (e) { return { kind: 'gap' }; }
}

module.exports = { PUBLIC, SELF, SCREEN, classify, probe };
