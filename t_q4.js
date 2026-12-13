const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DATA_DIR + '/app.db', { readOnly: true });
console.log('[operations]', db.prepare("PRAGMA table_info(operations)").all().map(c=>c.name).join(','));
console.log('\nROW:', JSON.stringify(db.prepare("SELECT * FROM operations").all(), null, 0).slice(0,1500));
console.log('\n[dev_defects]', db.prepare("PRAGMA table_info(dev_defects)").all().map(c=>c.name).join(','));
