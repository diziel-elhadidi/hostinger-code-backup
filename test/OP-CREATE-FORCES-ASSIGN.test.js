'use strict';
// OP-CREATE-FORCES-ASSIGN — بند: «إنشاء النقلة بيجبر على الإسناد: reqNew:true على السائق والشاحنة
// وfrom_place_id ⇒ مفيش إنشاء نقلة بدون إسناد». المطلوب: المكتب يقدر ينشئ نقلة مسودة من غير سواق/عربية.
const N = require('./_named')('OP-CREATE-FORCES-ASSIGN');
const H = require('./_evharness').boot('opcreate');
(async () => {
  const ck = H.sess(H.user('qa-admin-oc', 'admin'));
  const sqlRun = (q) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db')); try { d.prepare(q).run(); } finally { d.close(); } };
  sqlRun("INSERT INTO places(code,name,kind,is_test) VALUES('PL-OC-A','القاهرة','city',0)");
  sqlRun("INSERT INTO places(code,name,kind,is_test) VALUES('PL-OC-B','الإسكندرية','city',0)");
  const from = 'PL-OC-A', to = 'PL-OC-B';
  const r = await H.call('POST', '/api/operations', { cookie: ck, body: { client: 'CL-OC-1', from_place_id: from, to_place_id: to, cargo: 'حديد', tons: 20, start_date: '2026-12-31' } });
  N.ok(r.status === 200 || r.status === 201, 'إنشاء نقلة بدون سواق ولا عربية بينفع (مسودة)', r.status + ' ' + String(r.body).slice(0, 200));
  // الجزء التاني من البند: المسودة ميتقدمش لحالة نشطة من غير إسناد
  let code = null;
  try { code = (r.json && (r.json.code || (r.json.row && r.json.row.code))) || null; } catch (e) { code = null; }
  if (!code) { try { code = (H.D.db.prepare("SELECT code FROM operations WHERE client='CL-OC-1' ORDER BY id DESC LIMIT 1").get() || {}).code || null; } catch (e) { code = null; } }
  if (code) {
    let adv = await H.call('PUT', '/api/operations/' + encodeURIComponent(code), { cookie: ck, body: { status: 'جاري التنفيذ' } });
    if (adv.status === 404 || adv.status === 405) adv = await H.call('POST', '/api/operations/' + encodeURIComponent(code), { cookie: ck, body: { status: 'جاري التنفيذ' } });
    const now = (H.D.db.prepare('SELECT status FROM operations WHERE code=?').get(code) || {}).status;
    N.ok(adv.status === 400 || String(now || '') !== 'جاري التنفيذ', 'المسودة مابتتقدمش لحالة نشطة من غير إسناد', 'resp=' + adv.status + ' status=' + String(now) + ' ' + String(adv.body || '').slice(0, 120));
  } else {
    N.ok(false, 'النقلة المسودة اتcreated وممكن نتقدمها للفحص التاني', 'مفيش كود نقلة اتولد — الإنشاء نفسه فشل');
  }
  N.done();
})();
