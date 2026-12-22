'use strict';

/* Paiement de la scolarité par Mobile Money depuis l'espace parents.
   1. Le parent choisit un montant ; l'opérateur lui demande son code secret sur son téléphone.
   2. Seule la réponse de l'opérateur fait foi : le serveur la redemande jusqu'à l'avoir.
   3. Sur le serveur de l'école, le paiement réussi crée le reçu et règle les frais les plus
      anciens. Sur le serveur en ligne, il attend que l'ordinateur de l'école vienne le chercher. */
const { v4: uuidv4 } = require('uuid');
const { run, get, all, transaction, lireReglage, ecrireReglage } = require('../database/schema');
const { PUB, etatEcole, modifierEtat } = require('./etat');
const EC = require('../../assets/js/ecole-core');

const REGLAGE = 'paiement_en_ligne';
const OPERATEURS = {
  mtn: { nom: 'MTN Mobile Money', mode: 'Mobile Money (MTN)', prefixe: /^24206/, champs: ['url', 'apiUser', 'apiKey', 'subscriptionKey', 'targetEnvironment'] },
  airtel: { nom: 'Airtel Money', mode: 'Mobile Money (Airtel)', prefixe: /^2420[45]/, champs: ['url', 'clientId', 'clientSecret'] }
};
const SECRETS = ['apiKey', 'subscriptionKey', 'clientSecret'], MIN = 100, MAX = 2000000;
const erreur = (m, status = 400) => Object.assign(new Error(m), { status });
const masque = v => v ? '••••' + String(v).slice(-4) : '';

// Serveur en ligne : clés dans la variable KINTA_PAIEMENT_EN_LIGNE = {"CODE-ECOLE":{"mtn":{…}}}.
function reglages(id){
  if (!id.startsWith(PUB)) return lireReglage(id, REGLAGE);
  try { const tout = JSON.parse(process.env.KINTA_PAIEMENT_EN_LIGNE || '{}'), code = id.slice(PUB.length); return Object.hasOwn(tout, code) ? tout[code] : {}; } catch (_) { return {}; }
}
const complet = (op, c) => !!c && OPERATEURS[op].champs.every(k => String(c[k] || '').trim());
// L'école fictive simule (hors production, ou sur un site d'essai COMPTES_DEMO=true) : aucun argent, aucun appel à un opérateur.
const estFictive = id => !!etatEcole(id)?.reglagesEcole?.donneesFictives;
const simulation = id => (process.env.NODE_ENV !== 'production' || process.env.COMPTES_DEMO === 'true') && estFictive(id);
function disponibles(id){
  if (estFictive(id) && !simulation(id)) return [];
  const r = reglages(id), s = simulation(id);
  return Object.entries(OPERATEURS).filter(([op]) => s || (r.actif !== false && complet(op, r[op]))).map(([op, o]) => ({ id: op, nom: o.nom, simulation: s }));
}
function publique(id){
  const r = reglages(id), out = { simulation: simulation(id), actif: r.actif !== false };
  for (const [op, o] of Object.entries(OPERATEURS)) out[op] = Object.fromEntries(o.champs.map(k => [k, SECRETS.includes(k) ? masque(r[op]?.[k]) : r[op]?.[k] || '']));
  return out;
}
function configurer(id, recu){
  const avant = reglages(id), r = { actif: recu.actif !== false };
  for (const [op, o] of Object.entries(OPERATEURS)){
    const c = {}, a = avant[op] || {}, saisi = recu[op] || {};
    for (const k of o.champs) c[k] = String(saisi[k] ?? '').trim().slice(0, 500);
    if (!o.champs.some(k => c[k])) continue; // tout effacé : opérateur retiré
    c.url = c.url.replace(/\/+$/, '');
    if (!/^https:\/\/[^/]+/.test(c.url)) throw erreur('L\'adresse de ' + o.nom + ' doit commencer par https://');
    for (const k of SECRETS) if (k in c && (!c[k] || c[k].startsWith('••••'))){
      if (a.url && a.url !== c.url) throw erreur('L\'adresse de ' + o.nom + ' a changé : saisissez de nouveau les clés');
      c[k] = a[k] || '';
    }
    if (!complet(op, c)) throw erreur(o.nom + ' : remplissez tous les champs, ou effacez-les tous');
    r[op] = c;
  }
  ecrireReglage(id, REGLAGE, r);
  return publique(id);
}

