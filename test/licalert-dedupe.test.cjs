'use strict';
// test/licalert-dedupe.test.cjs — بند 498: تنبيه انتهاء ترخيص عربية المالك/الناقل كان بيتبعت مرتين لنفس الترخيص
//   السبب: حلقة الشاحنات كانت بتاخد أقرب تاريخ من (رخصة الشاحنة + التأمين + رخصة المقطورة)،
//   والمقطورة ليها حلقتها، فترخيص المقطورة كان بيطلع تنبيهين.
//   الاختبار بينادي licalert.tick الحقيقي مرتين على قاعدة حقيقية.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata498');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
// أعمدة بتتضاف في التشغيل العادي من مسارات تانية — على قاعدة فاضية بنضيفها هنا عشان سلسلة notify تحمّل
for (const c of ['review_account', 'review_note', 'reviewed_at']) { try { D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' TEXT'); } catch (e) {} }
// notify بيسحب marksfilter اللي بيعيد كتابة SQL ويحتاج أعمدة مش موجودة على قاعدة فاضية — بنستبدله
// بستة بسيطة بتسجّل الرسايل، والمنطق اللي بنختبره (lic_alert_log + tick) حقيقي بالكامل.
const NOTIFY_PATH = require.resolve('../notify');
const sent = [];
require.cache[NOTIFY_PATH] = { id: NOTIFY_PATH, filename: NOTIFY_PATH, loaded: true, exports: { notify: (ids, n) => sent.push(n), staff: () => ['staff-1'], party: () => [], safe: (f) => { try { return f(); } catch (e) { return null; } } } };
const LA = require('../licalert');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const plus = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

// مقطورة رخصتها بتنتهي بعد ٧ أيام، وشاحنة رخصتها سليمة ومربوطة بالمقطورة
const TRL = D.insert('trailers', { code: 'TL-498', plate: 'م ق ط 498', type: 'ستائر', license_exp: plus(7), status: 'متاحة' }, 'test');
const SP = D.insert('parties', { code: 'SP-498', name: 'ناقل', type: 'مورد', supplier_class: 'عام', transport_license: 'TL-1', transport_license_exp: plus(400), status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test');
const TR = D.insert('trucks', { code: 'TR-498', head_plate: 'ن ق ل 498', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, supplier: SP, trailer: TRL, status: 'متاحة', approval: 'معتمد', head_exp: plus(300), insurance_exp: plus(300), is_test: 0 }, 'test');
D.bump();

const sigsOf = (prefix) => D.db.prepare('SELECT sig FROM lic_alert_log WHERE sig LIKE ?').all(prefix + '%').map((r) => r.sig);

const first = LA.tick();
t('498: أول تشغيل بيطلّع تنبيه واحد لرخصة المقطورة', () => {
  if (first.error) throw new Error(first.error);
  const trl = sigsOf('trl:' + TRL);
  if (trl.length !== 1) throw new Error('تنبيهات المقطورة: ' + JSON.stringify(trl));
});
t('498: مفيش تنبيه تاني على نفس الرخصة من ناحية الشاحنة', () => {
  const trk = sigsOf('trk:' + TR);
  if (trk.length) throw new Error('الشاحنة طلّعت تنبيه على تاريخ المقطورة: ' + JSON.stringify(trk));
});
t('498: التشغيل التاني ما يبعتش نفس التنبيه تاني', () => {
  const before = D.db.prepare('SELECT count(*) c FROM lic_alert_log').get().c;
  const second = LA.tick();
  if (second.error) throw new Error(second.error);
  if (+second.sent !== 0) throw new Error('التشغيل التاني بعت ' + second.sent + ' تنبيه مكرر');
  const after = D.db.prepare('SELECT count(*) c FROM lic_alert_log').get().c;
  if (after !== before) throw new Error('سجل التنبيهات كبر من ' + before + ' لـ' + after);
});
t('498: لكل رخصة صف واحد بس في سجل التنبيهات', () => {
  const dup = D.db.prepare('SELECT sig, count(*) c FROM lic_alert_log GROUP BY sig HAVING c > 1').all();
  if (dup.length) throw new Error('تكرار: ' + JSON.stringify(dup));
});

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
