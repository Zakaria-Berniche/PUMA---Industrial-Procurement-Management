import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createDatabase, ensureLocalAdmin } from './db.js';
import { createApp, validateJwtSecret } from './app.js';
import { getLdapConfig, syncLdapUsers } from './ldapService.js';
import { processEmailQueue } from './smtpService.js';
import { purgeExpiredSecurityAuditLogs } from './auditLog.js';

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
const db = createDatabase(process.env.DB_PATH);

const adminBootstrap = ensureLocalAdmin(db, {
  email: process.env.ADMIN_EMAIL || 'admin@grupopuma-dz.com',
  initialPassword: process.env.ADMIN_INITIAL_PASSWORD
});

if (adminBootstrap.createdOrReset) {
  console.log(`================================================================`);
  console.log(` Compte Admin local initialisé : ${adminBootstrap.email}`);
  if (adminBootstrap.generatedPassword) {
    console.log(` Mot de passe temporaire généré : ${adminBootstrap.generatedPassword}`);
    console.log(` IMPORTANT : changez ce mot de passe dès votre première connexion.`);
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

// Background scheduler: daily audit retention cleanup (> 12 months only, enforced by SQLite trigger)
purgeExpiredSecurityAuditLogs(db);
const auditRetentionTimer = setInterval(() => {
  try {
    const purged = purgeExpiredSecurityAuditLogs(db);
    if (purged > 0) {
      console.log(`[AUDIT] Purge de rétention (> 12 mois) : ${purged} enregistrements archivés/supprimés.`);
    }
  } catch (err) {
    console.error('[AUDIT] Erreur purge de rétention :', err instanceof Error ? err.message : err);
  }
}, 24 * 60 * 60 * 1000);
auditRetentionTimer.unref();

appInstance.app.listen(PORT, () => {
  console.log(`Puma Server listening on port ${PORT}`);
});
