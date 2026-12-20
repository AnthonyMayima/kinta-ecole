'use strict';

/* Remet une sauvegarde en place. Le serveur Kinta doit être arrêté.
   node outils/restaurer.js "E:\Kinta-Sauvegardes\2026-12-20_18h00.db" [base à remplacer]
   Sans fichier indiqué : liste les sauvegardes du dossier donné.
   La base actuelle n'est jamais effacée : elle est renommée à côté. */
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

async function restaurer(source, base){
  if (!fs.existsSync(source)) throw new Error('Introuvable : ' + source);
  if (fs.statSync(source).isDirectory()){
    const d = fs.existsSync(path.join(source, 'Kinta-Sauvegardes')) ? path.join(source, 'Kinta-Sauvegardes') : source;
    const l = fs.readdirSync(d).filter(f => f.endsWith('.db')).sort();
    if (!l.length) throw new Error('Aucune sauvegarde dans ' + d);
    source = path.join(d, l[l.length - 1]);
    console.log('Sauvegarde la plus récente : ' + source);
  }
  // La sauvegarde est ouverte et contrôlée avant de toucher à la base actuelle.
  const SQL = await initSqlJs(), db = new SQL.Database(fs.readFileSync(source));
  const ecoles = db.exec('SELECT nom FROM boutiques')[0]?.values.map(x => x[0]) || [], ok = db.exec('PRAGMA integrity_check')[0].values[0][0];
  db.close();
  if (ok !== 'ok' || !ecoles.length) throw new Error('Cette sauvegarde est abîmée : essayez la précédente');
  const marque = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'), copier = (a, b) => fs.cpSync(a, b, { recursive: true, force: true });
  if (fs.existsSync(base)){ const garde = base.replace(/\.db$/, '') + '-avant-restauration-' + marque + '.db'; fs.renameSync(base, garde); console.log('Ancienne base gardée : ' + garde); }
  fs.mkdirSync(path.dirname(base), { recursive: true });
  fs.copyFileSync(source, base);
  const documents = path.join(path.dirname(source), 'fichiers');
  if (fs.existsSync(documents)) copier(documents, path.join(path.dirname(base), 'fichiers-' + path.basename(base, '.db')));
  console.log('Restauré : ' + ecoles.join(', ') + '\nVous pouvez redémarrer Kinta École.');
}
module.exports = { restaurer };
if (require.main === module){
  const [source, base] = process.argv.slice(2);
  if (!source){ console.log('Indiquez la sauvegarde, par exemple : node outils/restaurer.js "E:\\"'); process.exit(1); }
  restaurer(source, path.resolve(base || process.env.DB_PATH || path.join(__dirname, '../database/kinta.db'))).catch(e => { console.error(e.message); process.exit(1); });
}
