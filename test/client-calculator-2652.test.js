'use strict';
// ============================================================================
// CLIENT-CALCULATOR (بند 2652) — حاسبة العميل: مسافة · وقت · **مدى سعري تقديري**
//
// قيود محمد (٢٨ ديسمبر): مدى تقديري بس، وفوقه بالحرف «تقديري — السعر النهائي بعد مراجعة ديزل».
// مفيش تفصيل تكلفة · مفيش هامش · مفيش معادلة ظاهرة. والمصدر واحد: التعريفة المرجعية
// (`reftariff`) والانتشار من إعداداتها — مش نسخة تانية من معادلة التسعير.
//
// التشغيل: node test/client-calculator-2652.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-calc2652');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const CE = require('../calcest');
const RT = require('../reftariff');
const PO = require('../portal');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try { const prepare = (e, input) => ({ out: Object.assign({}, input) });
    await PO.route({ req, res, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, prepare, readBody: async () => body || {}, bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}
const CLIENT = { username: 'calc1', role: 'portal', name: 'عميل حاسبة', party: 'PT-C', id: 61 };

(async () => {
console.log('== 2652: المسافة والوقت والمدى ==');
let e = CE.estimate({ from: 'الصالحية الجديدة', to: 'أسيوط' });
ok('2652 مسافة الوجهة من التعريفة المرجعية', e.distance_km === 489.1, e.distance_km);
ok('2652 الوقت محسوب (٥٠ كم/س)', e.hours === 9.8, e.hours);
ok('2652 المدى موجود وحدود صح', !!e.range && e.range.low > 0 && e.range.high > e.range.low, JSON.stringify(e.range));
ok('2652 حدود المدى من نفس التعريفة والانتشار', (() => { const row = RT.ROWS.find((r) => r.name === 'أسيوط'); const ind = RT.indicative(row.price); return e.range.low === ind.indicative_min && e.range.high === ind.indicative_max; })(), JSON.stringify(e.range));
ok('2652 النص الرسمي فوق المدى بالحرف', e.note === 'تقديري — السعر النهائي بعد مراجعة ديزل', e.note);
ok('2652 التكوين مكتوب (فرش ٣٠ طن) عشان الرقم ما يتقراش غلط', /فرش ٣٠ طن/.test(String(e.basis || '')), e.basis);

console.log('== 2652: مفيش تفصيل ولا معادلة ولا هامش ==');
const keys = Object.keys(e).join(',');
ok('2652 الرد مفيهوش أي حقل تكلفة/هامش/عمولة/تأمين', !/cost|margin|commission|ins_|profit|formula|rate|pct/i.test(keys), keys);
ok('2652 مفيش معادلة ظاهرة في الرد', !/formula|calc_basis|steps/i.test(JSON.stringify(e)), JSON.stringify(e));

console.log('== 2652: مفيش رقم مخترع لما التعريفة مش مغطية ==');
e = CE.estimate({ from: 'القاهرة', to: 'مكان مش معروف' });
ok('2652 وجهة مش مغطاة ⇒ مدى null مش رقم', e.range === null && e.covered === false, JSON.stringify(e));
e = CE.estimate({ from: 'الصالحية الجديدة', to: 'أسيوط', tons: 5 });
ok('2652 حمولة غير الـ٣٠ طن ⇒ مفيش مدى من تعريفة ٣٠ طن', e.range === null, JSON.stringify(e));
e = CE.estimate({ from: '', to: 'أسيوط' });
ok('2652 من غير نقطة بداية ⇒ ٤٠٠ برسالة', e.ok === false && !!e.message, JSON.stringify(e));

console.log('== 2652: المسار وزرار التحويل لطلب ==');
const t = D.now();
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-C', 'عميل حاسبة', 'عميل مباشر', 'نشط', t);
D.bump();
let r = await call(['portal', 'calc'], 'POST', CLIENT, { from: 'الصالحية الجديدة', to: 'المنصورة' });
ok('2652 المسار بيرجّع ٢٠٠', r.status === 200, JSON.stringify({ status: r.status, error: r.error }));
ok('2652 المسار بيرجّع نفس الحقول', !!(r.payload && r.payload.range && r.payload.note === 'تقديري — السعر النهائي بعد مراجعة ديزل'), JSON.stringify(r.payload && Object.keys(r.payload)));
ok('2652 زرار «حوّلها لطلب» بيشاور على مسار الطلب الموجود', !!(r.payload && r.payload.to_order && r.payload.to_order.path === '/api/portal/requests'), JSON.stringify(r.payload && r.payload.to_order));
r = await call(['portal', 'calc'], 'POST', CLIENT, { from: '', to: '' });
ok('2652 نداء ناقص ⇒ ٤٠٠', r.status === 400, JSON.stringify({ status: r.status, error: r.error }));
ok('2652 الحاسبة بتقرا من التعريفة نفسها مش نسخة', /require\('\.\/reftariff'\)/.test(fs.readFileSync(path.join(__dirname, '..', 'calcest.js'), 'utf8')) && !/client_price\s*\*|pct\s*\*/.test(fs.readFileSync(path.join(__dirname, '..', 'calcest.js'), 'utf8')));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
