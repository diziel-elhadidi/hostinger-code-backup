'use strict';
const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),p=require('node:path');
const root=process.env.DZ_READ_ONLY_APP||p.join(__dirname,'..');
const H=require(p.join(root,'health.js'));
const tmp=fs.mkdtempSync(p.join(os.tmpdir(),'dz-health-'));
function script(name,body){const f=p.join(tmp,name);fs.writeFileSync(f,body);return f;}
const fast=script('fast.js',[
  'process.stdout.write(JSON.stringify({k:"db",v:{status:"ok",ms:12,path:"/secret/path"}})+"\\n");',
  'process.stdout.write(JSON.stringify({k:"quota",v:{status:"warn",used_gb:86.4,quota_gb:102}})+"\\n");',
  'process.stdout.write(JSON.stringify({k:"disk",v:{status:"ok",free_pct:24.1}})+"\\n");',
  'process.stdout.write(JSON.stringify({k:"memory",v:{status:"ok",sys_avail_pct:31}})+"\\n");',
  'process.stdout.write(JSON.stringify({k:"files",v:{status:"ok"}})+"\\n");',
  'process.stdout.write(JSON.stringify({k:"backup",v:{status:"ok",age_days:0}})+"\\n");',
  'process.stdout.write(JSON.stringify({k:"procs",v:{status:"ok",count:1}})+"\\n");',
  'process.stdout.write(JSON.stringify({k:"orphans",v:{status:"up",orphan_party_codes:0,orphan_offer_clients:0}})+"\\n");',
  'process.stdout.write(JSON.stringify({k:"test_bypass_env",v:{status:"ok"}})+"\\n");'].join(''));
const hang=script('hang.js','process.stdout.write(JSON.stringify({k:"db",v:{status:"ok",ms:5}})+"\\n");setTimeout(()=>{},60000);');
const broken=script('broken.js','process.stdout.write("not json\\n");');

t('every check gets a readable reason and none of them leak paths or errors',()=>{
  a.equal(H.describe('db',{status:'ok',ms:12,path:'/secret'}),'سليم');
  a.equal(H.describe('quota',{status:'warn',used_gb:86.4,quota_gb:102}),'المساحة المستخدمة 86.4 من 102 جيجا');
  a.equal(H.describe('disk',{status:'ok',free_pct:24.1}),'سليم');
  a.equal(H.describe('backup',{status:'warn',age_days:4}),'آخر نسخة عمرها 4 يوم');
  a.match(H.describe('quota',{status:'timeout'}),/معلّق/);
  for (const v of [{status:'down',error:'db: /home/x/app.db EACCES'},{status:'warn',note:'path /home/u'}]) {
    const r=H.describe('db',v);a.ok(!/\/home|EACCES|note/i.test(r),'reason must not carry internals: '+r);
  }
});

t('a healthy report names all checks and reads ok',()=>{
  const d=H.collectBounded({script:fast,budgetMs:4000});a.ok(d);
  a.equal(Object.keys(d.checks).length,9);a.deepEqual(d.timed_out,[]);
  for (const k of Object.keys(d.checks)) a.ok(typeof H.describe(k,d.checks[k])==='string');
});

t('a hanging check is reported as hung instead of blocking the response',()=>{
  const d=H.collectBounded({script:hang,budgetMs:700});a.ok(d,'bounded collection must return something');
  a.equal(d.checks.db.status,'ok');
  a.equal(d.checks.quota.status,'timeout');
  a.ok(d.timed_out.includes('quota'));
  a.match(H.describe('quota',d.checks.quota),/معلّق/);
});

t('an unusable worker returns null so the caller can fall back',()=>{
  a.equal(H.collectBounded({script:broken,budgetMs:1000}),null);
  a.equal(H.collectBounded({script:p.join(tmp,'missing.js'),budgetMs:1000}),null);
});

t('the public response carries name, status and reason for every check, with no internals',()=>{
  process.env.DZ_HEALTH_SCRIPT=fast;H._clearCache();
  let sent=null;const ctx={req:{method:'GET'},res:{},url:new URL('https://x/api/health'),send:(_r,code,body)=>{sent={code,body};},D:{},PUB:root,appDir:root};
  a.equal(H.serve(ctx),true);
  a.equal(sent.code,200);
  a.equal(sent.body.status,'degraded');
  a.deepEqual(sent.body.timed_out,[]);
  a.equal(sent.body.checks,undefined,'anonymous callers get no detail block');
  a.equal(Object.keys(sent.body.summary).length,9);
  for (const [k,v] of Object.entries(sent.body.summary)) { a.equal(typeof v.status,'string'); a.equal(typeof v.reason,'string'); a.ok(!('path' in v)&&!('error' in v),'no internals for '+k); }
  a.equal(sent.body.summary.quota.reason,'المساحة المستخدمة 86.4 من 102 جيجا');
  delete process.env.DZ_HEALTH_SCRIPT;
});

t('a down check still answers 503 and names itself',()=>{
  const bad=script('bad.js','process.stdout.write(JSON.stringify({k:"db",v:{status:"down",error:"db: locked"}})+"\\n");');
  process.env.DZ_HEALTH_SCRIPT=bad;H._clearCache();
  let sent=null;const ctx={req:{method:'GET'},res:{},url:new URL('https://x/api/health'),send:(_r,code,body)=>{sent={code,body};},D:{},PUB:root,appDir:root};
  H.serve(ctx);
  a.equal(sent.code,503);a.equal(sent.body.status,'down');a.equal(sent.body.summary.db.status,'down');a.equal(sent.body.summary.db.reason,'فشل');
  delete process.env.DZ_HEALTH_SCRIPT;
});
