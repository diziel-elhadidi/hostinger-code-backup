const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db', { readOnly: true });
console.log('[offers]', db.prepare("PRAGMA table_info(offers)").all().map(c=>c.name).join(','));
console.log(JSON.stringify(db.prepare("SELECT * FROM offers").all()).slice(0,900));
