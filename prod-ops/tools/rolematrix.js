'use strict';
// مصفوفة الأدوار × المسارات الحساسة — بيتشغّل في أي وقت على تيست.
// بياخد حساب واحد من كل دور، بيعمل جلسة اختبار مؤقتة (صف في sessions)، بيضرب المسارات بـHTTP حقيقي،
// بيطبع 200/403، وفي الآخر بيمسح الجلسات اللي عملها.
// التشغيل:  node tools/rolematrix.js
const B = __dirname.replace(/\/tools$/, '') + '/';
process.env.DATA_DIR = B + 'data';
const D = require(B + 'db.js'); const crypto = require('crypto');

const BASE = process.env.MATRIX_BASE || 'https://test.diziel.app';
const GATE = process.env.MATRIX_GATE || '';
const SELF_SUP = 'SP-003', OTHER_SUP = 'SP-013';

const ROUTES = [
  ['GET', '/api/statement/' + OTHER_SUP, 'كشف مورد تاني'],
  ['GET', '/api/statement/' + SELF_SUP, 'كشف نفسه'],
  ['GET', '/api/aging', 'أعمار المديونيات'],
  ['GET', '/api/shortages', 'بلاغات العجز'],
  ['GET', '/api/parties', 'الأطراف'],
  ['GET', '/api/operations', 'النقلات'],
  ['GET', '/api/ledger', 'الدفتر'],
  ['GET', '/api/offers', 'العروض'],
  ['GET', '/api/users', 'المستخدمين'],
];

function pick() {
  const q = (r, w) => { try { return D.db.prepare(`SELECT id,username,role,party FROM users WHERE active=1 AND role=${r} ${w || ''} ORDER BY id LIMIT 1`).get(); } catch (e) { return null; } };
  return [
    ['admin', q("'admin'")],
    ['executive', q("'executive'")],
    ['sales', q("'sales'")],
    ['operations', q("'operations'")],
    ['accountant', D.db.prepare("SELECT id,username,role,party FROM users WHERE username='tst.acc-001'").get()],
    ['fin_mgr', q("'fin_mgr'")],
    ['data', q("'data'")],
    ['portal-مورد', D.db.prepare("SELECT id,username,role,party FROM users WHERE username='sp-003'").get()],
    ['portal-عميل', q("'portal'", "AND party LIKE 'CD-%'")],
    ['driver', D.db.prepare("SELECT id,username,role,party FROM users WHERE username='01099900451'").get()],
    ['agent', q("'agent'")],
  ].filter(x => x[1]);
}
const AREA = { portal: 'supplier', driver: 'driver', agent: 'agent' };
const areaOf = (u) => (u.role === 'portal' ? (String(u.party || '').startsWith('CD-') ? 'client' : 'supplier') : AREA[u.role] || '');

async function gateJar() {
  if (!GATE) return '';
  try { const r = await fetch(`${BASE}/?k=${encodeURIComponent(GATE)}`, { redirect: 'manual' });
    const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    return sc.map(c => c.split(';')[0]).join('; ');
  } catch (e) { return ''; }
}

(async () => {
  const jar = await gateJar();
  const made = []; const rows = [];
  for (const [label, u] of pick()) {
    const tok = crypto.randomBytes(24).toString('hex');
    D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(tok, u.id, Date.now() + 10 * 60000);
    made.push(tok);
    const ck = (u.role === 'portal' || u.role === 'driver' || u.role === 'agent' ? 'csid' : 'sid') + '=' + tok;
    const area = areaOf(u);
    const cells = [];
    for (const [m, path] of ROUTES) {
      let st = 'ERR';
      try {
        const h = { cookie: jar ? jar + '; ' + ck : ck };
        if (area) h['x-app-area'] = area;
        const r = await fetch(BASE + path, { headers: h, redirect: 'manual' });
        st = String(r.status);
      } catch (e) { st = 'ERR'; }
      cells.push(st);
    }
    rows.push([label + ' (' + u.username + ')', ...cells]);
  }
  for (const t of made) D.db.prepare('DELETE FROM sessions WHERE token=?').run(t);
  const w = (s) => String(s).padEnd(9);
  console.log('role'.padEnd(30) + ROUTES.map(r => w(r[1].replace('/api/', ''))).join(''));
  for (const r of rows) console.log(r[0].padEnd(30) + r.slice(1).map(w).join(''));
  console.log('\nأعمدة: ' + ROUTES.map(r => r[1].replace('/api/', '') + ' = ' + r[2]).join(' | '));
  console.log('جلسات اختبار اتعملت واتمسحت: ' + made.length);
})();
