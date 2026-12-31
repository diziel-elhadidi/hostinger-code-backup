'use strict';
// ============================================================================
// test/uj-gap-03-voice-ops.test.js — بند UJ-GAP-03 «إدخال صوتي في مسارات التشغيل
// (مرحلة · عطل · عجز · ملاحظة تسليم)». بيثبت على موديول voiceops.js الحقيقي
// (اللي السيرفر بيركّبه على /api/voice-ops): جملة عربية (عامية/فصحى) بتتحوّل لمدخل تشغيلي
// منظّم، والمرحلة بتتكتب على النقلة لو مش مسجّلة، والعجز/العطل/ملاحظة التسليم بيرجّعوا حقولهم.
// التشغيل: node test/uj-gap-03-voice-ops.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voiceops-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, status TEXT,
  moving_to_load_at TEXT, load_arrived_at TEXT, load_done_at TEXT, unload_arrived_at TEXT, unload_done_at TEXT, updated_at TEXT)`);
db.prepare("INSERT INTO operations (code,status) VALUES ('OP-1','جاري التنفيذ')").run();
db.prepare("INSERT INTO operations (code,status,load_arrived_at) VALUES ('OP-2','جاري التنفيذ','2026-12-30T08:00:00Z')").run();
const audits = [];
let clock = '2026-12-31T16:00:00Z';
const VO = require('../voiceops').setDb({ db, now: () => clock, audit: (u, a, e, c, d) => audits.push({ u, a, c, d }) });

// ١) مرحلة
const m1 = VO.parse('وصلت التحميل');
eq(m1.kind, 'مرحلة', '«وصلت التحميل» = مرحلة');
eq(m1.fields.stage, 'load_arrived', 'والمرحلة load_arrived');
const m2 = VO.parse('خلصت التفريغ');
eq(m2.fields.stage, 'unload_done', '«خلصت التفريغ» = unload_done');
const m3 = VO.parse('سلمت الشحنة');
eq(m3.fields.stage, 'delivered', '«سلمت الشحنة» = delivered');
const m4 = VO.parse('اتحركت من المخزن رايح التحميل');
eq(m4.fields.stage, 'moving_to_load', '«اتحركت … رايح التحميل» = moving_to_load');

// ٢) عطل
const b1 = VO.parse('عطل في الكاوتش');
eq(b1.kind, 'عطل', '«عطل في الكاوتش» = عطل');
eq(b1.fields.severity, 'متوسط', 'والخطورة متوسطة');
eq(b1.fields.item, 'كاوتش', 'والبند كاوتش');
const b2 = VO.parse('فيه حادث على الطريق');
eq(b2.fields.severity, 'جسيم', 'الحادث خطورته جسيمة');

// ٣) عجز (بالأرقام العربية والإنجليزية)
const s1 = VO.parse('ناقص ٣ بالتات');
eq(s1.kind, 'عجز', '«ناقص ٣ بالتات» = عجز');
eq(s1.fields.qty, 3, 'والكمية ٣ (رقم عربي اتحوّل)');
eq(s1.fields.unit, 'بالتة', 'والوحدة بالتة');
const s2 = VO.parse('فيه عجز 200 كيلو');
eq(s2.fields.qty, 200, 'عجز ٢٠٠ كيلو = ٢٠٠');
eq(s2.fields.unit, 'كيلو', 'والوحدة كيلو');

// ٤) ملاحظة تسليم
const d1 = VO.parse('العميل استلم 12 طن');
eq(d1.kind, 'ملاحظة تسليم', '«العميل استلم ١٢ طن» = ملاحظة تسليم');
eq(d1.fields.accepted, true, 'ومقبول');
eq(d1.fields.qty, 12, 'والكمية ١٢');
const d2 = VO.parse('العميل رفض يستلم');
eq(d2.fields.accepted, false, '«رفض يستلم» = مرفوض');

// ٥) جملة مش واضحة → مفيش تخمين
const u1 = VO.parse('السلام عليكم');
eq(u1.kind, null, 'جملة مالهاش نية تشغيلية = null');
ok(/توضّح|واضحة/.test(u1.reason || ''), 'ومعاها سبب يسأل السواق', u1.reason);
eq(VO.parse('').kind, null, 'النص الفاضي = null');

// ٦) التطبيق على النقلة
const ap1 = VO.record('وصلت التحميل', 'OP-1', { username: 'drv-1' });
eq(ap1.apply.applied, true, 'المرحلة اتكتبت على النقلة');
eq(db.prepare("SELECT load_arrived_at FROM operations WHERE code='OP-1'").get().load_arrived_at, '2026-12-31T16:00:00Z', 'الطابع الزمني اتسجل بالوقت الصح');
ok(audits.some(a => a.a === 'voice_stage' && a.c === 'OP-1'), 'وفي سطر تدقيق voice_stage');
const ap2 = VO.record('وصلت التحميل تاني', 'OP-1', { username: 'drv-1' });
eq(ap2.apply.applied, false, 'مفيش كتابة فوق مرحلة مسجلة');
ok(/مسجلة قبل كده/.test(ap2.apply.reason || ''), 'والسبب واضح', ap2.apply.reason);
const ap3 = VO.record('خلصت التفريغ', 'OP-404', { username: 'drv-1' });
eq(ap3.apply.applied, false, 'نقلة غير موجودة = مفيش تطبيق');
eq(VO.record('خلصت التفريغ', null, { username: 'drv-1' }).apply.applied, false, 'من غير كود نقلة = تسجيل النص بس');
eq(db.prepare("SELECT COUNT(*) c FROM voice_ops_log").get().c, 4, 'كل جملة اتسجلت في سجل الإدخال الصوتي');

// ٧) الراوت
function ctx(role, method, p, body) {
  const out = { status: 0, body: null };
  return {
    out, req: { url: '/api/voice-ops/kinds', headers: {} }, res: {}, p, method, u: { role, username: role + '1' },
    send: (res, code, b) => { out.status = code; out.body = b; }, readBody: async () => body || {},
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, nf: () => { const e = new Error('nf'); e.status = 404; throw e; }, bad: (m) => { const e = new Error(m); e.status = 400; throw e; }
  };
}
(async () => {
  const c1 = ctx('driver', 'POST', ['voice-ops', 'parse'], { text: 'ناقص ٥ شكاير', op: 'OP-1' });
  ok(await VO.route(c1) === true && c1.out.body.kind === 'عجز' && c1.out.body.fields.qty === 5, 'السواق بيبعت جملة من الراوت وبتتحوّل لمدخل عجز', c1.out.body && c1.out.body.fields);
  const c2 = ctx('driver', 'GET', ['voice-ops', 'kinds']);
  ok(await VO.route(c2) === true && c2.out.body.kinds.length === 4, 'الراوت بيوضّح ٤ نوايا مدعومة', c2.out.body && c2.out.body.kinds.length);
  const c3 = ctx('accountant', 'POST', ['voice-ops', 'parse'], { text: 'وصلت التحميل' });
  let denied = null; try { await VO.route(c3); } catch (e) { denied = e; }
  ok(!!denied && denied.status === 403, 'المحاسب ممنوع من الإدخال الصوتي التشغيلي (٤٠٣)', denied && denied.message);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
