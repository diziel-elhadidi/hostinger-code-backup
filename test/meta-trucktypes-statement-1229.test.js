// ٢٩ ديسمبر ٢٠٢٦ — عيبين على نفس البرانش:
// (١) /api/meta للعميل: `truck_types` كانت بتتمسح — بيتحط وبعده بسطر الـlists بتتبني من جديد فبتستبدله.
// (٢) كشف الحساب: الإجماليات كانت `invoiced: 0` والصفوف فيها فواتير (تجميعة العملة الأساسية مش الصفوف).
// التيست بيشتغل على سيرفر حقيقي بقاعدة مؤقتة: بيقرا /api/meta بجلسة عميل، وبيتحقق من الإجماليات من الصفوف.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const DIR = path.join(os.tmpdir(), 'dz-meta-stmt-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
for (const [mod, stub] of [['envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { } }], ['procsafe', { alert: () => { }, note: () => { }, warn: () => { } }]]) {
  try { const p = require.resolve(ROOT + '/' + mod); require.cache[p] = { id: p, filename: p, loaded: true, exports: stub }; } catch (e) { }
}
const D = require(ROOT + '/db.js');
D.db.prepare("INSERT INTO parties(code,type,name,status,approval) VALUES('CD-021','عميل','شركة النيل للتجارة','نشط','معتمد')").run();
const uRow = D.db.prepare("INSERT INTO users(username,name,role,perms,active,party,created_at) VALUES('01007776666','عميل تيست','portal',?,1,'CD-021',?)").run(JSON.stringify({ accounts: true }), D.now());
const TOK = 'tok-meta-1229';
D.db.prepare('INSERT INTO sessions(token,user_id,expires,created) VALUES(?,?,?,?)').run(TOK, Number(uRow.lastInsertRowid), new Date(Date.now() + 3600e3).toISOString(), new Date().toISOString());

(async () => {
  // ---------- (٢) الإجماليات من الصفوف ----------
  const K = require(ROOT + '/compute');
  const portal = require(ROOT + '/portal');
  const orig = K.statement;
  const LINES = [
    { kind: 'trip', code: 'OP-1', date: '2026-12-01', type: 'نقلة', invoice: 21370.44, payment: 0, _id: 1 },
    { kind: 'trip', code: 'OP-2', date: '2026-12-05', type: 'نقلة', invoice: 25801.5, payment: 5000, _id: 2 },
  ];
  K.statement = () => ({
    party: { code: 'CD-021', name: 'شركة النيل للتجارة', type: 'عميل', invoiced: 0, paid: 0, balance: 0, overdue: 0, pending: null },
    currency: 'EGP', currencies: [{ cur: 'EGP', balance: 0, invoiced: 0, paid: 0 }],
    lines: LINES.map(l => Object.assign({}, l)), insurance: null, extra_label: 'عمولة', is_client: true,
  });
  let st = null, stErr = null;
  try { st = portal.statement({ username: '01007776666', role: 'portal', party: 'CD-021', perms: JSON.stringify({ accounts: true }) }, null); } catch (e) { stErr = e; }
  K.statement = orig;
  ok(!stErr && !!st, '١) الكشف اتبنى', stErr && stErr.message);
  const sumInv = Math.round(LINES.reduce((a, l) => a + l.invoice, 0) * 100) / 100;
  ok(st && st.totals && st.totals.invoiced === sumInv, '٢) إجمالي المفوتر = مجموع الصفوف (' + sumInv + ')', st && st.totals && st.totals.invoiced);
  ok(st && st.totals && st.totals.invoiced > 0, '٣) الإجمالي مش صفر والصفوف فيها فواتير', st && st.totals && st.totals.invoiced);
  ok(st && st.totals && st.totals.paid === 5000 && st.totals.balance === Math.round((sumInv - 5000) * 100) / 100, '٤) المدفوع والرصيد من الصفوف', st && JSON.stringify(st.totals));

  // ---------- (١) /api/meta فيها truck_types و client_report_types ----------
  const { server } = require(ROOT + '/server.js');
  await new Promise(r => server.listen(8097, '127.0.0.1', r));
  const get = (p) => new Promise((res, rej) => {
    const rq = http.request({ host: '127.0.0.1', port: 8097, path: p, headers: { cookie: 'csid=' + TOK } }, (r) => { const b = []; r.on('data', c => b.push(c)); r.on('end', () => res({ status: r.statusCode, body: Buffer.concat(b).toString('utf8') })); });
    rq.on('error', rej); rq.end();
  });
  const m = await get('/api/meta');
  let j = {}; try { j = JSON.parse(m.body); } catch (e) { }
  ok(m.status === 200, '٥) /api/meta رد 200', m.status);
  const lists = (j && j.lists) || {};
  ok(Array.isArray(lists.truck_types) && lists.truck_types.length > 0, '٦) lists.truck_types موجودة ومش فاضية', JSON.stringify(lists.truck_types));
  ok(Array.isArray(lists.client_report_types) && lists.client_report_types.length > 0, '٧) lists.client_report_types موجودة كمان (دمج مش استبدال)', JSON.stringify(lists.client_report_types && lists.client_report_types.length));
  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
