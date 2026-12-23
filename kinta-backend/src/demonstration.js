'use strict';

/* École de démonstration d'un Kinta installé : « Groupe scolaire Les Lauréats », avec ses élèves fictifs.
   Elle s'ouvre depuis l'écran de connexion habituel avec les comptes connus (admin / kinta2026,
   secretaire / ecole2026…). C'est un autre serveur, avec sa propre base : elle ne voit jamais les vraies
   écoles, et ses mots de passe connus de tous n'ouvrent rien d'autre.
   Démarrée à la première demande, remise à neuf à chaque démarrage de Kinta. */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { DB_PATH } = require('../database/schema');

const PORT = Number(process.env.KINTA_PORT_DEMO) || 0;
const DOSSIER = path.join(path.dirname(DB_PATH), 'demonstration');
const MOTS_DE_PASSE = ['kinta2026', 'ecole2026'];
const active = () => PORT > 0;
let enfant = null, demarrage = null;

// Demande à la démonstration, par le module http comme dans le lanceur. Rend { status, texte }.
const demander = (chemin, corps) => new Promise((ok, non) => {
  const envoi = corps && JSON.stringify(corps);
  const r = http.request({ host: '127.0.0.1', port: PORT, path: chemin, method: envoi ? 'POST' : 'GET', timeout: 15000, headers: envoi ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(envoi) } : {} }, rep => {
    let texte = ''; rep.setEncoding('utf8').on('data', x => { texte += x; }).on('end', () => ok({ status: rep.statusCode, texte })).on('error', non);
  });
  r.on('error', non).on('timeout', () => r.destroy(new Error('Pas de réponse'))).end(envoi);
});

async function lancer(){
  fs.rmSync(DOSSIER, { recursive: true, force: true });
  fs.mkdirSync(DOSSIER, { recursive: true });
  const env = { ...process.env, PORT: String(PORT), DB_PATH: path.join(DOSSIER, 'demonstration.db'), NODE_ENV: 'production', KINTA_CLE_LOCALE: 'true',
    COMPTES_DEMO: 'true', INITIAL_ADMIN_LOGIN: 'admin', INITIAL_ADMIN_PASSWORD: 'kinta2026', MDP_FACULTATIF: 'true', KINTA_RETOUR: process.env.PORT };
  for (const k of ['JWT_SECRET', 'KINTA_PORT_DEMO', 'KINTA_INSTALLE', 'ALLOW_BOUTIQUE_REGISTRATION', 'SAUVEGARDE_DOSSIER', 'KINTA_ADMIN_PASSWORD', 'INITIAL_BOUTIQUE_NAME']) delete env[k];
  const p = enfant = spawn(process.execPath, [path.join(__dirname, 'server.js')], { cwd: path.join(__dirname, '..'), env, windowsHide: true, stdio: ['ignore', 'inherit', 'inherit'] });
  p.on('error', e => { console.error('Démonstration :', e.message); enfant = null; }).on('exit', () => { if (enfant === p) enfant = null; });
  for (let i = 0; i < 100 && enfant === p; i++){
    try { if ((await demander('/health')).status === 200 && enfant === p) return; } catch (_) {}
    await new Promise(r => setTimeout(r, 200));
  }
  arreter();
  throw new Error('La démonstration n\'a pas démarré');
}
const assurer = () => enfant && !demarrage ? Promise.resolve() : demarrage = demarrage || lancer().finally(() => { demarrage = null; });
function arreter(){ const p = enfant; enfant = null; p?.kill(); }
process.on('exit', arreter);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));

/* Connexion refusée sur les vraies écoles : est-ce un compte de démonstration ?
   Rend { port, token } ou null. */
async function connecter(login, password){
  if (!active() || !MOTS_DE_PASSE.includes(password)) return null;
  try {
    await assurer();
    const r = await demander('/api/auth/login', { login, password });
    return r.status === 200 ? { port: PORT, token: JSON.parse(r.texte).token } : null;
  } catch (e) { console.error(e.message); return null; }
}
module.exports = { active, connecter };
