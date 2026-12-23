'use strict';

/* Démarre Kinta École sur l'ordinateur d'une école, sans fenêtre noire.
   lanceur.js                démarre le serveur s'il ne tourne pas, puis ouvre Kinta dans le navigateur
   lanceur.js --silencieux   pareil, sans ouvrir le navigateur (à l'ouverture de Windows)
   lanceur.js --restaurer    remet une sauvegarde en place (fenêtre visible, avec des questions)

   Les données sont dans C:\ProgramData\Kinta Ecole, séparées du programme : une mise à jour ou une
   désinstallation n'y touche pas. */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const PORT = 3210;                       // différent de 3200 et 3201, utilisés pour le développement
// PORT + 1 : école de démonstration.
const ADRESSE = 'http://localhost:' + PORT;
const BACKEND = path.join(__dirname, 'app', 'kinta-backend');
const DONNEES = process.env.KINTA_DONNEES || path.join(process.env.ProgramData || 'C:\\ProgramData', 'Kinta Ecole');
const BASE = path.join(DONNEES, 'kinta.db'), JOURNAL = path.join(DONNEES, 'journal.txt'), VERROU = path.join(DONNEES, 'demarrage.verrou');
const ENV = {
  ...process.env, PORT: String(PORT), DB_PATH: BASE, NODE_ENV: 'production', KINTA_CLE_LOCALE: 'true',
  ALLOW_BOUTIQUE_REGISTRATION: 'true', KINTA_INSTALLE: 'true', KINTA_PORT_DEMO: String(PORT + 1),
  KINTA_ESSAI_JOURS: '365', KINTA_LIMITE_UTILISATEURS: '60'
};
for (const k of ['JWT_SECRET', 'MDP_FACULTATIF', 'COMPTES_DEMO', 'ALLOW_TEST_CLOCK', 'INITIAL_ADMIN_PASSWORD', 'KINTA_ADMIN_PASSWORD']) delete ENV[k];

const attendre = ms => new Promise(r => setTimeout(r, ms));
function repond(){
  return new Promise(resolve => {
    const r = http.get({ host: '127.0.0.1', port: PORT, path: '/health', timeout: 2000 }, rep => {
      let t = ''; rep.on('data', d => { t += d; }).on('end', () => { try { resolve(/Kinta/.test(JSON.parse(t).name)); } catch (_) { resolve(false); } });
    });
    r.on('error', () => resolve(false)).on('timeout', () => r.destroy());
  });
}
// Deux serveurs sur la même base l'abîmeraient : un seul lanceur démarre le serveur, l'autre attend.
function prendreVerrou(){
  try { if (Date.now() - fs.statSync(VERROU).mtimeMs > 60000) fs.unlinkSync(VERROU); } catch (_) {}
  try { fs.writeFileSync(VERROU, String(process.pid), { flag: 'wx' }); return true; } catch (e) { if (e.code === 'EEXIST') return false; throw e; }
}
function lancerServeur(){
  try { if (fs.statSync(JOURNAL).size > 5e6) fs.renameSync(JOURNAL, JOURNAL.replace('.txt', '-ancien.txt')); } catch (_) {}
  const sortie = fs.openSync(JOURNAL, 'a');
  fs.writeSync(sortie, '\n=== Démarrage ' + new Date().toLocaleString('fr-FR') + ' ===\n');
  const p = spawn(process.execPath, [path.join('src', 'server.js')], { cwd: BACKEND, env: ENV, detached: true, windowsHide: true, stdio: ['ignore', sortie, sortie] });
  const etat = { fini: false };
  p.on('exit', () => { etat.fini = true; }).on('error', e => { etat.fini = true; fs.writeSync(sortie, e.message + '\n'); });
  p.unref();
  return etat;
}
async function demarrer(){
  if (await repond()) return true;
  fs.mkdirSync(DONNEES, { recursive: true });
  const aMoi = prendreVerrou();
  try {
    const serveur = aMoi ? lancerServeur() : { fini: false };
    for (let i = 0; i < 90 && !serveur.fini; i++){ await attendre(500); if (await repond()) return true; }
    return false;
  } finally { if (aMoi) try { fs.unlinkSync(VERROU); } catch (_) {} }
}
// rundll32 ouvre une adresse ou un fichier avec le navigateur habituel, sans fenêtre de commande.
const ouvrir = cible => spawn('rundll32.exe', ['url.dll,FileProtocolHandler', cible], { detached: true, windowsHide: true, stdio: 'ignore' }).on('error', () => {}).unref();
function pageErreur(raison){
  const p = path.join(process.env.TEMP || DONNEES, 'kinta-probleme.html');
  fs.writeFileSync(p, `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Kinta École n'a pas démarré</title>
<body style="font:18px/1.6 Segoe UI,Arial,sans-serif;max-width:640px;margin:60px auto;padding:0 20px;color:#1f2937">
<h1 style="font-size:28px">Kinta École n'a pas démarré</h1>
<p><strong>Vos données ne sont pas effacées.</strong></p>
<ol><li>Redémarrez l'ordinateur.</li><li>Double-cliquez de nouveau sur l'icône Kinta École.</li>
<li>Si cette page revient, envoyez ce fichier à la personne qui vous aide :<br><code>${JOURNAL}</code></li></ol>
<p style="color:#6b7280;font-size:15px">Détail : ${String(raison).replace(/[<&]/g, c => c === '<' ? '&lt;' : '&amp;')}</p></body></html>`);
  ouvrir(p);
}
const arreter = () => spawnSync('taskkill.exe', ['/F', '/FI', 'PID ne ' + process.pid, '/IM', path.basename(process.execPath)], { windowsHide: true });
async function restaurer(){
  const lecture = require('readline/promises').createInterface({ input: process.stdin, output: process.stdout });
  const demander = q => lecture.question(q);
  try {
    console.log('\nREMETTRE UNE SAUVEGARDE DE KINTA ÉCOLE\n\nBranchez la clé USB de sauvegarde.');
    let source = (await demander('Lettre de la clé (exemple E) : ')).trim().replace(/"/g, '');
    if (!source) return;
    if (/^[a-z]:?$/i.test(source)) source = source[0].toUpperCase() + ':\\';
    if (!/^oui$/i.test((await demander('Les données actuelles seront mises de côté et remplacées par la sauvegarde. Écrivez OUI pour continuer : ')).trim())){ console.log('Rien n\'a été changé.'); return; }
    arreter(); await attendre(1500);
    if (await repond()) throw new Error('Kinta est encore ouvert. Redémarrez l\'ordinateur puis recommencez.');
    await require(path.join(BACKEND, 'outils', 'restaurer.js')).restaurer(source, BASE);
    if (await demarrer()) ouvrir(ADRESSE);
  } catch (e) { console.error('\n' + e.message + '\nLes données actuelles n\'ont pas été effacées.'); }
  finally { await demander('\nAppuyez sur Entrée pour fermer.').catch(() => {}); lecture.close(); }
}
async function principal(){
  if (process.argv.includes('--restaurer')) return restaurer();
  const silencieux = process.argv.includes('--silencieux');
  let ok = false, raison = 'le serveur ne répond pas';
  try { ok = await demarrer(); } catch (e) { raison = e.message; }
  if (ok){ if (!silencieux) ouvrir(ADRESSE); return; }
  process.exitCode = 1;
  if (!silencieux) pageErreur(raison);
}
module.exports = { PORT, ENV };
if (require.main === module) principal();
