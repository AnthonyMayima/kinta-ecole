'use strict';

/* ════════════════════════════════════════════
   ESPACE PARENT ET ESPACE ÉLÈVE
   - Parents : code de l'école, numéro de téléphone et code imprimé par le secrétariat.
   - Élèves : code de l'école, matricule et code élève.
   - Même fonctionnement sur l'ordinateur de l'école (données en direct) et sur le serveur
     en ligne (données publiées par l'école, voir publication.js) : chacun peut écrire,
     justifier une absence, rendre un devoir ou payer depuis chez lui.
   - Les messages, justificatifs et copies rendues sont gardés hors de l'état de l'école :
     un envoi ne gêne jamais le travail en cours du secrétariat.
════════════════════════════════════════════ */
const express = require('express');
const rateLimit = require('express-rate-limit');
const { v4: uuidv4 } = require('uuid');
const { get, all, run, lireReglage } = require('../../database/schema');
const { generateToken, verifyToken, sceau } = require('../middleware/auth');
const { PUB, etatEcole, ecoleParCode } = require('../etat');
const { sha, empreinte } = require('../publication');
const fichiers = require('../fichiers');
const paiements = require('../paiements-en-ligne');
const ECOLE = require('../../../assets/js/ecole-core');
const SCOLAIRE = require('../../../assets/js/ecole-scolaire');

// Seules les connexions sont limitées : une famille connectée actualise librement son espace.
const limiteConnexion = () => rateLimit({ windowMs: 15 * 60 * 1000, max: 30, skipSuccessfulRequests: true, message: { error: 'Trop de tentatives, réessayez dans 15 min.' } });
const limiteEspace = () => rateLimit({ windowMs: 60 * 1000, max: 240, message: { error: 'Trop de requêtes.' } });
const DUREE_SESSION = '30d';
const today = () => new Date().toISOString().slice(0, 10);
const erreur = (status, message) => Object.assign(new Error(message), { status });
const envelopper = fn => async (req, res) => { try { await fn(req, res); } catch (e) { if (!e.status) console.error(e); res.status(e.status || 500).json({ error: e.status ? e.message : 'Erreur serveur' }); } };
const lireJeton = req => { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? verifyToken(h.slice(7)) : null; };

/* ── Codes d'accès ── */
// Un compte visé par dix essais faux est bloqué une heure, même si les essais viennent de partout.
const echecs = new Map();
function bloque(cle){ const x = echecs.get(cle); if (x && Date.now() - x.debut > 3600000) echecs.delete(cle); return (echecs.get(cle)?.n || 0) >= 10; }
function echec(cle){ if (echecs.size > 20000) echecs.clear(); const x = echecs.get(cle) || { n: 0, debut: Date.now() }; x.n++; echecs.set(cle, x); }
// À l'école le code est connu ; en ligne on ne garde que son empreinte scellée.
const bonCode = (acces, codeEcole, id, saisi) => !!acces && (acces.code ? acces.code === saisi : !!acces.h && acces.h === sceau(empreinte(codeEcole, id, saisi)));
// Change avec le code : un nouveau code ferme les sessions ouvertes avec l'ancien.
const signature = acces => acces?.code ? sha(acces.code) : acces?.h || null;
function entrer(locale, codeEcole, id, saisi, acces, message){
  const cle = locale.boutiqueId + '|' + id;
  if (bloque(cle)) throw erreur(429, 'Trop d\'essais avec un mauvais code. Réessayez dans une heure ou demandez un nouveau code au secrétariat.');
  if (!bonCode(acces, codeEcole, id, saisi)){ echec(cle); throw erreur(401, message); }
  echecs.delete(cle);
}

/* ── Éléments communs aux deux espaces ── */
const lectures = (boutiqueId, dest) => all('SELECT notification_id FROM portail_lectures WHERE boutique_id=? AND destinataire=?', [boutiqueId, dest]).map(x => x.notification_id);
function marquerLues(boutiqueId, dest, ids){
  const deja = new Set(lectures(boutiqueId, dest));
  const neuves = [...new Set((Array.isArray(ids) ? ids : []).map(x => String(x).slice(0, 120)))].filter(x => !deja.has(x)).slice(0, 200);
  if (neuves.length) run('INSERT OR IGNORE INTO portail_lectures (boutique_id,destinataire,notification_id) VALUES ' + neuves.map(() => '(?,?,?)').join(','), neuves.flatMap(x => [boutiqueId, dest, x]));
}
const envoisDe = (boutiqueId, auteur) => all(`SELECT m.id,m.eleve_id,m.type,m.ref_id,m.texte,m.statut,m.reponse,m.traite_le,m.cree_le,m.note,m.corrige_id,m.corrige_nom,COALESCE(f.nom,m.fichier_nom) AS fichier_nom,f.id AS fichier_id
  FROM portail_messages m LEFT JOIN fichiers f ON f.id=m.fichier_id WHERE m.boutique_id=? AND m.auteur=? ORDER BY m.cree_le DESC LIMIT 60`, [boutiqueId, auteur]);
