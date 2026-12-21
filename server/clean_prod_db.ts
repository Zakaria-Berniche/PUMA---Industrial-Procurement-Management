import dotenv from 'dotenv';
import path from 'path';
import { createDatabase, ensureLocalAdmin } from './db.js';
import { createScheduledBackup, gracefulCloseDatabase, prepareCleanProductionDb } from './maintenance.js';

dotenv.config({ path: '.env.local' });
dotenv.config();

const dbPath = process.env.DB_PATH || path.resolve('puma_database.sqlite');
const adminEmail = process.env.ADMIN_EMAIL || 'admin@grupopuma-dz.com';

const db = createDatabase(dbPath);
ensureLocalAdmin(db, { email: adminEmail, initialPassword: process.env.ADMIN_INITIAL_PASSWORD });

const backup = createScheduledBackup(db, dbPath, { prefix: 'puma_pre_clean_' });
if (backup.backupPath) {
  console.log(`[DB] Sauvegarde avant assainissement : ${backup.backupPath}`);
}

const summary = prepareCleanProductionDb(db, adminEmail);
console.log('[DB] Assainissement production terminé :', summary);

gracefulCloseDatabase(db);
