'use strict';
// Inscriptions tardives, exclusions, bulletins du mois, communications, corrections, application mobile.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const EC = require('../../assets/js/ecole-core');
const SC = require('../../assets/js/ecole-scolaire');
const DEMO = require('../../assets/js/ecole-demo');

const PORT = '43153', base = 'http://127.0.0.1:' + PORT, dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'kinta-nouveautes-'));
const JOUR = new Date().toISOString().slice(0, 10), HIER = EC.addDays(JOUR, -1), DEMAIN = EC.addDays(JOUR, 1);
const PDF = { nom: 'document.pdf', data: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 test').toString('base64') };
let server, admin, sec, cen, prof;
async function req(chemin, { jeton, corps, methode } = {}){
  const r = await fetch(base + chemin, { method: methode || (corps ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: 'Bearer ' + jeton } : {}) }, body: corps && JSON.stringify(corps) });
  return { statut: r.status, d: await r.json().catch(() => ({})) };
}
const login = async (nom, password) => { const r = await req('/api/auth/login', { corps: { login: nom, password } }); assert.equal(r.statut, 200, nom + ' ' + JSON.stringify(r.d)); return r.d.token; };
const etat = async jeton => (await req('/api/state', { jeton })).d;
/* Lit l'état du rôle, le change, l'enregistre et rend la réponse du serveur. */
async function changer(jeton, fn){ const e = await etat(jeton); fn(e.state); return req('/api/state', { jeton, methode: 'PUT', corps: { state: e.state, base_version: e.version } }); }
const reussi = r => assert.equal(r.statut, 200, JSON.stringify(r.d));
const parentDe = async (s, e) => {
  const tel = e.parents.map(p => SC.telCle(p.tel)).find(t => s.codesParents[t]);
  return (await req('/api/parents/connexion', { corps: { codeEcole: 'LAU482', tel, code: s.codesParents[tel].code } })).d.token;
};
const eleveDe = (s, e) => req('/api/eleves/connexion', { corps: { codeEcole: 'LAU482', matricule: e.matricule, code: s.codesEleves[e.id]?.code } });
const avecCode = s => e => (e.statut || 'Inscrit') === 'Inscrit' && e.parents.some(p => s.codesParents[SC.telCle(p.tel)]);

