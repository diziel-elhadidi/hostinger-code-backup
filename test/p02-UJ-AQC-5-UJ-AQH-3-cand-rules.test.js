'use strict';
// test/p02-UJ-AQC-5-UJ-AQH-3-cand-rules.test.js — UJ-AQC-5 «شروط قبول العميل» + UJ-AQH-3 «شروط القبول لكل دور»
// التيست بينادي محرك الشروط الحقيقي (candrules.js) على قاعدة حقيقية:
//   · الشروط بتتزرع من seedDefaults (زي أول تشغيل)
//   · طلب عميل من غير مستندات = مرفوض بسبب الإجباري
//   · شرط مانع على دور «مورد» مابيأثرش على «عميل» (عزل الأدوار)
const H = require('./_evharness').boot('p02-candrules');

(async () => {
  const CR = require('../candrules');
  const D = require('../db');

  const seeded = CR.seedDefaults();
  const all = CR.list ? CR.list() : [];
  H.ok(Array.isArray(all) ? all.length > 0 : !!seeded, '١) شروط القبول الافتراضية اتزرعت', Array.isArray(all) ? all.length : seeded);

  const noDocs = CR.evaluate({ id: 9001, kind: 'client' }, []);
  H.ok(Array.isArray(noDocs.mandatory_missing) && noDocs.mandatory_missing.length > 0, '٢) عميل من غير مستندات: الإجباري ناقص', noDocs.mandatory_missing && noDocs.mandatory_missing.length);
  H.ok(noDocs.decision === 'hold' || noDocs.decision === 'reject', '٣) القرار مش «قبول» — مستني/مرفوض', { decision: noDocs.decision, percent: noDocs.percent });

  // شرط مانع على دور المورد بس
  try {
    D.db.prepare("INSERT INTO cand_rules(kind,scope,level,field,op,value,weight,active,note,created_at) VALUES('supplier',NULL,'blocking','phone','exists',NULL,10,1,'فحص P02',?)").run(new Date().toISOString());
  } catch (e) { console.log('SEED_BLOCKING_FAILED ' + e.message); }

  const cli = CR.evaluate({ id: 9002, kind: 'client', phone: '01000000001' }, []);
  const sup = CR.evaluate({ id: 9003, kind: 'supplier', phone: '01000000001' }, []);
  H.ok(Array.isArray(cli.blocking_hits) && cli.blocking_hits.length === 0, '٤) شرط المورد المانع مابيأثرش على العميل', cli.blocking_hits && cli.blocking_hits.length);
  H.ok(Array.isArray(sup.blocking_hits) && sup.blocking_hits.length === 1, '٥) نفس الشرط بيمنع المورد', sup.blocking_hits && sup.blocking_hits.length);


  // UJ-AQC-8: شرط «إجباري» — مفيش قبول لحد ما يتحقق، وأول ما يتحقق القرار يبقى قبول
  try {
    D.db.prepare('UPDATE cand_rules SET active=0').run();
    D.db.prepare("INSERT INTO cand_rules(kind,scope,level,field,op,value,weight,active,note,created_at) VALUES('*',NULL,'mandatory','email','exists',NULL,10,1,'فحص P02 — إجباري',?)").run(new Date().toISOString());
  } catch (e) { console.log('SEED_MANDATORY_FAILED ' + e.message); }
  const noMail = CR.evaluate({ id: 9010, kind: 'client' }, []);
  const withMail = CR.evaluate({ id: 9011, kind: 'client', email: 'p02@example.com' }, []);
  H.ok(noMail.decision === 'hold' && noMail.mandatory_missing.length === 1, '٦) شرط إجباري ناقص ⇒ القرار «مستني» مش قبول', { decision: noMail.decision, missing: noMail.mandatory_missing.length });
  H.ok(withMail.decision === 'accept' && withMail.mandatory_missing.length === 0, '٧) الشرط الإجباري لما يتحقق ⇒ قبول', { decision: withMail.decision, missing: withMail.mandatory_missing.length });

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
