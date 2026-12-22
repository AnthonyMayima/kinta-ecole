'use strict';

/* Registres de l'école : tout ce qui se tenait dans des cahiers et des chemises.
   - secrétariat : documents délivrés (attestations…), courrier, visiteurs, sorties d'élèves, rendez-vous, pièces des dossiers ;
   - professeurs : banque de sujets, fiches de préparation, progression du programme, demandes internes ;
   - direction : parapheur (signatures et décisions), dossiers du personnel, visites de classe, notes de service,
     procès-verbaux de réunion, budget.
   Chaque fiche a un type, un numéro de registre, un statut et ses données. Le serveur décide qui la voit,
   qui la crée et qui la fait avancer : un professeur ne lit pas le courrier, le secrétariat ne signe pas. */
const express = require('express');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const { run, get, all } = require('../../database/schema');
const fichiers = require('../fichiers');
const { etatEcole } = require('../etat');

const PERSONNEL = ['admin', 'secretaire', 'censeur', 'professeur'];
const BUREAU = ['admin', 'secretaire'], VIE = ['admin', 'secretaire', 'censeur'], PEDA = ['admin', 'censeur'];
/* pre : préfixe du numéro ; creer / voir : rôles ; debut : statuts possibles à la création ;
   modif : statuts où l'auteur (ou un rôle « creer » pour les registres partagés) peut corriger ;
   suppr : statuts où l'on peut retirer la fiche ; partage : le registre appartient au service, pas à son auteur. */
const TYPES = {
  document:      { pre: 'DOC', creer: BUREAU, voir: VIE, debut: ['À signer'], modif: ['À signer'], suppr: ['À signer'], partage: true },
  courrier:      { pre: 'CR', creer: BUREAU, voir: BUREAU, debut: ['Enregistré'], modif: '*', suppr: ['Enregistré'], partage: true },
  visite:        { pre: 'VI', creer: VIE, voir: VIE, debut: ['En cours'], modif: '*', suppr: '*', partage: true },
  sortie:        { pre: 'SO', creer: VIE, voir: VIE, debut: ['Sortie'], modif: '*', suppr: '*', partage: true },
  rdv:           { pre: 'RV', creer: BUREAU, voir: BUREAU, debut: ['Prévu'], modif: ['Prévu'], suppr: '*', partage: true },
  piece:         { creer: BUREAU, voir: BUREAU, debut: ['Reçue'], modif: '*', suppr: '*', partage: true },
  sujet:         { pre: 'SJ', creer: ['professeur', 'censeur', 'admin'], voir: PEDA, debut: ['Brouillon', 'À valider'], modif: ['Brouillon', 'À revoir', 'À valider'], suppr: ['Brouillon', 'À revoir', 'À valider'] },
  preparation:   { creer: ['professeur', 'censeur'], voir: PEDA, debut: ['Brouillon', 'Soumise'], modif: ['Brouillon', 'Soumise'], suppr: ['Brouillon', 'Soumise'] },
  progression:   { creer: ['professeur', 'censeur'], voir: PEDA, debut: ['En cours'], modif: '*', suppr: '*' },
  demande:       { pre: 'DI', creer: PERSONNEL, voir: ['admin'], debut: ['En attente'], modif: ['En attente'], suppr: ['En attente'] },
  note:          { pre: 'NS', creer: ['admin'], voir: PERSONNEL, debut: ['Publiée'], modif: '*', suppr: '*', partage: true },
  reunion:       { pre: 'PV', creer: PEDA, voir: VIE, debut: ['Rédigé'], modif: '*', suppr: '*' },
  visite_classe: { pre: 'VC', creer: PEDA, voir: PEDA, debut: ['Brouillon', 'Transmise'], modif: ['Brouillon'], suppr: ['Brouillon'] },
  personnel:     { creer: ['admin'], voir: ['admin'], debut: ['Classée'], modif: '*', suppr: '*', partage: true },
  budget:        { creer: ['admin'], voir: ['admin'], debut: ['Actif'], modif: '*', suppr: '*', partage: true },
  signature:     { creer: ['admin'], voir: [], debut: ['Active'], modif: '*', suppr: '*' }
};
// Ce que seul un geste précis (signer, valider, lire…) peut écrire : une simple correction ne le touche pas.
const PROTEGES = ['signature', 'avis', 'visa', 'lectures', 'tirage', 'decision', 'instruction', 'transmisA', 'transmisNom', 'remis', 'annulation', 'vuLe', 'suite', 'depart', 'faites'];
const SORTES_SECRETARIAT = ['photocopies', 'materiel'];

