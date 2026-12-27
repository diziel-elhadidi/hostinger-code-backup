#!/usr/bin/env node
'use strict';
// RADAR-ROAD-DISTANCE-ENGINE — تيست سلوكي من الراوت (مسار الـAPI) مش من الدالة الداخلية.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const ROOT=process.env.DZ_ROOT||path.join(__dirname,'..');
let pass=0,fail=0;
const ok=(c,l,x)=>{if(c){pass++;console.log('PASS '+l);}else{fail++;console.log('FAIL '+l+(x!==undefined?' :: '+JSON.stringify(x):''));}};
const DIR=path.join(os.homedir(),'.dz-item-'+(process.env.DZ_TAG||'x')+'-'+process.pid);
fs.rmSync(DIR,{recursive:true,force:true});fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(path.join(DIR,'.drill'),'');
process.env.DATA_DIR=DIR;process.env.NODE_ENV='test';
try{const ep=require.resolve(path.join(ROOT,'envguard'));require.cache[ep]={id:ep,filename:ep,loaded:true,exports:{ROOTS:{},assertBoot:()=>{},assertNotProdWrite:()=>{},drillActive:()=>false,testAllowOn:()=>false,isDrillDir:()=>true,envOfPath:()=>'test',envOfCode:()=>'test',stampOf:()=>'test',check:()=>({ok:true,problems:[]}),copyCheck:()=>({ok:true})}};}catch(e){}
try{const pp=require.resolve(path.join(ROOT,'procsafe'));require.cache[pp]={id:pp,filename:pp,loaded:true,exports:{alert:()=>{},note:()=>{},warn:()=>{}}};}catch(e){}
const D=require(path.join(ROOT,'db'));
const cols=(t)=>{try{return new Set(D.db.prepare('PRAGMA table_info("'+t+'")').all().map(r=>r.name));}catch(e){return new Set();}};
// إدخال فيكستشر بـSQL مباشر على D.db + تأكيد إن الصف موجود فعلًا بعد الإدخال (SELECT بعد الكتابة).
const ins=(t,o)=>{
  const have=cols(t);const k=Object.keys(o).filter(x=>have.has(x));
  const r=D.db.prepare('INSERT INTO "'+t+'" ('+k.map(x=>'"'+x+'"').join(',')+') VALUES ('+k.map(()=>'?').join(',')+')').run(...k.map(x=>o[x]));
  const key=['code','truck','operation','driver','k','token'].find(c=>o[c]!==undefined&&have.has(c));
  const got=key?D.db.prepare('SELECT COUNT(*) c FROM "'+t+'" WHERE "'+key+'"=?').get(String(o[key])).c
               :D.db.prepare('SELECT COUNT(*) c FROM "'+t+'"').get().c;
  if(!got){console.log('FIXTURE-MISSING '+t+' '+(key?key+'='+o[key]:'count=0'));fail++;}
  return r;
};
function mkctx(p,method,url,u,body){
  const out={status:null,body:null,headers:{}};
  const res={setHeader:(k,v)=>{out.headers[k]=v;},writeHead:(s)=>{out.status=s;},end:(b)=>{out.body=b;},headersSent:false};
  const send=(r,status,obj)=>{out.status=status;out.body=obj;return true;};
  const bad=(m)=>Object.assign(new Error(m||'bad'),{status:400});
  const forbid=(m)=>Object.assign(new Error(m||'forbidden'),{status:403});
  const nf=(m)=>Object.assign(new Error(m||'nf'),{status:404});
  const req={url:url||('/api/'+p.join('/')),method:method||'GET',headers:{},socket:{remoteAddress:'10.0.0.9'}};
  return {ctx:{req,res,url:new URL(req.url,'http://x'),p,method:method||'GET',u,send,readBody:async()=>body||{},bad,forbid,nf,ip:'10.0.0.9'},out};
}
function done(){console.log('\n'+pass+' ✓ / '+fail+' ✗');fs.rmSync(DIR,{recursive:true,force:true});process.exit(fail?1:0);}
function crash(e){console.log('CRASH '+(e&&e.stack||e));process.exit(1);}


const R=require(path.join(ROOT,'radar'));R.ensure();
const geoPath=require.resolve(path.join(ROOT,'geo'));
function stubGeo(fn){require.cache[geoPath]={id:geoPath,filename:geoPath,loaded:true,exports:{roadKm:fn}};}
ins('trucks',{code:'TR-RD',head_plate:'ط ر د',type:'تريلا',tons:30,status:'متاحة',approval:'معتمد',is_test:0});
ins('truck_positions',{truck:'TR-RD',lat:30.35,lng:31.25,acc:20,speed:0,ts:Date.now(),source:'driver_app'});
const get=async()=>{const c=mkctx(['radar','client'],'GET','/api/radar/client?lat=30.04&lng=31.23',{role:'client',party:'CL1'});await R.route(c.ctx);return (c.out.body||{});};
(async()=>{
  let calls=0;
  stubGeo(async()=>{calls++;return {km:41.7,minutes:38,kind:'road'};});
  let b=await get();
  let a=(b.trucks||[]).find(t=>t.truck==='TR-RD');
  ok(!!a&&a.distance_kind==='road','مسافة الطريق من المحرك بتحل مكان الخط المستقيم',a&&a.distance_kind);
  ok(!!a&&a.distance_km===41.7&&a.approx===false,'الرقم من المحرك ومش معلّم تقريبي',a&&[a.distance_km,a.approx]);
  ok(!!a&&Number.isFinite(a.straight_km)&&a.straight_km<41.7,'الخط المستقيم محفوظ للمقارنة',a&&a.straight_km);
  ok(!!a&&a.road_minutes===38,'ومعاها زمن الطريق',a&&a.road_minutes);
  ok(calls===1,'المحرك اتنادى مرة واحدة',calls);
  stubGeo(async()=>{throw new Error('engine down');});
  b=await get();
  a=(b.trucks||[]).find(t=>t.truck==='TR-RD');
  ok(!!a&&a.distance_kind==='straight'&&a.approx===true,'محرك واقع = خط مستقيم معلّم تقريبي',a&&[a.distance_kind,a.approx]);
  stubGeo(async()=>({km:54.2,kind:'estimate'}));
  b=await get();
  a=(b.trucks||[]).find(t=>t.truck==='TR-RD');
  ok(!!a&&a.distance_kind==='straight','تقدير المحرك مش مسافة طريق',a&&a.distance_kind);
  done();
})().catch(crash);
