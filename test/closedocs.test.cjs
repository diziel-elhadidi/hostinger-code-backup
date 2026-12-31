'use strict';
// test/closedocs.test.cjs — UJ-CLOSE-04-2 (اللي مش من بنود المنع) + UJ-DISP-10-1 (النزاع مايمنعش الإقفال)
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);
const DIR = path.join(os.homedir(), '.dz-test-cd-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
for (const [m, ex] of [['envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) }], ['procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } }]]) {
  try { const p = require.resolve('../' + m); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) { }
}
const D = require('../db');
const CD = require('../closedocs');
const att = (kind, code) => D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,stored) VALUES(?,?,?,?,?)').run('trucks', code, kind, kind, 'x');

D.db.prepare('INSERT INTO trucks(code,head_plate,type,head_exp) VALUES(?,?,?,?)').run('TR-CD1', 'ط س 501', 'نقل ثقيل', '2027-06-30');
D.db.prepare('INSERT INTO trucks(code,head_plate,type,head_exp) VALUES(?,?,?,?)').run('TR-CD2', 'ط س 502', 'نقل ثقيل', '2027-06-30');
att('رخصة عربية', 'TR-CD1'); att('رخصة عربية', 'TR-CD2');
att('صورة العربية — أمامي', 'TR-CD1'); att('توكيل', 'TR-CD1');       // مش من بنود المنع

// نقلة عليها نزاع مفتوح + مستنداتها كاملة
D.db.prepare('INSERT INTO operations(code,status,truck,dispute_open,dispute_deadline) VALUES(?,?,?,?,?)').run('OP-CD1', 'تم التسليم', 'TR-CD1', 1, '2026-12-22');
// نقلة سليمة من غير نزاع
D.db.prepare('INSERT INTO operations(code,status,truck,dispute_open) VALUES(?,?,?,?)').run('OP-CD2', 'تم التسليم', 'TR-CD1', 0);
// نقلة ناقصة مستند إجباري (عربية من غير أي مرفق)
D.db.prepare('INSERT INTO trucks(code,head_plate,type) VALUES(?,?,?)').run('TR-CD3', 'ط س 503', 'نقل ثقيل');
D.db.prepare('INSERT INTO operations(code,status,truck) VALUES(?,?,?)').run('OP-CD3', 'تم التسليم', 'TR-CD3');

// ---------- DISP-10-1: النزاع المفتوح مايمنعش الإقفال ----------
let r = CD.review('OP-CD1');
ok(r.dispute.open === true, 'المراجعة شايفة النزاع المفتوح');
eq(r.dispute.deadline, '2026-12-22', 'ومعاها مهلته');
eq(r.can_close, true, 'ومع كل ده: الإقفال مسموح — النزاع المفتوح مابيمنعش');
eq(r.blocking.length, 0, 'ومفيش أي بند منع ناقص');
ok(!/نزاع/.test(r.blocking.join(' ')), 'النزاع مش مدرج في بنود المنع');
ok(/مابيمنعش الإقفال/.test(r.dispute_ar), 'والنص بيقولها صريح للواجهة', r.dispute_ar);
ok(CD.assertClose('OP-CD1'), 'assertClose بيعدّي مع نزاع مفتوح');
r = CD.review('OP-CD2'); eq(r.dispute.open, false, 'نقلة من غير نزاع: الحالة «مفيش نزاع»');

// ---------- CLOSE-04-2: اللي مش من بنود المنع ----------
r = CD.review('OP-CD1');
eq(r.required.join('|'), 'رخصة عربية', 'بنود المنع = المستندات الإجبارية لنوع العربية بس');
ok(r.other.includes('صورة العربية — أمامي') && r.other.includes('توكيل'), 'والمستندات الإضافية بتظهر في المراجعة', r.other.join(' · '));
eq(r.blocking.length, 0, 'والمستندات الإضافية مابتتحسبش بنود منع');
ok(/مابتوقفش الإقفال/.test(r.other_ar), 'والنص بيوضّح إنها مش موقفة', r.other_ar);

// نقلة ناقصة مستند إجباري
r = CD.review('OP-CD3');
eq(r.can_close, false, 'ناقص مستند إجباري = الإقفال ممنوع');
ok(r.blocking.includes('رخصة عربية'), 'وبند المنع بيبان بالاسم', r.blocking.join(' · '));
eq(r.why, 'ناقص مستند إجباري: رخصة عربية', 'والسبب مكتوب');
// ٣١ ديسمبر — بوابة closedocs وضعها **warn** بقرار محمد (warngate.js: WARN_ONLY = { closedocs:'warn', places_docs:'warn' }):
// مش بترمي ٤٠٠، بترجّع would_block=true وبتسجل في dz_closedocs_warn. الفحص القديم كان متوقع منع.
const _w = CD.assertClose('OP-CD3');
eq(_w && _w.would_block, true, 'assertClose بيسجل منع محتمل (would_block) لما يكون ناقص — وضع warn');
eq(_w && _w.mode, 'warn', 'ووضع البوابة warn مش block');
// ولو الوضع اتحوّل لـblock من الإعدادات، لازم يرمي ٤٠٠ بالسبب.
let st = 0; try { process.env.CLOSEDOCS_GATE_MODE = 'block'; delete require.cache[require.resolve('../warngate')]; CD.assertClose('OP-CD3'); } catch (e) { st = e.status; } finally { delete process.env.CLOSEDOCS_GATE_MODE; delete require.cache[require.resolve('../warngate')]; }
eq(st, 400, 'ولو الوضع block بيرفض بكود ٤٠٠');

// النقلة اللي مش موجودة
st = 0; try { CD.review('OP-NOPE'); } catch (e) { st = e.status; }
eq(st, 404, 'نقلة مش موجودة = ٤٠٤');

// ---------- قراءة بس: مفيش كتابة على النقلة ولا على الفلوس ----------
const before = D.db.prepare('SELECT dispute_open, closed_at FROM operations WHERE code=?').get('OP-CD1');
const led = (() => { try { return D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c; } catch (e) { return 'no-table'; } })();
CD.review('OP-CD1'); CD.review('OP-CD3');
const after = D.db.prepare('SELECT dispute_open, closed_at FROM operations WHERE code=?').get('OP-CD1');
ok(before.dispute_open === after.dispute_open && before.closed_at === after.closed_at, 'المراجعة ماغيّرتش النقلة (ولا قفلتها)');
eq((() => { try { return D.db.prepare('SELECT COUNT(*) c FROM ledger').get().c; } catch (e) { return 'no-table'; } })(), led, 'ومفيش أي كتابة في ledger');

// ---------- المسار ----------
const mk = (role) => { const o = { u: role ? { role, username: 'x' } : null }; o.res = o; o.send = (r2, c, b) => { o.code = c; o.body = b; }; o.p = ['closedocs', 'review', 'OP-CD1']; o.method = 'GET'; o.forbid = (m) => Object.assign(new Error(m), { status: 403 }); o.nf = () => Object.assign(new Error('nf'), { status: 404 }); return o; };
(async () => {
  let x = mk('operations'); ok(await CD.route(x) === true && x.code === 200 && x.body.can_close === true, 'التشغيل بيشوف المراجعة من المسار');
  x = mk('driver'); let t = 0; try { await CD.route(x); } catch (e) { t = e.status; } eq(t, 403, 'السواق ممنوع');
  console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' ok / ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
