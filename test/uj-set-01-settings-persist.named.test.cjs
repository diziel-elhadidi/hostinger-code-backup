'use strict';
// UJ-SET-01 — معالج الإعدادات: **مفيش ٢٠٠ كاذبة**.
// البند: أي مفتاح في KNOWN لازم يا إما يتحفظ فعلاً (والقيمة تتغيّر في settings)، يا إما يترفض
// برسالة صريحة (٤٠٠/٤٠٣) تشرح السبب. الرد ٢٠٠ من غير تغيير هو العيب اللي المستخدم بيفتكر معاه
// إن الإعداد اتحفظ — وده اللي البند اتعمل عشانه.
// القايمة بتتقرا من server.js نفسه (مش مكتوبة هنا) عشان مايفوتش مفتاح جديد.
const path = require('node:path');
const N = require('./_named')('UJ-SET-01');
const H = require('./_evharness').boot('ujset01');
const M = require('../meta');

// المالك في الفحص: نفس مسار الإنتاج (itperms.isOwner → backupx.ownerNames)
const bxPath = require.resolve(path.join(__dirname, '..', 'backupx'));
const bxReal = require(bxPath);
const OWNER_NAMES = Array.from({ length: 8 }, (_, i) => 'qa-set-owner-' + (i + 1));
require.cache[bxPath] = { id: bxPath, filename: bxPath, loaded: true, exports: Object.assign({}, bxReal, { ownerNames: () => OWNER_NAMES }) };

(async () => {
// ---- القايمة من الكود ----
const src = require('node:fs').readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const line = src.split('\n').find((l) => l.trim().startsWith('const KNOWN = ['));
N.ok(!!line, '١) قايمة KNOWN موجودة في server.js');
const KNOWN = new Function('return ' + line.slice(line.indexOf('['), line.lastIndexOf(']') + 1))();   // القايمة من المصدر نفسه (اقتباس مفرد)
N.ok(KNOWN.length > 100, '٢) القايمة فيها ' + KNOWN.length + ' مفتاح', KNOWN.length);
N.ok(new Set(KNOWN).size === KNOWN.length, '٣) مفيش مفتاح مكرر في KNOWN', KNOWN.length - new Set(KNOWN).size);

const DEF = M.DEFAULT_SETTINGS || {};
const S0 = H.D.getSettings() || {};
const cur = (k) => (S0[k] !== undefined ? S0[k] : DEF[k]);

// قيمة فحص لكل نوع — بتغيّر القيمة الحالية لنفس النوع
function probe(k) {
  const v = cur(k);
  if (typeof v === 'boolean') return !v;
  if (typeof v === 'number') return (v > 0 && v <= 1) ? Math.round(v * 50) / 100 : Math.round(v) + 1;
  if (typeof v === 'string') return v === '' ? 'قيمة فحص' : v + ' فحص';
  if (v === null || v === undefined) return null;      // مش معروف النوع → مش بنخترع
  return null;                                          // كائنات/قوايم → مش بنلمسها
}

// حد المعدل على المسارات الحساسة ٢٠ طلب/دقيقة **لكل مستخدم** (server.js:2751، عدّاد جوه server.js نفسه
// ومش بيتفضّى من بره). فبنلف على ٨ حسابات مالك — ٨ × ٢٠ = ١٦٠ طلب، يكفي ١١٨ مفتاح.
const SESSIONS = OWNER_NAMES.map((n) => H.sess(H.user(n, 'admin', { email_verified: 1 })));
let _call = 0;
const results = [];
for (const k of KNOWN) {
  const pv = probe(k);
  if (pv === null) { results.push({ k, outcome: 'skip' }); continue; }
  const ck = SESSIONS[Math.floor(_call / 18) % SESSIONS.length]; _call++;
  const r = await H.call('PUT', '/api/settings', { cookie: ck, body: { [k]: pv, account_password: 'Passw0rd!23' } });
  // مفاتيح بتتحفظ في مكان تاني (طبقة التسعير) — بنقراها من مصدرها الحقيقي
  const ALT = { insurance_pct: () => require('../pricelayer').ownerInsuranceCfg().pct };
  const now = ALT[k] ? ALT[k]() : (H.D.getSettings() || {})[k];
  const changed = JSON.stringify(now) !== JSON.stringify(cur(k));
  const err = String((r.json && (r.json.error || r.json.message)) || '');
  if (r.status === 200) results.push({ k, outcome: changed ? 'saved' : 'FALSE_200', status: r.status, sent: pv, got: now });
  else if (r.status === 400 || r.status === 403 || r.status === 409) results.push({ k, outcome: err ? 'rejected' : 'REJECTED_NO_MESSAGE', status: r.status, err: err.slice(0, 120) });
  else results.push({ k, outcome: 'ERROR', status: r.status, err: err.slice(0, 120) });
}

const false200 = results.filter((r) => r.outcome === 'FALSE_200');
const noMsg = results.filter((r) => r.outcome === 'REJECTED_NO_MESSAGE');
const errors = results.filter((r) => r.outcome === 'ERROR');
const saved = results.filter((r) => r.outcome === 'saved');
const rejected = results.filter((r) => r.outcome === 'rejected');
const skipped = results.filter((r) => r.outcome === 'skip');

N.ok(false200.length === 0, '٤) مفيش ولا مفتاح بيرد ٢٠٠ من غير ما يتحفظ (' + false200.length + ' من ' + KNOWN.length + ')', false200);
N.ok(errors.length === 0, '٥) مفيش ٥٠٠ ولا رد غريب', errors);
N.ok(noMsg.length === 0, '٦) كل رفض معاه رسالة بتقول السبب', noMsg);
N.ok(saved.length + rejected.length + skipped.length === KNOWN.length, '٧) كل مفتاح اتصنّف (اتحفظ/اترفض بسبب/اتخطى)', { saved: saved.length, rejected: rejected.length, skipped: skipped.length });

// المفاتيح اللي اتخطت لازم تكون كائنات/قوايم فعلاً — مش مفاتيح مجهولة
N.ok(skipped.every((r) => { const v = cur(r.k); return v === null || v === undefined || typeof v === 'object'; }), '٨) اللي اتخطى كائنات/قوايم بس', skipped.map((r) => r.k));

console.log('\n— اتحفظ ' + saved.length + ' · اترفض بسبب ' + rejected.length + ' · اتخطى ' + skipped.length);
if (rejected.length) console.log('— رفض بسبب: ' + rejected.map((r) => r.k + '(' + r.status + ')').join(' · ').slice(0, 1200));
N.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
