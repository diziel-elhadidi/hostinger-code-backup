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


const R=require(path.join(ROOT,'radar'));R.ensure();
(async()=>{
  let c=mkctx(['radar','empty-trucks'],'GET','/api/radar/empty-trucks',{role:'operations',party:'OPS'});
  await R.route(c.ctx).catch(crash);
  ok(c.out.status===200,'راوت الرادار بيرد ٢٠٠',c.out.status);
  const d=c.out.body||{};
  ok(Array.isArray(d.radii),'الرد فيه قايمة أنصاف الأقطار (radii)',d.radii);
  ok(Array.isArray(d.radii)&&d.radii.length===4&&d.radii[0]===25&&d.radii[3]===250,'القايمة الافتراضية ٢٥ · ٥٠ · ١٠٠ · ٢٥٠',d.radii);
  D.setSetting('radar_radii',[5,25,'مصر كل']);
  c=mkctx(['radar','empty-trucks'],'GET','/api/radar/empty-trucks',{role:'operations',party:'OPS'});
  await R.route(c.ctx).catch(crash);
  const mine=(c.out.body||{}).radii||[];
  ok(mine.length===3&&mine[0]===5&&mine[1]===25&&mine[2]==='مصر كل','إعداد العميل بيوصل من الراوت زي ما هو',mine);
  D.setSetting('radar_radii',['خربان',-3,0,120]);
  c=mkctx(['radar','empty-trucks'],'GET','/api/radar/empty-trucks',{role:'operations',party:'OPS'});
  await R.route(c.ctx).catch(crash);
  const cl=(c.out.body||{}).radii||[];
  ok(cl.length===1&&cl[0]===120,'القيم الغلط بتتشال والباقي بيفضل',cl);
  D.setSetting('radar_radii',[]);
  c=mkctx(['radar','empty-trucks'],'GET','/api/radar/empty-trucks',{role:'operations',party:'OPS'});
  await R.route(c.ctx).catch(crash);
  const df=(c.out.body||{}).radii||[];
  ok(df.length===4,'إعداد فاضي بيرجع الافتراضي',df);
  const cc=mkctx(['radar','client'],'GET','/api/radar/client',{role:'client',party:'CL1'});
  await R.route(cc.ctx).catch(()=>{});
  if(cc.out.status===200){const ops=(cc.out.body||{}).radii||[];ok(Array.isArray(ops)&&ops.length===4,'نفس القايمة في راوت العميل (شاشة الرادار)',ops);}
  else {console.log('SKIP راوت العميل مش موجود في الشجرة دي (جه في fc2debdf)');}
  done();
})().catch(crash);
