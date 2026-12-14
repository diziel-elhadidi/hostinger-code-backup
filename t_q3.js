const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db', { readOnly: true });
const rows = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
const out = rows.map(r=>{ let c=0; try{c=db.prepare(`SELECT count(*) c FROM ${r.name}`).get().c;}catch(e){} return r.name+':'+c; });
console.log(out.join('  '));
