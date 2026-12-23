'use strict';

/* Clé secrète qui signe les connexions.
   - JWT_SECRET, si elle est définie (serveur en ligne) ;
   - sinon, sur l'ordinateur d'une école, une clé tirée au hasard au premier démarrage et gardée à côté
     de la base : chaque école a la sienne. Elle n'est pas copiée avec les sauvegardes : après une
     restauration, une nouvelle clé est créée et chacun se reconnecte.
   En production sans JWT_SECRET, le serveur refuse de démarrer, sauf avec KINTA_CLE_LOCALE=true
   (ordinateur d'une école, jamais un hébergeur qui efface ses fichiers). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DB_PATH } = require('../database/schema');

const FICHIER = path.join(path.dirname(DB_PATH), 'cle-' + path.basename(DB_PATH, '.db') + '.txt');
const lire = () => { try { return fs.readFileSync(FICHIER, 'utf8').trim(); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; } };

function cleLocale(){
  const existante = lire();
  if (existante.length >= 64) return existante;
  const cle = crypto.randomBytes(48).toString('hex');
  fs.mkdirSync(path.dirname(FICHIER), { recursive: true });
  fs.writeFileSync(FICHIER, cle + '\n', { mode: 0o600 });
  return cle;
}
function cleSecrete(){
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && process.env.KINTA_CLE_LOCALE !== 'true') throw new Error('JWT_SECRET est obligatoire en production');
  return cleLocale();
}
module.exports = { CLE: cleSecrete(), FICHIER };
