'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const root=process.env.DZ_AUTH_CANDIDATE || path.join(__dirname,'..');
const meta={ROLES:{admin:'Admin',operations:'Ops',accountant:'Accounts'},entities:{ledger:{create:['accountant']}}};
function fixture({settings={},row={},day='2026-12-17'}={}){
 const state={id:31,role:'operations',username:'test-staff',totp_enabled:0,...row}; const writes=[];
 const cols=['csalt','nonce','twofa_grace','review_account','twofa_off_at','twofa_off_by','twofa_off_reason','twofa_grace_by','twofa_enroll_required','twofa_enroll_set_at'];
 const config={twofa_deadline:'2027-01-15',twofa_enforce_mode:'deadline',twofa_grace_days:3,...settings};
 const D={getSettings:()=>config,audit(){},db:{exec(){},prepare(sql){return {all(){return cols.map(name=>({name}));},get(){return state;},run(...args){if(sql.startsWith('UPDATE users SET twofa_grace=')){writes.push(args);state.twofa_grace=args[0];}return{changes:1};}};}}};
 const repo=new Map();
 function load(name){
  if(repo.has(name))return repo.get(name); const m={exports:{}};
  const req=(n)=>{const map={'./db':D,'./meta':meta,'./compute':{todayISO:()=>day},'./backupx':{ownerNames:()=>['test-owner'],isOwner:(u)=>u.username==='test-owner'},'fs':{readFileSync:()=>{throw new Error('fixture no demo window');}}}; return map[n] || (n==='./twofa'?load('twofa.js'):require(n));};
  vm.runInNewContext(fs.readFileSync(path.join(root,name),'utf8'),{require:req,module:m,exports:m.exports,console:{error(){}},__dirname:root,process,Date,Buffer},{filename:name}); repo.set(name,m.exports);return m.exports;
 }
 return {write:writes,OTP:load('otp.js'),TF:load('twofa.js'),state};
}
test('numeric grace is read from settings and matches enrollment enforcement',()=>{
 let f=fixture({settings:{twofa_enforce_mode:'grace'}});assert.equal(f.OTP.graceOf(31),'2026-12-20');assert.equal(f.write.length,1);assert.equal(f.OTP.enforced(31),false);
 f=fixture({settings:{twofa_enforce_mode:'grace'},row:{twofa_grace:'2026-12-20'},day:'2026-12-21'});assert.equal(f.OTP.enforced(31),true);
 assert.equal('GRACE_DAYS' in f.OTP,false);
});
test('deadline mode ignores stale automatic dates, both earlier and later',()=>{
 let f=fixture({row:{twofa_grace:'2026-12-12'}});assert.equal(f.OTP.graceOf(31),'2027-01-15');assert.equal(f.OTP.enforced(31),false);
 f=fixture({row:{twofa_grace:'2027-01-21'},day:'2027-01-16'});assert.equal(f.OTP.enforced(31),true);
});
test('manual grants keep their semantics and never apply to sensitive roles',()=>{
 const row={twofa_grace:'2026-12-20',twofa_grace_by:'fixture-grantor'};
 let f=fixture({settings:{twofa_enforce_mode:'now'},row});assert.equal(f.OTP.enforced(31),false);
 f=fixture({settings:{twofa_enforce_mode:'now'},row,day:'2026-12-21'});assert.equal(f.OTP.enforced(31),true);
 f=fixture({row:{...row,role:'accountant'}});assert.equal(f.OTP.enforced(31),true);
});
test('owner exemption, enrolled users, and optional roles keep access',()=>{
 for (const row of [{username:'test-owner',role:'admin'},{totp_enabled:1,role:'admin'},{role:'portal'}]){
  const f=fixture({settings:{twofa_enforce_mode:'now'},row});assert.equal(f.OTP.enforced(31),false);
 }
});
test('an explicit enrollment order still holds when paused, once next login occurs',()=>{
 const settings={twofa_paused:1,twofa_enforce_mode:'now'};
 let f=fixture({settings,row:{role:'admin'}});assert.equal(f.OTP.enforced(31),false);
 f=fixture({settings,row:{role:'admin',twofa_enroll_required:1,twofa_enroll_set_at:'2026-12-17T10:00:00Z',last_login:'2026-12-17T12:00:00Z'}});assert.equal(f.OTP.enforced(31),true);
});
test('an invalid configured deadline is not replaced with a guessed date',()=>{
 const f=fixture({settings:{twofa_deadline:'not-a-date'}});assert.equal(f.OTP.graceOf(31),null);assert.equal(f.OTP.enforced(31),false);
});
