'use strict';
// ============================================================================
// test/16-party-docs.test.js — PARTY-DOCS
// (قرار محمد ٢٨ ديسمبر ٢٠٢٦ عبر main: المالك والسواق يرفعوا مستند ويعرف نوعه.)
// القواعد اللي بنقيسها:
//   ١) الملكية من الحساب: سواق ⇒ سجل السواق · مالك ⇒ عربيته · أكتر من عربية ⇒ اختيار (مفيش تخمين)
//   ٢) النوع اقتراح مش اعتماد، والحالة «مستني اعتماد» وقت الرفع
//   ٣) الاعتماد للتشغيل بس، والرفض **بسبب** إجباري
//   ٤) المرفوض بيفضل ظاهر لصاحبه بسببه
//   ٥) المقترح والمختار بيتسجلوا في التدقيق
// التشغيل: node test/16-party-docs.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const throws = (fn, re, label) => { try { fn(); ok(false, label, 'ما رفضش'); } catch (e) { ok(re ? re.test(String(e.message)) : true, label, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-16');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
// على 21fcb1c5 الموديول مش موجود — بنلفّه عشان الفشل يتحسب فشل، مش يوقّع التست.
let PD = null; try { PD = require('../partydocs'); } catch (e) { PD = null; }
const P = PD || { PENDING: 'مستني اعتماد', APPROVED: 'معتمد', REJECTED: 'مرفوض', OTHER: 'غير معروف',
  target: () => ({ missing: true }), upload: async () => ({ missing: true }), setKind: () => ({ missing: true }),
  decide: () => ({ missing: true }), mine: () => ({ docs: [] }), queue: () => ({ docs: [] }) };

// ---- تهيئة ----
D.db.prepare("INSERT INTO parties(code,name,type) VALUES('OW-016','مالك عربية','مالك')").run();
D.db.prepare("INSERT INTO parties(code,name,type) VALUES('OW-017','مالك تاني','مالك')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status,owner1) VALUES('TR-16-A','ط ب س ١٢٣٤','متاحة','OW-016')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status,owner1) VALUES('TR-16-B','ن ق ر ٥٦٧٨','متاحة','OW-016')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status,owner1) VALUES('TR-16-C','س ي ن ٩٩٩٩','متاحة','OW-017')").run();
D.db.prepare("INSERT INTO drivers(code,name,status) VALUES('DR-16','سيد علي','نشط')").run();
D.db.prepare("INSERT INTO users(username,name,role,active,created_at,party) VALUES('drv16','سيد علي','driver',1,?,NULL)").run(D.now());
const drvUid = D.db.prepare("SELECT id FROM users WHERE username='drv16'").get().id;
D.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(drvUid, 'DR-16');

const DRV = { id: drvUid, username: 'drv16', role: 'driver' };
const OWN1 = { id: 9001, username: 'own1', role: 'owner', party: 'OW-016' };   // عربيتين ⇒ اختيار
const OWN2 = { id: 9002, username: 'own2', role: 'owner', party: 'OW-017' };   // عربية واحدة
const OPS = { id: 9003, username: 'ops16', role: 'operations' };
const SALES = { id: 9004, username: 'sal16', role: 'sales' };

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001', 'hex').toString('base64');
const body = (extra) => Object.assign({ name: 'lic.png', data: PNG }, extra || {});

