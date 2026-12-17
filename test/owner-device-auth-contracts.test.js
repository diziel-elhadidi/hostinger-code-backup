'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(process.env.DZ_AUTH_CANDIDATE||path.join(__dirname,'..'));
const {loginGuard}=require(path.join(root,'guards.js'));
const synthetic={id:101,username:'fixture-owner',role:'admin',active:1};
function fixture(changes={}){
 const calls=[];
 const allow=()=>null;
 const defaults={
   D:{getSettings:()=>({device_single_account:true})},
   DV:{isBlocked:()=>false,ownerGate:(u,did,ua,ip,code)=>{calls.push({did,code});return null;},otherAccount:()=>null},
   PG:{loginBlockReason:allow},PT:{loginBlockReason:allow},OB:{loginBlockReason:()=> 'inactive'},
   lockdownOn:()=>false,isLockOwner:()=>true,wrongApp:allow,
 };
 return {calls,deps:{...defaults,...changes,DV:{...defaults.DV,...changes.DV}}};
}
const ctx={did:'fixture-device',ua:'fixture-browser',ip:'fixture-network',device_code:'fixture-code'};

test('enrolled approved device passes when all other controls pass',()=>{
 const f=fixture();assert.equal(loginGuard(synthetic,ctx,f.deps),null);assert.deepEqual(f.calls,[{did:'fixture-device',code:'fixture-code'}]);
});
test('pending device is a denial carrying the existing challenge indicator',()=>{
 const f=fixture({DV:{ownerGate:()=>({action:'test_owner_device_pending',need_device_code:true,msg:'fixture approval required'})}});
 const r=loginGuard(synthetic,ctx,f.deps);assert.equal(r.status,403);assert.equal(r.need_device_code,true);
});
test('blocked account device takes precedence over owner verification',()=>{
 const f=fixture({DV:{isBlocked:()=>true}});const r=loginGuard(synthetic,ctx,f.deps);assert.equal(r.status,403);assert.equal(r.action,'login_blocked_device');assert.equal(f.calls.length,0);
});
test('successful proof cannot skip the rest of account policy',()=>{
 const ownerGate=()=>({ok:true,action:'test_owner_device_approved'});
 let f=fixture({DV:{ownerGate,otherAccount:()=>({id:102})}});
 assert.equal(loginGuard(synthetic,ctx,f.deps).action,'login_device_other_account');
 f=fixture({DV:{ownerGate}});assert.equal(loginGuard({...synthetic,active:0},ctx,f.deps).status,403);
 assert.equal(loginGuard(synthetic,ctx,f.deps).status,0);
});
test('server routes call the shared guard before any session and preserve independent factor checks',()=>{
 const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
 const email=fs.readFileSync(path.join(root,'emailauth.js'),'utf8');
 const google=server.slice(server.indexOf('  const staffGoogle = async'),server.indexOf('  if (await OB.publicRoute'));
 const recovery=email.slice(email.indexOf("  if (p[0] === 'login' && p[1] === 'email' && p[2] === 'verify'"));
 for (const [route,factor] of [[google,'OTP'],[recovery,'OTP.verify']]) {
   assert.ok(route.includes('ownerDevice.status')&&route.includes('throw error;'));
   const i=route.indexOf("require('./guards').loginGuard(");const j=route.indexOf('newSession(u.id)')>=0?route.indexOf('newSession(u.id)'):route.indexOf('newSession(u.id,');
   assert.ok(i>=0 && j>i);
   const first=route.indexOf(factor==='OTP'?'require(\'./otp\').trustOk':factor);
   assert.ok(first>=0 && first<i);
 }
});
