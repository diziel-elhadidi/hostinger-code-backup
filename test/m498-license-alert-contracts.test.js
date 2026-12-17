'use strict';
const t=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.DZ_READ_ONLY_APP; a.ok(root);
const source=fs.readFileSync(path.join(root,'licalert.js'),'utf8');
const d='2026-12-24';
function fixture({head=null,withTrailer=true,withCarrier=false}={}){
 const sent=[],seen=new Set(), m={exports:{}};
 const R={trucks:[{code:'FIX-TRACTOR',head_exp:head,trailer_exp:d,license_exp:d,nearest_exp:d,days_left:7,status:'متاح'}],trailers:withTrailer?[{code:'FIX-TRAILER',license_exp:d}]:[],parties:withCarrier?[{code:'FIX-CARRIER',supplier_class:'عام',transport_license_exp:d}]:[]};
 const D={now:()=>new Date(0).toISOString(),db:{prepare(sql){return {run(tag){if(!sql.startsWith('INSERT OR IGNORE'))return {changes:0};if(seen.has(tag))return {changes:0};seen.add(tag);return {changes:1};}};}}};
 const map={'./db':D,'./compute':{computeAll:()=>({R})},'./notify':{staff:()=>[1,2],notify:(_ids,item)=>sent.push(item.tag)},'./licgate':{MS:[30,15,7,1],daysLeft:x=>x===d?7:null}};
 vm.runInNewContext(source,{require:(n)=>{a.ok(map[n],n);return map[n];},module:m,exports:m.exports});
 return {sent,tick:m.exports.tick};
}
t('linked trailer document gets one alert and is not counted as the tractor document',()=>{const f=fixture();const result=f.tick();a.equal(result.sent,1);a.match(f.sent[0],/^trl:FIX-TRAILER:/);});
t('distinct documents for tractor, trailer and carrier each receive their own alert',()=>{const f=fixture({head:d,withCarrier:true});a.equal(f.tick().sent,3);a.equal(new Set(f.sent).size,3);a.deepEqual(f.sent.map(s=>s.split(':')[0]),['trk','trl','car']);});
t('the same notice is not resent on a later scheduler tick',()=>{const f=fixture({head:d,withCarrier:true});f.tick();const r=f.tick();a.equal(r.sent,0);a.equal(r.skipped,3);a.equal(f.sent.length,3);});
