#!/usr/bin/env node
'use strict';
// RADAR-RADIUS-SETTINGS — تيست سلوكي من الراوت (مسار الـAPI) مش من الدالة الداخلية.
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



// الرادار بيقرا نبضة موقع السواق (truck_positions) مش device_locs بس: نبضة من عربية من غير نقلة مفتوحة لازم تظهر.
const R=require(path.join(ROOT,'radar'));R.ensure();
const PR=require(path.join(ROOT,'portal'));
ins('trucks',{code:'TR-PING',head_plate:'ط ب 9',type:'تريلا',tons:30,status:'متاحة',approval:'معتمد',is_test:0});
ins('drivers',{code:'DRV-P',name:'سيد',user_id:77,status:'نشط'});
ins('driver_links',{driver:'DRV-P',truck:'TR-PING',status:'active'});
try{ins('parties',{code:'CL-P',name:'عميل رادار',type:'عميل'});}catch(e){}
(async()=>{
  // ١) نبضة من حساب السواق على راوت الموقع
  const c=mkctx(['driver','position'],'POST','/api/driver/position',{role:'driver',party:'DRV-P'},{lat:30.06,lng:31.26,acc:15,speed:0});
  await R.route(c.ctx).catch(e=>{console.log('CRASH send position '+e.message);});
  ok(c.out.status===200&&c.out.body&&c.out.body.ok===true,'نبضة السواق اتحفظت من راوت /api/driver/position',c.out.body);
  const tp=D.db.prepare('SELECT * FROM truck_positions WHERE truck=?').get('TR-PING');
  ok(!!tp&&Number(tp.lat)===30.06,'النقطة في truck_positions (مصدر رادار الشركاء)',tp&&tp.lat);
  // ٢) رادار الشريك لازم يشوف العربية بالنبضة دي
  const p=mkctx(['portal','trucks','nearby'],'GET','/api/portal/trucks/nearby?lat=30.04&lng=31.23',{role:'portal',party:'CL-P',username:'clip'});
  await PR.route(p.ctx).catch(e=>{console.log('CRASH portal '+e.message);});
  ok(p.out.status===200,'رادار الشريك بيرد ٢٠٠',p.out.status);
  const list=((p.out.body||{}).trucks)||[];
  const hit=list.find(t=>t.code==='TR-PING');
  ok(!!hit,'العربية اللي بعتت نبضة (من غير نقلة) ظاهرة في رادار الشريك',list.map(t=>t.code));
  ok(!!hit&&Number.isFinite(hit.distance_km)&&hit.distance_km<10,'وبمسافة محسوبة من موقعها',hit&&hit.distance_km);
  done();
})().catch(crash);
