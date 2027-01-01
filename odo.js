'use strict';
// عداد الكيلومترات (قرار محمد 2026-12-13): العداد اليدوي هو المعتمد، ومسافة GPS للمقارنة
const D = require('./db');
function hav(a,b,c,d){ const R=6371,t=x=>x*Math.PI/180; const dLat=t(c-a),dLng=t(d-b); const x=Math.sin(dLat/2)**2+Math.cos(t(a))*Math.cos(t(c))*Math.sin(dLng/2)**2; return 2*R*Math.asin(Math.sqrt(x)); }
function gpsKm(code){ try{ const pts=D.db.prepare('SELECT lat,lng,ts FROM track_points WHERE operation=? ORDER BY ts').all(code); let km=0,n=0; for(let i=1;i<pts.length;i++){ const a=pts[i-1],b=pts[i]; if(a.lat==null||b.lat==null) continue; const d=hav(+a.lat,+a.lng,+b.lat,+b.lng); if(d>0 && d<500){ km+=d; n++; } } return n>0?Math.round(km*10)/10:null; }catch(e){ return null; } }
function settle(code){
  try{
    const o=D.db.prepare('SELECT odo_start, odo_end FROM operations WHERE code=?').get(code); if(!o) return null;
    const s=o.odo_start==null?null:+o.odo_start, e=o.odo_end==null?null:+o.odo_end;
    const km=(s!=null&&e!=null&&e>=s)?Math.round((e-s)*10)/10:null;
    const g=gpsKm(code); let flag=null;
    if(km!=null && g!=null && g>0){ const dev=Math.abs(km-g)/g; if(dev>0.10) flag='review'; }
    D.db.prepare('UPDATE operations SET odo_km=?, gps_km=?, odo_flag=? WHERE code=?').run(km,g,flag,code);
    return {km,gps_km:g,flag};
  }catch(err){ console.error('odo.settle', err && err.message); return null; }
}
module.exports={ settle, gpsKm };
