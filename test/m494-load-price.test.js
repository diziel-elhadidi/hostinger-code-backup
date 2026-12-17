'use strict';
const t=require('node:test'), a=require('node:assert/strict'), fs=require('node:fs'), p=require('node:path'), vm=require('node:vm');
const root=process.env.DZ_AUTH_CANDIDATE||p.join(__dirname,'..');
const source=(f)=>fs.readFileSync(p.join(root,f),'utf8');
const server=source('server.js'), driver=source('driver.js'), compute=source('compute.js');
const from=server.indexOf('      // بند 494: نفس شرط السعر'); const end=server.indexOf("      if (existing && to === 'تم التحميل') { try { require('./paygate').guard",from); a.ok(from>=0&&end>from);
const gate=server.slice(from,end);
const init=compute.indexOf('function clientTotal(row)');const endCompute=compute.indexOf('\n}',init);a.ok(init>=0&&endCompute>init);
const clientTotal=vm.runInNewContext('('+compute.slice(init,endCompute+2)+')',{blank:(v)=>v===null||v===undefined||v==='',calcQty:(row)=>({qty:row.qty_plan||1}),round2:(n)=>Math.round(n*100)/100});
function validate(full,to='تم التحميل',existing={code:'TEST-NOP'}){const ctx={full,to,existing,K:{clientTotal},bad:(m)=>Object.assign(new Error(m),{status:400})};vm.runInNewContext(gate,ctx);}
const missing=(e)=>e.status===400&&e.extra.need_client_price===true&&e.extra.stage==='تم التحميل';
t('missing client rate rejects load, even if a supplier rate exists',()=>{a.throws(()=>validate({c_rate:null,s_rate:200}),missing);a.throws(()=>validate({c_rate:'',s_rate:200}),missing);});
t('loading after an authorized edit can use a client rate in the merged candidate',()=>{a.doesNotThrow(()=>validate({c_rate:200,qty_plan:2,s_rate:100}));a.doesNotThrow(()=>validate({client_price:200}));});
t('new rows are checked when set directly to loaded',()=>a.throws(()=>validate({},'تم التحميل',null),(e)=>missing(e)&&e.extra.code===null));
t('unrelated status is unchanged',()=>a.doesNotThrow(()=>validate({},'جاري التنفيذ')));
t('driver and administrative loading both require computed price before writing',()=>{const fromD=driver.indexOf('K.clientTotal(cur) == null');const toD=driver.indexOf("D.tx(() => D.update('operations', cur.code, patch",fromD);a.ok(fromD>=0&&toD>fromD);a.ok(gate.includes('K.clientTotal(full) == null')&&gate.includes('throw error;'));});