test.before(async () => {
  server = spawn(process.execPath, ['src/server.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT, DB_PATH: path.join(dossier, 'test.db'), NODE_ENV: 'test', JWT_SECRET: 'kinta-nouveautes-test' }, stdio: 'ignore' });
  let pret = false;
  for (let i = 0; i < 250 && !pret; i++){ try { pret = (await fetch(base + '/health')).ok; } catch (_) {} if (!pret) await new Promise(r => setTimeout(r, 100)); }
  assert.ok(pret, 'Le serveur de test ne démarre pas');
  admin = await login('admin', 'kinta2026');
  const avant = await etat(admin);
  reussi(await req('/api/ecole/demo', { jeton: admin, corps: { state: { ...avant.state, ...DEMO.ecoleDemo(JOUR) }, ...DEMO.ecoleDemoComplet(JOUR, { nom: 'École' }) } }));
  [sec, cen, prof] = await Promise.all([login('secretaire', 'ecole2026'), login('censeur', 'ecole2026'), login('prof.maths', 'ecole2026')]);
});
test.after(() => { server?.kill(); fs.rmSync(dossier, { recursive: true, force: true }); });

test('inscription après la période : le secrétariat demande, le directeur décide', async () => {
  const nouvel = (s, id, statut) => ({ id, matricule: 'T-' + id, nom: 'TARDIF', prenom: id, sexe: 'F', parents: [], classeId: s.classes.find(c => c.niveau === '5e').id, anneeId: s.annee.id, statut, nouveau: true, dateInscription: JOUR, reductions: [], abonnements: [], ...(statut === EC.ATTENTE ? { demande: { nouveau: true, depuisMois: EC.moisDeLAnnee(s.annee)[0].cle, fraisIds: [], le: JOUR } } : {}) });
  // Pendant la période, le secrétariat inscrit directement.
  reussi(await changer(admin, s => { s.reglagesEcole.finInscriptions = DEMAIN; }));
  reussi(await changer(sec, s => s.eleves.push(nouvel(s, 'ATEMPS', 'Inscrit'))));
  // Après la période, une inscription directe est refusée ; la demande passe.
  reussi(await changer(admin, s => { s.reglagesEcole.finInscriptions = HIER; }));
  const refus = await changer(sec, s => s.eleves.push(nouvel(s, 'TARD', 'Inscrit')));
  assert.equal(refus.statut, 403); assert.match(refus.d.error, /approuvée par le directeur/);
  reussi(await changer(sec, s => s.eleves.push(nouvel(s, 'TARD', EC.ATTENTE))));
  assert.ok(!EC.elevesActifs((await etat(admin)).state).some(e => e.id === 'TARD'), 'pas encore dans la classe');
  // Ni le secrétariat ni le censeur ne peuvent accepter, et aucun frais n'est créé avant l'accord.
  for (const j of [sec, cen]) assert.equal((await changer(j, s => { s.eleves.find(e => e.id === 'TARD').statut = 'Inscrit'; })).statut, 403);
  assert.equal((await changer(sec, s => s.charges.push({ id: 'CX', eleveId: 'TARD', cat: 'ecolage', libelle: 'x', montant: 100, echeance: JOUR }))).statut, 403);
  let n = 0; reussi(await changer(admin, s => EC.approuverInscription(s, 'TARD', { aujourdhui: JOUR, idGen: () => 'CHT' + (++n), par: 'Direction' })));
  const s = (await etat(admin)).state;
  assert.equal(s.eleves.find(e => e.id === 'TARD').statut, 'Inscrit'); assert.ok(s.charges.some(c => c.eleveId === 'TARD'), 'frais créés après l\'accord');
});

test('exclusion : seulement le directeur et le censeur général', async () => {
  const [a, b] = EC.elevesActifs((await etat(admin)).state).slice(0, 2).map(e => e.id);
  const statut = (id, v) => s => { const e = s.eleves.find(x => x.id === id); e.statut = v; e.motifStatut = 'Motif'; e.dateStatut = JOUR; };
  assert.equal((await changer(sec, statut(a, 'Exclu'))).statut, 403);
  assert.equal((await changer(sec, s => { s.eleves = s.eleves.filter(e => e.id !== a); })).statut, 403, 'un élève qui a payé ne disparaît pas');
  reussi(await changer(cen, statut(a, 'Exclu'))); reussi(await changer(admin, statut(b, 'Exclu')));
  assert.equal((await changer(sec, statut(a, 'Inscrit'))).statut, 403, 'le secrétariat ne réintègre pas');
  assert.equal((await changer(cen, statut(b, 'Transféré'))).statut, 403);
  reussi(await changer(cen, statut(a, 'Inscrit'))); reussi(await changer(admin, statut(b, 'Inscrit')));
});

test('bulletin du mois : visible par la famille seulement une fois publié, avec un lien direct', async () => {
  const s = (await etat(admin)).state, ev = s.evaluations.find(e => e.type === 'mensuelle' && s.eleves.some(x => x.classeId === e.classeId && avecCode(s)(x)));
  assert.ok(ev, 'la démonstration contient des compositions mensuelles');
  const eleve = s.eleves.find(x => x.classeId === ev.classeId && avecCode(s)(x)), cles = Object.keys(s.bulletinsMensuels).filter(k => k.startsWith(ev.classeId + '|') && s.bulletinsMensuels[k].publie);
  const jeton = await parentDe(s, eleve), vue = async () => { const d = (await req('/api/parents/espace', { jeton })).d; return JSON.stringify(d).match(new RegExp('BUL-' + eleve.id + '-\\d{4}-\\d{2}(?!\\d)', 'g')) || []; };
  const publier = (v, qui = admin) => changer(qui, x => { for (const k of cles) x.bulletinsMensuels[k].publie = v; });
  assert.equal((await publier(false, cen)).statut, 403, 'le censeur ne retire pas un bulletin publié');
  assert.ok(cles.length); reussi(await publier(false)); assert.deepEqual(await vue(), []);
  reussi(await publier(true)); assert.ok((await vue()).length >= cles.length);
  const n = SC.notificationsEleve((await etat(admin)).state, eleve, 'parents', JOUR).find(x => x.lien?.mois);
  assert.equal(n.lien.page, 'bulletin');
  assert.equal((await changer(prof, x => { x.bulletinsMensuels = {}; })).statut === 200 && Object.keys((await etat(admin)).state.bulletinsMensuels).length, Object.keys(s.bulletinsMensuels).length, 'un professeur ne publie ni ne retire');
});

test('espace élève : de la 4e à la Terminale', async () => {
  for (const n of ['PS', 'CM2', '6e', '5e']) assert.equal(EC.niveauEspaceEleve(n), false, n);
  for (const n of ['4e', '3e']) assert.equal(EC.niveauEspaceEleve(n), true, n);
  const s0 = (await etat(admin)).state, cinq = s0.eleves.find(e => s0.classes.find(c => c.id === e.classeId)?.niveau === '5e' && e.statut === 'Inscrit'), quatre = s0.eleves.find(e => s0.codesEleves[e.id] && EC.espaceEleve(s0, e));
  // Même avec un code donné par erreur, un élève de 5e n'entre pas.
  reussi(await changer(admin, s => { s.codesEleves[cinq.id] = { ...s.codesEleves[quatre.id], code: '123456' }; }));
  const s = (await etat(admin)).state, refus = await eleveDe(s, cinq);
  assert.equal(refus.statut, 403); assert.match(refus.d.error, /4e à la Terminale/);
  assert.equal((await eleveDe(s, quatre)).statut, 200);
});

test('communication avec PDF : ouverte par les destinataires, fermée aux autres', async () => {
  const f = (await req('/api/ecole/fichiers', { jeton: sec, corps: { ...PDF, contexte: 'notification' } })); reussi(f);
  const s = (await etat(admin)).state, dedans = s.eleves.find(avecCode(s)), tels = new Set(dedans.parents.map(p => SC.telCle(p.tel)));
  const classesDuParent = new Set(s.eleves.filter(e => e.parents.some(p => tels.has(SC.telCle(p.tel)))).map(e => e.classeId));
  const dehors = s.eleves.find(e => avecCode(s)(e) && s.eleves.filter(x => x.parents.some(p => e.parents.some(q => SC.telCle(q.tel) === SC.telCle(p.tel)))).every(x => x.classeId !== dedans.classeId) && !classesDuParent.has(e.classeId));
  reussi(await changer(sec, x => x.notifications.push({ id: 'COMTEST', type: 'information', titre: 'Sortie', texte: '', date: JOUR, publics: ['parents'], classeIds: [dedans.classeId], fichier: f.d.fichier })));
  const ouvrir = async e => (await fetch(base + '/api/parents/fichiers/' + f.d.fichier.id, { headers: { Authorization: 'Bearer ' + await parentDe(s, e) } })).status;
  assert.equal(await ouvrir(dedans), 200); assert.equal(await ouvrir(dehors), 404);
});

test('devoir : l\'élève rend, son professeur corrige, l\'élève reçoit la note et la copie', async () => {
  const s = (await etat(admin)).state, aff = s.affectations.find(a => a.profId === 'demo-prof-maths' && s.eleves.some(e => e.classeId === a.classeId && s.codesEleves[e.id])), eleve = s.eleves.find(e => e.classeId === aff.classeId && s.codesEleves[e.id] && e.statut === 'Inscrit');
  reussi(await changer(prof, x => x.ressources.push({ id: 'RCOR', titre: 'Fonctions', type: 'Devoir', matiereId: aff.matiereId, classeIds: [aff.classeId], profId: aff.profId, profNom: 'M. Samba', publieLe: JOUR, dateLimite: EC.addDays(JOUR, 3), rendu: true })));
  const jeton = (await eleveDe(s, eleve)).d.token, rendre = () => req('/api/eleves/rendus', { jeton, corps: { ressourceId: 'RCOR', fichier: PDF } });
  reussi(await rendre());
  const copie = (await req('/api/ecole/rendus/RCOR', { jeton: prof })).d.rendus[0], corriger = (j, corps) => req('/api/ecole/rendus/' + copie.id, { jeton: j, methode: 'PATCH', corps });
  const autre = await login('prof.francais', 'ecole2026').catch(() => null);
  if (autre) assert.equal((await corriger(autre, { note: '10' })).statut, 403);
  assert.equal((await corriger(sec, { note: '10' })).statut, 403);
  assert.equal((await corriger(prof, { note: '25' })).statut, 400); assert.equal((await corriger(prof, {})).statut, 400);
  reussi(await corriger(prof, { note: '14,5', commentaire: 'Bon travail', fichier: PDF }));
  const d = (await req('/api/eleves/espace', { jeton })).d, n = d.eleve.notifications.find(x => x.type === 'correction');
  assert.match(n.texte, /14,5\/20\. Bon travail/); assert.equal(n.lien.page, 'matiere');
  const corrige = (await req('/api/ecole/rendus/RCOR', { jeton: prof })).d.rendus[0].corrige_id;
  assert.equal((await fetch(base + '/api/eleves/fichiers/' + corrige, { headers: { Authorization: 'Bearer ' + jeton } })).status, 200);
  assert.equal((await rendre()).statut, 400, 'une copie corrigée ne change plus');
});

test('parent : absence annoncée et paiement simulé, accepté puis refusé', async () => {
  const s = (await etat(admin)).state, e = s.eleves.find(x => avecCode(s)(x) && EC.situationEleve(x.id, s.charges, s.paiements, JOUR).reste >= 2000), jeton = await parentDe(s, e);
  const absence = refId => req('/api/parents/messages', { jeton, corps: { type: 'absence', eleveId: e.id, refId, texte: 'Maladie' } });
  assert.equal((await absence(DEMAIN + '|' + JOUR)).statut, 400); reussi(await absence(JOUR + '|' + DEMAIN));
  assert.ok((await req('/api/ecole/demandes', { jeton: sec })).d.demandes.some(d => d.type === 'absence'));
  const payer = async tel => {
    let p = await req('/api/parents/paiements', { jeton, corps: { eleveId: e.id, montant: 1000, operateur: 'mtn', tel } }); reussi(p); p = p.d.paiement;
    for (let i = 0; i < 30 && !p.recu && p.statut !== 'Échoué'; i++){ await new Promise(r => setTimeout(r, 500)); p = (await req('/api/parents/paiements/' + p.id, { jeton })).d.paiement; }
    return p;
  };
  const ok = await payer('06 612 34 56'); assert.equal(ok.statut, 'Réussi'); assert.match(ok.recu, /^RC-/);
  assert.equal((await payer('06 612 34 00')).statut, 'Échoué');
  assert.equal((await etat(admin)).state.paiements.filter(p => p.par === 'Espace parents' && p.eleveId === e.id && p.montant === 1000).length, 1);
  // Le secrétariat est prévenu : élève, parent, montant et reste dû ; rien pour le paiement refusé.
  const vu = (await etat(sec)).state, alertes = (vu.alertesEquipe || []).filter(a => a.eleveId === e.id);
  assert.equal(alertes.length, 1); const al = alertes[0];
  assert.equal(al.type, 'paiement_parent'); assert.equal(al.montant, 1000); assert.equal(al.recu, ok.recu);
  assert.equal(al.reste, EC.situationEleve(e.id, vu.charges, vu.paiements, JOUR).reste);
  assert.ok(al.parent && al.parent !== 'un parent', 'le nom du parent est retrouvé avec son numéro');
  assert.ok(!('alertesEquipe' in (await etat(cen)).state), 'le censeur ne voit pas les montants');
  // Une sauvegarde du secrétariat ne peut pas les effacer.
  reussi(await changer(sec, s => { s.alertesEquipe = []; }));
  assert.equal(((await etat(admin)).state.alertesEquipe || []).filter(a => a.eleveId === e.id).length, 1);
});

test('événements : le secrétariat en ajoute, mais ne touche ni aux vacances ni aux jours fériés', async () => {
  const ev = { id: 'EV-SEC', titre: 'Réunion des parents de 3e', date: DEMAIN, type: 'Réunion', publics: ['parents'], classeIds: [] };
  reussi(await changer(sec, s => { s.calendrier.evenements.push(ev); s.calendrier.conges = []; s.calendrier.feries = []; }));
  const cal = (await etat(admin)).state.calendrier;
  assert.ok(cal.evenements.some(x => x.id === 'EV-SEC'));
  assert.ok(cal.conges.length && cal.feries.length, 'vacances et jours fériés gardés');
  reussi(await changer(sec, s => { s.calendrier.evenements = s.calendrier.evenements.filter(x => x.id !== 'EV-SEC'); }));
  assert.ok(!(await etat(admin)).state.calendrier.evenements.some(x => x.id === 'EV-SEC'));
});

test('besoin d\'aide : demande au support, suivie par son auteur et traitée par Kinta', async () => {
  const demande = { categorie: 'frais', urgence: 'bloquant', sujet: 'Reçu introuvable', description: 'Après un encaissement, le reçu ne s\'affiche pas dans la fiche.', contactMode: 'tel', contact: '06 600 00 00' };
  assert.equal((await req('/api/support', { jeton: sec, corps: { ...demande, categorie: 'inconnue' } })).statut, 400);
  assert.equal((await req('/api/support', { jeton: sec, corps: { ...demande, description: 'court' } })).statut, 400);
  const r = await req('/api/support', { jeton: sec, corps: demande }); reussi(r);
  assert.match(r.d.demande.numero, /^SUP-\d{4}-\d{5}$/); assert.equal(r.d.demande.statut, 'Nouvelle');
  assert.ok((await req('/api/support', { jeton: sec })).d.demandes.some(d => d.id === r.d.demande.id), 'son auteur la suit');
  assert.ok(!(await req('/api/support', { jeton: prof })).d.demandes.some(d => d.id === r.d.demande.id), 'un collègue ne la voit pas');
  assert.ok((await req('/api/support', { jeton: admin })).d.demandes.some(d => d.id === r.d.demande.id), 'la direction voit celles de l\'école');
});

test('application mobile : même page pour les trois adresses, manifeste et icônes présents', async () => {
  const pages = await Promise.all(['/app', '/parents', '/eleves'].map(async u => { const r = await fetch(base + u); assert.equal(r.status, 200); return r.text(); }));
  assert.ok(pages.every(p => p === pages[0] && p.includes('app.webmanifest')));
  const m = await (await fetch(base + '/app.webmanifest')).json();
  assert.equal(m.display, 'standalone');
  assert.equal((await fetch(base + '/assets/js/app.js')).headers.get('cache-control'), 'no-cache', 'pas d\'ancien programme après une mise à jour');
  for (const i of m.icons) assert.equal((await fetch(new URL(i.src, base + '/'))).status, 200, i.src);
});

test('site d\'essai en ligne : données fictives présentes dès le démarrage, jamais remplacées', async t => {
  const port = '43155', adresse = 'http://127.0.0.1:' + port, d = fs.mkdtempSync(path.join(os.tmpdir(), 'kinta-essai-'));
  let s; t.after(() => { s?.kill(); fs.rmSync(d, { recursive: true, force: true }); });
  const demarrer = async (demo, base = 'essai.db') => {
    if (s){ const fin = new Promise(r => s.once('exit', r)); s.kill(); await fin; }
    s = spawn(process.execPath, ['src/server.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT: port, DB_PATH: path.join(d, base), NODE_ENV: 'production', JWT_SECRET: 'kinta-essai-test-0123456789-0123456789', INITIAL_ADMIN_PASSWORD: 'motdepasse-essai', COMPTES_DEMO: demo }, stdio: 'ignore' });
    for (let i = 0; i < 300; i++){ try { if ((await fetch(adresse + '/health')).ok) return; } catch (_) {} await new Promise(r => setTimeout(r, 100)); }
    throw new Error('Le site d\'essai ne démarre pas');
  };
  const appel = async (chemin, corps, jeton, methode) => { const r = await fetch(adresse + chemin, { method: methode || (corps ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: 'Bearer ' + jeton } : {}) }, body: corps && JSON.stringify(corps) }); return { statut: r.status, d: await r.json() }; };
  const lire = async () => { const jeton = (await appel('/api/auth/login', { login: 'admin', password: 'motdepasse-essai' })).d.token; return { jeton, ...(await appel('/api/state', null, jeton)).d }; };
  await demarrer('true');
  // Sans que la direction se soit connectée : le secrétariat et une famille entrent.
  assert.equal((await appel('/api/auth/login', { login: 'secretaire', password: 'ecole2026' })).statut, 200);
  const etatFictif = DEMO.etatDemo(JOUR), eleve = etatFictif.eleves.find(e => etatFictif.codesEleves[e.id]);
  assert.equal((await appel('/api/eleves/connexion', { codeEcole: 'LAU482', matricule: eleve.matricule, code: etatFictif.codesEleves[eleve.id].code })).statut, 200);
  const e = await lire(); assert.ok(e.state.eleves.length > 100 && e.state.employes.length && Object.keys(e.state.bulletinsMensuels).length);
  // Un redémarrage qui garde la base ne touche à rien.
  e.state.settings.slogan = 'Modifié'; assert.equal((await appel('/api/state', { state: e.state, base_version: e.version }, e.jeton, 'PUT')).statut, 200);
  await demarrer('true'); assert.equal((await lire()).state.settings.slogan, 'Modifié');
  // Une vraie école, sans COMPTES_DEMO, démarre vide.
  await demarrer('', 'vraie.db'); assert.ok(!(await lire()).state?.eleves?.length);
});