/* ── Échanges avec les opérateurs ── */
async function appel(url, options, accepter = []){
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(20000), redirect: 'error' }), d = await r.json().catch(() => ({}));
  if (!r.ok && !accepter.includes(r.status)) throw new Error('Refus de l\'opérateur (' + r.status + ')');
  return { statut: r.status, d };
}
const clients = {
  mtn: {
    async entetes(c){
      const sub = { 'Ocp-Apim-Subscription-Key': c.subscriptionKey };
      const { d } = await appel(c.url + '/collection/token/', { method: 'POST', headers: { ...sub, Authorization: 'Basic ' + Buffer.from(c.apiUser + ':' + c.apiKey).toString('base64') } });
      if (!d.access_token) throw new Error('MTN : connexion refusée');
      return { ...sub, Authorization: 'Bearer ' + d.access_token, 'X-Target-Environment': c.targetEnvironment };
    },
    async demander(c, p, motif){
      const h = await this.entetes(c);
      await appel(c.url + '/collection/v1_0/requesttopay', { method: 'POST', headers: { ...h, 'X-Reference-Id': p.id, 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: String(p.montant), currency: 'XAF', externalId: p.id, payer: { partyIdType: 'MSISDN', partyId: p.tel }, payerMessage: motif, payeeNote: motif }) }, [409]);
    },
    async verifier(c, p){
      const h = await this.entetes(c), { statut, d } = await appel(c.url + '/collection/v1_0/requesttopay/' + p.id, { headers: h }, [404]);
      if (statut === 404) return { statut: 'inconnu' };
      if (d.status === 'SUCCESSFUL' && (Number(d.amount) !== p.montant || d.currency !== 'XAF')) throw new Error('montant confirmé différent du montant demandé');
      return { statut: d.status === 'SUCCESSFUL' ? 'Réussi' : d.status === 'FAILED' ? 'Échoué' : 'En attente', ref: d.financialTransactionId, message: typeof d.reason === 'string' ? d.reason : d.reason?.message };
    }
  },
  airtel: {
    async entetes(c){
      const { d } = await appel(c.url + '/auth/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: c.clientId, client_secret: c.clientSecret, grant_type: 'client_credentials' }) });
      if (!d.access_token) throw new Error('Airtel : connexion refusée');
      return { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Country': 'CG', 'X-Currency': 'XAF', Authorization: 'Bearer ' + d.access_token };
    },
    async demander(c, p, motif){
      const h = await this.entetes(c);
      await appel(c.url + '/merchant/v1/payments/', { method: 'POST', headers: h,
        body: JSON.stringify({ reference: motif, subscriber: { country: 'CG', currency: 'XAF', msisdn: p.tel.slice(3) }, transaction: { amount: p.montant, country: 'CG', currency: 'XAF', id: p.id } }) });
    },
    async verifier(c, p){
      const h = await this.entetes(c), { statut, d } = await appel(c.url + '/standard/v1/payments/' + p.id, { headers: h }, [404]);
      if (statut === 404) return { statut: 'inconnu' };
      const t = d.data?.transaction || {};
      return { statut: t.status === 'TS' ? 'Réussi' : t.status === 'TF' ? 'Échoué' : 'En attente', ref: t.airtel_money_id, message: t.message };
    }
  }
};

/* ── Demande d'un parent ── */
const ENCOURS = "(statut IN ('En attente','À vérifier') OR (statut='Réussi' AND recu_num IS NULL AND regle_par IS NULL))";
const enCours = (id, eleveId) => Number(get('SELECT COALESCE(SUM(montant),0) AS n FROM paiements_portail WHERE boutique_id=? AND eleve_id=? AND ' + ENCOURS, [id, eleveId]).n);
async function demander(id, auteur, eleve, { montant, operateur, tel }){
  const op = disponibles(id).find(o => o.id === operateur), n = EC.numeroInternational(tel), m = Number(montant), s = etatEcole(id);
  if (!op) throw erreur('Le paiement en ligne n\'est pas disponible');
  if (!OPERATEURS[operateur].prefixe.test(n) || n.length !== 12) throw erreur('Ce numéro n\'est pas un numéro ' + op.nom);
  if (!Number.isInteger(m) || m < MIN || m > MAX) throw erreur('Montant invalide (entre ' + MIN + ' et ' + MAX + ' FCFA)');
  const attente = enCours(id, eleve.id), reste = EC.situationEleve(eleve.id, s.charges, s.paiements, new Date().toISOString().slice(0, 10)).reste - attente;
  if (m > reste) throw erreur(attente ? 'Un paiement de ' + attente + ' FCFA est déjà en cours pour cet élève' : 'Le montant dépasse ce qui reste à payer (' + reste + ' FCFA)');
  if (Number(get("SELECT COUNT(*) AS n FROM paiements_portail WHERE boutique_id=? AND auteur=? AND cree_le>datetime('now','-1 hour')", [id, auteur]).n) >= 10) throw erreur('Trop de demandes. Réessayez dans une heure.', 429);
  // La demande est écrite avant l'appel : si la connexion coupe, on sait toujours la retrouver chez l'opérateur.
  const p = { id: uuidv4(), montant: m, tel: n };
  run('INSERT INTO paiements_portail (id,boutique_id,auteur,eleve_id,operateur,tel,montant,simulation) VALUES (?,?,?,?,?,?,?,?)', [p.id, id, auteur, eleve.id, operateur, n, m, op.simulation ? 1 : 0]);
  // En cas d'erreur on ne conclut rien ici : la vérification dira si l'opérateur a reçu la demande.
  if (!op.simulation) await clients[operateur].demander(reglages(id)[operateur], p, 'Scolarite ' + (eleve.matricule || '')).catch(e => console.error('Paiement ' + p.id + ' : ' + e.message));
  return get('SELECT * FROM paiements_portail WHERE id=?', [p.id]);
}
// Un paiement réussi ou échoué ne change plus : jamais de double reçu.
const changer = (pid, statut, { message = null, ref = null } = {}) => run("UPDATE paiements_portail SET statut=?,message=?,ref_operateur=COALESCE(?,ref_operateur),maj_le=datetime('now') WHERE id=? AND statut IN ('En attente','À vérifier')", [statut, message, ref, pid]);
const verifications = new Map();
function verifier(pid){
  if (!verifications.has(pid)) verifications.set(pid, verifierUn(pid).finally(() => verifications.delete(pid)));
  return verifications.get(pid);
}
async function verifierUn(pid){
  let p = get("SELECT *, (julianday('now')-julianday(cree_le))*1440 AS age FROM paiements_portail WHERE id=?", [pid]);
  if (!p) return null;
  if (['En attente', 'À vérifier'].includes(p.statut)){
    try {
      let r;
      if (p.simulation) r = p.age < 0.08 ? { statut: 'En attente' } : p.tel.endsWith('00') ? { statut: 'Échoué', message: 'Simulation d\'un refus' } : { statut: 'Réussi', ref: 'SIMULATION-' + p.id.slice(0, 8).toUpperCase() };
      else {
        const c = reglages(p.boutique_id)[p.operateur]; if (!c) return p;
        r = await clients[p.operateur].verifier(c, p);
      }
      if (r.statut === 'inconnu') r = p.age > 30 ? { statut: 'Échoué', message: 'Demande jamais reçue par l\'opérateur' } : { statut: 'En attente' };
      if (['Réussi', 'Échoué'].includes(r.statut)) changer(p.id, r.statut, { ref: r.ref ? String(r.ref) : null, message: r.message ? String(r.message).slice(0, 200) : null });
      else if (p.age > 24 * 60 && p.statut !== 'À vérifier') changer(p.id, 'À vérifier', { message: 'Sans réponse de l\'opérateur après 24 heures' });
    } catch (e) { console.error('Vérification du paiement ' + p.id + ' : ' + e.message); }
    p = get('SELECT * FROM paiements_portail WHERE id=?', [pid]);
  }
  if (aCrediter(p)) p = crediter(p);
  return p;
}
const aCrediter = p => p.statut === 'Réussi' && !p.recu_num && !p.regle_par && !p.excedent && !p.boutique_id.startsWith(PUB);
async function verifierTous(){
  for (const { id } of all("SELECT id FROM paiements_portail WHERE statut='En attente' OR (statut='À vérifier' AND cree_le>datetime('now','-7 days')) OR (statut='Réussi' AND recu_num IS NULL AND regle_par IS NULL AND excedent=0 AND boutique_id NOT LIKE 'PUB-%') LIMIT 200")) await verifier(id).catch(e => console.error(e.message));
}
/* « Le paiement de l'élève X a été fait depuis l'espace parents de Y, à hauteur de Z ; reste dû W. » */
function alertePaiement(etat, p, e, { num, credite, excedent, mode, jour }){
  // Le parent est retrouvé par le numéro de son espace (« P:… »), sinon par le numéro qui a payé.
  const numeros = [String(p.auteur || '').startsWith('P:') ? p.auteur.slice(2) : '', p.tel].map(EC.numeroInternational).filter(Boolean);
  const parent = numeros.map(n => (e?.parents || []).find(x => [x.tel, x.tel2].some(t => EC.numeroInternational(t) === n))).find(Boolean);
  const classe = (etat.classes || []).find(c => c.id === e?.classeId)?.nom || '';
  const reste = e ? EC.situationEleve(e.id, etat.charges, etat.paiements, jour).reste : 0;
  return { id: 'AL-' + p.id, type: 'paiement_parent', date: new Date().toISOString(), eleveId: e?.id || p.eleve_id, eleve: e ? e.nom + ' ' + e.prenom : 'Élève introuvable', classe,
    parent: parent?.nom || 'un parent', tel: parent?.tel || p.tel, telPaiement: p.tel, montant: p.montant, credite, excedent, reste, recu: num, mode, simulation: !!p.simulation };
}
/* Enregistre un paiement réussi dans les comptes de l'école : reçu, frais réglés, trésorerie. */
function crediter(p){
  const jour = new Date().toISOString().slice(0, 10), s = etatEcole(p.boutique_id), e = (s?.eleves || []).find(x => x.id === p.eleve_id), mode = OPERATEURS[p.operateur].mode;
  const deja = (s?.paiements || []).find(x => x.id === 'PA-' + p.id);
  const { affectations, nonAffecte } = e ? EC.affecterPaiement(p.montant, EC.chargesOuvertes(e.id, s.charges, s.paiements)) : { affectations: [], nonAffecte: p.montant };
  const credite = p.montant - nonAffecte, num = deja?.num || EC.prochainRecu(s), excedent = deja ? 0 : nonAffecte;
  try {
    transaction(() => {
      if (!deja) modifierEtat(p.boutique_id, 'PAIEMENT_EN_LIGNE', etat => {
        if (credite > 0){
          etat.paiements = [...(etat.paiements || []), { id: 'PA-' + p.id, num, eleveId: e.id, date: jour, montant: credite, mode, ref: p.ref_operateur || '', par: 'Espace parents', affectations, ...(p.simulation ? { simulation: true } : {}) }];
          etat.mouvements = [{ id: 'MVPA-' + p.id, date: jour, lib: 'Scolarité ' + num + ' — ' + e.nom + ' ' + e.prenom, type: 'in', montant: credite, mode, paiementId: 'PA-' + p.id }, ...(etat.mouvements || [])];
        }
        // Le secrétariat et la direction sont prévenus dans Kinta École (cloche en haut de l'écran).
        etat.alertesEquipe = [alertePaiement(etat, p, e, { num: credite > 0 ? num : '', credite, excedent, mode, jour }), ...(etat.alertesEquipe || [])].slice(0, 300);
      });
      // Déjà réglé entre-temps au secrétariat, ou élève parti : la direction décide du trop-perçu.
      run('UPDATE paiements_portail SET recu_num=?, excedent=?, message=? WHERE id=?', [deja || credite > 0 ? num : null, excedent, excedent ? 'Trop-perçu à rembourser ou à affecter' : p.message || null, p.id]);
    });
  } catch (err) { console.error('Reçu du paiement ' + p.id + ' : ' + err.message); }
  return get('SELECT * FROM paiements_portail WHERE id=?', [p.id]);
}
const pourParent = p => ({ id: p.id, eleveId: p.eleve_id, montant: p.montant, operateur: OPERATEURS[p.operateur]?.nom || p.operateur, statut: p.statut, message: p.message || '', recu: p.recu_num || '', date: p.cree_le, simulation: !!p.simulation });
const deLAuteur = (id, auteur) => all('SELECT * FROM paiements_portail WHERE boutique_id=? AND auteur=? ORDER BY cree_le DESC LIMIT 20', [id, auteur]).map(pourParent);
const lister = id => all('SELECT * FROM paiements_portail WHERE boutique_id=? ORDER BY cree_le DESC LIMIT 300', [id]);
function reglerExcedent(id, pid, user, note){
  const p = get('SELECT * FROM paiements_portail WHERE id=? AND boutique_id=?', [pid, id]);
  if (!p || !p.excedent) throw erreur('Aucun trop-perçu sur ce paiement', 404);
  if (!String(note || '').trim()) throw erreur('Indiquez ce qui a été fait');
  run('UPDATE paiements_portail SET excedent=0, regle_par=?, message=? WHERE id=?', [user.nom || user.login, 'Trop-perçu de ' + p.excedent + ' FCFA : ' + String(note).trim().slice(0, 200), pid]);
}
module.exports = { OPERATEURS, disponibles, publique, configurer, demander, verifier, verifierTous, pourParent, deLAuteur, lister, reglerExcedent, clients };
