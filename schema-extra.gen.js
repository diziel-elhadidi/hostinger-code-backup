const {DatabaseSync}=require('node:sqlite'); const fs=require('fs');
const d=new DatabaseSync(process.env.HOME+'/ops-data/app.db',{readOnly:true});
const clean=new DatabaseSync('/tmp/cleandb2/app.db',{readOnly:true});
const pT=new Map(d.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r=>[r.name,r.sql]));
const cT=new Set(clean.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
const pI=d.prepare("SELECT name,tbl_name,sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL").all();
const cI=new Set(clean.prepare("SELECT name FROM sqlite_master WHERE type='index'").all().map(r=>r.name));

const tables=[];
for(const [n,sql] of pT){ if(cT.has(n)||!sql) continue;
  tables.push(sql.replace(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?/i,'CREATE TABLE IF NOT EXISTS ')); }

const cols=[];
for(const [n] of pT){ if(!cT.has(n)) continue;
  const pCols=d.prepare('PRAGMA table_info("'+n+'")').all();
  const cCols=new Set(clean.prepare('PRAGMA table_info("'+n+'")').all().map(r=>r.name));
  for(const c of pCols){ if(cCols.has(c.name)) continue;
    let def=String(c.type||'').trim()||'TEXT';
    if(c.dflt_value!==null&&c.dflt_value!==undefined) def+=' DEFAULT '+c.dflt_value;
    cols.push([n,c.name,def]); } }

const idx=[];
for(const r of pI){ if(cI.has(r.name)||!r.sql) continue;
  idx.push([r.tbl_name, r.sql.replace(/^CREATE\s+(UNIQUE\s+)?INDEX\s+(?:IF NOT EXISTS\s+)?/i,function(m,u){return 'CREATE '+(u||'')+'INDEX IF NOT EXISTS ';})]); }

const head='// schema-extra.js — مولّد آليًا 2026-12-11 من sqlite_master/PRAGMA على قاعدة برود\n'
 +'// الهدف: قاعدة جديدة من الكود تطلع بنفس بنية برود بالحرف (جداول + أعمدة + فهارس).\n'
 +'// آمن على برود: كل الجداول IF NOT EXISTS، والأعمدة والفهارس بتتفحص قبل التنفيذ.\n'
 +'const TABLES='+JSON.stringify(tables)+';\n'
 +'const COLS='+JSON.stringify(cols)+';\n'
 +'const IDX='+JSON.stringify(idx)+';\n';
const body = `module.exports=function(db){
  const hasTbl=(t)=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
  for(const s of TABLES) db.exec(s);
  for(const [t,c,def] of COLS){ if(!hasTbl(t)) continue; const have=new Set(db.prepare('PRAGMA table_info("'+t+'")').all().map(function(r){return r.name;})); if(!have.has(c)) db.exec('ALTER TABLE "'+t+'" ADD COLUMN "'+c+'" '+def); }
  for(const [t,s] of IDX){ if(!hasTbl(t)) continue; db.exec(s); }
};
`;
fs.writeFileSync('/tmp/schema-extra.js',head+body);
console.log('tables:',tables.length,'cols:',cols.length,'indexes:',idx.length,'bytes:',(head+body).length);
