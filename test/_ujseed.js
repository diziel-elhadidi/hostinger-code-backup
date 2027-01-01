'use strict';
// _ujseed.js — تجهيز مشترك لاختبارات بنود النقل (٢٤٩ · ٢٦١ · ٢٦٩ · ٣٠٠).
// قاعدة تدريب في البيت + طرفين وعربية وسواق وطلب ونقلة، وبيرجّع اللي الكود بيتعامل بيه.
// مش بيفتح سيرفر ولا بورت — الاختبارات بتتكلم مع الموديولات على طول.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');

function stubEnv() {
  try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
  try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
}

module.exports = function seed(name) {
  const DIR = path.join(os.homedir(), '.dz-test-' + String(name).replace(/[^a-z0-9_-]/gi, ''));
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
  // ٣١ ديسمبر ٢٠٢٦ (UJ-CLOSE-01 · UJ-LOAD-08): البذرة بتدخل صفوف بعلامة تيست، وطبقة الفلتر بتخفيها،
  // فالكود اللي بيقرا النقلة (podpolicy/weigh) كان بيرمي «النقلة غير موجودة». الدرِل كله تيست — الفلتر مقفول.
  process.env.FORCE_TEST_FILTER = '0';
  stubEnv();
  const D = require('../db');
  const code = (x) => (typeof x === 'string' ? x : (x && x.code));
  const client = code(D.insert('parties', { name: 'عميل تجربة', type: 'عميل مباشر', phone: '01000000001', status: 'نشط' }, 'test'));
  const supplier = code(D.insert('parties', { name: 'مورد تجربة', type: 'مورد', phone: '01000000002', status: 'نشط' }, 'test'));
  const truck = code(D.insert('trucks', { head_plate: 'TEST-1', type: 'تريلا', status: 'متاحة' }, 'test'));
  const driver = code(D.insert('drivers', { name: 'سواق تجربة', phone: '01000000003', status: 'نشط' }, 'test'));
  const offer = code(D.insert('offers', { client: client, from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', tons: 30 }, 'test'));
  const op = code(D.insert('operations', { offer: offer, truck: truck, driver: driver, status: 'في الطريق', start_date: '2026-12-20' }, 'test'));
  return { D: D, DIR: DIR, client: client, supplier: supplier, truck: truck, driver: driver, offer: offer, op: op };
};