const erreur = (status, message) => Object.assign(new Error(message), { status });
const texte = (v, max = 200) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, max);
const lire = r => { let data = {}; try { data = JSON.parse(r.data || '{}'); } catch (_) {} return { id: r.id, type: r.type, numero: r.numero || '', statut: r.statut, auteurId: r.auteur_id, auteur: r.auteur_nom || '', auteurRole: r.auteur_role || '', eleveId: r.eleve_id || '', creeLe: r.cree_le, majLe: r.maj_le || r.cree_le, data }; };
const nomDe = u => u.nom || u.login || '';
const maintenant = () => new Date().toISOString();

// Matières qu'enseigne un professeur : il voit les sujets validés de ses collègues de la même matière (banque de sujets).
const matieresDe = (boutiqueId, uid) => new Set((etatEcole(boutiqueId)?.affectations || []).filter(a => a.profId === uid).map(a => a.matiereId));

function visible(u, f){
  const t = TYPES[f.type]; if (!t) return false;
  const d = f.data || {};
  // La signature de la direction s'imprime sur les documents signés : le secrétariat et le censeur la voient.
  if (f.type === 'signature') return f.auteurId === u.id || VIE.includes(u.role);
  if (f.type === 'note') return u.role === 'admin' || !(d.publics || []).length || d.publics.includes(u.role);
  if (t.voir.includes(u.role)) return true;
  if (f.auteurId === u.id) return true;
  switch (f.type){
    case 'courrier': return d.transmisA === u.id;
    case 'rdv': return d.avecId === u.id;
    case 'sujet': return f.statut === 'Validé' && (u.role === 'secretaire' || (u.role === 'professeur' && matieresDe(u.boutiqueId, u.id).has(d.matiereId)));
    case 'demande': return (u.role === 'secretaire' && SORTES_SECRETARIAT.includes(d.sorte)) || (u.role === 'censeur' && d.sorte === 'permission');
    case 'reunion': return (d.decisions || []).some(x => x.responsableId === u.id);
    case 'visite_classe': return d.profId === u.id && f.statut !== 'Brouillon';
    default: return false;
  }
}
const charger = (boutiqueId, id) => { const r = get('SELECT * FROM registres WHERE id=? AND boutique_id=?', [String(id), boutiqueId]); return r ? lire(r) : null; };
function numero(boutiqueId, type){
  const pre = TYPES[type].pre; if (!pre) return '';
  const an = new Date().getFullYear(), debut = pre + '-' + an + '-';
  const dernier = get('SELECT numero FROM registres WHERE boutique_id=? AND type=? AND numero LIKE ? ORDER BY numero DESC LIMIT 1', [boutiqueId, type, debut + '%'])?.numero;
  return debut + String((Number(String(dernier || '').slice(debut.length)) || 0) + 1).padStart(4, '0');
}
function enregistrer(f){
  const json = JSON.stringify(f.data || {});
  if (json.length > 400000) throw erreur(413, 'Fiche trop lourde : joignez les documents en fichier');
  run("UPDATE registres SET statut=?, data=?, maj_le=datetime('now') WHERE id=?", [f.statut, json, f.id]);
}
const journal = (u, action, f) => run('INSERT INTO audit_log (id,boutique_id,user_id,action,details) VALUES (?,?,?,?,?)', [uuidv4(), u.boutiqueId, u.id, action, JSON.stringify({ type: f.type, numero: f.numero, id: f.id, statut: f.statut })]);
const codeVerification = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.randomBytes(8); return [...b].map(x => a[x % a.length]).join('').replace(/^(.{4})/, '$1-'); };

