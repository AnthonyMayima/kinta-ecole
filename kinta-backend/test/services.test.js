'use strict';
// Mots de passe provisoires, historique des notes, sauvegarde externe, alertes,
// espace en ligne dans les deux sens, paiement Mobile Money, numéros simultanés.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const EC = require('../../assets/js/ecole-core');
const SC = require('../../assets/js/ecole-scolaire');
const DEMO = require('../../assets/js/ecole-demo');

const ECOLE = 43161, LIGNE = 43162, dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'kinta-services-')), serveurs = {};
const JOUR = new Date().toISOString().slice(0, 10), PDF = { nom: 'document.pdf', data: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 test').toString('base64') }, CLE = 'cle-de-synchronisation-test';
const attendre = ms => new Promise(r => setTimeout(r, ms));
async function demarrer(port, extra = {}){
  serveurs[port] = spawn(process.execPath, ['src/server.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT: String(port), DB_PATH: path.join(dossier, port + '.db'), NODE_ENV: 'test', JWT_SECRET: 'secret-' + port, SAUVEGARDE_DOSSIER: '', ...extra }, stdio: 'ignore' });
  for (let i = 0; i < 250; i++){ try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return; } catch (_) {} await attendre(100); }
  throw new Error('Le serveur ' + port + ' ne démarre pas');
}
const api = port => async (chemin, { jeton, corps, methode } = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/api${chemin}`, { method: methode || (corps ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: 'Bearer ' + jeton } : {}) }, body: corps && JSON.stringify(corps) });
  return { statut: r.status, d: await r.json().catch(() => ({})) };
};
const E = api(ECOLE), L = api(LIGNE);
const bon = r => { assert.equal(r.statut, 200, JSON.stringify(r.d)); return r.d; };
const entrer = async (login, password) => bon(await E('/auth/login', { corps: { login, password } }));
const etat = async jeton => bon(await E('/state', { jeton }));
const ecrire = (jeton, e) => E('/state', { jeton, methode: 'PUT', corps: { state: e.state, base_version: e.version } });
let admin, prof;

test.before(async () => {
  await Promise.all([demarrer(ECOLE), demarrer(LIGNE, { ALLOW_PARENTS_SYNC: 'true' })]);
  admin = (await entrer('admin', 'kinta2026')).token;
  const avant = await etat(admin);
  bon(await E('/ecole/demo', { jeton: admin, corps: { state: { ...avant.state, ...DEMO.ecoleDemo(JOUR) }, ...DEMO.ecoleDemoComplet(JOUR, { nom: 'École' }) } }));
  prof = (await entrer('prof.maths', 'ecole2026')).token;
});
test.after(() => { Object.values(serveurs).forEach(s => s.kill()); fs.rmSync(dossier, { recursive: true, force: true }); });

test('mot de passe provisoire : signalé, à changer, refusé hors de l\'école fictive', async () => {
  const r = await entrer('admin', 'kinta2026');
  assert.deepEqual([r.user.mdpProvisoire, r.user.mdpFacultatif], [true, true]);
  bon(await E('/users', { jeton: admin, corps: { login: 'nouveau', password: 'provisoire-1', role: 'censeur', nom: 'Nouveau' } }));
  // L'école devient réelle : le compte ne peut plus rien faire avant d'avoir changé son mot de passe.
  const e = await etat(admin); e.state.reglagesEcole.donneesFictives = false; bon(await ecrire(admin, e));
  const n = (await entrer('nouveau', 'provisoire-1'));
  assert.equal(n.user.mdpFacultatif, false);
  assert.equal((await E('/state', { jeton: n.token })).d.code, 'MDP_PROVISOIRE');
  const changer = p => E('/auth/change-password', { jeton: n.token, corps: { old_password: 'provisoire-1', new_password: p } });
  assert.equal((await changer('ecole2026')).statut, 400); assert.equal((await changer('provisoire-1')).statut, 400);
  bon(await changer('Mon-mot-a-moi')); bon(await E('/state', { jeton: n.token }));
  // L'admin aussi ; il retrouve ensuite l'école fictive pour la suite des essais.
  assert.equal((await E('/state', { jeton: admin })).statut, 403);
  bon(await E('/auth/change-password', { jeton: admin, corps: { old_password: 'kinta2026', new_password: 'Direction-2026!' } }));
  const id = bon(await E('/users', { jeton: admin })).users.find(u => u.login === 'nouveau').id;
  bon(await E('/users/' + id + '/mot-de-passe', { jeton: admin, methode: 'PUT', corps: { password: 'oublie-2026' } }));
  assert.equal((await entrer('nouveau', 'oublie-2026')).user.mdpProvisoire, true);
  const f = await etat(admin); f.state.reglagesEcole.donneesFictives = true; bon(await ecrire(admin, f));
});

test('historique des notes : ancienne et nouvelle valeur, auteur, accès par rôle', async () => {
  let p = await etat(prof); const a = p.state.affectations.find(x => x.profId === 'demo-prof-maths' && !EC.refusSaisie(p.state, { classeId: x.classeId, matiereId: x.matiereId, trimestre: SC.trimestreDeLaDate(p.state.calendrier, JOUR) }, x.profId, JOUR));
  if (!a){ // trimestre validé ou vacances : la direction rouvre la matière
    const d = await etat(admin), x = d.state.affectations.find(y => y.profId === 'demo-prof-maths'); for (const k of Object.keys(d.state.validations)) if (k.startsWith(x.classeId + '|')) d.state.validations[k].rouvertes = [x.matiereId]; bon(await ecrire(admin, d)); p = await etat(prof);
  }
  const aff = a || p.state.affectations.find(x => x.profId === 'demo-prof-maths'), tri = ['T1', 'T2', 'T3'].find(t => !EC.refusSaisie(p.state, { classeId: aff.classeId, matiereId: aff.matiereId, trimestre: t }, aff.profId, JOUR));
  const [e1, e2] = p.state.eleves.filter(e => e.classeId === aff.classeId);
  p.state.evaluations.push({ id: 'EVT', classeId: aff.classeId, matiereId: aff.matiereId, trimestre: tri, type: 'devoir', libelle: 'Essai', date: JOUR, sur: 20, notes: { [e1.id]: 8 } }); bon(await ecrire(prof, p));
  p = await etat(prof); const ev = p.state.evaluations.find(x => x.id === 'EVT'); ev.notes[e1.id] = 14; ev.notes[e2.id] = 11; bon(await ecrire(prof, p));
  let h = bon(await E('/ecole/historique-notes?evaluation=EVT', { jeton: admin })).lignes;
  assert.deepEqual(h.map(x => x.action).sort(), ['Ajout', 'Création', 'Modification']);
  const m = h.find(x => x.action === 'Modification'); assert.deepEqual([m.ancienne, m.nouvelle, m.user_nom, m.eleve_id], ['8', '14', 'M. Samba', e1.id]);
  p = await etat(prof); p.state.evaluations = p.state.evaluations.filter(x => x.id !== 'EVT'); bon(await ecrire(prof, p));
  h = bon(await E('/ecole/historique-notes?evaluation=EVT&corrections=1', { jeton: admin })).lignes;
  assert.equal(JSON.parse(h.find(x => x.action === 'Évaluation supprimée').ancienne)[e1.id], 14);
  const autre = (await entrer('prof.lettres', 'ecole2026')).token, sec = (await entrer('secretaire', 'ecole2026')).token;
  assert.equal(bon(await E('/ecole/historique-notes?evaluation=EVT', { jeton: autre })).lignes.length, 0);
  assert.equal((await E('/ecole/historique-notes', { jeton: sec })).statut, 403);
});

test('sauvegarde hors de l\'ordinateur, clé absente signalée, restauration contrôlée', async t => {
  const ailleurs = fs.mkdtempSync(path.join(os.tmpdir(), 'kinta-cle-')), cle = path.join(ailleurs, 'cle-usb'); fs.mkdirSync(cle); t.after(() => fs.rmSync(ailleurs, { recursive: true, force: true }));
  bon(await E('/ecole/fichiers', { jeton: prof, corps: { ...PDF, contexte: 'ressource' } }));
  assert.equal((await E('/ecole/sauvegardes', { jeton: prof })).statut, 403);
  assert.equal((await E('/ecole/sauvegardes', { jeton: admin, methode: 'PUT', corps: { dossier: path.join(dossier, 'nulle-part') } })).statut, 400);
  assert.equal(bon(await E('/ecole/sauvegardes', { jeton: admin })).alerte, true);
  const r = bon(await E('/ecole/sauvegardes', { jeton: admin, methode: 'PUT', corps: { dossier: cle } }));
  assert.equal(r.derniere.ok, true); assert.equal(r.alerte, false); assert.ok(r.derniere.fichiers >= 1);
  const { restaurer } = require('../outils/restaurer'), cible = path.join(dossier, 'restauree', 'kinta.db');
  await restaurer(cle, cible); assert.ok(fs.existsSync(cible) && fs.existsSync(path.join(dossier, 'restauree', 'fichiers-kinta')));
  fs.writeFileSync(path.join(dossier, 'abimee.db'), 'rien'); await assert.rejects(restaurer(path.join(dossier, 'abimee.db'), cible)); assert.ok(fs.existsSync(cible), 'la base en place n\'est pas touchée');
  fs.renameSync(cle, cle + '-retiree');
  const manque = await E('/ecole/sauvegardes/maintenant', { jeton: admin, methode: 'POST' }); assert.match(manque.d.error, /absent/);
  assert.equal(bon(await E('/ecole/sauvegardes', { jeton: admin })).derniere.ok, false);
});

test('alertes : une seule par absence du jour, clés masquées, rien d\'envoyé pour l\'école fictive', async () => {
  assert.equal((await E('/ecole/alertes', { jeton: admin, methode: 'PUT', corps: { canal: 'http', url: 'http://sms.example/{numero}/{message}' } })).statut, 400);
  const c = { canal: 'http', url: 'https://sms.example/?t={numero}&m={message}', cle: 'cle-secrete-9876', absence: true, convocation: true, annonce: true, incident: true };
  const r = bon(await E('/ecole/alertes', { jeton: admin, methode: 'PUT', corps: c })).reglages; assert.equal(r.cle, '••••9876');
  assert.equal((await E('/ecole/alertes', { jeton: admin, methode: 'PUT', corps: { ...r, url: 'https://pirate.example/?t={numero}&m={message}' } })).statut, 400, 'la clé ne part pas vers une autre adresse');
  const e = await etat(admin), eleve = e.state.eleves[0]; assert.ok(!JSON.stringify(e.state).includes('cle-secrete'));
  for (const s of ['Matin', 'Après-midi']) e.state.absences.push({ id: 'AB' + s, eleveId: eleve.id, classeId: eleve.classeId, date: JOUR, seance: s, type: 'absence', justifie: false });
  e.state.convocations.push({ id: 'CVT', eleveId: eleve.id, cible: 'parent', date: EC.addDays(JOUR, 2), heure: '10:00', motif: 'Résultats à améliorer', statut: 'Envoyée', creeLe: JOUR });
  bon(await ecrire(admin, e));
  const j = bon(await E('/ecole/alertes', { jeton: admin })).journal;
  assert.deepEqual(j.map(a => a.motif).sort(), ['absence', 'convocation']);
  assert.ok(j.every(a => a.statut === 'En attente' && /^[\x20-\x7e]+$/.test(a.texte) && a.tel.startsWith('242')));
});

test('messages envoyés à l\'opérateur : adresse, clé, modèle WhatsApp', async () => {
  process.env.DB_PATH = path.join(dossier, 'unitaire.db');
  const { transmettre } = require('../src/alertes'), vus = [], faux = statut => async (url, o) => { vus.push({ url, o }); return { ok: statut < 300, status: statut }; };
  await transmettre({ canal: 'http', url: 'https://sms.example/?t={numero}&m={message}', cle: 'K' }, { tel: '242061234567', texte: 'a & b' }, faux(200));
  assert.equal(vus[0].url, 'https://sms.example/?t=242061234567&m=a%20%26%20b'); assert.equal(vus[0].o.headers.Authorization, 'Bearer K');
  await transmettre({ canal: 'whatsapp', telephoneId: '99', cle: 'K', modele: 'alerte_ecole' }, { tel: '242061234567', texte: 'Bonjour' }, faux(200));
  assert.equal(JSON.parse(vus[1].o.body).template.components[0].parameters[0].text, 'Bonjour');
  await assert.rejects(transmettre({ canal: 'twilio', compte: 'A', cle: 'K', expediteur: '+1' }, { tel: '2', texte: 'x' }, faux(401)), e => e.definitif === true);
});

test('opérateurs Mobile Money : demande, états, montant confirmé contrôlé', async () => {
  const { clients } = require('../src/paiements-en-ligne'), vrai = global.fetch, appels = []; let reponse;
  global.fetch = async (url, o) => { appels.push({ url, o }); const d = /token/.test(url) ? { access_token: 'J' } : reponse; return { ok: (d.http || 200) < 300, status: d.http || 200, json: async () => d }; };
  try {
    const c = { url: 'https://mtn.example', apiUser: 'u', apiKey: 'k', subscriptionKey: 's', targetEnvironment: 'mtncongo' }, p = { id: 'P1', montant: 5000, tel: '242061234567' };
    reponse = { http: 202 }; await clients.mtn.demander(c, p, 'Scolarite');
    const env = appels.at(-1); assert.equal(env.o.headers['X-Reference-Id'], 'P1'); assert.equal(JSON.parse(env.o.body).payer.partyId, p.tel);
    reponse = { status: 'SUCCESSFUL', amount: '5000', currency: 'XAF', financialTransactionId: 77 }; assert.deepEqual((await clients.mtn.verifier(c, p)).statut, 'Réussi');
    reponse = { status: 'SUCCESSFUL', amount: '50', currency: 'XAF' }; await assert.rejects(clients.mtn.verifier(c, p), /montant/);
    reponse = { http: 404 }; assert.equal((await clients.mtn.verifier(c, p)).statut, 'inconnu');
    reponse = { data: { transaction: { status: 'TF' } } }; assert.equal((await clients.airtel.verifier({ url: 'https://airtel.example' }, p)).statut, 'Échoué');
    reponse = { data: { transaction: { status: 'TIP' } } }; assert.equal((await clients.airtel.verifier({ url: 'https://airtel.example' }, p)).statut, 'En attente');
  } finally { global.fetch = vrai; }
});

test('espace en ligne : la famille écrit, rend, paie depuis chez elle ; l\'école reçoit et répond', async () => {
  let e = await etat(admin);
  Object.assign(e.state.reglagesEcole, { urlEnLigne: 'http://127.0.0.1:' + LIGNE, cleSynchro: CLE });
  const abs = e.state.absences.find(a => a.type === 'absence' && !a.justifie && e.state.codesEleves[a.eleveId] && e.state.eleves.find(x => x.id === a.eleveId)?.parents.some(q => e.state.codesParents[SC.telCle(q.tel)]) && EC.situationEleve(a.eleveId, e.state.charges, e.state.paiements, JOUR).reste > 5000);
  const eleve = e.state.eleves.find(x => x.id === abs.eleveId), tel = eleve.parents.map(q => SC.telCle(q.tel)).find(t => e.state.codesParents[t]);
  const f = bon(await E('/ecole/fichiers', { jeton: admin, corps: { ...PDF, contexte: 'ressource' } })).fichier;
  e.state.ressources.push({ id: 'RL', titre: 'Devoir', type: 'Devoir à faire', classeIds: [eleve.classeId], profId: 'demo-prof-maths', profNom: 'M. Samba', publieLe: JOUR, dateLimite: EC.addDays(JOUR, 3), rendu: true, fichier: f });
  const sansCode = e.state.eleves.find(x => !e.state.codesEleves[x.id] && !x.parents.some(q => e.state.codesParents[SC.telCle(q.tel)]));
  bon(await ecrire(admin, e));
  const synchro = () => E('/ecole/parents/synchroniser', { jeton: admin, methode: 'POST' });
  const s1 = bon(await synchro()); assert.ok(s1.documents >= 1 && s1.familles > 0 && s1.eleves > 0);
  const enLigne = fs.readFileSync(path.join(dossier, LIGNE + '.db')).toString('latin1');
  for (const secret of ['"salaire"', '"cnss', CLE, '"code":"' + e.state.codesParents[tel].code]) assert.ok(!enLigne.includes(secret), 'absent en ligne : ' + secret);
  if (sansCode) assert.ok(!enLigne.includes(sansCode.matricule));

  const jP = bon(await L('/parents/connexion', { corps: { codeEcole: 'LAU482', tel, code: e.state.codesParents[tel].code } })).token, jE = bon(await L('/eleves/connexion', { corps: { codeEcole: 'LAU482', matricule: eleve.matricule, code: e.state.codesEleves[eleve.id].code } })).token;
  let v = bon(await L('/parents/espace', { jeton: jP })); assert.equal(v.enLigne, true); const x = v.famille.enfants.find(y => y.id === eleve.id);
  assert.equal(JSON.stringify(x), JSON.stringify(bon(await E('/parents/espace', { jeton: bon(await E('/parents/connexion', { corps: { codeEcole: 'LAU482', tel, code: e.state.codesParents[tel].code } })).token })).famille.enfants.find(y => y.id === eleve.id)), 'mêmes informations en ligne et à l\'école');
  bon(await L('/parents/messages', { jeton: jP, corps: { type: 'justificatif', eleveId: eleve.id, refId: abs.id, texte: 'Paludisme', fichier: PDF } }));
  bon(await L('/parents/lu', { jeton: jP, corps: { ids: ['N-TEST'] } }));
  assert.equal((await fetch(`http://127.0.0.1:${LIGNE}/api/eleves/fichiers/${f.id}`, { headers: { Authorization: 'Bearer ' + jE } })).status, 200);
  bon(await L('/eleves/rendus', { jeton: jE, corps: { ressourceId: 'RL', fichier: PDF } }));

  // Paiement : refusé au-delà du reste à payer, réussi une seule fois, reçu créé à l'école.
  const payer = c => L('/parents/paiements', { jeton: jP, corps: { eleveId: eleve.id, operateur: 'mtn', tel: '06 123 45 67', ...c } });
  assert.equal((await payer({ montant: x.finances.reste + 1 })).statut, 400); assert.equal((await payer({ montant: 5000, tel: '05 123 45 67' })).statut, 400);
  const refuse = bon(await payer({ montant: 1000, tel: '06 123 45 00' })).paiement, p = bon(await payer({ montant: 5000 })).paiement; assert.equal(p.statut, 'En attente');
  await attendre(6500); for (const id of [refuse.id, p.id]) bon(await L('/parents/paiements/' + id, { jeton: jP }));
  assert.deepEqual((await Promise.all([refuse, p].map(y => L('/parents/paiements/' + y.id, { jeton: jP })))).map(r => r.d.paiement.statut), ['Échoué', 'Réussi']);
  assert.equal((await payer({ montant: x.finances.reste })).statut, 400, 'le paiement en route compte déjà');
  const s2 = bon(await synchro()); assert.deepEqual([s2.recus, s2.paiements], [2, 1]);
  const apres = await etat(admin), recus = apres.state.paiements.filter(y => y.id === 'PA-' + p.id);
  assert.equal(recus.length, 1); assert.equal(recus[0].montant, 5000); assert.equal(apres.state.mouvements.filter(m => m.paiementId === recus[0].id).length, 1);
  v = bon(await L('/parents/espace', { jeton: jP })); assert.equal(v.famille.enfants.find(y => y.id === eleve.id).finances.reste, x.finances.reste - 5000); assert.equal(v.paiementsEnLigne.find(y => y.id === p.id).recu, recus[0].num);

  const d = bon(await E('/ecole/demandes', { jeton: admin })).demandes.find(y => y.ref_id === abs.id);
  assert.equal((await fetch(`http://127.0.0.1:${ECOLE}/api/ecole/fichiers/${d.fichier_id}`, { headers: { Authorization: 'Bearer ' + admin } })).status, 200);
  assert.equal(bon(await E('/ecole/rendus/RL', { jeton: admin })).rendus.length, 1);
  assert.equal(bon(await E('/ecole/lectures', { jeton: admin })).lectures['N-TEST'].nombre, 1);
  bon(await E('/ecole/demandes/' + d.id, { jeton: admin, methode: 'PATCH', corps: { reponse: 'Bon rétablissement' } }));
  const s3 = bon(await synchro()); assert.deepEqual([s3.recus, s3.paiements], [0, 0], 'rien n\'est pris deux fois');
  v = bon(await L('/parents/espace', { jeton: jP })); assert.equal(v.envois.find(y => y.ref_id === abs.id).reponse, 'Bon rétablissement'); assert.ok(v.envois.find(y => y.ref_id === abs.id).fichier_nom);
  assert.equal((await etat(admin)).state.paiements.filter(y => y.id === 'PA-' + p.id).length, 1);

  // Dix essais faux bloquent ce compte.
  let dernier; for (let i = 0; i < 11; i++) dernier = await L('/parents/connexion', { corps: { codeEcole: 'LAU482', tel, code: '00000' + i } }); assert.equal(dernier.statut, 429);
});

test('deux encaissements simultanés : deux numéros de reçu différents', () => {
  const s = DEMO.ecoleDemo(JOUR), num = EC.prochainRecu(s), serveur = { ...s, paiements: [...s.paiements, { id: 'A', num }], mouvements: [] }, local = { ...s, paiements: [...s.paiements, { id: 'B', num }, { id: 'A', num }], mouvements: [{ id: 'M', paiementId: 'B', lib: 'Scolarité ' + num + ' — X' }] };
  EC.corrigerNumeros(local, serveur); const b = local.paiements.find(p => p.id === 'B').num;
  assert.notEqual(b, num); assert.equal(local.paiements.find(p => p.id === 'A').num, num); assert.ok(local.mouvements[0].lib.includes(b));
});
