'use strict';
// ============================================================================
// tools/wp09-demo.js — نسخة تشغيل محلية لسيناريو WP-09 (من غير أي لمس لتيست أو برود)
//
//   node test/wp09-trip-assignment.test.js     # ١) بينشئ القاعدة والسيناريو ويأكده (٤٠ فحص)
//   node tools/wp09-demo.js --port 8099        # ٢) بيشغّل نفس القاعدة على السيرفر المحلي
//
// بيعرض: نقلة OP-2026-001 متولدة من طلب وكيل، مسندة لعربية ومالك وسواق، سجل مراحلها ١..١٥،
// تحويلة مسعّرة ومعتمدة، وعمولة الوكيل محسوبة. الحسابات: admin / ops1 / exec1 / acc1 / client1 / drv1
// وكلمة السر pw-<اسم المستخدم> (admin: pw-admin).
// ============================================================================
const path = require('path'); const fs = require('fs');
const DIR = process.env.WP09_DATA || path.join(__dirname, '..', '.wp09data');
if (!fs.existsSync(path.join(DIR, 'app.db'))) {
  console.error('مفيش قاعدة WP-09 في ' + DIR + ' — شغّل الأول: node test/wp09-trip-assignment.test.js');
  process.exit(2);
}
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.FEATURE_2FA = '0';        // نسخة محلية: من غير كود إيميل
process.env.DIZIEL_BREAKGLASS = '1';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
process.env.PORT = String(arg('port', 8099));
const egPath = require.resolve('../envguard');
require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, children: [], paths: [], exports: {
  ROOTS: {}, assertBoot: () => ({ ok: true }), assertNotProdWrite: () => true, drillActive: () => false,
  isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
  check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
} };

// ---- نقلة عرض ثانية «في الطريق» عشان شاشة التحويلة المعلّقة والاعتماد تتشاف بعينها ----
// (النقلة الأولى OP-2026-001 مقفلة مالياً من الاختبار — التحويلة عليها اتعتمدت واتنفذت)
const D0 = require('../db');
function demoSecondTrip() {
  const rep0 = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'wp09-report.json'), 'utf8')); } catch (e) { return {}; } })();
  const of = rep0.offer; if (!of) return null;
  const code = 'OP-2026-002';
  // TEST-FILTER: سكربت عرض: فحص وجود صف واحد بالكود
  if (!D0.db.prepare('SELECT 1 FROM operations WHERE code=?').get(code)) {
    D0.db.prepare("INSERT INTO operations(code,offer,start_date,to_place_id,truck,driver,status,approval,tons,c_rate,s_rate,client_ok,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(code, of, new Date().toISOString().slice(0, 10), 'PL-2', 'TK-1', 'DR-1', 'في الطريق', 'معتمد', 20, 100, 90, 'موافق', D0.now(), D0.now(), 'ops1');
    const SG = require('../stages');
    for (const [n, why] of [[1, 'طلب العميل'], [3, 'قبول'], [4, 'إسناد العربية والسواق'], [7, 'وصلت للتحميل'], [8, 'تم التحميل'], [9, 'استلمت العهدة'], [10, 'بدأت التحرك للتسليم']]) SG.rec(code, n, { user: 'ops1', role: 'operations', reason: why });
    D0.bump();
  }
  const TD = require('../tripdiversion');
  let op = TD.openOf(code);
  if (!op) {
    const d = TD.request({ op: code, to_place: 'المنصورة', km_added: 40, note: 'المستلم طلب مخزن تاني بعد التحرك', u: { username: 'client1', role: 'client' }, role: 'client' });
    TD.price(d.id, { u: { username: 'ops1', role: 'operations' }, c_amount: 1800, s_amount: 1200, note: 'فرق مسافة ٤٠ كم' });
    op = TD.openOf(code);
  }
  return { code, diversion: op ? op.id : null };
}
const demo2 = demoSecondTrip();
const { server } = require('../server');

server.listen(process.env.PORT, () => {
  const rep = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'wp09-report.json'), 'utf8')); } catch (e) { return {}; } })();
  console.log('WP-09 demo → http://127.0.0.1:' + process.env.PORT + '/staff/#/operations/' + (rep.op || 'OP-2026-001'));
  console.log('النقلة: ' + (rep.op || '—') + ' · العرض: ' + (rep.offer || '—') + ' · التحويلة #' + (rep.diversion_id || '—'));
  if (rep.agent) console.log('الوكيل (' + (rep.agent.source || '') + '): نسبة ' + (rep.agent.pct || rep.agent.trip_pct) + '٪ · الأساس ' + (rep.agent.base || rep.agent.value) + ' · العمولة ' + (rep.agent.amount || rep.agent.trip_earned));
  console.log('دخول: admin / pw-admin · ops1 · exec1 · acc1 · client1 · drv1 (كلمة السر pw-<الاسم>)');
  console.log('بوابة العميل: http://127.0.0.1:' + process.env.PORT + '/staff/#/shipment/' + (rep.op || 'OP-2026-001'));
});
