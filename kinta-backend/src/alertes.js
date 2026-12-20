'use strict';

/* Alertes SMS / WhatsApp aux parents. Désactivées tant que la direction n'a pas choisi un
   opérateur et mis ses clés. L'école fictive ne fait que simuler : ses numéros sont inventés
   mais pourraient appartenir à de vraies personnes. */
const { v4: uuidv4 } = require('uuid');
const { run, get, all, lireReglage, ecrireReglage } = require('../database/schema');
const { etatEcole } = require('./etat');
const EC = require('../../assets/js/ecole-core');

const REGLAGE = 'alertes', ATTENTE_ABSENCE = 10, MAX_ESSAIS = 4;
const CANAUX = {
  simulation: { nom: 'Essai (rien n\'est envoyé)', champs: [] },
  http: { nom: 'SMS — opérateur ou revendeur local (adresse web)', champs: ['url'] },
  twilio: { nom: 'SMS — Twilio', champs: ['compte', 'cle', 'expediteur'] },
  whatsapp: { nom: 'WhatsApp Business (Meta)', champs: ['telephoneId', 'cle', 'modele'] }
};
const NOMS_CHAMPS = { url: 'adresse du service', cle: 'clé', compte: 'numéro de compte', expediteur: 'expéditeur', telephoneId: 'identifiant du numéro WhatsApp', modele: 'nom du modèle de message' };
const DEFAUT = { canal: '', absence: true, convocation: true, incident: true, annonce: true, maxJour: 200 };
const lire = id => ({ ...DEFAUT, ...lireReglage(id, REGLAGE) });
const masque = v => v ? '••••' + String(v).slice(-4) : '';
const estFictive = id => !!etatEcole(id)?.reglagesEcole?.donneesFictives;
const publique = id => { const r = lire(id); return { ...r, cle: masque(r.cle), canaux: Object.fromEntries(Object.entries(CANAUX).map(([k, c]) => [k, c.nom])), fictive: estFictive(id) }; };
const erreur = (m, status = 400) => Object.assign(new Error(m), { status });

