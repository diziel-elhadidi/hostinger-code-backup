'use strict';
const t=require('node:test'),a=require('node:assert/strict');
process.env.DATA_DIR=process.env.DATA_DIR||(process.env.HOME+'/domains/test.diziel.app/ops-data');
const d=require('../devices');
t('المتصفح السحابي للوكيل ليه اسم واضح',()=>{
  a.equal(d.deviceLabel('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0 Safari/537.36'),'جهاز الوكيل — متصفح سحابي');
  a.equal(d.deviceLabel('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'),'جهاز الوكيل — متصفح سحابي');
});
t('باقي الأجهزة زي ما هي',()=>{
  a.equal(d.deviceLabel('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'),'أندرويد - Chrome');
  a.equal(d.deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36'),'ويندوز - Chrome');
  a.equal(d.deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1'),'آيفون/آيباد - Safari');
  a.equal(d.deviceLabel(''),'جهاز');
});
