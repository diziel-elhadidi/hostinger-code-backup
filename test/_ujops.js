'use strict';
// _ujops.js — مشترك لاختبارات بنود العهدة والتشغيل والحوادث (٢١ ديسمبر ٢٠٢٦).
// قاعدة تدريب في مجلد مؤقت + طرفين وعربية وسواق وطلب ونقلة. مش بيفتح سيرفر ولا بورت.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

function stub(rel, exports) {
  try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; } catch (e) { /* مش موجود = مفيش حاجة تتستب */ }
}

function boot(name) {
  const DIR = path.join(os.homedir(), '.dz-uj-' + String(name).replace(/[^a-z0-9_-]/gi, ''));
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(DIR, { recursive: true });
  // ٢٥ ديسمبر ٢٠٢٦ (قاعدة القياس — أمر main): لازم نأكد إن التيست جوه دريل حقيقي،
  // مش مجلد عادي. envguard بيرجّع drill لما يكون فيه ملف .drill، فبنكتبه ونتأكد بعد الكتابة.
  try { fs.writeFileSync(path.join(DIR, '.drill'), new Date().toISOString()); } catch (e) {}
  try {
    const okDrill = fs.existsSync(path.join(DIR, '.drill'));
    if (!okDrill) { console.error('DRILL_ASSERT_FAIL: مجلد البيانات مش دريل — ' + DIR); process.exit(1); }
    if (String(process.env.DZ_DRILL_QUIET || '') !== '1') console.log('DRILL_OK ' + DIR);
  } catch (e) { console.error('DRILL_ASSERT_FAIL: ' + (e && e.message)); process.exit(1); }
  process.env.DATA_DIR = DIR;
  process.env.NODE_ENV = 'test';
  process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
  stub('../envguard', {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  });
  stub('../procsafe', { alert: () => { }, note: () => { }, warn: () => { } });
  const D = require('../db');
  try { require('../driver-stage-events').ensureSchema(D.db); } catch (e) { /* الجدول بيتعمل عند تشغيل السيرفر */ }
  return { D, DIR };
}

function harness() {
  const rows = [];
  return {
    // 2026-12-22 (أمر main): نقبل الترتيبين — لو أول وسيط boolean يبقى هو الشرط (ok(cond, name))
    ok(a, b, extra) { const cond = typeof a === 'boolean' ? a : b; const name = typeof a === 'boolean' ? b : a; rows.push({ name, pass: !!cond }); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + (extra || ''))); },
    done() {
      const pass = rows.filter((x) => x.pass).length, fail = rows.length - pass;
      console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
      // ٢٥ ديسمبر ٢٠٢٦ (مسار التيستات الفاضية): سطر عدّاد صريح — العدّاد في الرن الرسمي
      // بيقرا العلامات، والسطر ده بيسيب الرقم مكتوب لأي أداة بتقرا ok=/bad=.
      console.log('COUNTER ok=' + pass + ' bad=' + fail);
      process.exit(fail ? 1 : 0);
    },
  };
}

const code = (x) => (typeof x === 'string' ? x : (x && x.code));

function seed(D) {
  const client = code(D.insert('parties', { name: 'عميل تجربة', type: 'عميل مباشر', phone: '01000000001', status: 'نشط' }, 'test'));
  const supplier = code(D.insert('parties', { name: 'مورد تجربة', type: 'مورد', phone: '01000000002', status: 'نشط' }, 'test'));
  const truck = code(D.insert('trucks', { head_plate: 'TEST-1', type: 'تريلا', status: 'متاحة' }, 'test'));
  const driver = code(D.insert('drivers', { name: 'سواق تجربة', phone: '01000000003', status: 'نشط' }, 'test'));
  const offer = code(D.insert('offers', {
    client: client, from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', approval: 'معتمد',
    date: '2026-12-20', tons: 30, qty_plan: 30, cargo: 'حديد',
  }, 'test'));
  const op = code(D.insert('operations', {
    offer: offer, client: client, supplier: supplier, truck: truck, driver: driver,
    status: 'جاري التنفيذ', start_date: '2026-12-20', c_rate: 100, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا',
  }, 'test'));
  return { client, supplier, truck, driver, offer, op };
}

// نقلة بعهدة + حدث وصول للتحميل (المصدر اللي بيتعبى منه المكان والوقت)
function seedCustody(D, s, o) {
  const opt = o || {};
  D.db.prepare('UPDATE operations SET has_custody=? WHERE code=?').run('نعم', s.op);
  const cu = code(D.insert('custody', {
    date: '2026-12-20', operation: s.op, side: opt.side || 'العميل والمورد', amount: opt.amount || 5000,
    method: 'نقدي', received_by: 'سواق تجربة', notes: opt.notes || null, state: 'سارية',
  }, 'test'));
  D.db.prepare("INSERT INTO driver_stage_events(client_event_id,trip_code,stage,kind,action,captured_at,received_at,actor) VALUES(?,?,?,?,?,?,?,?)")
    .run('ev-' + cu, s.op, 'arrive_load', 'stage', 'tap', '2026-12-20T06:15:00.000Z', D.now(), 'driver1');
  D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,lat,lng) VALUES(?,?,?,?,?,?,?,?)')
    .run(s.op, 7, '2026-12-20T06:15:00.000Z', D.now(), 'driver1', 'driver', 30.21, 31.51);
  return cu;
}

function read(p) { return fs.readFileSync(path.join(__dirname, '..', p), 'utf8'); }

module.exports = { boot, harness, seed, seedCustody, code, read };
