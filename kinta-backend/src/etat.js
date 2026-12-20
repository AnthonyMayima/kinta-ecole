'use strict';

/* Lecture et modification de l'état de l'école côté serveur.
   L'état est un gros texte JSON : il est relu seulement quand sa version change.
   ATTENTION : l'objet rendu par etatEcole est partagé, ne jamais le modifier. */
const { v4: uuidv4 } = require('uuid');
const { get, all, run } = require('../database/schema');
const ECOLE = require('../../assets/js/ecole-core');

const PUB = 'PUB-';                       // école publiée sur un serveur en ligne : « PUB-CODE »
const memoire = new Map();                // id → { version, state }
function etatEcole(id){
  const enLigne = String(id || '').startsWith(PUB), cle = enLigne ? id.slice(PUB.length) : id;
  const ligne = enLigne ? get('SELECT maj_le AS version FROM parents_publications WHERE code_ecole=?', [cle]) : get('SELECT version FROM app_state WHERE boutique_id=?', [cle]);
  if (!ligne){ memoire.delete(id); return null; }
  const garde = memoire.get(id);
  if (garde && garde.version === ligne.version) return garde.state;
  const row = enLigne ? get('SELECT data FROM parents_publications WHERE code_ecole=?', [cle]) : get('SELECT data FROM app_state WHERE boutique_id=?', [cle]);
  let state = null;
  try { state = JSON.parse(row.data); if (enLigne) state = state.etat || null; } catch (_) { state = null; }
  memoire.set(id, { version: ligne.version, state });
  return state;
}
// À appeler quand l'état est remplacé sans passer par le numéro de version.
const oublier = id => memoire.delete(id);
// École à partir du code donné aux familles : d'abord ce serveur, puis les écoles publiées en ligne.
function ecoleParCode(codeEcole){
  const code = String(codeEcole || '').trim().toUpperCase();
  if (!code) return null;
  for (const { boutique_id } of all('SELECT boutique_id FROM app_state')){
    const state = etatEcole(boutique_id);
    if (String(state?.reglagesEcole?.codeEcole || '').toUpperCase() === code) return { boutiqueId: boutique_id, state, enLigne: false };
  }
  const state = etatEcole(PUB + code);
  return state ? { boutiqueId: PUB + code, state, enLigne: true } : null;
}
/* Modification par le serveur (paiement en ligne). À appeler dans une transaction.
   La version avance : les navigateurs ouverts réunissent ce changement avec leur saisie. */
function modifierEtat(boutiqueId, action, modifier){
  const row = get('SELECT data, version FROM app_state WHERE boutique_id=?', [boutiqueId]);
  if (!row) throw new Error('École introuvable');
  const state = JSON.parse(row.data); modifier(state);
  const incoherence = ECOLE.validerEtat(state); if (incoherence) throw new Error(incoherence);
  const version = Number(row.version) + 1;
  run("UPDATE app_state SET data=?, version=?, updated_at=datetime('now') WHERE boutique_id=?", [JSON.stringify(state), version, boutiqueId]);
  run('INSERT INTO audit_log (id,boutique_id,user_id,action,details) VALUES (?,?,?,?,?)', [uuidv4(), boutiqueId, null, action, JSON.stringify({ version })]);
}
module.exports = { PUB, etatEcole, ecoleParCode, modifierEtat, oublier };
