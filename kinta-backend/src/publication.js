'use strict';

/* ════════════════════════════════════════════
   ÉCHANGE ENTRE L'ORDINATEUR DE L'ÉCOLE ET LE SERVEUR EN LIGNE
   L'ordinateur de l'école est toujours celui qui appelle (il n'est pas joignable d'internet) :
   1. il prend ce que les familles ont envoyé en ligne (messages, justificatifs, copies,
      accusés de lecture, paiements confirmés) ;
   2. il envoie ce qui a changé : les données utiles aux familles, les réponses de l'école ;
   3. il envoie les cours et documents qui manquent en ligne.
   Ni la paie, ni les dépenses, ni les comptes du personnel ne partent en ligne. Les élèves
   dont la famille n'a pas de code y sont sans nom (leurs notes servent au calcul des rangs).
════════════════════════════════════════════ */
const express = require('express');
const crypto = require('crypto');
const zlib = require('zlib');
const { get, all, run, transaction } = require('../database/schema');
const { sceau } = require('./middleware/auth');
const { PUB, etatEcole, oublier } = require('./etat');
const fichiers = require('./fichiers');
const paiements = require('./paiements-en-ligne');
const ECOLE = require('../../assets/js/ecole-core');
const SCOLAIRE = require('../../assets/js/ecole-scolaire');

const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
// Code d'accès d'une famille ou d'un élève : seule son empreinte sort de l'école.
const empreinte = (codeEcole, id, code) => sha(String(codeEcole).toUpperCase() + '|' + id + '|' + String(code).trim());
const today = () => new Date().toISOString().slice(0, 10);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOURS_ENVOIS = '-200 days', JOURS_LECTURES = '-60 days';

