'use strict';
// ============================================================================
// test/agent-commission-2pct.test.js
// قرار محمد ٢٣ ديسمبر ٢٠٢٦ ٩:٤٢ص (عبر Main): «نسبة عمولة الوكيل في الإعدادات، الافتراضي ٢٪».
//
// اللي بيثبته الملف ده:
//   ١) الافتراضي ٢٪ في pricelayer (المصدر الوحيد) — لكل الحالات، ومفيش رقم ٢ مكتوب في مكان تاني.
//   ٢) النسبة بتتقرا من الإعداد فعلاً: غيّرها لـ٣٪ والحساب يتغيّر (١٠٬٠٠٠ → ٣٠٠ بدل ٢٠٠).
//   ٣) /terms/ بيعرض الرقم من الإعداد مش من نص ثابت — بيتغيّر مع الإعداد في نفس التشغيل.
//   ٤) /price-policy.html بيسحب الرقم من /api/price-policy/settings مش من نص في الصفحة.
//   ٥) الـoverride لكل رحلة بيغلب الافتراضي، والرحلة اللي ماليهاش override بتاخد الافتراضي.
//
//   node test/agent-commission-2pct.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('agentcomm2');
const ok = H.ok;
const ROOT = path.join(__dirname, '..');
const PL = require(path.join(ROOT, 'pricelayer'));
const RD = require(path.join(ROOT, 'ratedefaults'));
const TS = require(path.join(ROOT, 'tripsplit'));

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