/* Les gestes qui font avancer une fiche. Chacun dit qui a le droit et ce qui change. */
const GESTES = {
  // Direction : signe un document préparé par le secrétariat.
  signer: { types: ['document'], roles: ['admin'], si: ['À signer'], faire: (f, u) => { f.statut = 'Signé'; f.data.signature = { par: nomDe(u), parId: u.id, le: maintenant(), code: codeVerification() }; } },
  remettre: { types: ['document'], roles: BUREAU, si: ['Signé'], faire: (f, u, b) => { f.statut = 'Remis'; f.data.remis = { le: maintenant(), par: nomDe(u), a: texte(b.a, 120) }; } },
  annuler: { types: ['document'], roles: ['admin'], si: ['Signé', 'Remis'], faire: (f, u, b) => { const motif = texte(b.motif, 300); if (!motif) throw erreur(400, 'Indiquez pourquoi le document est annulé'); f.statut = 'Annulé'; f.data.annulation = { le: maintenant(), par: nomDe(u), motif }; } },
  // Demandes internes : la direction décide ; le secrétariat traite photocopies et matériel.
  decider: { types: ['demande'], roles: ['admin', 'secretaire'], si: ['En attente'], faire: (f, u, b) => {
    const ok = { admin: ['Accordée', 'Refusée', 'Faite'], secretaire: SORTES_SECRETARIAT.includes(f.data.sorte) ? ['Faite', 'Refusée'] : [] }[u.role] || [];
    if (!ok.includes(b.statut)) throw erreur(403, 'Cette demande est décidée par la direction');
    f.statut = b.statut; f.data.decision = { par: nomDe(u), le: maintenant(), reponse: texte(b.reponse, 1000) };
  } },
  // Censeur : valide un sujet avant le tirage, vise une fiche de préparation.
  valider: { types: ['sujet', 'preparation'], roles: PEDA, si: ['À valider', 'Soumise'], faire: (f, u, b) => {
    const choix = f.type === 'sujet' ? ['Validé', 'À revoir'] : ['Visée', 'Brouillon'];
    if (!choix.includes(b.statut)) throw erreur(400, 'Choisissez : ' + choix.join(' ou '));
    if (b.statut === choix[1] && !texte(b.commentaire)) throw erreur(400, 'Expliquez ce qu\'il faut revoir');
    f.statut = b.statut; f.data[f.type === 'sujet' ? 'avis' : 'visa'] = { par: nomDe(u), le: maintenant(), commentaire: texte(b.commentaire, 1500) };
  } },
  tirer: { types: ['sujet'], roles: [...BUREAU, 'censeur'], si: ['Validé'], faire: (f, u, b) => { f.data.tirage = { le: maintenant(), par: nomDe(u), copies: Math.max(0, Math.min(5000, Number(b.copies) || 0)) }; } },
  // Accusé de lecture : note de service, visite de classe.
  lu: { types: ['note', 'visite_classe'], roles: PERSONNEL, faire: (f, u) => {
    if (f.type === 'visite_classe'){ if (f.data.profId !== u.id) throw erreur(403, 'Accès non autorisé'); f.data.vuLe = f.data.vuLe || maintenant(); return; }
    const l = f.data.lectures || []; if (!l.some(x => x.id === u.id)) l.push({ id: u.id, nom: nomDe(u), role: u.role, le: maintenant() }); f.data.lectures = l;
  } },
  // Courrier : la direction l'oriente, la personne désignée dit ce qui a été fait.
  instruire: { types: ['courrier'], roles: ['admin'], faire: (f, u, b) => {
    const dest = b.transmisA ? get("SELECT id,nom,login FROM utilisateurs WHERE id=? AND boutique_id=? AND actif=1", [String(b.transmisA), u.boutiqueId]) : null;
    if (b.transmisA && !dest) throw erreur(400, 'Destinataire introuvable');
    f.data.instruction = { par: nomDe(u), le: maintenant(), texte: texte(b.instruction, 1000) };
    f.data.transmisA = dest?.id || ''; f.data.transmisNom = dest ? (dest.nom || dest.login) : '';
    f.statut = dest ? 'Transmis' : 'Instruit';
  } },
  traiter: { types: ['courrier'], roles: PERSONNEL, faire: (f, u, b) => {
    if (!BUREAU.includes(u.role) && f.data.transmisA !== u.id) throw erreur(403, 'Ce courrier ne vous a pas été transmis');
    f.statut = b.classer ? 'Classé' : 'Traité'; f.data.suite = { par: nomDe(u), le: maintenant(), texte: texte(b.suite, 1000) };
  } },
  partir: { types: ['visite'], roles: VIE, si: ['En cours'], faire: (f, u, b) => { f.statut = 'Terminée'; f.data.depart = texte(b.heure, 5) || new Date().toTimeString().slice(0, 5); } },
  rdv: { types: ['rdv'], roles: PERSONNEL, faire: (f, u, b) => {
    if (!BUREAU.includes(u.role) && f.data.avecId !== u.id) throw erreur(403, 'Accès non autorisé');
    if (!['Prévu', 'Fait', 'Annulé', 'Absent'].includes(b.statut)) throw erreur(400, 'Statut invalide');
    f.statut = b.statut; if (b.compteRendu !== undefined) f.data.compteRendu = texte(b.compteRendu, 1500);
  } },
  // Décision d'une réunion : la personne responsable la coche quand c'est fait.
  decision: { types: ['reunion'], roles: PERSONNEL, faire: (f, u, b) => {
    const d = (f.data.decisions || [])[Number(b.index)]; if (!d) throw erreur(404, 'Décision introuvable');
    if (u.role !== 'admin' && f.auteurId !== u.id && d.responsableId !== u.id) throw erreur(403, 'Cette décision est confiée à quelqu\'un d\'autre');
    d.fait = !!b.fait; d.faitLe = b.fait ? maintenant().slice(0, 10) : '';
  } }
};