const commun = s => ({ enLigne: s.boutiqueId.startsWith(PUB), publieLe: s.boutiqueId.startsWith(PUB) ? lireReglage(s.boutiqueId, 'publie_le', null) : new Date().toISOString(), lues: lectures(s.boutiqueId, s.auteur), envois: envoisDe(s.boutiqueId, s.auteur) });
const garderMessage = (s, m) => run('INSERT INTO portail_messages (id,boutique_id,auteur,auteur_nom,eleve_id,type,ref_id,texte,fichier_id,fichier_nom) VALUES (?,?,?,?,?,?,?,?,?,?)', [uuidv4(), s.boutiqueId, s.auteur, m.nom, m.eleveId, m.type, m.refId || null, m.texte, m.fichier?.id || null, m.fichier?.nom || null]);
// Un élève (ou un parent) télécharge les documents publiés pour sa classe, les communications qui
// le concernent, ses propres envois et ses copies corrigées.
function telechargement(req, res, s, eleves, public_){
  const id = req.params.id, publie = (s.state.ressources || []).some(r => r.fichier?.id === id && (r.classeIds || []).some(c => eleves.some(e => e.classeId === c)))
    || (s.state.notifications || []).some(n => n.fichier?.id === id && eleves.some(e => SCOLAIRE.communicationPour(n, e, public_)))
    || !!get("SELECT 1 AS ok FROM portail_messages WHERE boutique_id=? AND auteur=? AND corrige_id=?", [s.boutiqueId, s.auteur, id]), f = fichiers.infos(s.boutiqueId, req.params.id);
  if (!f || (!publie && f.auteur !== s.auteur)) return res.status(404).json({ error: publie ? 'Document bientôt disponible : l\'école est en train de l\'envoyer' : 'Document introuvable' });
  fichiers.envoyer(res, f);
}