function configurer(id, recu){
  const avant = lire(id), r = { canal: String(recu.canal || '') };
  if (r.canal && !CANAUX[r.canal]) throw erreur('Opérateur inconnu');
  for (const k of Object.keys(NOMS_CHAMPS)) r[k] = String(recu[k] ?? '').trim().slice(0, 500);
  if (!r.cle || r.cle.startsWith('••••')) r.cle = avant.cle || '';
  // La clé enregistrée ne part jamais vers un autre service ou une autre adresse sans être ressaisie.
  if (r.canal && avant.canal && (r.canal !== avant.canal || (r.canal === 'http' && avant.url !== r.url)) && r.cle && r.cle === avant.cle){
    if (r.canal === 'simulation') r.cle = '';
    else throw erreur('Le service a changé : saisissez de nouveau la clé');
  }
  if (r.canal) for (const c of CANAUX[r.canal].champs) if (!r[c]) throw erreur('Réglage manquant : ' + NOMS_CHAMPS[c]);
  if (r.canal === 'http' && (!/^https:\/\//.test(r.url) || !r.url.includes('{numero}') || !r.url.includes('{message}'))) throw erreur('L\'adresse doit commencer par https:// et contenir {numero} et {message}');
  for (const k of ['absence', 'convocation', 'incident', 'annonce']) r[k] = !!recu[k];
  r.maxJour = Math.min(5000, Math.max(1, Math.round(Number(recu.maxJour)) || DEFAUT.maxJour));
  ecrireReglage(id, REGLAGE, r);
  return publique(id);
}

// Sans accent ni symbole : un SMS de 160 caractères au lieu de 70.
const simple = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/[«»“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim();
const couper = (t, n) => t.length > n ? t.slice(0, n - 3) + '...' : t;
const jour = d => String(d || '').split('-').reverse().slice(0, 2).join('/');
const parentDe = e => (e?.parents || []).map(p => ({ nom: p.nom || 'Parent', tel: EC.numeroInternational(p.tel) || EC.numeroInternational(p.tel2) })).find(p => p.tel);

/* Compare l'état avant et après l'enregistrement et met les nouvelles alertes en attente.
   Une absence attend 10 minutes : le professeur a le temps de corriger une erreur d'appel. */
function preparerAlertes(id, avant, apres, aujourdhui){
  const r = lire(id); if (!r.canal || !avant?.annee) return;
  const eleves = new Map((apres.eleves || []).map(e => [e.id, e])), ecole = couper(simple(apres.settings?.nom || 'Ecole'), 40);
  const ajouter = (motif, ref, e, texte, delai = 0) => {
    const p = e && (e.statut || 'Inscrit') === 'Inscrit' && parentDe(e); if (!p) return;
    run("INSERT OR IGNORE INTO alertes (id,boutique_id,motif,ref_id,eleve_id,destinataire,tel,texte,apres) VALUES (?,?,?,?,?,?,?,?,datetime('now',?))", [uuidv4(), id, motif, ref, e.id, p.nom, p.tel, couper(simple(ecole + ' : ' + texte), 300), '+' + delai + ' minutes']);
  };
  const nouveaux = (cle, garder) => { const deja = new Set((avant[cle] || []).filter(garder).map(x => x.id)); return (apres[cle] || []).filter(x => garder(x) && !deja.has(x.id)); };
  if (r.absence) for (const a of nouveaux('absences', x => x.type === 'absence' && !x.justifie && x.date === aujourdhui)){
    const e = eleves.get(a.eleveId); ajouter('absence', a.date + '|' + a.eleveId, e, `${e?.prenom} est absent(e) ce ${jour(a.date)}${a.seance ? ' (' + a.seance + ')' : ''}. Merci de prévenir l'école.`, ATTENTE_ABSENCE);
  }
  if (r.convocation) for (const c of nouveaux('convocations', x => (x.cible === 'parent' || x.parentsInformes) && x.statut !== 'Annulée' && x.date >= aujourdhui)){
    const e = eleves.get(c.eleveId); ajouter('convocation', c.id, e, `${c.cible === 'parent' ? 'vous êtes convoqué(e)' : e?.prenom + ' est convoqué(e)'} le ${jour(c.date)}${c.heure ? ' à ' + c.heure : ''}${c.cible === 'parent' ? ' au sujet de ' + e?.prenom : ''}. Motif : ${couper(c.motif || '', 80)}`);
  }
  if (r.incident) for (const i of nouveaux('incidents', x => x.parentsInformes?.le === aujourdhui)){
    const e = eleves.get(i.eleveId); ajouter('incident', i.id, e, `${e?.prenom}, ${i.type}. ${couper(i.parentsInformes.message || 'Consultez votre espace parents ou appelez l\'école.', 160)}`);
  }
  if (r.annonce) for (const n of nouveaux('notifications', x => x.sms && x.date === aujourdhui && (x.publics || []).includes('parents'))){
    const vus = new Set();
    for (const e of eleves.values()){
      if (n.eleveId ? n.eleveId !== e.id : (n.classeIds || []).length && !n.classeIds.includes(e.classeId)) continue;
      const p = parentDe(e); if (!p || vus.has(p.tel)) continue;
      vus.add(p.tel); ajouter('annonce', n.id, e, n.titre + '. ' + n.texte);
    }
  }
}
// L'alerte est-elle encore justifiée au moment de l'envoi ?
function encoreValable(a){
  const s = etatEcole(a.boutique_id); if (!s) return false;
  if (a.motif === 'absence'){ const [d, e] = a.ref_id.split('|'); return (s.absences || []).some(x => x.eleveId === e && x.date === d && x.type === 'absence' && !x.justifie); }
  if (a.motif === 'convocation') return (s.convocations || []).some(c => c.id === a.ref_id && c.statut !== 'Annulée');
  return true;
}
async function transmettre(r, a, fetcher = fetch){
  const options = { signal: AbortSignal.timeout(20000), redirect: 'error' };
  let rep;
  if (r.canal === 'http'){
    const valeurs = { numero: a.tel, message: a.texte, cle: r.cle || '' };
    rep = await fetcher(r.url.replace(/\{(numero|message|cle)\}/g, (_, k) => encodeURIComponent(valeurs[k])), { ...options, headers: r.cle && !r.url.includes('{cle}') ? { Authorization: 'Bearer ' + r.cle } : {} });
  } else if (r.canal === 'twilio') rep = await fetcher('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(r.compte) + '/Messages.json', { ...options, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(r.compte + ':' + r.cle).toString('base64') }, body: new URLSearchParams({ To: '+' + a.tel, From: r.expediteur, Body: a.texte }).toString() });
  // WhatsApp impose un modèle accepté par Meta, avec un seul champ {{1}} : le texte de l'alerte.
  else rep = await fetcher('https://graph.facebook.com/v21.0/' + encodeURIComponent(r.telephoneId) + '/messages', { ...options, method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + r.cle }, body: JSON.stringify({ messaging_product: 'whatsapp', to: a.tel, type: 'template', template: { name: r.modele, language: { code: 'fr' }, components: [{ type: 'body', parameters: [{ type: 'text', text: a.texte }] }] } }) });
  if (!rep.ok) throw Object.assign(new Error('refusé par l\'opérateur (' + rep.status + ')'), { refus: true, definitif: rep.status >= 400 && rep.status < 500 && rep.status !== 429 });
}
let enCours = false;
async function envoyerEnAttente(){
  if (enCours) return; enCours = true;
  try {
    for (const a of all("SELECT * FROM alertes WHERE statut='En attente' AND apres<=datetime('now') ORDER BY cree_le LIMIT 100")){
      const r = lire(a.boutique_id);
      const clore = (statut, err = null) => run("UPDATE alertes SET statut=?,erreur=?,canal=?,envoye_le=CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE id=?", [statut, err, r.canal, ['Envoyé', 'Simulé'].includes(statut) ? 1 : 0, a.id]);
      if (!r.canal || !encoreValable(a)){ clore('Annulé', r.canal ? 'n\'est plus d\'actualité' : 'alertes désactivées'); continue; }
      if (r.canal === 'simulation' || estFictive(a.boutique_id)){ clore('Simulé'); continue; }
      // Un message vieux de plus de 12 heures (pas d'internet) n'est plus une alerte.
      if (get("SELECT ?<datetime('now','-12 hours') AS vieux", [a.cree_le]).vieux){ clore('Échec', a.erreur || 'trop tard : pas de connexion'); continue; }
      if (Number(get("SELECT COUNT(*) AS n FROM alertes WHERE boutique_id=? AND statut='Envoyé' AND envoye_le>datetime('now','-1 day')", [a.boutique_id]).n) >= r.maxJour){ clore('Échec', 'limite de ' + r.maxJour + ' messages par jour atteinte'); continue; }
      try { await transmettre(r, a); clore('Envoyé'); }
      catch (e){
        const essais = a.essais + 1, stop = e.definitif || essais >= MAX_ESSAIS;
        run("UPDATE alertes SET essais=?,erreur=?,canal=?,statut=?,apres=datetime('now',?) WHERE id=?", [essais, e.refus ? e.message : 'service injoignable', r.canal, stop ? 'Échec' : 'En attente', '+' + essais * 5 + ' minutes', a.id]);
      }
    }
  } finally { enCours = false; }
}
async function essayer(id, tel){
  const r = lire(id), n = EC.numeroInternational(tel), simule = r.canal === 'simulation';
  if (!r.canal) throw erreur('Choisissez d\'abord un opérateur et enregistrez');
  if (!n) throw erreur('Numéro invalide');
  const a = { id: uuidv4(), tel: n, texte: simple((etatEcole(id)?.settings?.nom || 'École') + ' : message d\'essai de Kinta École.') };
  if (!simule) try { await transmettre(r, a); } catch (e) { throw erreur('Essai échoué : ' + (e.refus ? e.message : 'service injoignable'), 502); }
  run("INSERT INTO alertes (id,boutique_id,motif,ref_id,destinataire,tel,texte,canal,statut,envoye_le) VALUES (?,?,'essai',?,'Essai',?,?,?,?,datetime('now'))", [a.id, id, a.id, a.tel, a.texte, r.canal, simule ? 'Simulé' : 'Envoyé']);
  return { simule };
}
const journal = id => all('SELECT id,motif,eleve_id,destinataire,tel,texte,canal,statut,erreur,cree_le,envoye_le FROM alertes WHERE boutique_id=? ORDER BY cree_le DESC, rowid DESC LIMIT 200', [id]);
module.exports = { preparerAlertes, envoyerEnAttente, configurer, publique, essayer, journal, transmettre, simple };
