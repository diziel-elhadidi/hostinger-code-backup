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



// خط زمني واحد للعميل من الراوت العام: الطلب · مراجعة ديزل · السعر والعرض · الإسناد · التحميل · التسليم · القفل
const PT=require(path.join(ROOT,'pubtrack'));
const TC=require(path.join(ROOT,'public','track-client.js'));
ins('offers',{code:'OF-T',client:'CL1',status:'في الطريق',track_no:'DZABCDEFGH24',price:25000,price_at:'2026-12-24T09:05:00Z',approved_at:'2026-12-24T08:00:00Z',channel:'البوابة',created_at:'2026-12-24T07:10:00Z'});
ins('operations',{code:'OP-T',offer:'OF-T',truck:'TR1',driver:'DRV-1',status:'في الطريق',start_date:'2026-12-24T13:20:00Z'});
ins('drivers',{code:'DRV-1',name:'أحمد محمود',status:'نشط'});
ins('track_points',{operation:'OP-T',lat:29.5,lng:31.1,acc:15,speed:40,ts:Date.now()-60000});
const call=async(p)=>{const c=mkctx(p,'GET',null,{});await PT.apiRoute({req:c.ctx.req,res:c.ctx.res,p,method:'GET',send:c.ctx.send,ip:'10.0.0.9'});return c.out;};
(async()=>{
  const out=await call(['public','track','DZABCDEFGH24']);
  ok(out.status===200,'الرابط العام بيرد ٢٠٠',out.status);
  const d=out.body||{};
  const keys=(d.stages||[]).map(s=>s.key);
  const want=TC.STAGES.map(s=>s.key);
  ok(JSON.stringify(keys)===JSON.stringify(want),'مراحل الرد هي السبع مراحل اللي شاشة العميل بترسمها',{api:keys,want});
  const done1=(d.stages||[]).filter(s=>s.done).length;
  ok(done1>=3,'المراحل المكتملة محسوبة من حالة النقلة',done1);
  const html=TC.render({code:d.code,status:d.status,current:(d.stages||[]).filter(s=>s.current).map(s=>s.key)[0],stages:d.stages||[]});
  ok((html.match(/class="st done"/g)||[]).length>=3,'الشاشة بترسم المراحل من نفس الرد',(html.match(/class="st done"/g)||[]).length);
  ok((html.match(/class="st (done|todo|current)"/g)||[]).length===7,'الشاشة فيها ٧ مراحل بالظبط',null);
  done();
})().catch(crash);