function createRouter(){
  const router = express.Router();
  router.post('/connexion', limiteConnexion(), envelopper((req, res) => {
    const codeEcole = String(req.body?.codeEcole || '').trim().toUpperCase(), code = String(req.body?.code || '').trim(), tel = SCOLAIRE.telCle(req.body?.tel);
    if (!codeEcole || !tel || !code) throw erreur(400, 'Code de l\'école, téléphone et code parent requis');
    const locale = ecoleParCode(codeEcole);
    if (!locale) throw erreur(404, 'École inconnue. Vérifiez le code de l\'école.');
    const acces = locale.state.codesParents?.[tel];
    entrer(locale, codeEcole, tel, code, acces, 'Numéro ou code incorrect');
    res.json({ token: generateToken({ parent: true, boutiqueId: locale.boutiqueId, tel, ch: signature(acces) }, DUREE_SESSION) });
  }));
  router.use(limiteEspace());
  function session(req){
    const p = lireJeton(req); if (!p?.parent || !p.boutiqueId) throw erreur(401, 'Session expirée — reconnectez-vous');
    const state = etatEcole(p.boutiqueId), sig = signature(state?.codesParents?.[p.tel]);
    if (!sig || sig !== p.ch) throw erreur(401, 'Accès retiré par l\'école');
    const enfants = ECOLE.elevesActifs(state).filter(e => (e.parents || []).some(x => [x.tel, x.tel2].some(t => SCOLAIRE.telCle(t) === p.tel)));
    return { boutiqueId: p.boutiqueId, tel: p.tel, state, enfants, auteur: 'P:' + p.tel };
  }
  const enfantDe = (s, id) => { const e = s.enfants.find(x => x.id === id); if (!e) throw erreur(400, 'Envoi invalide'); return e; };
  router.get('/espace', envelopper((req, res) => {
    const s = session(req), vue = SCOLAIRE.vueParents(s.state, today(), s.tel);
    res.json({ ecole: vue.ecole, calendrier: vue.calendrier, famille: vue.familles[s.tel] || { enfants: [] }, actions: true, ...commun(s), paiement: paiements.disponibles(s.boutiqueId), paiementsEnLigne: paiements.deLAuteur(s.boutiqueId, s.auteur) });
  }));
  router.post('/lu', envelopper((req, res) => { const s = session(req); marquerLues(s.boutiqueId, s.auteur, req.body?.ids); res.json({ success: true }); }));
  const TYPES_ENVOI = ['message', 'rendezvous', 'justificatif', 'reponse', 'absence', 'document'];
  // Document demandé au secrétariat (attestation…) : refId = sorte de document.
  const DOCUMENTS = ['inscription', 'frequentation', 'radiation', 'releve', 'duplicata', 'autre'];
  router.post('/messages', envelopper((req, res) => {
    const s = session(req), { type, eleveId, refId, fichier } = req.body || {}, texte = String(req.body?.texte || '').trim().slice(0, 2000), enfant = enfantDe(s, eleveId);
    if (!TYPES_ENVOI.includes(type)) throw erreur(400, 'Envoi invalide');
    if (!texte && !fichier) throw erreur(400, 'Écrivez un message ou joignez un document');
    if (type === 'justificatif' && !(s.state.absences || []).some(a => a.id === refId && a.eleveId === enfant.id)) throw erreur(400, 'Absence introuvable');
    if (type === 'reponse' && !(s.state.convocations || []).some(c => c.id === refId && c.eleveId === enfant.id)) throw erreur(400, 'Convocation introuvable');
    // Absence prévue : « du|au ».
    if (type === 'document' && !DOCUMENTS.includes(refId)) throw erreur(400, 'Choisissez le document demandé');
    if (type === 'absence'){ const m = /^(\d{4}-\d{2}-\d{2})\|(\d{4}-\d{2}-\d{2})$/.exec(String(refId || '')); if (!m || m[2] < m[1] || m[2] < today()) throw erreur(400, 'Vérifiez les dates de l\'absence'); }
    if (Number(get("SELECT COUNT(*) n FROM portail_messages WHERE boutique_id=? AND auteur=? AND cree_le>datetime('now','-1 day')", [s.boutiqueId, s.auteur])?.n) >= 30) throw erreur(429, 'Trop d\'envois aujourd\'hui. Appelez le secrétariat.');
    const f = fichier ? fichiers.enregistrer(s.boutiqueId, fichier, 'portail', s.auteur) : null;
    const parent = (enfant.parents || []).find(x => [x.tel, x.tel2].some(t => SCOLAIRE.telCle(t) === s.tel));
    garderMessage(s, { nom: parent?.nom || '', eleveId: enfant.id, type, refId, texte, fichier: f });
    res.json({ success: true });
  }));
  router.post('/paiements', envelopper(async (req, res) => {
    const s = session(req), e = enfantDe(s, req.body?.eleveId);
    res.json({ paiement: paiements.pourParent(await paiements.demander(s.boutiqueId, s.auteur, e, req.body || {})) });
  }));
  router.get('/paiements/:id', envelopper(async (req, res) => {
    const s = session(req), p = get('SELECT auteur,boutique_id FROM paiements_portail WHERE id=?', [req.params.id]);
    if (!p || p.auteur !== s.auteur || p.boutique_id !== s.boutiqueId) throw erreur(404, 'Paiement introuvable');
    res.json({ paiement: paiements.pourParent(await paiements.verifier(req.params.id)) });
  }));
  router.get('/fichiers/:id', envelopper((req, res) => { const s = session(req); telechargement(req, res, s, s.enfants, 'parents'); }));
  return router;
}

