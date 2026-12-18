'use strict';
// bootfp.js — بصمة سلامة عند الإقلاع (بند: ثغرة التدقيق، main 05:16Z)
// بتحسب schema_ver + عدّاد الجداول الأساسية، وتقارنها بآخر بصمة محفوظة.
// الفرق = الملف اتستبدل أو اتزرع أو حد مسح — قبل أي كتابة تانية.
const fs=require('fs'),path=require('path');
const {DatabaseSync}=require('node:sqlite');
const DB=process.env.BOOTFP_DB;
const STORE=process.env.BOOTFP_STORE||path.join(process.env.HOME,'.dz-security','bootfp.json');
const T=['operations','trucks','drivers','trailers','parties','users','offers','invoices','sessions','action_log'];
const d=new DatabaseSync(DB,{readOnly:true});
let ver=''; try{ const r=d.prepare("SELECT v FROM settings WHERE k='schema_ver'").get(); ver=r?String(r.v):''; }catch(e){ ver='ERR'; }
const counts={};
for(const t of T){ try{ counts[t]=d.prepare('SELECT count(*) c FROM "'+t+'"').get().c; }catch(e){ counts[t]=-1; } }
let size=0; try{ size=fs.statSync(DB).size; }catch(e){}
const fp={at:new Date().toISOString(),ver,counts,size};
let prev=null; try{ prev=JSON.parse(fs.readFileSync(STORE,'utf8')); }catch(e){}
const key=process.env.BOOTFP_KEY||'default';
const all=prev&&prev[key]?prev:{}; const old=prev&&prev[key]?prev[key]:null;
const diffs=[];
if(old){
  if(old.ver!==fp.ver) diffs.push('schema_ver '+old.ver+'→'+fp.ver);
  for(const t of T){ if((old.counts||{})[t]!==counts[t]) diffs.push(t+' '+(old.counts[t]??'?')+'→'+counts[t]); }
  if(Math.abs((old.size||0)-size)>1024*1024) diffs.push('size '+old.size+'→'+size);
}
const next=Object.assign({},prev||{}); next[key]=fp;
try{ fs.mkdirSync(path.dirname(STORE),{recursive:true}); }catch(e){}
fs.writeFileSync(STORE,JSON.stringify(next));
if(!old) console.log('BOOTFP baseline_set key='+key+' ver='+ver+' '+JSON.stringify(counts));
else if(diffs.length) console.log('BOOTFP_CHG key='+key+' '+diffs.join(' · '));
else console.log('BOOTFP ok key='+key+' ver='+ver);
