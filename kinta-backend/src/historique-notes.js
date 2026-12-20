'use strict';

/* Historique des notes : qui a changé quoi, quand, ancienne et nouvelle valeur.
   La première saisie d'une évaluation tient en une ligne ; ensuite chaque note changée est notée.
   Écrit par le serveur dans la même transaction que la note : on ne peut ni l'éviter ni le modifier. */
const { v4: uuidv4 } = require('uuid');
const { run, all } = require('../database/schema');

const texte = v => v === undefined || v === null || v === '' ? null : String(v);
const remplies = ev => Object.values(ev.notes || {}).filter(v => texte(v) !== null).length;

function noterChangements(boutiqueId, avant, apres, user){
  if (avant?.annee?.id && avant.annee.id !== apres.annee?.id) return; // nouvelle année : l'ancienne est archivée
  const ajouter = (ev, action, champs = {}) => run('INSERT INTO notes_historique (id,boutique_id,annee_id,evaluation_id,eleve_id,classe_id,matiere_id,trimestre,libelle,action,ancienne,nouvelle,user_id,user_nom) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [uuidv4(), boutiqueId, apres.annee?.id || null, ev.id, champs.eleveId || null, ev.classeId || null, ev.matiereId || null, ev.trimestre || null, ev.libelle || '', action, champs.ancienne ?? null, champs.nouvelle ?? null, user.id, user.nom || user.login]);
  const anciennes = avant?.evaluations || [], parId = new Map(anciennes.map(e => [e.id, e])), gardees = new Set();
  for (const ev of apres.evaluations || []){
    const old = parId.get(ev.id); gardees.add(ev.id);
    if (!old){ ajouter(ev, 'Création', { nouvelle: remplies(ev) + ' note(s)' }); continue; }
    if (JSON.stringify(old) === JSON.stringify(ev)) continue;
    for (const [k, nom] of [['type', 'Type'], ['date', 'Date'], ['libelle', 'Titre'], ['trimestre', 'Trimestre'], ['sur', 'Barème']]) if (texte(old[k]) !== texte(ev[k])) ajouter(ev, nom, { ancienne: texte(old[k]), nouvelle: texte(ev[k]) });
    for (const eleveId of new Set([...Object.keys(old.notes || {}), ...Object.keys(ev.notes || {})])){
      const a = texte(old.notes?.[eleveId]), n = texte(ev.notes?.[eleveId]);
      if (a !== n) ajouter(ev, a === null ? 'Ajout' : n === null ? 'Suppression' : 'Modification', { eleveId, ancienne: a, nouvelle: n });
    }
  }
  // Évaluation supprimée : on garde toutes ses notes.
  for (const ev of anciennes) if (!gardees.has(ev.id)) ajouter(ev, 'Évaluation supprimée', { ancienne: JSON.stringify(ev.notes || {}) });
}
function lister(boutiqueId, { eleve, classe, evaluation, user, corrections, page } = {}){
  const ou = ['boutique_id=?'], v = [boutiqueId];
  for (const [col, x] of [['classe_id', classe], ['evaluation_id', evaluation], ['user_id', user], ['eleve_id', eleve]]) if (x){ ou.push(col + '=?'); v.push(String(x)); }
  if (corrections) ou.push("action NOT IN ('Création','Ajout')");
  const lignes = all('SELECT * FROM notes_historique WHERE ' + ou.join(' AND ') + ' ORDER BY cree_le DESC, rowid DESC LIMIT 101 OFFSET ?', [...v, Math.max(0, Math.floor(Number(page)) || 0) * 100]);
  return { lignes: lignes.slice(0, 100), suite: lignes.length > 100 };
}
module.exports = { noterChangements, lister };
