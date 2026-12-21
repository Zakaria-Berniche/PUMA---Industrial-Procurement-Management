import Database from 'better-sqlite3';
import dotenv from 'dotenv';
import path from 'path';
import { runMigrations } from './migrations.js';

dotenv.config({ path: '.env.local' });
dotenv.config();

const dbPath = process.env.DB_PATH || path.resolve('puma_database.sqlite');
const db = new Database(dbPath);
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

console.log(`[DB] Vérification des migrations sur : ${dbPath}`);
const result = runMigrations(db, { dbFilePath: dbPath });

if (result.applied.length === 0) {
  console.log('[DB] Base déjà à jour (aucune migration en attente).');
} else {
  if (result.backupPath) {
    console.log(`[DB] Sauvegarde pré-migration créée : ${result.backupPath}`);
  }
  for (const m of result.applied) {
    console.log(`[DB] Migration v${m.version} appliquée : ${m.name}`);
  }
}

db.close();