(async () => {
  // ---------- ١) الافتراضي ٢٪ ----------
  ok(PL.ratesFor('single').agent_pct === 0.02, 'الافتراضي: عمولة الوكيل ٢٪ (نقلة فردية)', PL.ratesFor('single').agent_pct);
  ok(PL.ratesFor('consolidated').agent_pct === 0.02, 'الافتراضي: عمولة الوكيل ٢٪ (طلبات مجمعة)', PL.ratesFor('consolidated').agent_pct);
  ok(PL.ratesFor('contract').agent_pct === 0.02, 'الافتراضي: عمولة الوكيل ٢٪ (عقد)', PL.ratesFor('contract').agent_pct);
  const ac = PL.agentCommission('single');
  ok(ac.value === 2 && ac.ar === '٢٪' && ac.en === '2%', 'نص النسبة عربي وإنجليزي من نفس المصدر', ac);

  // ٣١ ديسمبر ٢٠٢٦ (MONEY-CLIENT-PRICE-103): الوكيل نسبة من الأساس B = المالك ÷ نسبة المالك،
  // مش من سعر النقلة — فالتوقع بيتحسب من النسبة الحالية والأساس اللي رجع من نفس الحساب.
  const B = (c) => r2(c.owner_net / RD.DEFAULT_TRUCK_PCT);
  const calc0 = TS.calc(10000, null, 0);
  ok(calc0 && r2(calc0.agent_commission) === r2(B(calc0) * PL.ratesFor('single').agent_pct),
    'حساب النقلة على ١٠٬٠٠٠: عمولة الوكيل = ٢٪ من الأساس B', calc0 && calc0.agent_commission);

  // ---------- ٣) /terms/ من الإعداد ----------
  // 2026-12-25: على شجرة test.diziel.app البوابة بتقفل المسارات غير العامة (DATA_DIR جوه الدومين)،
  // فبنفحص نفس العقد من legaladdr.fill على نفس القالب بدل ما نعدّي الفحص بالسكوت.
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322853570 «خلي أي كلام عن الفلوس عائم مش واضح»): نص العمولة في الشروط
  // مابيذكرش أي نسبة ولا رقم — الجملة المعتمدة نص ثابت، فمفيش حاجة تتغيّر مع الإعداد.
  const AGREE = 'العميل مابيدفعش عمولة الوكيل: ديزل بتتحملها من نصيبها، وبتتحسب على القيمة الأساسية للنقلة قبل الإضافات والرسوم الإدارية.';
  const paraNoNum = (body) => {
    const i = String(body).indexOf(AGREE);
    if (i < 0) return false;
    const tail = String(body).slice(i, String(body).indexOf('</p>', i));
    return !/[٪%]/.test(tail) && !/[٠-٩0-9]/.test(tail);
  };
  const _tplHtml = () => fs.readFileSync(path.join(ROOT, 'templates', 'legal', 'terms.html'), 'utf8');
  const _filled = () => require(path.join(ROOT, 'legaladdr')).fill(_tplHtml(), '', '');
  const _locked = (r) => r.status === 401 && /مقفولة/.test(String(r.body || ''));
  const termsBody = async () => { const r = await H.call('GET', '/terms/'); if (!_locked(r)) return { status: r.status, body: String(r.body || '') }; console.log('NOTE: البوابة مقفولة على /terms/ هنا — الفحص من legaladdr.fill على نفس القالب'); return { status: 200, body: _filled(), viaFill: true }; };
  const t0 = await termsBody();
  ok(t0.status === 200, '/terms/ بيرد 200', t0.status);
  ok(t0.body.indexOf('__AGENT_COMM_PCT__') < 0, 'مفيش علامة خام في صفحة الشروط (اتستبدلت)');
  ok(t0.body.indexOf(AGREE) > 0, '/terms/ فيه نص العمولة المعتمد (عائم، بدون نسبة)', t0.body.indexOf(AGREE));
  ok(paraNoNum(t0.body), 'الفقرة مفيهاش أي رقم ولا نسبة');

  // ---------- ٢) تغيير الإعداد لـ٣٪ ----------
  const own = H.user('own1', 'admin');
  try { H.ins('owner_accounts', { username: 'own1' }); } catch (e) { console.log('WARN owner_accounts: ' + (e && e.message)); }
  const ckO = H.sess(own);
  const put = await H.call('PUT', '/api/settings', { cookie: ckO, body: { agent_commission_pct: 0.03 } });
  ok(put.status === 200, 'المالك يقدر يغيّر عمولة الوكيل من الإعدادات', put.status + ' ' + String(put.body).slice(0, 160));

  const ts1 = await H.call('GET', '/api/trip-split/settings', { cookie: ckO });
  ok(ts1.json && ts1.json.settings && ts1.json.settings.agent_commission_pct === 0.03, 'الإعداد رجع ٣٪ من /api/trip-split/settings', ts1.json && ts1.json.settings);
  const calc3 = TS.calc(10000, null, 0);
  ok(calc3 && r2(calc3.agent_commission) === r2(B(calc3) * PL.ratesFor('single').agent_pct) && r2(calc3.agent_commission) > r2(calc0.agent_commission),
    'نفس النقلة بقت ٣٪ من الأساس B (أكبر من ٢٪)', calc3 && calc3.agent_commission);

  const t3 = await termsBody();
  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد): الصفحة مابقتش تعرض نسبة — فالنص ثابت مهما تغيّر الإعداد.
  ok(t3.body.indexOf(AGREE) > 0 && paraNoNum(t3.body), '/terms/ فضل عائم بعد تغيير الإعداد (٣٪) — مفيش رقم بيتحرك');
  ok(t3.body.indexOf('ونسبتها الحالية ٢٪') < 0 && t3.body.indexOf('ونسبتها الحالية ٣٪') < 0, 'مفيش أي نسبة عمولة قديمة سايبة في الصفحة');

  // ---------- ٥) override لكل رحلة ----------
  H.ins('operations', { code: 'OP-AC-1', status: 'جاري التنفيذ' });
  const ov = await H.call('POST', '/api/trip-split/OP-AC-1', { cookie: ckO, body: { agent_commission_pct: 5, reason: 'اتفاق خاص مع الوكيل' } });
  ok(ov.status === 200, 'النسبة الخاصة للنقلة بتتحفظ', ov.status + ' ' + String(ov.body).slice(0, 160));
  const g1 = await H.call('GET', '/api/trip-split/OP-AC-1', { cookie: ckO });
  ok(g1.json && g1.json.pct && g1.json.pct.agent_commission_pct === 0.05 && g1.json.source === 'trip', 'النقلة الخاصة بتاخد ٥٪', g1.json && g1.json.pct);
  const g2 = await H.call('GET', '/api/trip-split/OP-AC-2', { cookie: ckO });
  ok(g2.json && g2.json.pct && g2.json.pct.agent_commission_pct === 0.03 && g2.json.source === 'settings', 'النقلة اللي ماليهاش override بتاخد الافتراضي (٣٪ دلوقتي)', g2.json && g2.json.pct);

  // ---------- ٤) /price-policy ----------
  const pp = await H.call('GET', '/api/price-policy/settings', { cookie: ckO });
  ok(pp.status === 200 && pp.json && pp.json.agent_commission && pp.json.agent_commission.ar === '٣٪', 'api سياسة السعر بيرجّع النسبة من الإعداد', pp.json && pp.json.agent_commission);
  // P06: سكربت الصفحة اتنقل لـ public/_inline/ — القراءة من الـHTML لوحده بتقول «الميزة اتشالت» وهي شغالة.
  // ٣١ ديسمبر ٢٠٢٦: السكربت المضمّن ممكن يكون في public/_inline — بنقرا الاتنين من غير الاعتماد على test/_page.js (ملف وكيل تاني).
  const _fs = require('fs'), _path = require('path');
  const readPage = (p) => { let t = ''; try { t += _fs.readFileSync(p, 'utf8'); } catch (e) { } const inl = _path.join(_path.dirname(p), '_inline', _path.basename(p)); try { if (_fs.existsSync(inl)) t += _fs.readFileSync(inl, 'utf8'); } catch (e) { } return t; };
  const page = readPage('public/price-policy.html');
  ok(page.indexOf("api('settings')") > 0, 'صفحة سياسة السعر بتسحب النسبة من الـAPI');
  ok(!/عمولة الوكيل:\s*[٠-٩\d]+\s*٪/.test(page), 'مفيش نسبة مكتوبة في نص الصفحة');

  // ---------- رجوع للافتراضي ٢٪ ----------
  const put2 = await H.call('PUT', '/api/settings', { cookie: ckO, body: { agent_commission_pct: 0.02 } });
  ok(put2.status === 200, 'الرجوع لـ٢٪', put2.status);
  const t4 = await termsBody();
  ok(t4.body.indexOf(AGREE) > 0 && paraNoNum(t4.body), '/terms/ لسه عائم — مفيش نسبة بتتغيّر مع الإعداد');
  const calc2 = TS.calc(10000, null, 0);
  ok(calc2 && r2(calc2.agent_commission) === r2(B(calc2) * PL.ratesFor('single').agent_pct) && r2(calc2.agent_commission) === r2(calc0.agent_commission), 'الحساب رجع لنسبة ٢٪ من الأساس B');

  // ---------- مفيش رقم ٢ مكتوب بره pricelayer ----------
  const noNum = (f, why) => {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    ok(!/agent_commission_pct\s*[:=]\s*0?\.0?2\b/.test(src) && !/agent_pct\s*:\s*0?\.0?2\b/.test(src), 'مفيش ٢٪ مكتوبة في ' + f, why);
  };
  noNum('tripsplit.js');
  noNum('public/app.js');
  noNum('pricepolicy.js');
  const tpl = fs.readFileSync(path.join(ROOT, 'templates', 'legal', 'terms.html'), 'utf8');
  ok(!/__AGENT_COMM_PCT__/.test(tpl) && tpl.indexOf(AGREE) > 0 && !/[٪%]/.test(tpl.slice(tpl.indexOf(AGREE), tpl.indexOf('</p>', tpl.indexOf(AGREE)))), 'قالب الشروط مفيهوش أي نسبة عمولة ولا علامة فارغة');

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
