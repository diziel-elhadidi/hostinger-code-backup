const fs=require('fs'), crypto=require('crypto');
const D=require('./db');
const TS=new Date().toISOString().replace(/[-:T]/g,'').slice(0,12);
const dir='/home/u203575446/domains/test.diziel.app/ops-data';
const bak=dir+'/app.db.bak-aihq-'+TS;
D.db.exec("VACUUM INTO '"+bak+"'"); try { require('fs').chmodSync(bak, 0o600); } catch (e) { }
const sha=crypto.createHash('sha256').update(fs.readFileSync(bak)).digest('hex');
console.log('backup', bak, fs.statSync(bak).size, 'sha256', sha);
const cols=D.db.prepare("PRAGMA table_info(agent_status)").all().map(c=>c.name);
if(cols.indexOf('state_label')<0){ D.db.exec('ALTER TABLE agent_status ADD COLUMN state_label TEXT'); console.log('ALTER: state_label added'); }
else console.log('state_label already present');
const before=D.db.prepare('SELECT count(*) c FROM agent_status').get().c;
const rows=D.db.prepare("SELECT * FROM agent_status WHERE agent_key LIKE 'agent-%'").all();
fs.writeFileSync(dir+'/agent_status-oldkeys-'+TS+'.json', JSON.stringify(rows,null,1));
console.log('deleted-rows-export', rows.length, '-> agent_status-oldkeys-'+TS+'.json');
const del=D.db.prepare("DELETE FROM agent_status WHERE agent_key LIKE 'agent-%'").run();
const after=D.db.prepare('SELECT count(*) c FROM agent_status').get().c;
const groups={};
for(const r of D.db.prepare('SELECT agent_key FROM agent_status').all()){
  const k=r.agent_key.startsWith('ag-')?'ag-':(r.agent_key.startsWith('agent-')?'agent-':'other');
  groups[k]=(groups[k]||0)+1;
}
const t=D.db.prepare('SELECT count(*) c, count(distinct agent_key) k FROM agent_todos').get();
console.log(JSON.stringify({before, deleted:del.changes, after, groups, todos:t}));