function createRouter(){
  const r = express.Router();
  const personnel = (req, res, next) => PERSONNEL.includes(req.user.role) ? next() : res.status(403).json({ error: 'Accès non autorisé' });
  const envelopper = fn => (req, res) => { try { fn(req, res); } catch (e) { if (!e.status) console.error(e); res.status(e.status || 500).json({ error: e.status ? e.message : 'Opération impossible' }); } };

  r.get('/registres', personnel, envelopper((req, res) => {
    // Les registres du jour (visites, sorties) ne remontent pas au-delà de 13 mois ; les dossiers restent.
    const l = all("SELECT * FROM registres WHERE boutique_id=? AND (cree_le>datetime('now','-400 days') OR type IN ('progression','personnel','budget','signature','piece','sujet')) ORDER BY cree_le DESC LIMIT 5000", [req.user.boutiqueId]).map(lire);
    res.json({ registres: l.filter(f => visible(req.user, f)), moi: req.user.id });
  }));
  // Personnes de l'équipe : pour transmettre un courrier, confier une décision, prendre un rendez-vous.
  r.get('/registres/equipe', personnel, (req, res) => res.json({ equipe: all("SELECT id,nom,login,role FROM utilisateurs WHERE boutique_id=? AND actif=1 AND role IN ('admin','secretaire','censeur','professeur','comptable') ORDER BY nom", [req.user.boutiqueId]) }));

  r.post('/registres', personnel, envelopper((req, res) => {
    const u = req.user, b = req.body || {}, t = TYPES[b.type];
    if (!t) throw erreur(400, 'Registre inconnu');
    if (!t.creer.includes(u.role)) throw erreur(403, 'Votre rôle ne permet pas d\'ajouter cette fiche');
    const statut = t.debut.includes(b.statut) ? b.statut : t.debut[0];
    const data = { ...(b.data && typeof b.data === 'object' ? b.data : {}) }; for (const k of PROTEGES) delete data[k];
    if (b.type === 'demande' && !['permission', 'photocopies', 'materiel', 'autre'].includes(data.sorte)) throw erreur(400, 'Choisissez le type de demande');
    if (b.type === 'signature') run("DELETE FROM registres WHERE boutique_id=? AND type='signature' AND auteur_id=?", [u.boutiqueId, u.id]);
    const json = JSON.stringify(data); if (json.length > 400000) throw erreur(413, 'Fiche trop lourde : joignez les documents en fichier');
    if (Number(get("SELECT COUNT(*) n FROM registres WHERE boutique_id=? AND auteur_id=? AND cree_le>datetime('now','-1 day')", [u.boutiqueId, u.id])?.n) >= 400) throw erreur(429, 'Trop de fiches aujourd\'hui');
    const id = uuidv4();
    run('INSERT INTO registres (id,boutique_id,type,numero,statut,auteur_id,auteur_nom,auteur_role,eleve_id,data) VALUES (?,?,?,?,?,?,?,?,?,?)', [id, u.boutiqueId, b.type, numero(u.boutiqueId, b.type), statut, u.id, nomDe(u), u.role, texte(b.eleveId, 80) || null, json]);
    const f = charger(u.boutiqueId, id); journal(u, 'REGISTRE_AJOUT', f);
    res.json({ fiche: f });
  }));

  r.patch('/registres/:id', personnel, envelopper((req, res) => {
    const u = req.user, b = req.body || {}, f = charger(u.boutiqueId, req.params.id);
    if (!f || !visible(u, f)) throw erreur(404, 'Fiche introuvable');
    const t = TYPES[f.type];
    if (b.geste){
      const g = GESTES[b.geste];
      if (!g || !g.types.includes(f.type)) throw erreur(400, 'Action impossible sur cette fiche');
      if (!g.roles.includes(u.role)) throw erreur(403, 'Votre rôle ne permet pas cette action');
      if (g.si && !g.si.includes(f.statut)) throw erreur(409, 'Cette fiche est déjà « ' + f.statut + ' »');
      g.faire(f, u, b);
      enregistrer(f); journal(u, 'REGISTRE_' + b.geste.toUpperCase(), f);
      return res.json({ fiche: charger(u.boutiqueId, f.id) });
    }
    // Correction : l'auteur, ou le service pour un registre partagé, tant que le statut le permet.
    const peut = f.auteurId === u.id || (t.partage && t.creer.includes(u.role)) || (u.role === 'admin' && f.type !== 'signature');
    if (!peut) throw erreur(403, 'Seul son auteur peut modifier cette fiche');
    if (t.modif !== '*' && !t.modif.includes(f.statut)) throw erreur(409, 'Cette fiche est « ' + f.statut + ' » : elle ne se modifie plus');
    const data = { ...(b.data && typeof b.data === 'object' ? b.data : f.data) }; for (const k of PROTEGES) { if (f.data[k] !== undefined) data[k] = f.data[k]; else delete data[k]; }
    // L'auteur ne change que les étapes qui lui reviennent (soumettre un sujet, transmettre une visite…).
    const PASSAGES = { sujet: ['Brouillon', 'À valider'], preparation: ['Brouillon', 'Soumise'], visite_classe: ['Brouillon', 'Transmise'] };
    if (b.statut && b.statut !== f.statut){ if (!(PASSAGES[f.type] || []).includes(b.statut)) throw erreur(400, 'Changement de statut impossible'); f.statut = b.statut; }
    f.data = data; enregistrer(f); journal(u, 'REGISTRE_MODIF', f);
    res.json({ fiche: charger(u.boutiqueId, f.id) });
  }));

  r.delete('/registres/:id', personnel, envelopper((req, res) => {
    const u = req.user, f = charger(u.boutiqueId, req.params.id);
    if (!f || !visible(u, f)) throw erreur(404, 'Fiche introuvable');
    const t = TYPES[f.type];
    if (!(f.auteurId === u.id || u.role === 'admin' || (t.partage && t.creer.includes(u.role)))) throw erreur(403, 'Seul son auteur peut retirer cette fiche');
    if (t.suppr !== '*' && !t.suppr.includes(f.statut)) throw erreur(409, f.type === 'document' ? 'Un document signé ne se supprime pas : annulez-le' : 'Cette fiche ne peut plus être retirée');
    run('DELETE FROM registres WHERE id=?', [f.id]); journal(u, 'REGISTRE_SUPPRESSION', f);
    res.json({ success: true });
  }));

  // Pièces jointes : scans du courrier, sujets et corrigés, pièces des dossiers.
  r.post('/registres/fichiers', personnel, envelopper((req, res) => res.json({ fichier: fichiers.enregistrer(req.user.boutiqueId, req.body || {}, 'registre', 'U:' + req.user.id) })));
  r.get('/registres/fichiers/:id', personnel, envelopper((req, res) => {
    const u = req.user, f = fichiers.infos(u.boutiqueId, req.params.id);
    if (!f) throw erreur(404, 'Fichier introuvable');
    // Ouvert par son auteur, ou par quelqu'un qui voit une fiche où il est joint.
    const id = String(f.id).replace(/[%_]/g, '');
    const lie = f.auteur === 'U:' + u.id || all('SELECT * FROM registres WHERE boutique_id=? AND data LIKE ?', [u.boutiqueId, '%' + id + '%']).map(lire).some(x => visible(u, x));
    if (!lie) throw erreur(403, 'Document réservé');
    fichiers.envoyer(res, f);
  }));
  return r;
}

