'use strict';
/* UJ-DISP-05 — بلاغ المرحلة من العميل (زر بلاغ على علامة السواق + ملاحظة).
   التيست بيثبت:
     · العميل بيعمل بلاغ مربوط بمرحلة من مراحل الشحنة اللي بيشوفها، والبلاغ بيتسجل على المرحلة نفسها.
     · مفيش بلاغ على مرحلة لسه ما اتسجلتش على الرحلة (مش مجرد رقم مقبول).
     · مفيش بلاغ بمرحلة داخلية مش من مراحل العميل.
     · مفيش بلاغ بمرحلة من غير رحلة (المرحلة مربوطة بالنقلة).
     · بلاغ من غير مرحلة لسه مسموح (ملاحظة عامة على الشحنة) — بس من غير ربط بمرحلة.
     · البلاغ بيوصل للمرحلة في سجل النقلة (حدث client_report) عشان التشغيل يشوفه في مكانه.
*/
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('ujdisp05-');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const D = require('../db');
const PT = require('../portal');
const SG = require('../stages');
const db = D.db;

const partyCode = D.insert('parties', { name: 'عميل البلاغات', type: 'عميل مباشر', phone: '01000000505', approval: 'معتمد' }, 'test');
const OFF = D.insert('offers', { client: partyCode, from_place: 'القاهرة', to_place: 'الإسكندرية' }, 'test');
const OP = D.insert('operations', { offer: OFF, status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'test');
const u = { username: 'qa-disp05', name: 'عميل البلاغات', role: 'portal', party: partyCode, perms: '{}', active: 1 };
SG.rec(OP, 1, { user: 'qa', role: 'operations' });
SG.rec(OP, 3, { user: 'qa', role: 'operations' });

function post(body) {
  const out = { status: null, body: null };
  const res = { writeHead() {}, end() {} };
  return PT.route({
    req: { url: '/api/portal/reports', headers: { 'x-requested-with': 'app' } }, res, url: new URL('http://x/api/portal/reports'),
    p: ['portal', 'reports'], method: 'POST', u,
    send: (r, s, b) => { out.status = s; out.body = b; },
    readBody: async () => body,
    bad: (m) => { const e = new Error(m); e.status = 400; throw e; },
    nf: (m) => { const e = new Error(m); e.status = 404; throw e; },
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; },
  }).then((handled) => { out.handled = handled; return out; });
}
const lastIncident = () => db.prepare('SELECT * FROM incidents ORDER BY id DESC LIMIT 1').get();
const countIncidents = () => db.prepare('SELECT COUNT(*) c FROM incidents').get().c;

(async () => {
  console.log('— بلاغ على مرحلة مسجلة —');
  const n0 = countIncidents();
  const r1 = await post({ shipment: OP, stage: 3, type: 'أخرى', details: 'العربية وقفت ساعتين على البوابة ومفيش حد بيرد' });
  ok(r1.handled === true && r1.status === 200 && r1.body && r1.body.code, 'البلاغ اتسجل ورد بكود بلاغ', [r1.status, r1.body]);
  const inc = lastIncident();
  ok(countIncidents() === n0 + 1, 'اتعمل صف بلاغ واحد في النزاعات والحوادث', countIncidents() - n0);
  ok(inc && String(inc.op_stage) === '3' && inc.operation === OP, 'البلاغ مربوط بالنقلة والمرحلة اللي العميل اختارها', inc && [inc.operation, inc.op_stage]);
  ok(inc && inc.title.indexOf(SG.NAMES[3]) >= 0, 'عنوان البلاغ فيه اسم المرحلة', inc && inc.title);
  ok(inc && inc.party === partyCode && /من التطبيق/.test(String(inc.reported_by)), 'البلاغ مسجل على العميل ومصدره التطبيق', inc && [inc.party, inc.reported_by]);
  const ev = db.prepare("SELECT * FROM shipment_events WHERE op_code=? AND kind='client_report' ORDER BY id DESC LIMIT 1").get(OP);
  ok(!!ev && String(ev.note || '').indexOf(SG.NAMES[3]) >= 0, 'البلاغ ظهر كحدث على المرحلة في سجل النقلة (client_report) باسم المرحلة', ev && [ev.kind, ev.by_role, String(ev.note).slice(0, 60)]);

  console.log('— الرفض: مرحلة مش مسجلة —');
  let e2 = null; try { await post({ shipment: OP, stage: 5, type: 'أخرى', details: 'محتاج أعرف العربية فين' }); } catch (e) { e2 = e; }
  ok(e2 && e2.status === 400 && /لسه ما اتسجلتش/.test(e2.message), 'مرحلة لسه ما اتسجلتش: البلاغ اترفض والسبب مكتوب', e2 && e2.message);

  console.log('— الرفض: مرحلة داخلية / من غير رحلة —');
  let e3 = null; try { await post({ shipment: OP, stage: 2, type: 'أخرى', details: 'العربية اتأخرت في التحميل' }); } catch (e) { e3 = e; }
  ok(e3 && e3.status === 400 && /مش من مراحل الشحنة/.test(e3.message), 'مرحلة داخلية مش من مراحل العميل = 400', e3 && e3.message);
  let e4 = null; try { await post({ stage: 3, type: 'أخرى', details: 'شكوى على المرحلة من غير رحلة' }); } catch (e) { e4 = e; }
  ok(e4 && e4.status === 400 && /اختار الرحلة الأول/.test(e4.message), 'مرحلة من غير رحلة = 400 (المرحلة مربوطة بالنقلة)', e4 && e4.message);

  console.log('— بلاغ من غير مرحلة لسه مسموح —');
  const r5 = await post({ shipment: OP, type: 'أخرى', details: 'ملاحظة عامة على الشحنة من غير ما أحدد مرحلة' });
  ok(r5.handled === true && r5.status === 200 && r5.body && r5.body.code, 'بلاغ عام على الشحنة من غير مرحلة اتسجل', [r5.status, r5.body]);
  const inc5 = lastIncident();
  ok(inc5 && inc5.op_stage == null, 'ومفيش مرحلة مربوطة بيه (null) — مش مرحلة مخترعة', inc5 && inc5.op_stage);

  console.log('— تفاصيل ناقصة —');
  let e6 = null; try { await post({ shipment: OP, stage: 3, type: 'أخرى', details: 'قص' }); } catch (e) { e6 = e; }
  ok(e6 && e6.status === 400 && /تفاصيل/.test(e6.message), 'بلاغ من غير تفاصيل = 400', e6 && e6.message);

  console.log('\nUJ-DISP-05: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL threw: ' + (e && e.stack || e)); process.exit(1); });
