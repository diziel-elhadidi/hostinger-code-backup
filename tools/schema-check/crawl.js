// node -r ./preload-net.js crawl.js <codeDir> <dataDir-copy> routes.txt <out.json> — GET على كل مسار بحساب admin، على نسخة من القاعدة بس
const [codeDir,dataDir,routesF,outF]=process.argv.slice(2);
const fs=require('fs'),path=require('path'),http=require('http'),crypto=require('crypto');
process.env.DATA_DIR=dataDir;process.env.DZ_STAGING_NO_JOBS='1';process.env.TZ='Africa/Cairo';
process.env.ADMIN_PASSWORD='chk-'+crypto.randomBytes(9).toString('hex');process.env.DIZIEL_TEST_FAST_LOGIN='1';   // كلمة سر admin بتتغير في النسخة بس (restore-drill)، مش في القاعدة الأصلية
const errs=[];const SCH=/no such (table|column)|has no column named|table \S+ has no column/i;
for(const k of ['error','warn','log']){const o=console[k].bind(console);console[k]=(...a)=>{const s=a.map(x=>x&&x.stack?x.stack:String(x)).join(' ');if(SCH.test(s))errs.push({at:global.__p3cur||'boot',msg:s.slice(0,400)});if(k==='error')o(...a.map(x=>String(x).slice(0,300)));};}
process.on('uncaughtException',e=>{process.stderr.write('UNCAUGHT '+String(e&&e.stack||e).slice(0,800)+'\n');errs.push({at:'uncaught '+(global.__p3cur||''),msg:String(e&&e.stack||e).slice(0,400)});});
process.on('unhandledRejection',e=>{const s=String(e&&e.stack||e);if(SCH.test(s))errs.push({at:'rej '+(global.__p3cur||''),msg:s.slice(0,400)});});
const t0=Date.now();process.on('exit',c=>process.stderr.write('EXIT '+c+' at '+(global.__p3cur||'boot')+'\n'));const _st=(m)=>process.stderr.write('STEP '+m+'\n');
const D=require(path.join(codeDir,'db.js'));
_st('db loaded');D.setSetting('twofa_gate_off','1');
D.ensureAdmin();_st('admin');
const {server}=require(path.join(codeDir,'server.js'));_st('server loaded');
const M=require(path.join(codeDir,'meta.js'));
const routes=new Set(fs.readFileSync(routesF,'utf8').split(/\n/).filter(Boolean));
for(const e of Object.keys(M.entities||{})){routes.add(e);routes.add(e+'/1');}
const list=[...routes].sort();
function call(port,method,p,cookie,body){return new Promise(r=>{const data=body?JSON.stringify(body):null;const q=http.request({host:'127.0.0.1',port,method,path:'/api/'+p.split('/').map(encodeURIComponent).join('/'),headers:{'content-type':'application/json','x-requested-with':'app',...(cookie?{cookie}:{}),...(data?{'content-length':Buffer.byteLength(data)}:{})},timeout:20000},res=>{let b='';res.on('data',c=>b+=c);res.on('end',()=>r({status:res.statusCode,headers:res.headers,body:b}));});q.on('error',e=>r({status:0,body:'ERR '+e.message}));q.on('timeout',()=>{q.destroy();});if(data)q.write(data);q.end();});}
function summ(b){let j;try{j=JSON.parse(b);}catch(e){return {kind:'text',len:b.length,hash:crypto.createHash('md5').update(b.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z?/g,'T')).digest('hex').slice(0,8)};}
 const keys=Array.isArray(j)?'array':Object.keys(j||{}).sort().join(',');const err=j&&typeof j==='object'&&!Array.isArray(j)?j.error:undefined;return {kind:'json',keys,len:Array.isArray(j)?j.length:undefined,error:err};}
server.listen(0,'127.0.0.1',async()=>{const port=server.address().port;
 await call(port,'GET','health',null);
 let T='';try{T=fs.readFileSync(path.join(codeDir,'.testgate-token'),'utf8').trim();}catch(e){}const gate=T?'dzgate='+crypto.createHmac('sha256',T).update('diziel-test-gate-v1').digest('hex'):'';
 const lg=await call(port,'POST','login',gate,{username:'admin',password:process.env.ADMIN_PASSWORD});
 const sc=lg.headers['set-cookie']||[];const cookie=[gate,...sc.map(x=>x.split(';')[0])].join('; ');
 const res={};
 for(const r of list){global.__p3cur=r;const a=await call(port,'GET',r,cookie);const s=summ(a.body);if(SCH.test(a.body))errs.push({at:r,msg:a.body.slice(0,300)});res[r]={status:a.status,...s};}
 global.__p3cur='done';
 fs.writeFileSync(outF,JSON.stringify({login:{status:lg.status,cookie:!!cookie,body:lg.body.slice(0,200)},count:list.length,routes:res,schemaErrors:errs,blocked:[...new Set(global.__p3blocked||[])],ms:Date.now()-t0}));
 console.log('DONE login',lg.status,'routes',list.length,'schemaErrors',errs.length,'ms',Date.now()-t0);
 server.close();setTimeout(()=>process.exit(0),500);
});