function etatPublie(state){
  const codeEcole = String(state.reglagesEcole?.codeEcole || '').toUpperCase(), actifs = ECOLE.elevesActifs(state);
  const codes = (liste) => Object.fromEntries(Object.entries(liste || {}).filter(([, c]) => c?.code).map(([id, c]) => [id, { h: empreinte(codeEcole, id, c.code) }]));
  // Espace élève : de la 4e à la Terminale seulement.
  const ouverts = new Set(actifs.filter(e => ECOLE.espaceEleve(state, e)).map(e => e.id));
  const codesParents = codes(state.codesParents), codesEleves = codes(Object.fromEntries(Object.entries(state.codesEleves || {}).filter(([id]) => ouverts.has(id))));
  const telephones = e => (e.parents || []).flatMap(p => [p.tel, p.tel2]).map(SCOLAIRE.telCle).filter(Boolean);
  const vus = new Set(actifs.filter(e => codesEleves[e.id] || telephones(e).some(t => codesParents[t])).map(e => e.id));
  const de = liste => (liste || []).filter(x => vus.has(x.eleveId)), choisir = (o, cles) => Object.fromEntries(cles.filter(k => o?.[k] !== undefined).map(k => [k, o[k]]));
  const seulement = o => Object.fromEntries(Object.entries(o || {}).filter(([id]) => vus.has(id)));
  const cahierDepuis = ECOLE.addDays(today(), -60);
  return {
    settings: choisir(state.settings, ['nom', 'slogan', 'tel', 'adresse', 'ville']),
    annee: state.annee, calendrier: state.calendrier, classes: state.classes || [], matieres: state.matieres || [], programme: state.programme || {},
    affectations: state.affectations || [], emploiDuTemps: state.emploiDuTemps || [],
    reglagesEcole: choisir(state.reglagesEcole, ['codeEcole', 'calculMoyenne', 'bloquerBulletinImpaye', 'donneesFictives']),
    codesParents, codesEleves,
    eleves: actifs.map(e => vus.has(e.id) ? { ...choisir(e, ['id', 'nom', 'prenom', 'sexe', 'matricule', 'classeId', 'statut', 'derogation']), parents: (e.parents || []).map(p => choisir(p, ['nom', 'lien', 'tel', 'tel2'])) } : choisir(e, ['id', 'classeId', 'statut'])),
    charges: de(state.charges), paiements: de(state.paiements).filter(p => !p.annule),
    evaluations: (state.evaluations || []).filter(ev => ev.publiee !== false),
    conseils: Object.fromEntries(Object.entries(state.conseils || {}).filter(([, c]) => c?.publie).map(([k, c]) => [k, { ...c, decisions: seulement(c.decisions), observations: seulement(c.observations) }])),
    bulletinsMensuels: Object.fromEntries(Object.entries(state.bulletinsMensuels || {}).filter(([, b]) => b?.publie).map(([k, b]) => [k, { publie: true, publieLe: b.publieLe, observations: seulement(b.observations) }])),
    remplacements: (state.remplacements || []).filter(r => r.date >= today()).map(r => choisir(r, ['id', 'date', 'debut', 'fin', 'classeId', 'matiereId', 'absentNom', 'profNom'])),
    absences: de(state.absences).map(a => choisir(a, ['id', 'eleveId', 'classeId', 'date', 'seance', 'type', 'justifie', 'motif', 'heures'])),
    // Un incident n'est publié que s'il a été transmis aux parents ou sanctionné.
    incidents: de(state.incidents).filter(i => i.parentsInformes || (i.statut === 'Traité' && i.sanction && i.sanction !== 'Aucune')).map(i => ({ ...choisir(i, ['id', 'eleveId', 'date', 'type', 'statut', 'sanction', 'jours', 'parentsInformes']), ...(i.parentsInformes ? { description: i.description || '' } : {}) })),
    convocations: de(state.convocations).filter(c => c.statut !== 'Annulée'),
    notifications: (state.notifications || []).filter(n => (!n.eleveId || vus.has(n.eleveId)) && (n.publics || ['parents']).some(p => p !== 'professeurs')),
    ressources: state.ressources || [], cahierTextes: (state.cahierTextes || []).filter(c => c.date >= cahierDepuis || c.pourLe >= today())
  };
}
// Documents que les familles peuvent ouvrir : cours, devoirs et communications.
const fichiersPublies = s => [...(s?.ressources || []), ...(s?.notifications || [])].map(x => x.fichier?.id).filter(Boolean);
// Réponses et envois faits à l'école, pour que les familles les retrouvent aussi en ligne.
const envoisPublies = id => all(`SELECT m.id,m.auteur,m.auteur_nom,m.eleve_id,m.type,m.ref_id,m.texte,m.statut,m.reponse,m.traite_le,m.cree_le,m.note,m.corrige_id,m.corrige_nom,COALESCE(f.nom,m.fichier_nom) AS fichier_nom
  FROM portail_messages m LEFT JOIN fichiers f ON f.id=m.fichier_id WHERE m.boutique_id=? AND m.cree_le>datetime('now','${JOURS_ENVOIS}')`, [id]);
const lecturesRecentes = id => all(`SELECT destinataire,notification_id,lu_le FROM portail_lectures WHERE boutique_id=? AND lu_le>datetime('now','${JOURS_LECTURES}') LIMIT 50000`, [id]);

