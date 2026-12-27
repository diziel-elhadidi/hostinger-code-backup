#!/usr/bin/env node
'use strict';
// RADAR-ROAD-DISTANCE — تيست سلوكي من الراوت (مسار الـAPI) مش من الدالة الداخلية.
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
// محرك التوجيه بيتعوّض في التيست: مفيش شبكة، والقرار بيتقاس على رد الراوت نفسه.
const geoPath=require.resolve(path.join(ROOT,'geo'));
function stubGeo(fn){require.cache[geoPath]={id:geoPath,filename:geoPath,loaded:true,exports:{roadKm:fn}};}
ins('trucks',{code:'TR-NEAR',head_plate:'ط ن 1',type:'تريلا',tons:30,status:'متاحة',approval:'معتمد',is_test:0});
ins('trucks',{code:'TR-FAR',head_plate:'ط ف 1',type:'تريلا',tons:30,status:'متاحة',approval:'معتمد',is_test:0});
ins('truck_positions',{truck:'TR-NEAR',lat:30.05,lng:31.25,acc:20,speed:0,ts:Date.now(),source:'driver_app'});
ins('truck_positions',{truck:'TR-FAR',lat:27.20,lng:31.20,acc:20,speed:0,ts:Date.now(),source:'driver_app'});
const get=async(q)=>{const c=mkctx(['radar','empty-trucks'],'GET','/api/radar/empty-trucks'+q,{role:'operations',party:'OPS'});await R.route(c.ctx);return c.out.body||{};};
(async()=>{
  stubGeo(async()=>{throw new Error('engine down');});
  const b=await get('?lat=30.04&lng=31.23');
  const a=(b.trucks||[]).find(t=>t.truck==='TR-NEAR');
  ok(!!a&&Number.isFinite(a.distance_km),'الراوت بيرجّع مسافة للعربية القريبة',a&&a.distance_km);
  ok(!!a&&a.distance_kind==='straight','ونوعها «خط مستقيم» لما المحرك وقع',a&&a.distance_kind);
  ok(!!a&&a.approx===true,'ومعلّمة إنها تقريبية',a&&a.approx);
  stubGeo(async()=>({km:54.2,kind:'estimate'}));
  const b2=await get('?lat=30.04&lng=31.23');
  const a2=(b2.trucks||[]).find(t=>t.truck==='TR-NEAR');
  ok(!!a2&&a2.distance_kind==='straight','تقدير المحرك مش بيتقال عليه مسافة طريق',a2&&a2.distance_kind);
  stubGeo(async()=>{throw new Error('engine down');});
  const near=await get('?lat=30.04&lng=31.23&radius_km=50');
  ok((near.trucks||[]).length===1&&near.trucks[0].truck==='TR-NEAR','نطاق ٥٠ كم بيرجّع القريبة بس',(near.trucks||[]).map(t=>t.truck));
  const wide=await get('?lat=30.04&lng=31.23&radius_km=500');
  ok((wide.trucks||[]).length===2,'نطاق ٥٠٠ كم بيرجّع الاتنين',(wide.trucks||[]).length);
  const none=await get('');
  const n0=(none.trucks||[]).find(t=>t.truck==='TR-NEAR');
  ok(!!n0&&n0.distance_km===undefined,'من غير نقطة مرجعية مفيش مسافة مخترعة',n0&&n0.distance_km);
  done();
})().catch(crash);
