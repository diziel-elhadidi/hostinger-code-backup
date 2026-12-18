'use strict';
// بند ٤٢١ (قرار محمد 2026-12-17): «فرداني» و«ديل» بيتشالوا من قايمة أنواع العربيات ومن خيارات التسعير.
// «ديل» جزء من التريلا مش نوع مستقل. الإعدادات المخزّنة مش بتتعدّل — القايمة بتتنضف وقت التقديم.
const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path');
const root=process.env.DZ_READ_ONLY_APP||require('node:path').join(__dirname,'..');   // 2026-12-18: افتراضي = شجرة التطبيق نفسهاa.ok(root,'DZ_READ_ONLY_APP');
const M=require(p.join(root,'meta'));
const FARD='\u0641\u0631\u062f\u0627\u0646\u064a', DAYL='\u062f\u064a\u0644', RAS='\u0631\u0623\u0633';
const read=(f)=>fs.readFileSync(p.join(root,f),'utf8');
t('meta بيعرّف الأنواع المشالة ويصدّرها',()=>{
  a.deepEqual(Array.from(M.truckTypesRemoved),[FARD,DAYL]);
  a.equal(typeof M.cleanTruckTypes,'function');
});
t('القايمة الافتراضية مفيهاش فرداني ولا ديل',()=>{
  const l=M.DEFAULT_LISTS.truck_types;
  a.ok(Array.isArray(l)&&l.length>0);
  a.ok(!l.includes(FARD),'فرداني لسه في الافتراضي');
  a.ok(!l.includes(DAYL),'ديل لسه في الافتراضي');
  a.ok(l.includes(RAS),'رأس لازم يفضل زي ما هو');
});
t('إعدادات قديمة فيها فرداني/ديل بتتنضف قبل التقديم',()=>{
  const stored=['تريلا ستارة','جامبو',FARD,RAS,DAYL,'أخرى'];
  a.deepEqual(M.cleanTruckTypes(stored),['تريلا ستارة','جامبو',RAS,'أخرى']);
  a.deepEqual(M.cleanTruckTypes(undefined),[]);
  a.deepEqual(M.cleanTruckTypes(['  ',DAYL+' ']),[]);
});
t('كل مسارات تقديم القايمة بتنضف (lists / public / portal)',()=>{
  const s=read('server.js'), pt=read('portal.js');
  a.match(s,/truck_types:\s*M\.cleanTruckTypes\(\(D\.getSettings\(\)\.lists \|\| \{\}\)\.truck_types \|\| M\.DEFAULT_LISTS\.truck_types\)/);
  a.match(s,/truck_types:\s*M\.cleanTruckTypes\(\(S\.lists && S\.lists\.truck_types\) \|\| M\.DEFAULT_LISTS\.truck_types\)/);
  a.match(pt,/truck_types:\s*M\.cleanTruckTypes\(S\.lists\.truck_types\)/);
  a.match(pt,/truck_types:\s*M\.cleanTruckTypes\(\(S\.lists && S\.lists\.truck_types\) \|\| M\.DEFAULT_LISTS\.truck_types\)/);
  a.match(pt,/truck_types_i18n:\s*require\('\.\/meta'\)\.truckTypesI18n\(M\.cleanTruckTypes\(S\.lists\.truck_types \|\| \[\]\)\)/);
});
t('fallback الواجهة مفيهوش الأنواع المشالة',()=>{
  const app=read('public/app.js');
  const line=app.split('\n').find((l)=>l.includes('const TRUCK_TYPES = () =>'));
  a.ok(line,'TRUCK_TYPES fallback missing');
  a.ok(!line.includes(FARD)&&!line.includes(DAYL),'fallback لسه فيهم');
});
t('أنواع التسعير الـ14 متأثرتش — مفيش اسم نوع فرداني/ديل مسعّر في pricing.js',()=>{
  const pr=read('pricing.js');
  a.ok(!pr.includes("'"+FARD+"'"),'فرداني مسعّر في pricing.js');
  a.ok(!pr.includes("'"+DAYL+"'"),'ديل مسعّر في pricing.js');
});
t('بيانات السعة (specs/capacity) لسه موجودة للعربيات القديمة',()=>{
  const specs=M.truckSpecs({truck_types:M.DEFAULT_LISTS.truck_types});
  a.ok(specs && typeof specs==='object');
  const meta=read('meta.js');
  a.ok(meta.includes("'"+FARD+"'"),'specs فرداني اتشالت — مش مطلوب');
});
