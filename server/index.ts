import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createDatabase, ensureLocalAdmin } from './db.js';
import { createApp, validateJwtSecret } from './app.js';
import { getLdapConfig, syncLdapUsers } from './ldapService.js';
import { processEmailQueue } from './smtpService.js';
import { createScheduledBackup, gracefulCloseDatabase, runDatabaseMaintenance } from './maintenance.js';
import { processRecurringTasks, runBusinessAutomationSweep } from './slaScheduler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: '.env.local' });
dotenv.config();

let jwtSecret: string;
try {
  jwtSecret = validateJwtSecret(process.env.JWT_SECRET);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

const PORT = Number(process.env.PORT) || 3001;
const dbPath = process.env.DB_PATH || path.resolve('puma_database.sqlite');
const db = createDatabase(dbPath);

const adminBootstrap = ensureLocalAdmin(db, {
  email: process.env.ADMIN_EMAIL || 'admin@grupopuma-dz.com',
  initialPassword: process.env.ADMIN_INITIAL_PASSWORD
});

if (adminBootstrap.createdOrReset) {
  console.log(`================================================================`);
  console.log(` Compte Admin local initialisé : ${adminBootstrap.email}`);
  if (adminBootstrap.generatedPassword) {
    console.log(` Mot de passe temporaire généré : ${adminBootstrap.generatedPassword}`);
    console.log(` IMPORTANT : changement obligatoire à la première connexion.`);
  } else {
    console.log(` Mot de passe initialisé depuis ADMIN_INITIAL_PASSWORD.`);
  }
  console.log(`================================================================`);
}

const distPath = path.join(__dirname, '../dist');

let appInstance: ReturnType<typeof createApp>;
try {
  appInstance = createApp({ db, jwtSecret, distPath });
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

// Background scheduler: process central SMTP email queue every 30s
const emailTimer = setInterval(() => {
  processEmailQueue(db, jwtSecret).catch((err) => {
    console.error('[SMTP] Erreur file d’attente :', err instanceof Error ? err.message : err);
  });
}, 30_000);
emailTimer.unref();

// Background scheduler: check daily AD resync every hour
const ldapSyncTimer = setInterval(() => {
  const { config } = getLdapConfig(db);
  if (!config.enabled) return;
  const lastSyncMs = config.lastSyncAt ? new Date(config.lastSyncAt).getTime() : 0;
  const intervalMs = (config.syncIntervalHours || 24) * 60 * 60 * 1000;
  if (Date.now() - lastSyncMs >= intervalMs) {
    syncLdapUsers(db, jwtSecret)
      .then((res) => console.log(`[LDAP] Synchro périodique terminée :`, res))
      .catch((err) => console.error('[LDAP] Erreur synchro périodique :', err instanceof Error ? err.message : err));
  }
}, 60 * 60 * 1000);
ldapSyncTimer.unref();

// Lot 1: Initial & daily database hygiene + atomic SQLite snapshot with 14-day rotation
const retentionDays = Number(process.env.BACKUP_RETENTION_DAYS) || 14;
runDatabaseMaintenance(db);
const maintenanceTimer = setInterval(() => {
  try {
    const summary = runDatabaseMaintenance(db);
    const backup = createScheduledBackup(db, dbPath, { retentionDays });
    console.log('[DB] Maintenance quotidienne terminée :', { ...summary, backupPath: backup.backupPath, prunedBackups: backup.prunedCount });
  } catch (err) {
    console.error('[DB] Erreur maintenance quotidienne :', err instanceof Error ? err.message : err);
  }
}, 24 * 60 * 60 * 1000);
maintenanceTimer.unref();

// Run due automated/recurring operations once at startup (catch-up if server was offline)
try {
  const generatedAtBoot = processRecurringTasks(db, appInstance.sse);
  if (generatedAtBoot > 0) {
    console.log(`[AUTO-RECURRENCE] ${generatedAtBoot} opération(s) récurrente(s) générée(s) au démarrage.`);
  }
} catch (err) {
  console.error('[AUTO-RECURRENCE] Erreur rattrapage démarrage :', err instanceof Error ? err.message : err);
}

// Background scheduler: SLA business-hours escalation, automated recurring operations, third-party zombie alerts, KYC/COMEX/Budget alerts & SMTP digest (every 15 min)
const businessAutomationTimer = setInterval(() => {
  try {
    runBusinessAutomationSweep(db, appInstance.sse);
  } catch (err) {
    console.error('[SMART-WATCHER] Erreur cycle automatisation métier :', err instanceof Error ? err.message : err);
  }
}, 15 * 60 * 1000);
businessAutomationTimer.unref();

const httpServer = appInstance.app.listen(PORT, () => {
  console.log(`Puma Server listening on port ${PORT}`);
});

// Lot 1: Graceful shutdown on SIGTERM / SIGINT (closes SSE, HTTP server, checkpoints WAL & closes SQLite cleanly)
let shuttingDown = false;
const shutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[SERVER] Signal ${signal} reçu — arrêt propre en cours...`);

  clearInterval(emailTimer);
  clearInterval(ldapSyncTimer);
  clearInterval(maintenanceTimer);
  clearInterval(businessAutomationTimer);
  appInstance.sse.closeAll();

  const forceExitTimer = setTimeout(() => {
    console.error('[SERVER] Délai d’arrêt dépassé — fermeture forcée.');
    gracefulCloseDatabase(db);
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  httpServer.close(() => {
    gracefulCloseDatabase(db);
    console.log('[SERVER] Arrêt propre terminé (SQLite WAL checkpoint + fermeture OK).');
    process.exit(0);
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
