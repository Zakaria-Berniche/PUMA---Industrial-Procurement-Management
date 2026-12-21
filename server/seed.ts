import dotenv from 'dotenv';
import { createDatabase, ensureLocalAdmin } from './db.js';

dotenv.config({ path: '.env.local' });
dotenv.config();

const db = createDatabase(process.env.DB_PATH);
const email = process.env.ADMIN_EMAIL || 'admin@grupopuma-dz.com';

const result = ensureLocalAdmin(db, {
  email,
  initialPassword: process.env.ADMIN_INITIAL_PASSWORD
});

if (result.createdOrReset) {
  console.log(`Compte Admin local prêt : ${result.email}`);
  if (result.generatedPassword) {
    console.log(`Mot de passe généré (affiché une seule fois) : ${result.generatedPassword}`);
    console.log('Changez-le immédiatement depuis votre profil après connexion.');
  } else {
    console.log('Mot de passe configuré depuis la variable ADMIN_INITIAL_PASSWORD.');
  }
} else {
  console.log(`Le compte Admin local ${result.email} est déjà initialisé.`);
}