(async () => {
  // ===== ١) الملكية من الحساب =====
  const td = P.target(DRV);
  ok(td.entity === 'drivers' && td.code === 'DR-16', 'السواق ⇒ سجل السواق بتاعه', td);
  const t2 = P.target(OWN2);
  ok(t2.entity === 'trucks' && t2.code === 'TR-16-C', 'مالك بعربية واحدة ⇒ عربيته من غير سؤال', t2);
  const t1 = P.target(OWN1);
  ok(t1.needs_choice === true && t1.choices.length === 2, 'مالك بعربيتين ⇒ اختيار (مفيش تخمين عربية)', t1);
  throws(() => P.target(OWN1, 'TR-16-C'), /مش على حسابك/, 'عربية مش بتاعته مرفوضة');
  throws(() => P.target({ id: 9, username: 'x', role: 'sales' }), /والسواق/, 'دور تاني ممنوع يرفع');

  // ===== ٢) الرفع: مستني اعتماد + النوع اقتراح =====
  const up1 = await P.upload({ u: DRV, body: body(), suggestFn: async () => ({ key: 'driving_license', title: 'رخصة سواق' }) });
  ok(up1.ok === true && up1.review === P.PENDING, 'الرفع بيرجع الحالة «مستني اعتماد»', up1.review);
  ok(up1.kind === 'رخصة سواق' && up1.suggested_kind === 'رخصة سواق', 'النوع المقترح اتسجل كنوع مبدئي (لسه مش معتمد)', { kind: up1.kind, sug: up1.suggested_kind });
  ok(up1.needs_kind_confirm === true, 'محتاج تأكيد النوع من المستخدم');
  ok(up1.entity === 'drivers' && up1.ref_code === 'DR-16', 'المرفق اتربط بالسواق نفسه', up1.ref_code);
  let storedOk = false; try { const st = D.db.prepare('SELECT stored FROM attachments WHERE id=?').get(Number(up1 && up1.id) || 0); storedOk = !!st && fs.existsSync(path.join(DIR, 'files', st.stored)); } catch (e) { storedOk = false; }
  ok(storedOk, 'الملف اتخزن على القرص');
  const auditUp = D.db.prepare("SELECT detail FROM audit WHERE entity='attachments' AND code=? ORDER BY id DESC").get(String((up1 && up1.id) || 0));
  ok(!!auditUp && /suggested/.test(String(auditUp.detail)) && /chosen/.test(String(auditUp.detail)), 'التدقيق فيه المقترح والمختار', auditUp && String(auditUp.detail).slice(0, 90));

  // مش عارفين النوع ⇒ «غير معروف» والمستخدم يختار
  const up2 = await P.upload({ u: DRV, body: body(), suggestFn: async () => null });
  ok(up2.kind === P.OTHER && up2.suggested_kind === null, 'مفيش اقتراح ⇒ «غير معروف» مش تخمين', up2.kind);

  // أكتر من عربية ⇒ الرفع نفسه بيرفض ويطلب الاختيار
  const up3 = await P.upload({ u: OWN1, body: body(), suggestFn: async () => null });
  ok(up3.ok === false && up3.needs_choice === true, 'رفع من مالك بعربيتين ⇒ طلب اختيار مش تخمين', up3.ok);
  const up4 = await P.upload({ u: OWN1, body: body({ truck: 'TR-16-B' }), suggestFn: async () => ({ key: 'vehicle_license', title: 'رخصة عربية' }) });
  ok(up4.ok === true && up4.ref_code === 'TR-16-B', 'بعد ما اختار العربية ⇒ المرفق عليها', up4.ref_code);

  // ===== ٣) تغيير النوع =====
  const k1 = P.setKind({ u: DRV, id: up2.id, kind: 'بطاقة الرقم القومي' });
  ok(k1.ok === true && k1.kind === 'بطاقة الرقم القومي', 'المستخدم غيّر النوع واتسجل', k1.kind);
  const auditK = D.db.prepare("SELECT detail FROM audit WHERE entity='attachments' AND code=? AND action='party_doc_kind' ORDER BY id DESC").get(String((up2 && up2.id) || 0));
  ok(!!auditK && /غير معروف/.test(String(auditK.detail)) && /بطاقة الرقم القومي/.test(String(auditK.detail)), 'التدقيق فيه المقترح القديم والمختار الجديد', auditK && String(auditK.detail).slice(0, 90));
  throws(() => P.setKind({ u: OWN2, id: up1.id, kind: 'عقد' }), /مش على حسابك/, 'حد تاني مايغيّرش نوع مستندك');
  throws(() => P.setKind({ u: DRV, id: up2.id, kind: 'نوع من عندي' }), /غير معروف/, 'نوع بره القايمة مرفوض');

  // ===== ٤) الاعتماد والرفض =====
  throws(() => P.decide({ u: SALES, id: up1.id, ok: true }), /للتشغيل/, 'دور مش تشغيل مايعتمدش');
  throws(() => P.decide({ u: OPS, id: up1.id, ok: false }), /سبب الرفض/, 'رفض من غير سبب مرفوض');
  const rej = P.decide({ u: OPS, id: up1.id, ok: false, reason: 'الصورة مش واضحة — ارفع صورة تانية' });
  ok(rej.review === P.REJECTED && /مش واضحة/.test(rej.reason), 'الرفض اتسجل بالسبب', rej);
  throws(() => P.setKind({ u: DRV, id: up1.id, kind: 'عقد' }), /اتراجع/, 'بعد المراجعة مفيش تغيير نوع من التطبيق');

  // ===== ٥) المرفوض بيظهر لصاحبه بسببه =====
  const list = P.mine({ u: DRV });
  const bad = list.docs.find((d) => d.id === (up1 && up1.id));
  ok(!!bad, 'المرفوض لسه في قايمة صاحبه (مش اختفى)');
  ok(bad && bad.review === P.REJECTED && /مش واضحة/.test(String(bad.reason)), 'المرفوض ظاهر بسببه', bad && bad.reason);
  const good = P.decide({ u: OPS, id: up2.id, ok: true });
  ok(good.review === P.APPROVED, 'الاعتماد بيحول الحالة لـ«معتمد»', good.review);

  // ===== ٧) سقف الحجم والنوع =====
  const big = Buffer.alloc(9 * 1024 * 1024, 1).toString('base64');
  let bigErr = null; try { await P.upload({ u: DRV, body: { name: 'big.png', data: big }, suggestFn: async () => null }); } catch (e) { bigErr = e; }
  ok(!!bigErr && /٨ ميجابايت/.test(String(bigErr.message)) && bigErr.code === 'FILE_TOO_BIG', 'ملف فوق ٨ ميجا بيترفض برسالة واضحة', bigErr && bigErr.message);
  let extErr = null; try { await P.upload({ u: DRV, body: { name: 'virus.exe', data: PNG }, suggestFn: async () => null }); } catch (e) { extErr = e; }
  ok(!!extErr && extErr.code === 'FILE_TYPE_NOT_ALLOWED', 'نوع ملف مش مسموح بيترفض', extErr && extErr.message);

  // ===== ٨) منتهي الصلاحية =====
  const upExp = await P.upload({ u: DRV, body: body({ expiry: '2020-01-01' }), suggestFn: async () => null });
  ok(upExp.ok === true && upExp.expiry === '2020-01-01', 'تاريخ الانتهاء بيتخزن', upExp.expiry);
  let expErr = null; try { P.decide({ u: OPS, id: upExp.id, ok: true }); } catch (e) { expErr = e; }
  ok(!!expErr && expErr.code === 'EXPIRED', 'اعتماد مستند منتهي مرفوض بسبب واضح', expErr && expErr.message);
  const listExp = P.mine({ u: DRV });
  const dExp = listExp.docs.find((d) => d.id === (upExp && upExp.id));
  ok(!!dExp && dExp.state === 'منتهية' && dExp.expired === true, 'المنتهي بيبان «منتهية» في القايمة مش «معتمد»', dExp && dExp.state);
  const upFut = await P.upload({ u: DRV, body: body({ expiry: '2099-12-31' }), suggestFn: async () => null });
  P.decide({ u: OPS, id: upFut.id, ok: true });
  const dFut = P.mine({ u: DRV }).docs.find((d) => d.id === (upFut && upFut.id));
  ok(!!dFut && dFut.state === 'معتمد' && dFut.expired === false, 'الساري بعد الاعتماد «معتمد»', dFut && dFut.state);

  // ===== ٩) طابور التشغيل =====
  let qErr = null; try { P.queue({ u: SALES }); } catch (e) { qErr = e; }
  ok(!!qErr && /للتشغيل/.test(String(qErr.message)), 'طابور المستندات ممنوع على غير التشغيل');
  const q = P.queue({ u: OPS });
  ok(q.ok === true && q.docs.length >= 1, 'التشغيل بيشوف المستندات المستنية', q.count);
  ok(q.docs.every((d) => d.review === 'مستني اعتماد'), 'الطابور الافتراضي = المستني اعتماد بس');
  ok(q.docs.some((d) => d.expired === true), 'الطابور بيعلّم المنتهي');

  // ===== ٦) الراوتر متوصّل فعلاً =====
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'extras.js'), 'utf8');
  ok(/p\[0\] === 'party-docs'/.test(SRC), 'الراوتر /api/party-docs متوصّل في extras.js');
  ok(!/b\.entity/.test(SRC.slice(SRC.indexOf("p[0] === 'party-docs'"), SRC.indexOf("p[0] === 'party-docs'") + 1400)), 'الراوتر مابياخدش entity من جسم الطلب');

  // ===== ١٠) شاشة اللوحة (ستاتيك) =====
  const WEB = fs.readFileSync(path.join(__dirname, '..', 'public', 'driverdocs.js'), 'utf8');
  ok(/window\.partyDocsPanel = function/.test(WEB), 'بانل مستندات الأطراف موجود في اللوحة');
  ok(/api\('party-docs\/queue'\)/.test(WEB), 'البانل بيقرا من طابور السيرفر');
  ok(/party-docs\/' \+ d\.id \+ '\/decide'/.test(WEB), 'الاعتماد/الرفض بيروحوا لمسار القرار');
  ok(/سبب الرفض إجباري/.test(WEB), 'الرفض في اللوحة بيطلب سبب إجباري');
  ok(/منتهي الصلاحية — مينفعش يتعتمد/.test(WEB), 'المنتهي بيبان إنه مايتعمدش');
  ok(/main\.insertBefore\(window\.partyDocsPanel\(\)/.test(WEB), 'البانل متوصّل في صفحة المستندات');

  // ===== ١١) العميل: هدفه هو، ومفيش ربط ⇒ NO_PARTY مش ٥٠٠ =====
  const CLI = { id: 9100, username: 'cli16', role: 'portal', party: 'CD-016' };
  D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CD-016','عميل مستندات','عميل مباشر','نشط','معتمد')").run();
  const tc = P.target(CLI);
  ok(tc.entity === 'parties' && tc.code === 'CD-016', 'العميل ⇒ طرفه هو (هدف واحد، مفيش اختيار)', tc);
  let noParty = null; try { P.target({ id: 9101, username: 'orphan', role: 'portal', party: '' }); } catch (e) { noParty = e; }
  ok(!!noParty && noParty.status === 403 && noParty.code === 'NO_PARTY', 'عميل مش مربوط ⇒ ٤٠٣ NO_PARTY برسالة واضحة', noParty && noParty.message);
  const upC = await P.upload({ u: CLI, body: body({ kind: 'بطاقة الرقم القومي' }), suggestFn: async () => null });
  ok(upC.ok === true && upC.entity === 'parties' && upC.ref_code === 'CD-016', 'مستند العميل بيتحفظ على طرفه', { e: upC.entity, r: upC.ref_code });
  ok((upC.kinds || []).indexOf('عقد خدمة موقّع') >= 0, 'أنواع العميل جاية من docreq (عقد الخدمة موجود)', upC.kinds);
  let wrongKind = null; try { await P.upload({ u: CLI, body: body({ kind: 'رخصة عربية' }), suggestFn: async () => null }); } catch (e) { wrongKind = e; }
  ok(!!wrongKind && wrongKind.code === 'KIND_NOT_ALLOWED', 'العميل مايرفعش نوع بتاع عربيات (رخصة عربية)', wrongKind && wrongKind.message);

  // ===== ١٢) العزل: مالك/وكيل/سواق مايشوفوش مستندات العميل =====
  const ownerList = P.mine({ u: OWN2 });
  ok(!ownerList.docs.some((d) => d.id === (upC && upC.id)), 'المالك مايشوفش مستند العميل في قايمته');
  const drvList = P.mine({ u: DRV });
  ok(!drvList.docs.some((d) => d.id === (upC && upC.id)), 'السواق مايشوفش مستند العميل في قايمته');
  let steal = null; try { P.setKind({ u: OWN2, id: upC.id, kind: 'عقد' }); } catch (e) { steal = e; }
  ok(!!steal && steal.status === 403, 'المالك مايغيّرش نوع مستند العميل', steal && steal.message);
  let drvSteal = null; try { P.setKind({ u: DRV, id: upC.id, kind: 'عقد' }); } catch (e) { drvSteal = e; }
  ok(!!drvSteal && drvSteal.status === 403, 'السواق مايغيّرش نوع مستند العميل', drvSteal && drvSteal.message);
  const q2 = P.queue({ u: OPS });
  ok(q2.docs.some((d) => d.id === (upC && upC.id)), 'مستند العميل بيوصل طابور التشغيل');

  // ===== ١٣) الانتهاء: إمبارح ⇒ منتهية · بكرة ⇒ معتمد (الحالتين على بعض) =====
  const yest = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const tmrw = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const upY = await P.upload({ u: DRV, body: body({ expiry: yest }), suggestFn: async () => null });
  const upT = await P.upload({ u: DRV, body: body({ expiry: tmrw }), suggestFn: async () => null });
  const list2 = P.mine({ u: DRV });
  const dY = list2.docs.find((d) => d.id === (upY && upY.id));
  const dT = list2.docs.find((d) => d.id === (upT && upT.id));
  ok(!!dY && dY.expired === true && dY.state === 'منتهية', 'تاريخه إمبارح ⇒ منتهية', dY && dY.state);
  ok(!!dT && dT.expired === false && dT.state === 'مستني اعتماد', 'تاريخه بكرة ⇒ مش منتهية (لسه مستني اعتماد)', dT && dT.state);
  P.decide({ u: OPS, id: upT.id, ok: true });
  const dT2 = P.mine({ u: DRV }).docs.find((d) => d.id === (upT && upT.id));
  ok(!!dT2 && dT2.state === 'معتمد' && dT2.expired === false, 'تاريخه بكرة + اعتماد ⇒ معتمد', dT2 && dT2.state);

  console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' — ' + pass + ' passed / ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
