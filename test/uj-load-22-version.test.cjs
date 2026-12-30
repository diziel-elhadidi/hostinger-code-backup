'use strict';
/* UJ-LOAD-22 — نسخة البوليصة وتعديلها (زر تعديل + خانة «وصف التغيير»).
   التيست بيثبت:
     · التعديل بيطلع إصدار جديد (v2) على نفس رقم البوليصة وكود التحقق — مفيش بوليصة تانية.
     · الإصدار القديم بيفضل في السجل (bol_versions) بالنص اللي اتغير.
     · خانة «وصف التغيير» إجبارية: أقل من ٥ حروف = رفض 400 من المسار نفسه، ومفيش إصدار جديد.
     · بوليصة ملغاة مايتعملش منها نسخة.
*/
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('ujload22-');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const B = require('../bol');
const D = require('../db');
const db = D.db;

const SNAP = {
  parties: { shipper: { name: 'شركة الدلتا', tax: '100-200-300' }, receiver: { name: 'مصنع الإسكندرية' }, broker: { name: 'ديزل' }, operator: { name: 'ناقل معتمد' } },
  route: { from_place: 'القاهرة', to_place: 'الإسكندرية', distance_km: 220, load_times: {}, unload_times: {} },
  cargo: { type: 'حديد', weight: '20 طن', declared_value: 500000 },
  truck: { plate: 'أ ب ج 1234', driver: { name: 'سواق تجريبي', license_no: 'LIC-778' } },
  money: { client_total: 25000, client_prevat: 21929.82, vat: 3070.18, vat_rate: 0.14 },
  delivery: {},
};
const OP = D.insert('operations', { status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'qa22');
const b1 = B.issue({ opCode: OP, woCode: 'WO-9101', snapshot: SNAP, isTest: true }, 'qa22');

// مسار حقيقي: POST /api/bol/<رقم>/bump
function callRoute(p, body, u) {
  const out = { status: null, body: null };
  const res = { writeHead() {}, end() {} };
  return B.route({
    res, p, method: 'POST', u: u || { username: 'qa22', role: 'admin' },
    send: (r, s, b) => { out.status = s; out.body = b; },
    bad: (m) => { const e = new Error(m); e.status = 400; throw e; },
    nf: (m) => { const e = new Error(m); e.status = 404; throw e; },
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; },
    req: { url: '/api/bol/' + p[1] + '/bump' },
    readBody: async () => body,
    HttpErr: class HttpErr extends Error { constructor(s, m) { super(m); this.status = s; } },
  }).then((handled) => Object.assign(out, { handled }));
}

(async () => {
  console.log('— وصف التغيير إجباري —');
  let err = null;
  try { await callRoute(['bol', b1.bol_no, 'bump'], { change_note: 'تعد' }); } catch (e) { err = e; }
  ok(!!err && err.status === 400 && /٥ أحرف/.test(err.message), 'وصف تغيير أقل من ٥ حروف = 400 ومفيش إصدار', err && err.message);
  ok(B.get(b1.id).version === 1, 'الإصدار فضل v1 بعد الرفض');
  err = null;
  try { await callRoute(['bol', b1.bol_no, 'bump'], {}); } catch (e) { err = e; }
  ok(!!err && err.status === 400, 'من غير وصف تغيير خالص = 400', err && err.message);

  console.log('— التعديل بيطلع إصدار جديد —');
  D.update('operations', OP, { cargo: 'أسمنت سايب' }, 'qa22');   // التعديل الحقيقي على النقلة نفسها — النسخة الجديدة بتتبني من بيانات النقلة الحية
  const r = await callRoute(['bol', b1.bol_no, 'bump'], { change_note: 'تغيير وصف البضاعة لأسمنت سايب' });
  ok(r.handled === true && r.status === 200, 'التعديل عدّى من المسار (200)', [r.status, r.body]);
  ok(r.body && r.body.version === 2, 'الإصدار الجديد v2', r.body && r.body.version);
  ok(r.body && r.body.bol_no === b1.bol_no, 'نفس رقم البوليصة (مش بوليصة جديدة)', r.body && r.body.bol_no);
  const row = B.get(b1.id);
  ok(row.version === 2 && row.status === 'valid', 'الصف الساري بقى v2 وحالته valid', [row.version, row.status]);
  ok(row.verify_code === b1.verify_code, 'كود التحقق ما اتغيرش — الورقة المطبوعة القديمة بتفضل تتحقق لنفس البوليصة', [row.verify_code, b1.verify_code]);
  const vers = db.prepare('SELECT version, change_note, changed_by FROM bol_versions WHERE bol_id=? ORDER BY version').all(b1.id);
  ok(vers.length === 2 && vers[0].version === 1 && vers[1].version === 2, 'السجل فيه الإصدارين (١ و٢)', vers);
  ok(/أسمنت/.test(vers[1].change_note) && vers[1].changed_by === 'qa22', 'وصف التغيير ومن عمله متسجلين على الإصدار الجديد', vers[1]);
  { const sn = B.get(b1.id).snapshot; const cg = JSON.stringify((sn && sn.cargo) || {}); ok(cg.indexOf('أسمنت') >= 0, 'لقطة الإصدار الجديد مبنية من بيانات النقلة بعد التعديل', cg.slice(0, 120)); }

  console.log('— بوليصة ملغاة —');
  db.prepare("UPDATE bols SET status='canceled' WHERE id=?").run(b1.id);
  err = null;
  try { await callRoute(['bol', b1.bol_no, 'bump'], { change_note: 'محاولة على بوليصة ملغاة' }); } catch (e) { err = e; }
  ok(!!err && err.status === 400 && /ملغاة/.test(err.message), 'بوليصة ملغاة = 400 «البوليصة ملغاة»', err && err.message);
  ok(db.prepare('SELECT COUNT(*) c FROM bol_versions WHERE bol_id=?').get(b1.id).c === 2, 'مفيش إصدار تالت اتسجل');

  console.log('\nUJ-LOAD-22: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL threw: ' + (e && e.stack || e)); process.exit(1); });
