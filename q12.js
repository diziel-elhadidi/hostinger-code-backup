const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync(process.env.HOME + "/domains/test.diziel.app/ops-data/app.db", { readOnly: true });
for (const r of db.prepare("SELECT id,username,name,role,party,active FROM users WHERE role=\x27portal\x27 ORDER BY id DESC LIMIT 8").all()) console.log(JSON.stringify(r));