/* ── ESPACE ÉLÈVE : de la 4e à la Terminale ── */
const HORS_NIVEAU = 'L\'espace élève est réservé aux classes de la 4e à la Terminale. Tes parents peuvent tout suivre dans l\'espace parents.';
function createElevesRouter(){
  const router = express.Router();
  router.post('/connexion', limiteConnexion(), envelopper((req, res) => {
    const codeEcole = String(req.body?.codeEcole || '').trim().toUpperCase(), matricule = String(req.body?.matricule || '').trim().toUpperCase(), code = String(req.body?.code || '').trim();
    if (!matricule || !code || !codeEcole) throw erreur(400, 'Code de l\'école, matricule et code élève requis');
    const locale = ecoleParCode(codeEcole);
    if (!locale) throw erreur(404, 'École inconnue. Vérifie le code de l\'école.');
    const e = ECOLE.elevesActifs(locale.state).find(x => String(x.matricule || '').toUpperCase() === matricule), acces = e && locale.state.codesEleves?.[e.id];
    entrer(locale, codeEcole, e?.id || matricule, code, acces, 'Matricule ou code incorrect');
    if (!ECOLE.espaceEleve(locale.state, e)) throw erreur(403, HORS_NIVEAU);
    res.json({ token: generateToken({ eleve: true, boutiqueId: locale.boutiqueId, eleveId: e.id, ch: signature(acces) }, DUREE_SESSION) });
  }));
  router.use(limiteEspace());
  function session(req){
    const p = lireJeton(req); if (!p?.eleve) throw erreur(401, 'Session expirée — reconnecte-toi');
    const state = etatEcole(p.boutiqueId), sig = signature(state?.codesEleves?.[p.eleveId]), eleve = state && ECOLE.elevesActifs(state).find(e => e.id === p.eleveId);
    if (!eleve || !sig || sig !== p.ch) throw erreur(401, 'Accès retiré par l\'école');
    if (!ECOLE.espaceEleve(state, eleve)) throw erreur(401, HORS_NIVEAU);
    return { boutiqueId: p.boutiqueId, state, eleve, auteur: 'E:' + p.eleveId };
  }
  router.get('/espace', envelopper((req, res) => {
    const s = session(req), vue = SCOLAIRE.vueEleve(s.state, s.eleve.id, today()), c = commun(s);
    // Copies corrigées : une notification chacune.
    for (const m of c.envois) if (m.type === 'rendu' && m.statut === 'Corrigé'){ const r = (s.state.ressources || []).find(x => x.id === m.ref_id); if (r) vue.eleve.notifications.push({ id: 'COR-' + m.id, type: 'correction', date: String(m.traite_le || '').slice(0, 10), titre: 'Devoir corrigé : ' + r.titre, texte: (m.note ? 'Note : ' + String(m.note).replace('.', ',') + '/20. ' : '') + (m.reponse || ''), lien: { page: 'matiere', matiereId: r.matiereId, ressourceId: r.id } }); }
    vue.eleve.notifications.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    res.json({ ...vue, ...c });
  }));
  router.post('/lu', envelopper((req, res) => { const s = session(req); marquerLues(s.boutiqueId, s.auteur, req.body?.ids); res.json({ success: true }); }));
  // Copie rendue : un nouvel envoi remplace le précédent tant que la date limite n'est pas passée.
  router.post('/rendus', envelopper((req, res) => {
    const s = session(req), r = (s.state.ressources || []).find(x => x.id === req.body?.ressourceId && (x.classeIds || []).includes(s.eleve.classeId));
    if (!r || !r.rendu) throw erreur(400, 'Ce travail ne se rend pas en ligne');
    if (r.dateLimite && today() > r.dateLimite) throw erreur(400, 'La date limite est passée. Vois avec ton professeur.');
    if (!req.body?.fichier) throw erreur(400, 'Joins ton travail');
    if (get("SELECT 1 AS ok FROM portail_messages WHERE boutique_id=? AND auteur=? AND type='rendu' AND ref_id=? AND statut='Corrigé'", [s.boutiqueId, s.auteur, r.id])) throw erreur(400, 'Ton professeur a déjà corrigé cette copie.');
    const f = fichiers.enregistrer(s.boutiqueId, req.body.fichier, 'rendu', s.auteur);
    for (const old of all("SELECT id,fichier_id FROM portail_messages WHERE boutique_id=? AND auteur=? AND type='rendu' AND ref_id=?", [s.boutiqueId, s.auteur, r.id])){ if (old.fichier_id) fichiers.supprimer(s.boutiqueId, old.fichier_id); run('DELETE FROM portail_messages WHERE id=?', [old.id]); }
    garderMessage(s, { nom: s.eleve.prenom + ' ' + s.eleve.nom, eleveId: s.eleve.id, type: 'rendu', refId: r.id, texte: String(req.body?.texte || '').trim().slice(0, 1000), fichier: f });
    res.json({ success: true });
  }));
  router.get('/fichiers/:id', envelopper((req, res) => { const s = session(req); telechargement(req, res, s, [s.eleve], 'eleves'); }));
  return router;
}

module.exports = { createRouter, createElevesRouter };