/* Vérification publique d'un document signé : https://…/verifier?code=XXXX-XXXX
   Montre seulement de quoi reconnaître le document, jamais le dossier de l'élève. */
const echapper = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function verifier(code){
  const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 8) return null;
  const propre = c.slice(0, 4) + '-' + c.slice(4);
  const f = all("SELECT * FROM registres WHERE type='document' AND data LIKE ?", ['%"code":"' + propre + '"%']).map(x => ({ ...lire(x), boutique: x.boutique_id })).find(x => x.data.signature?.code === propre);
  if (!f) return { trouve: false };
  const ecole = get('SELECT nom FROM boutiques WHERE id=?', [f.boutique])?.nom || etatEcole(f.boutique)?.settings?.nom || '';
  return { trouve: true, valide: f.statut !== 'Annulé', numero: f.numero, titre: f.data.titre || 'Document', eleve: f.data.eleveNom || '', classe: f.data.classe || '', le: String(f.data.signature.le || '').slice(0, 10), par: f.data.signature.par || '', ecole, annulation: f.data.annulation || null };
}
function pageVerification(req, res){
  const code = String(req.query.code || '').slice(0, 20), v = code ? verifier(code) : null;
  const date = s => s ? s.split('-').reverse().join('/') : '';
  const corps = !code ? '<p>Saisissez le code de vérification imprimé en bas du document.</p>'
    : !v || !v.trouve ? '<div class="r ko"><strong>Aucun document ne correspond à ce code.</strong><p>Vérifiez le code. S\'il est exact, ce document n\'a pas été délivré par une école utilisant Kinta.</p></div>'
    : `<div class="r ${v.valide ? 'ok' : 'ko'}"><strong>${v.valide ? 'Document authentique' : 'Document annulé'}</strong>${v.annulation ? `<p>Annulé le ${echapper(date(String(v.annulation.le).slice(0, 10)))} : ${echapper(v.annulation.motif)}</p>` : ''}</div>
       <dl><dt>Établissement</dt><dd>${echapper(v.ecole)}</dd><dt>Document</dt><dd>${echapper(v.titre)} n° ${echapper(v.numero)}</dd><dt>Élève</dt><dd>${echapper(v.eleve)}${v.classe ? ' (' + echapper(v.classe) + ')' : ''}</dd><dt>Signé le</dt><dd>${echapper(date(v.le))} par ${echapper(v.par)}</dd></dl>`;
  res.setHeader('Cache-Control', 'no-store');
  res.send(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vérifier un document — Kinta École</title><style>
  body{font-family:Inter,Arial,sans-serif;background:#f1f5f9;color:#0f172a;margin:0;padding:24px}main{max-width:520px;margin:30px auto;background:#fff;border-radius:14px;padding:26px;box-shadow:0 10px 30px rgba(15,23,42,.08)}
  h1{font-size:20px;margin:0 0 4px}small{color:#64748b}form{display:flex;gap:8px;margin:18px 0}input{flex:1;padding:11px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:16px;letter-spacing:2px;text-transform:uppercase}
  button{padding:11px 16px;border:0;border-radius:8px;background:#2d3a9e;color:#fff;font-weight:700}.r{border-radius:10px;padding:14px;margin:14px 0}.r p{margin:6px 0 0}.ok{background:#dcfce7;color:#14532d}.ko{background:#fee2e2;color:#7f1d1d}
  dl{display:grid;grid-template-columns:auto 1fr;gap:8px 14px;margin:0}dt{color:#64748b}dd{margin:0;font-weight:600}</style></head><body><main>
  <h1>Vérifier un document scolaire</h1><small>Attestations et certificats délivrés avec Kinta École</small>
  <form method="get"><input name="code" value="${echapper(code)}" placeholder="XXXX-XXXX" maxlength="9" aria-label="Code de vérification" required><button>Vérifier</button></form>${corps}</main></body></html>`);
}

module.exports = { createRouter, pageVerification, verifier, TYPES };
