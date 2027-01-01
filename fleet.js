'use strict';
// شاشة «متابعة العربيات» (قرار محمد 2026-12-13 عبر Main): ٦ حالات + رخصة/تأمين + آخر حركة + مسافة/وصول + تعتيق + سجل زمني
const K = require('./compute'); const D = require('./db');
const GROUPS = [['heading_to_load','رايحة تحمل'],['loading','في التحميل'],['detention','في التعتيق'],['to_unload','رايحة التفريغ'],['delivered_unsettled','اتسلم — بانتظار التسوية'],['settled','اتحاسب'],['suspended','حساب واقف']];
const LABEL = {}; for (const [k,v] of GROUPS) LABEL[k]=v;
const STAGE_NAME = require('./stages').NAMES;   // 2026-12-22: نفس مصدر المراحل (كانت خريطة ١٤ مرحلة قديمة بعد ترحيل ١٥ مرحلة)
const STAFF = ['admin','ops_mgr','operations','data'];
function hrs(a,b){ if(!a) return null; const t=Date.parse(a); if(!isFinite(t)) return null; const e=b?Date.parse(b):Date.now(); if(!isFinite(e)) return null; return Math.max(0,(e-t)/3600000); }
function daysLeft(d){ if(!d) return null; const t=Date.parse(d); if(!isFinite(t)) return null; return Math.round((t-Date.now())/864e5); }
function prow(c){ try{ return (c&&D.getRow('parties',c))||{}; }catch(e){ return {}; } }
function trow(c){ try{ return (c&&D.getRow('trucks',c))||{}; }catch(e){ return {}; } }
function setv(k,def){ try{ const r=D.db.prepare('SELECT v FROM settings WHERE k=?').get(k); if(!r||r.v==null||r.v==='') return def; return String(r.v).replace(/^"|"$/g,''); }catch(e){ return def; } }
function stagesOf(code){ const out={}; try{ for(const r of D.db.prepare('SELECT stage,event_at,by_user,approx FROM op_stage_events WHERE op=? AND void=0 ORDER BY id').all(code)) out[+r.stage]=r; }catch(e){} return out; }
function stageTimes(code){ const s=stagesOf(code); const at=n=>s[n]?s[n].event_at:null; const N=require('./stages').NUM; return {load_arrived:at(N.AT_LOAD),load_done:at(N.LOAD),unload_arrived:at(N.AT_UNLOAD),delivered:at(N.UNLOAD)}; }   // 2026-12-22: الأرقام من NUM — كانت ٦/٧/١١/١٢ (وصول التسليم كان بيتقرا من «في الطريق»)
function rateFor(partner, type){
  let row=null;
  try{ if(partner) row=D.db.prepare("SELECT * FROM detention_rates WHERE scope='partner' AND ref=?").get(partner); }catch(e){}
  if(!row && type){ try{ row=D.db.prepare("SELECT * FROM detention_rates WHERE scope='truck_type' AND ref=?").get(type); }catch(e){} }
  const amt=+setv('det_rate_amount',0), unit=String(setv('det_rate_unit','٦ ساعات')), free=+setv('det_free_hours_load',6), bearer=setv('det_rate_bearer','العميل');
  const unitH=(String(unit).match(/(\d+)/)||[])[1];
  if(row) return {per_block:+row.per_block||0, block_hours:+row.block_hours||(unitH?+unitH:6), currency:row.currency||'EGP', free_hours:row.free_hours==null?(free||0):+row.free_hours, bearer:row.bearer||bearer, source:row.scope+':'+row.ref};
  return {per_block:amt, block_hours:unitH?+unitH:6, currency:'EGP', free_hours:free||0, bearer, source:'settings'};
}
function detCost(hours, rate){
  if(hours==null || !rate.per_block) return {active:false, hours:hours==null?null:Math.round(hours*10)/10, chargeable_hours:null, blocks:0, per_block:rate.per_block, currency:rate.currency, amount:0, bearer:rate.bearer, source:rate.source};
  const ch=Math.max(0, hours-rate.free_hours);
  const blocks=ch>0?Math.ceil(ch/(rate.block_hours||6)):0;
  return {active:ch>0, hours:Math.round(hours*10)/10, chargeable_hours:Math.round(ch*10)/10, blocks, per_block:rate.per_block, currency:rate.currency, amount:Math.round(blocks*rate.per_block), bearer:rate.bearer, source:rate.source};
}
function lastMovement(code){
  try{ const p=D.db.prepare('SELECT lat,lng,acc,speed,ts FROM track_points WHERE operation=? ORDER BY ts DESC LIMIT 1').get(code); if(p&&p.lat!=null) return p; }catch(e){}
  return null;
}
function pathCount(code){ try{ return D.db.prepare('SELECT count(*) AS n FROM track_points WHERE operation=?').get(code).n|0; }catch(e){ return 0; } }
function pathOf(code, max, hours){
  const lim=Math.min(400,Math.max(1,parseInt(max,10)||100));
  try{
    let rows;
    if(hours!=null&&hours!==''){ const h=Math.min(24,Math.max(0.1,+hours||2)); rows=D.db.prepare('SELECT lat,lng,ts,speed FROM track_points WHERE operation=? AND ts>=? ORDER BY ts DESC LIMIT ?').all(code, Date.now()-h*3600000, lim); }
    else rows=D.db.prepare('SELECT lat,lng,ts,speed FROM track_points WHERE operation=? ORDER BY ts DESC LIMIT ?').all(code, lim);
    rows.reverse();
    return rows.filter(r=>r.lat!=null&&r.lng!=null).map(r=>[Math.round(+r.lat*1e6)/1e6, Math.round(+r.lng*1e6)/1e6]);
  }catch(e){ return []; }
}
function haversine(a,b,c,d){ const R=6371, t=x=>x*Math.PI/180; const dLat=t(c-a), dLng=t(d-b); const x=Math.sin(dLat/2)**2+Math.cos(t(a))*Math.cos(t(c))*Math.sin(dLng/2)**2; return 2*R*Math.asin(Math.sqrt(x)); }
function remaining(op, off, last){
  const tLat=off&&off.to_lat!=null?+off.to_lat:null, tLng=off&&off.to_lng!=null?+off.to_lng:null;
  if(!last || tLat==null || tLng==null) return null;
  const km=Math.round(haversine(+last.lat,+last.lng,tLat,tLng)*10)/10;
  let sp=null; try{ const rows=D.db.prepare('SELECT speed FROM track_points WHERE operation=? AND speed>1 ORDER BY ts DESC LIMIT 5').all(op.code); if(rows.length){ const v=rows.reduce((s,r)=>s+(+r.speed||0),0)/rows.length; if(v>1) sp=v; } }catch(e){}   // 2026-12-13: track_points.speed كم/س أصلاً (track.js بيحوّل م/ث) — كان تحويل مزدوج
  const basis=sp?('gps_speed '+Math.round(sp)):'default 55';
  const speed=sp||55;
  return {remaining_km:km, eta_minutes:Math.round(km/speed*60), speed_kmh:Math.round(speed), basis};
}
function stateOf(op, partner, times){
  if (String(op.settled||'')==='نعم' || op.status==='مقفلة مالياً') return 'settled';
  if (op.status==='تم التسليم') return 'delivered_unsettled';
  if (String((partner&&partner.account_status)||'')==='موقوف') return 'suspended';
  const t=times||stageTimes(op.code);
  const freeL=+setv('det_free_hours_load',6), freeU=+setv('det_free_hours_unload',6);
  const lh=hrs(t.load_arrived,t.load_done), uh=hrs(t.unload_arrived, t.delivered||op.delivery_date);
  if (op.det_kind) return 'detention';
  if (t.load_arrived && !t.load_done && lh!=null && lh>freeL) return 'detention';
  if (t.unload_arrived && !(t.delivered||op.delivery_date) && uh!=null && uh>freeU) return 'detention';
  if (t.load_arrived && !t.load_done) return 'loading';
  if (op.status==='تم التحميل' || op.status==='في الطريق') return 'to_unload';
  return 'heading_to_load';
}
function settlementOf(c, supplier){ if(!supplier) return null; const ops=(c.R.operations||[]).filter(o=>String(o.supplier||'')===String(supplier)); const open=ops.some(o=>(o.status==='تم التسليم'||o.status==='مقفلة مالياً') && String(o.settled||'')!=='نعم'); return open?'لسه':'اتحاسب'; }
function timeline(op){
  const out=[];
  try{ for(const r of D.db.prepare('SELECT stage,event_at,recorded_at,by_user,by_role,reason,approx FROM op_stage_events WHERE op=? AND void=0 ORDER BY id').all(op.code))
    out.push({at:r.event_at, what:STAGE_NAME[+r.stage]||('مرحلة '+r.stage), key:'stage', params:{stage:+r.stage}, by:r.by_user||null, role:r.by_role||null, approx:!!r.approx, note:r.reason||null}); }catch(e){}
  try{ for(const r of D.db.prepare("SELECT at,user,action,detail FROM audit WHERE entity='operations' AND code=? ORDER BY id").all(op.code)){
    let d={}; try{ d=JSON.parse(r.detail||'{}')||{}; }catch(e){}
    if((r.action==='update'||r.action==='op_cancel') && d.status) out.push({at:r.at, what:'الحالة: '+d.status, key:'status_changed', params:{status:d.status}, by:r.user||null, role:null, approx:false, note:null});
    else if(r.action==='create') out.push({at:r.at, what:'إنشاء الرحلة', key:'created', params:{}, by:r.user||null, role:null, approx:false, note:null}); } }catch(e){}
  try{ const EV={driver_accept:'السواق قبل الرحلة',driver_reject:'السواق رفض الرحلة',owner_accept:'المالك وافق على الرحلة',owner_reject:'المالك رفض الرحلة',accept:'قبول',reject:'رفض',pod:'إثبات تسليم',close:'إقفال'};
    for(const r of require('./pflow').listFor({op:op.code, limit:50})) out.push({at:r.at, what:(EV[r.kind]||r.kind), key:'event', params:{kind:r.kind}, by:r.by_user||null, role:r.by_role||null, approx:false, note:r.note||null}); }catch(e){}
  out.sort((a,b)=>(Date.parse(a.at)||0)-(Date.parse(b.at)||0));
  return out.slice(-50);
}
function tripRow(c, op){
  const off=(c.maps.off && c.maps.off.get(op.offer)) || {};
  const t=trow(op.truck); const drv=(c.maps.drv && c.maps.drv.get(op.driver)) || {};
  const partner=prow(t.supplier || op.supplier); const times=stageTimes(op.code); const st=stateOf(op, partner, times);
  const last=lastMovement(op.code);
  const loc = last ? {lat:+last.lat, lng:+last.lng, at:last.ts||null, source:'gps', accuracy:last.acc==null?null:+last.acc}
    : (off.from_lat!=null&&off.from_lng!=null) ? {lat:+off.from_lat,lng:+off.from_lng,at:null,source:'route_start',accuracy:null}
    : (off.to_lat!=null&&off.to_lng!=null) ? {lat:+off.to_lat,lng:+off.to_lng,at:null,source:'route_end',accuracy:null} : null;
  const lh=hrs(times.load_arrived,times.load_done), uh=hrs(times.unload_arrived, times.delivered||op.delivery_date);
  const rate=rateFor(partner.code||t.supplier, t.type);
  const detWin = (times.load_arrived && !times.load_done) ? {kind:'load', hours:lh} : (times.unload_arrived && !(times.delivered||op.delivery_date)) ? {kind:'unload', hours:uh} : {kind:null, hours:null};
  return {
    trip_no: op.code, order_no: op.offer||off.code||null, track_no: off.track_no||null,
    state: {key: st, label: LABEL[st]},
    trip: {status: op.status||null, delivery_date: op.delivery_date||null, assigned_at: op.assigned_at||null,
           stages: {load_arrived_at: times.load_arrived, load_done_at: times.load_done, unload_arrived_at: times.unload_arrived, delivered_at: times.delivered}},
    truck: {code: op.truck||null, plate: t.head_plate||null, type: t.type||null, tons: t.tons==null?null:+t.tons,
            license: {exp: t.head_exp||null, start: t.license_start||null, days_left: daysLeft(t.head_exp), expired: (daysLeft(t.head_exp)!=null && daysLeft(t.head_exp)<0)},
            insurance: {exp: t.insurance_exp||null, days_left: daysLeft(t.insurance_exp), expired: (daysLeft(t.insurance_exp)!=null && daysLeft(t.insurance_exp)<0)},
            driver: {name: drv.name||null, phone: drv.phone||null, license_no: drv.license_no||null, license_class: drv.license_class||null,
                     license_exp: drv.license_exp||null, license_days_left: daysLeft(drv.license_exp), license_expired: (daysLeft(drv.license_exp)!=null && daysLeft(drv.license_exp)<0)}},
    partner: {code: partner.code||t.supplier||null, name: partner.name||null, account_status: partner.account_status||'نشط',
              account_status_reason: partner.account_status_reason||null, account_status_at: partner.account_status_at||null,
              settlement: settlementOf(c, partner.code||t.supplier),
              settlement_label: require('./dzlabels').ar(settlementOf(c, partner.code||t.supplier))},
    last_location: loc,
    movement: {last_seen_at: last?last.ts:null, stale_hours: last?Math.round((hrs(last.ts)||0)*10)/10:null, stopped: (last && (hrs(last.ts)||0) > 3),
               moving: !!(last && (hrs(last.ts)||0) < 0.25 && (+last.speed||0) > 1), speed_kmh: (last && last.speed!=null) ? Math.round(+last.speed) : null},   // 2026-12-13: حركة صريحة + سرعة كم/س للخريطة
    path_points: pathCount(op.code),
    route: remaining(op, off, last),
    detention: Object.assign({window: detWin.kind}, detCost(detWin.hours, rate)),
    odometer: (function(){ const s=(op.odo_start==null?null:+op.odo_start), e=(op.odo_end==null?null:+op.odo_end); const km=(s!=null&&e!=null&&e>=s)?Math.round((e-s)*10)/10:null; const g=(op.gps_km==null?null:+op.gps_km); const dev=(km!=null&&g!=null&&g>0)?Math.round(Math.abs(km-g)/g*1000)/10:null; return {start:s, end:e, km:km, gps_km:g, flag:op.odo_flag||null, deviation_pct:dev}; })(),
    settled: {is: (String(op.settled||'')==='نعم' || op.status==='مقفلة مالياً'), at: op.settled_at||null, by: op.settled_by||null, note: (op.status==='تم التسليم' && String(op.settled||'')!=='نعم') ? 'اتسلم — بانتظار التسوية' : null},
    timeline: timeline(op)
  };
}
function norm(s){ return String(s||'').replace(/[\s\-_]/g,'').toUpperCase(); }
async function route(ctx){
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0]==='portal' && p[1]==='fleet') {
    // PORTAL-FLEET-OWNER (٣١ ديسمبر ٢٠٢٦): مالك العربية كان بياخد ٤٠٣ «الشاشة لحسابات العملاء»
    // وهو بيفتح يشوف عربياته — ده جوهر شغله. البوابة بقت تفتح للعميل على نقلاته وللمالك/الوكيل
    // على عربياته، بنفس مصادر الربط اللي البوليصة بتستخدمها (trucks.supplier + truck_owner_links + truck_agent_links).
    const party=D.getRow('parties', u.party) || {};
    const ptype=String(party.type||'').trim();
    const isClient = ptype==='عميل مباشر';
    const ownTrucks=(function(){
      const set=new Set(); const pc=String(party.code||'').trim(); if(!pc) return set;
      try { for (const t of require('./linking').ownerTruckSet(pc)) set.add(String(t)); } catch(e) {}
      try { for (const r of D.db.prepare('SELECT truck FROM truck_owner_links WHERE owner_party=? AND status=?').all(pc, 'نشط')) if (r && r.truck) set.add(String(r.truck)); } catch(e) {}
      try { for (const r of D.db.prepare('SELECT truck FROM truck_agent_links WHERE agent_party=? AND status=?').all(pc, 'نشط')) if (r && r.truck) set.add(String(r.truck)); } catch(e) {}
      try { for (const r of D.db.prepare('SELECT code FROM trucks WHERE supplier=?').all(pc)) if (r && r.code) set.add(String(r.code)); } catch(e) {}
      return set;
    })();
    if (!isClient && !ownTrucks.size) throw forbid('الشاشة لحسابات العملاء والملاك');
    if (method!=='GET') throw nf();
    const c=K.computeAll();
    const mine=(c.R.operations||[]).filter(o=> o.status!=='ملغاة' && (isClient ? o.client===party.code : ownTrucks.has(String(o.truck))));
    if (p[2]==='path') {   // 2026-12-13: نقاط خط السير لرحلة (GET /api/portal/fleet/path?trip=OP-...&points=100&hours=2)
      const trip=String(url.searchParams.get('trip')||url.searchParams.get('code')||'').trim();
      if(!trip) throw bad('اكتب رقم الرحلة أو اللوحة');
      const o=mine.find(x=>norm(x.code)===norm(trip)||norm(x.truck)===norm(trip));
      if(!o) throw nf('الرحلة ليست على حسابك');
      const pts=pathOf(o.code, url.searchParams.get('points'), url.searchParams.get('hours'));
      return send(res,200,{ok:true,trip:o.code,truck:o.truck||null,count:pts.length,points:pts,generated_at:new Date().toISOString()}), true;
    }
    if (p[2]==='search') {
      const q=norm(url.searchParams.get('q')); if(!q) throw bad('اكتب رقم التتبع أو رقم الطلب أو الرحلة أو اللوحة');
      const hits=mine.filter(o=>{ const off=(c.maps.off&&c.maps.off.get(o.offer))||{}; const t=trow(o.truck);
        return norm(off.track_no)===q||norm(o.offer)===q||norm(o.code)===q||norm(t.head_plate)===q||norm(off.track_no).includes(q)||norm(t.head_plate).includes(q); });
      return send(res,200,{ok:true,generated_at:new Date().toISOString(),query:url.searchParams.get('q'),results:hits.slice(0,50).map(o=>tripRow(c,o))}), true;
    }
    const list=mine.filter(o=>o.truck).slice(0,200).map(o=>tripRow(c,o));
    const groups=GROUPS.map(([key,label])=>({key,label,trucks:list.filter(x=>x.state.key===key)}));
    const counts={}; for(const [key] of GROUPS) counts[key]=groups.find(g=>g.key===key).trucks.length; counts.total=list.length;
    return send(res,200,{ok:true,generated_at:new Date().toISOString(),counts,groups,trucks:list}), true;
  }
  if (p[0]==='staff' && p[1]==='detention-rate') {   // ضبط سعر التعتيق لكل شريك أو نوع عربية
    if (!STAFF.includes(u.role)) throw forbid('ضبط الأسعار للعمليات والإدارة');
    if (method==='GET') return send(res,200,{ok:true,rates:D.db.prepare('SELECT scope,ref,per_block,block_hours,currency,free_hours,bearer,note,updated_at FROM detention_rates ORDER BY scope,ref').all()}), true;
    if (method!=='POST') throw nf();
    const b=await readBody(req, 4000); const scope=String(b.scope||'').trim(); const ref=String(b.ref||'').trim();
    if(!['partner','truck_type','global'].includes(scope)) throw bad('النطاق: partner أو truck_type أو global');
    if(scope!=='global' && !ref) throw bad('حدد الشريك أو نوع العربية');
    const now=D.now();
    D.db.prepare('INSERT INTO detention_rates(scope,ref,per_block,block_hours,currency,free_hours,bearer,note,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(scope,ref) DO UPDATE SET per_block=excluded.per_block,block_hours=excluded.block_hours,currency=excluded.currency,free_hours=excluded.free_hours,bearer=excluded.bearer,note=excluded.note,updated_at=excluded.updated_at,updated_by=excluded.updated_by')
      .run(scope, ref||'*', +b.per_block||0, +b.block_hours||6, String(b.currency||'EGP'), b.free_hours==null?null:+b.free_hours, String(b.bearer||'العميل'), String(b.note||'').slice(0,200), now, u.username, now, u.username);
    D.audit(u.username,'detention_rate_set','detention_rates',(scope+':'+(ref||'*')),{per_block:+b.per_block||0});
    return send(res,200,{ok:true}), true;
  }
  return false;
}
module.exports = { route, stateOf, tripRow, detCost, rateFor, GROUPS, stageTimes };