/* ── CÔTÉ ÉCOLE ── */
const derniereSynchro = new Map(), enCours = new Map(), envoye = new Map();
function synchroniserEcole(id, complet = false){
  if (!enCours.has(id)) enCours.set(id, echanger(id, complet).finally(() => enCours.delete(id)));
  return enCours.get(id);
}
async function echanger(id, complet){
  const r = etatEcole(id)?.reglagesEcole || {};
  if (!r.urlEnLigne || !r.codeEcole || !r.cleSynchro) throw new Error('Renseignez l\'adresse du serveur en ligne, le code de l\'école et la clé de synchronisation');
  const base = String(r.urlEnLigne).replace(/\/+$/, '') + '/api/parents-sync/' + encodeURIComponent(String(r.codeEcole).toUpperCase());
  const appel = async (methode, chemin, corps) => {
    let rep;
    const envoi = corps === undefined ? {} : { body: zlib.gzipSync(JSON.stringify(corps)), headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' } };
    try { rep = await fetch(base + chemin, { method: methode, ...envoi, headers: { ...envoi.headers, 'X-Kinta-Cle': r.cleSynchro }, signal: AbortSignal.timeout(120000), redirect: 'error' }); }
    catch (_) { throw new Error('Serveur en ligne injoignable (pas d\'internet ?)'); }
    if (rep.ok && rep.headers.get('x-kinta-fichier')) return Buffer.from(await rep.arrayBuffer());
    if (!/json/.test(rep.headers.get('content-type') || '')) throw new Error('Le serveur en ligne n\'est pas à jour ou l\'adresse est fausse');
    const d = await rep.json();
    if (!rep.ok) throw new Error(d.error || 'Erreur ' + rep.status);
    return d;
  };
  try {
    // 1. Ce que les familles ont envoyé en ligne.
    const attente = await appel('GET', '/attente'), recus = { messages: [], lectures: attente.lectures.length ? attente.lecturesJusqua : null, paiements: [] };
    for (const m of attente.messages){ if (await recevoirMessage(id, m, () => appel('GET', '/fichiers/' + m.fichier_id))) recus.messages.push(m.id); }
    if (attente.lectures.length) transaction(() => attente.lectures.forEach(l => run('INSERT OR IGNORE INTO portail_lectures (boutique_id,destinataire,notification_id,lu_le) VALUES (?,?,?,?)', [id, l.destinataire, l.notification_id, l.lu_le])));
    for (const p of attente.paiements){ const recu = await recevoirPaiement(id, p); if (recu) recus.paiements.push(recu); }
    // 2. Ce qui a changé ici, calculé après la réception : un paiement en ligne repart déjà avec son reçu.
    const etat = etatPublie(etatEcole(id)), envois = envoisPublies(id), lectures = lecturesRecentes(id), avant = complet || !attente.etat ? {} : envoye.get(id) || {};
    const h = { etat: sha(JSON.stringify(etat)), envois: sha(JSON.stringify(envois)), lectures: sha(JSON.stringify(lectures)) };
    const d = await appel('PUT', '', { hash: h.etat, recus, ...(!complet && attente.etat === h.etat ? {} : { etat }), ...(avant.envois === h.envois ? {} : { envois }), ...(avant.lectures === h.lectures ? {} : { lectures }) });
    envoye.set(id, h);
    // 3. Les documents qui manquent en ligne.
    let documents = 0, echecs = 0;
    for (const fid of d.manquants || []){
      const f = fichiers.infos(id, fid), contenu = f && fichiers.contenu(f); if (!contenu) continue;
      try { await appel('PUT', '/fichiers/' + fid, { nom: f.nom, data: 'data:;base64,' + contenu.toString('base64') }); documents++; } catch (_) { echecs++; }
    }
    const resultat = { ok: true, date: new Date().toISOString(), familles: d.familles, eleves: d.eleves, recus: recus.messages.length, paiements: recus.paiements.length, documents, documentsEnAttente: echecs };
    derniereSynchro.set(id, resultat);
    return resultat;
  } catch (e) {
    derniereSynchro.set(id, { ok: false, date: new Date().toISOString(), message: e.message });
    throw e;
  }
}
const TYPES_RECUS = ['message', 'rendezvous', 'justificatif', 'reponse', 'absence', 'rendu', 'document'];
async function recevoirMessage(id, m, lireFichier){
  if (get('SELECT id FROM portail_messages WHERE id=?', [m.id])) return true; // déjà reçu : l'accusé s'était perdu
  if (!UUID.test(m.id) || !TYPES_RECUS.includes(m.type) || !/^[PE]:/.test(m.auteur) || !(etatEcole(id).eleves || []).some(e => e.id === m.eleve_id)) return true; // sans objet ici : ne plus le proposer
  // Le professeur a déjà corrigé : la copie envoyée après ne remplace rien.
  if (m.type === 'rendu' && get("SELECT 1 AS ok FROM portail_messages WHERE boutique_id=? AND auteur=? AND type='rendu' AND ref_id=? AND statut='Corrigé'", [id, m.auteur, m.ref_id])) return true;
  if (m.fichier_id && UUID.test(m.fichier_id) && !fichiers.infos(id, m.fichier_id)){
    const contenu = await lireFichier();
    try { fichiers.recevoir(id, { id: m.fichier_id, nom: m.fichier_nom, contenu, contexte: m.type === 'rendu' ? 'rendu' : 'portail', auteur: m.auteur }); } catch (_) { m.fichier_id = null; }
  }
  if (m.type === 'rendu') for (const old of all("SELECT id,fichier_id FROM portail_messages WHERE boutique_id=? AND auteur=? AND type='rendu' AND ref_id=?", [id, m.auteur, m.ref_id])){ if (old.fichier_id) fichiers.supprimer(id, old.fichier_id); run('DELETE FROM portail_messages WHERE id=?', [old.id]); }
  run('INSERT OR IGNORE INTO portail_messages (id,boutique_id,auteur,auteur_nom,eleve_id,type,ref_id,texte,fichier_id,fichier_nom,cree_le) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [m.id, id, m.auteur, String(m.auteur_nom || '').slice(0, 120), m.eleve_id, m.type, m.ref_id || null, String(m.texte || '').slice(0, 2000), m.fichier_id || null, m.fichier_nom || null, m.cree_le]);
  return true;
}
async function recevoirPaiement(id, p){
  if (!UUID.test(p.id) || !paiements.OPERATEURS[p.operateur] || !Number.isInteger(p.montant) || p.montant <= 0) return null;
  run("INSERT OR IGNORE INTO paiements_portail (id,boutique_id,auteur,eleve_id,operateur,tel,montant,statut,ref_operateur,simulation,cree_le) VALUES (?,?,?,?,?,?,?,'Réussi',?,?,?)", [p.id, id, p.auteur, p.eleve_id, p.operateur, p.tel, p.montant, p.ref_operateur || null, p.simulation ? 1 : 0, p.cree_le]);
  const x = await paiements.verifier(p.id);
  return x && (x.recu_num || x.excedent || x.regle_par) ? { id: p.id, recu: x.recu_num || '', message: x.message || '' } : null;
}
async function synchroniserToutes(){
  for (const { boutique_id } of all('SELECT boutique_id FROM app_state')){
    const r = etatEcole(boutique_id)?.reglagesEcole;
    if (r?.urlEnLigne && r.cleSynchro) await synchroniserEcole(boutique_id).catch(() => {});
  }
}

/* ── CÔTÉ SERVEUR EN LIGNE ── */
function createSyncRouter(){
  const router = express.Router({ mergeParams: true });
  router.use('/:codeEcole', (req, res, next) => {
    if (process.env.ALLOW_PARENTS_SYNC !== 'true') return res.status(403).json({ error: 'Ce serveur n\'accepte pas les publications des écoles' });
    const code = String(req.params.codeEcole || '').toUpperCase(), cle = String(req.headers['x-kinta-cle'] || '');
    if (!/^[A-Z0-9-]{4,20}$/.test(code) || cle.length < 16) return res.status(400).json({ error: 'Code école ou clé invalide (16 caractères minimum)' });
    const existant = get('SELECT cle_hash FROM parents_publications WHERE code_ecole=?', [code]);
    if (existant && existant.cle_hash !== sha(cle)) return res.status(403).json({ error: 'Clé de synchronisation incorrecte pour cette école' });
    req.ecole = { code, id: PUB + code, cleHash: sha(cle), connue: !!existant };
    next();
  });
  router.get('/:codeEcole/attente', (req, res) => {
    const { code, id, connue } = req.ecole;
    if (!connue) return res.json({ etat: null, messages: [], lectures: [], paiements: [] });
    let pub = {}; try { pub = JSON.parse(get('SELECT data FROM parents_publications WHERE code_ecole=?', [code]).data); } catch (_) {}
    const lectures = all('SELECT destinataire,notification_id,lu_le FROM portail_lectures WHERE boutique_id=? AND transfere=0 ORDER BY lu_le LIMIT 20000', [id]);
    res.json({
      // Si le secret du serveur a changé, les codes doivent être publiés de nouveau.
      etat: pub.etat && pub.sceau === sceau('kinta') ? pub.hash : null,
      messages: all('SELECT id,auteur,auteur_nom,eleve_id,type,ref_id,texte,fichier_id,fichier_nom,cree_le FROM portail_messages WHERE boutique_id=? AND transfere=0 ORDER BY cree_le LIMIT 200', [id]),
      lectures, lecturesJusqua: lectures.length ? lectures[lectures.length - 1].lu_le : null,
      paiements: all("SELECT id,auteur,eleve_id,operateur,tel,montant,ref_operateur,simulation,cree_le FROM paiements_portail WHERE boutique_id=? AND statut='Réussi' AND transfere=0 LIMIT 200", [id])
    });
  });
  router.put('/:codeEcole', (req, res) => {
    const { code, id, cleHash, connue } = req.ecole, { etat, hash, envois, lectures, recus } = req.body || {};
    if (etat !== undefined && (!etat || typeof etat !== 'object' || !Array.isArray(etat.eleves) || typeof etat.codesParents !== 'object' || String(etat.reglagesEcole?.codeEcole || '').toUpperCase() !== code)) return res.status(400).json({ error: 'Publication invalide' });
    if (!connue && !etat) return res.status(400).json({ error: 'Publication invalide' });
    transaction(() => {
      for (const m of recus?.messages || []) run('UPDATE portail_messages SET transfere=1 WHERE id=? AND boutique_id=?', [m, id]);
      if (recus?.lectures) run('UPDATE portail_lectures SET transfere=1 WHERE boutique_id=? AND lu_le<=?', [id, recus.lectures]);
      for (const p of recus?.paiements || []) run('UPDATE paiements_portail SET transfere=1,recu_num=?,message=?,regle_par=CASE WHEN ? THEN regle_par ELSE \'École\' END WHERE id=? AND boutique_id=?', [p.recu || null, p.message || null, p.recu ? 1 : 0, p.id, id]);
      if (Array.isArray(envois)){
        // Ce que l'école connaît fait foi ; ce qu'elle n'a pas encore reçu est gardé.
        const gardes = new Set(envois.map(e => e.id)), attente = all('SELECT id,auteur,ref_id,type FROM portail_messages WHERE boutique_id=? AND transfere=0', [id]);
        for (const m of all('SELECT id,fichier_id,corrige_id FROM portail_messages WHERE boutique_id=? AND transfere=1', [id])) if (!gardes.has(m.id)){ for (const f of [m.fichier_id, m.corrige_id]) if (f) fichiers.supprimer(id, f); run('DELETE FROM portail_messages WHERE id=?', [m.id]); }
        for (const e of envois){
          if (e.type === 'rendu' && attente.some(a => a.type === 'rendu' && a.auteur === e.auteur && a.ref_id === e.ref_id)) continue; // une copie plus récente attend
          run(`INSERT INTO portail_messages (id,boutique_id,auteur,auteur_nom,eleve_id,type,ref_id,texte,fichier_nom,statut,reponse,traite_le,cree_le,note,corrige_id,corrige_nom,transfere) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)
            ON CONFLICT(id) DO UPDATE SET statut=excluded.statut,reponse=excluded.reponse,traite_le=excluded.traite_le,note=excluded.note,corrige_id=excluded.corrige_id,corrige_nom=excluded.corrige_nom,transfere=1`, [e.id, id, e.auteur, e.auteur_nom || null, e.eleve_id, e.type, e.ref_id || null, e.texte || null, e.fichier_nom || null, e.statut, e.reponse || null, e.traite_le || null, e.cree_le, e.note || null, UUID.test(e.corrige_id || '') ? e.corrige_id : null, e.corrige_nom || null]);
        }
      }
      for (const l of Array.isArray(lectures) ? lectures : []) run('INSERT OR IGNORE INTO portail_lectures (boutique_id,destinataire,notification_id,lu_le,transfere) VALUES (?,?,?,?,1)', [id, l.destinataire, l.notification_id, l.lu_le]);
      const maintenant = new Date().toISOString();
      if (etat){
        // Les empreintes reçues sont scellées avec le secret du serveur : une copie de la base seule ne suffit pas à retrouver les codes.
        for (const liste of [etat.codesParents, etat.codesEleves || {}]) for (const c of Object.values(liste)) c.h = sceau(c.h);
        run(`INSERT INTO parents_publications (code_ecole,cle_hash,data,maj_le) VALUES (?,?,?,?) ON CONFLICT(code_ecole) DO UPDATE SET data=excluded.data,maj_le=excluded.maj_le`, [code, cleHash, JSON.stringify({ etat, hash, sceau: sceau('kinta') }), maintenant]);
      }
      run("INSERT INTO reglages_serveur (boutique_id,cle,valeur) VALUES (?,'publie_le',?) ON CONFLICT(boutique_id,cle) DO UPDATE SET valeur=excluded.valeur", [id, JSON.stringify(maintenant)]);
    });
    oublier(id);
    const s = etatEcole(id), utiles = new Set(fichiersPublies(s)), corriges = all('SELECT corrige_id FROM portail_messages WHERE boutique_id=? AND corrige_id IS NOT NULL', [id]).map(x => x.corrige_id);
    if (etat) for (const f of all("SELECT id FROM fichiers WHERE boutique_id=? AND contexte='ressource'", [id])) if (!utiles.has(f.id)) fichiers.supprimer(id, f.id);
    res.json({ success: true, familles: Object.keys(s?.codesParents || {}).length, eleves: Object.keys(s?.codesEleves || {}).length, manquants: [...utiles, ...corriges].filter(f => UUID.test(f) && !fichiers.infos(id, f)) });
  });
  router.get('/:codeEcole/fichiers/:id', (req, res) => {
    const f = fichiers.infos(req.ecole.id, req.params.id);
    if (!f) return res.status(404).json({ error: 'Fichier introuvable' });
    res.setHeader('X-Kinta-Fichier', '1'); fichiers.envoyer(res, f);
  });
  router.put('/:codeEcole/fichiers/:id', (req, res) => {
    const s = etatEcole(req.ecole.id), corrige = !!get('SELECT 1 AS ok FROM portail_messages WHERE boutique_id=? AND corrige_id=?', [req.ecole.id, req.params.id]), attendu = corrige || fichiersPublies(s).includes(req.params.id);
    if (!attendu || !UUID.test(req.params.id)) return res.status(400).json({ error: 'Document inattendu' });
    if (fichiers.infos(req.ecole.id, req.params.id)) return res.json({ success: true });
    try { fichiers.recevoir(req.ecole.id, { id: req.params.id, nom: req.body?.nom, contenu: Buffer.from(String(req.body?.data || '').split(',')[1] || '', 'base64'), contexte: corrige ? 'corrige' : 'ressource', auteur: 'école' }); res.json({ success: true }); }
    catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Enregistrement impossible' }); }
  });
  return router;
}
module.exports = { sha, empreinte, etatPublie, synchroniserEcole, synchroniserToutes, derniereSynchro, createSyncRouter };
