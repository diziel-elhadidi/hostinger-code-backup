const { DatabaseSync } = require('node:sqlite');
const d = new DatabaseSync(process.env.HOME + '/ops-data/app.db');
const before = d.prepare('SELECT kind, actor, count(*) c FROM dash_events GROUP BY kind, actor ORDER BY c DESC').all();
const r = d.prepare("DELETE FROM dash_events WHERE kind IN ('owner','executor') AND actor <> 'agent-01M81FT679Y5SPGTEDGHJGT5NW' AND note IS NULL").run();
const after = d.prepare('SELECT kind, actor, count(*) c FROM dash_events GROUP BY kind, actor ORDER BY c DESC').all();
console.log(JSON.stringify({ deleted: r.changes, before, after, total: d.prepare('SELECT count(*) c FROM dash_events').get().c }, null, 1));
