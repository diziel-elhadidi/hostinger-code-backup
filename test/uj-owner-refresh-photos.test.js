'use strict';
// ============================================================================
// UJ-OWNER-13-5 — تحديث بيانات المالك · UJ-AQO-7 — صور العربية
//   node test/uj-owner-refresh-photos.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujorp');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const OR = require('../ownerrefresh');
const TP = require('../truckphotos');
const AA = require('../appapi');
AA.ensureTables();

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

const OLD = D.insert('parties', { name: 'مالك قديم', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000901', is_test: 0 }, 'test');
D.db.prepare('UPDATE parties SET created_at=? WHERE code=?').run(daysAgo(400) + 'T10:00:00', OLD);
const NEW = D.insert('parties', { name: 'مالك جديد', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000902', is_test: 0 }, 'test');
D.db.prepare('UPDATE parties SET created_at=? WHERE code=?').run(daysAgo(20) + 'T10:00:00', NEW);
const TR = D.insert('trucks', { head_plate: 'س و ص 8001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', owner1: OLD, is_test: 0 }, 'test');

(async () => {
  await t('UJ-OWNER-13-5 مالك قديم من غير مراجعة: مستحق بسبب المدة', () => {
    const s = OR.stateOf(OLD);
    ok(s.due === true, 'مش مستحق');
    ok(s.reasons.some((r) => r.includes('مفيش مراجعة')), 'السبب: ' + JSON.stringify(s.reasons));
    ok(s.days_since > 182, 'عدد الأيام: ' + s.days_since);
  });

  await t('UJ-OWNER-13-5 مالك جديد: مش مستحق', () => {
    const s = OR.stateOf(NEW);
    ok(s.due === false, 'اتقال مستحق: ' + JSON.stringify(s.reasons));
  });

  await t('UJ-OWNER-13-5 المراجعة بتسجّل صورة من الحالة والعربيات', () => {
    const m = OR.mark({ party: OLD, by: 'qa', note: 'اتكلمت معاه', bad, nf });
    ok(m.ok && m.at, 'المراجعة ماتسجلتش');
    const s = OR.stateOf(OLD);
    ok(s.due === false, 'لسه مستحق بعد المراجعة: ' + JSON.stringify(s.reasons));
    ok(s.last_by === 'qa', 'مين راجع: ' + s.last_by);
    const row = D.db.prepare('SELECT * FROM owner_refresh WHERE party=? ORDER BY id DESC LIMIT 1').get(OLD);
    ok(row.status_snapshot === 'نشط' && Number(row.trucks_snapshot) === 1, 'الصورة: ' + JSON.stringify({ s: row.status_snapshot, t: row.trucks_snapshot }));
  });

  await t('UJ-OWNER-13-5 تغيير حالة المالك بيخلي المراجعة مستحقة فورًا', () => {
    D.db.prepare("UPDATE parties SET status='موقوف' WHERE code=?").run(OLD);
    const s = OR.stateOf(OLD);
    ok(s.due === true, 'مش مستحق بعد تغيير الحالة');
    ok(s.status_changed === true && s.reasons.some((r) => r.includes('اتغيرت')), 'السبب: ' + JSON.stringify(s.reasons));
    D.db.prepare("UPDATE parties SET status='نشط' WHERE code=?").run(OLD);
  });

  await t('UJ-OWNER-13-5 اللوحة بتعدّ المستحق من إجمالي الملاك', () => {
    const l = OR.list();
    ok(l.total >= 2, 'إجمالي الملاك: ' + l.total);
    ok(l.rows.some((r) => r.party === OLD), 'المالك القديم مش في اللوحة');
    ok(l.policy.days === 182 && l.policy.also_on_status_change === true, 'السياسة: ' + JSON.stringify(l.policy));
  });

  await t('UJ-OWNER-13-5 مراجعة مالك مش موجود بترجع 404', () => {
    let e = null; try { OR.mark({ party: 'NOPE', by: 'qa', bad, nf }); } catch (x) { e = x; }
    ok(e && e.status === 404, 'الخطأ: ' + (e && e.status));
  });

  // ---------------- AQO-7 ----------------
  const att = (name) => Number(D.db.prepare("INSERT INTO attachments(entity,ref_code,name,mime,size,stored,created_at) VALUES('trucks',?,?, 'image/jpeg',1000,'store/x.jpg',?)").run(TR, name, new Date().toISOString()).lastInsertRowid);

  await t('UJ-AQO-7 الزوايا المطلوبة معروفة والصور بتتسجل بزاويتها', () => {
    ok(TP.REQUIRED.length === 5, 'الزوايا المطلوبة: ' + TP.REQUIRED.length);
    const r = TP.add({ truck: TR, angle: 'front', attachment_id: att('front.jpg'), by: 'qa', bad, nf });
    ok(r.ok && r.angle_label === 'أمامي', 'الإضافة: ' + JSON.stringify(r));
    ok(TP.list(TR).length === 1, 'العدد: ' + TP.list(TR).length);
  });

  await t('UJ-AQO-7 الناقص بيتحدد بالزاوية بالاسم', () => {
    const g = TP.gaps(TR);
    ok(g.complete === false, 'اتقال مكتمل');
    ok(g.missing.includes('خلفي') && g.missing.includes('لوحة الأرقام'), 'الناقص: ' + JSON.stringify(g.missing));
    ok(g.have.includes('أمامي'), 'الموجود: ' + JSON.stringify(g.have));
    ok(g.percent === 20, 'النسبة: ' + g.percent);
  });

  await t('UJ-AQO-7 نفس الزاوية بتحل محل القديمة (مش صور مكررة)', () => {
    const a1 = att('front-new.jpg');
    TP.add({ truck: TR, angle: 'front', attachment_id: a1, by: 'qa', bad, nf });
    const rows = TP.list(TR).filter((x) => x.angle === 'front');
    ok(rows.length === 1, 'عدد صور الأمامي: ' + rows.length);
    ok(rows[0].attachment_id === a1, 'الصورة القديمة لسه: ' + rows[0].attachment_id);
  });

  await t('UJ-AQO-7 لما كل الزوايا تتسجل: مكتمل ١٠٠٪', () => {
    for (const k of ['rear', 'right', 'left', 'plate']) TP.add({ truck: TR, angle: k, attachment_id: att(k + '.jpg'), by: 'qa', bad, nf });
    const g = TP.gaps(TR);
    ok(g.complete === true && g.percent === 100, 'الحالة: ' + JSON.stringify(g));
  });

  await t('UJ-AQO-7 زاوية غلط أو عربية مش موجودة بتترفض', () => {
    let e1 = null, e2 = null;
    try { TP.add({ truck: TR, angle: 'top', attachment_id: att('x.jpg'), by: 'qa', bad, nf }); } catch (e) { e1 = e; }
    try { TP.add({ truck: 'NOPE', angle: 'front', attachment_id: att('y.jpg'), by: 'qa', bad, nf }); } catch (e) { e2 = e; }
    ok(e1 && e1.status === 400, 'الزاوية: ' + (e1 && e1.status));
    ok(e2 && e2.status === 404, 'العربية: ' + (e2 && e2.status));
  });

  await t('UJ-AQO-7 اللوحة بتعرض نسبة اكتمال كل عربية', () => {
    const b = TP.board(50);
    const row = b.find((x) => x.truck === TR);
    ok(row && row.percent === 100 && row.complete === true, 'صف العربية: ' + JSON.stringify(row));
  });

  await t('UJ-OWNER-13-5/AQO-7 الراوت بيرد على التقريرين', async () => {
    const mk = (p, qs, role) => {
      const u = new URL('http://x/api/' + p.join('/') + (qs || ''));
      let out = null, code = 200;
      const ctx = { req: { url: u.pathname + u.search, headers: {} }, res: {}, url: u, p, method: 'GET', u: { id: 1, username: 'qa', role },
        send: (r, c, b) => { out = b; code = c; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
      return { ctx, get: () => ({ code, out }) };
    };
    const a = mk(['owner-refresh'], '', 'admin'); await AA.route(a.ctx);
    ok(a.get().code === 200 && typeof a.get().out.due === 'number', 'مراجعة الملاك: ' + a.get().code);
    const b = mk(['truck-photos'], '', 'admin'); await AA.route(b.ctx);
    ok(b.get().code === 200 && Array.isArray(b.get().out.trucks), 'الصور: ' + b.get().code);
    const c = mk(['owner-refresh'], '', 'driver');
    let denied = null; try { await AA.route(c.ctx); } catch (e) { denied = e; }
    ok(denied && denied.status === 403, 'السواق شاف المراجعة');
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
