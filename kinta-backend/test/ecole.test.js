'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const EC = require('../../assets/js/ecole-core');

const port = 43141;
const baseUrl = `http://127.0.0.1:${port}`;
const testDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'kinta-ecole-test-'));
let server;

async function request(endpoint, options = {}) {
  const response = await fetch(baseUrl + endpoint, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
  return { response, data: await response.json() };
}

test.before(async () => {
  server = spawn(process.execPath, ['src/server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port), DB_PATH: path.join(testDirectory, 'test.db'), NODE_ENV: 'test', ALLOW_BOUTIQUE_REGISTRATION: 'true', JWT_SECRET: 'kinta-ecole-test', MDP_FACULTATIF: 'true' },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  for (let attempt = 0; attempt < 250; attempt++) {
    try { if ((await fetch(baseUrl + '/health')).ok) return; } catch (_) {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Le serveur de test ne démarre pas');
});
test.after(() => { server?.kill(); fs.rmSync(testDirectory, { recursive: true, force: true }); });

test('calendrier congolais, frais, réductions et répartition des paiements', () => {
  assert.equal(EC.paques(2027), '2027-03-28');
  const annee = EC.anneeParDefaut('2026-12-20');
  assert.equal(annee.id, '2026-2027');
  const mois = EC.moisDeLAnnee(annee);
  assert.equal(mois.length, 9);
  assert.equal(mois[0].cle, '2026-10'); assert.equal(mois[8].cle, '2027-06');
  const cal = EC.calendrierParDefaut(annee);
  assert.ok(cal.feries.some(f => f.date === '2027-03-29' && f.nom === 'Lundi de Pâques'));
  assert.equal(EC.jourSansCours(cal, '2026-12-25'), 'Noël');

  let n = 0; const idGen = () => 'C' + (++n);
  const bareme = EC.baremeParDefaut();
  const eleve = { id: 'E1', reductions: [{ type: 'Fratrie', mode: 'pct', valeur: 25, sur: 'ecolage' }] };
  const charges = EC.chargesInscription({ eleve, classe: { niveau: '6e' }, annee, bareme, nouveau: true, depuisMois: '2026-11', date: '2026-11-03', idGen });
  assert.equal(charges.length, 1 + 8, 'inscription + écolage de novembre à juin');
  assert.equal(charges[0].montant, 20000, 'pas de réduction sur l\'inscription');
  assert.equal(charges[1].montant, 15000, 'écolage 20 000 − 25 %');
  assert.equal(charges[1].echeance, '2026-11-10');

  const ouvertes = EC.chargesOuvertes('E1', charges, []);
  const { affectations, nonAffecte } = EC.affecterPaiement(42000, ouvertes);
  assert.deepEqual(affectations.map(a => a.montant), [20000, 15000, 7000], 'paiement partiel, le plus ancien d\'abord');
  assert.equal(nonAffecte, 0);
  const paiements = [{ id: 'P1', num: 'RC-1', eleveId: 'E1', montant: 42000, affectations }];
  const s = EC.situationEleve('E1', charges, paiements, '2026-12-20');
  assert.equal(s.echu, 20000 + 15000 + 15000 - 42000);
  assert.equal(s.moisRetard, 1);
  assert.equal(EC.numeroInternational('06 123 45 67'), '242061234567');
  assert.equal(EC.validerEtat({ charges, paiements: [{ ...paiements[0], montant: 50000 }] }) !== null, true, 'répartition incohérente refusée');
});

test('chaque rôle de l\'école reçoit et enregistre seulement ce qui le concerne', async () => {
  const registered = await request('/api/auth/register', { method: 'POST', body: JSON.stringify({ boutique_nom: 'Collège test', admin_login: 'directeur', admin_password: 'direction-2026' }) });
  assert.equal(registered.response.status, 200);
  const dir = { Authorization: 'Bearer ' + registered.data.token };
  const boutique_id = registered.data.user.boutiqueId;
  let st = await request('/api/state', { headers: dir });
  const state = st.data.state;
  assert.ok(state.bareme['6e'] && state.calendrier.feries.length && state.annee.id, 'une nouvelle école reçoit son année, son calendrier et ses tarifs');
  state.classes.push({ id: 'CL1', niveau: '6e', nom: '6e A', capacite: 50 });
  const eleve = { id: 'EL1', matricule: 'E26-0001', nom: 'MAKOSSO', prenom: 'Grâce', sexe: 'F', classeId: 'CL1', statut: 'Inscrit', reductions: [], abonnements: [] };
  state.eleves.push(eleve);
  let n = 0;
  state.charges.push(...EC.chargesInscription({ eleve, classe: state.classes[0], annee: state.annee, bareme: state.bareme, nouveau: true, date: state.annee.debut, idGen: () => 'CH' + (++n) }));
  let saved = await request('/api/state', { method: 'PUT', headers: dir, body: JSON.stringify({ state, base_version: st.data.version }) });
  assert.equal(saved.response.status, 200, JSON.stringify(saved.data));

  const creer = async (login, role) => {
    assert.equal((await request('/api/users', { method: 'POST', headers: dir, body: JSON.stringify({ login, password: 'motdepasse-2026', role, nom: login }) })).response.status, 200);
    const r = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ login, password: 'motdepasse-2026', boutique_id }) });
    return { Authorization: 'Bearer ' + r.data.token };
  };
  const sec = await creer('secretaire1', 'secretaire'), cen = await creer('censeur1', 'censeur'), prof = await creer('prof1', 'professeur');

  // Le secrétariat encaisse : nouveau paiement + mouvement de trésorerie.
  st = await request('/api/state', { headers: sec });
  assert.equal(st.data.state.employes, undefined, 'le secrétariat ne voit pas le personnel');
  const s1 = st.data.state;
  const ouvertes = EC.chargesOuvertes('EL1', s1.charges, s1.paiements);
  const { affectations } = EC.affecterPaiement(30000, ouvertes);
  const paiement = { id: 'PA1', num: 'RC-2026-00001', eleveId: 'EL1', date: '2026-10-05', montant: 30000, mode: 'Espèces', affectations };
  s1.paiements.push(paiement);
  s1.mouvements = [{ id: 'MVPA1', type: 'in', montant: 30000, mode: 'Espèces', paiementId: 'PA1', date: '2026-10-05', lib: 'Scolarité' }];
  saved = await request('/api/state', { method: 'PUT', headers: sec, body: JSON.stringify({ state: s1, base_version: st.data.version }) });
  assert.equal(saved.response.status, 200, JSON.stringify(saved.data));

  // Il ne peut ni annuler ce paiement, ni ajouter une sortie d'argent, ni s'accorder une réduction.
  st = await request('/api/state', { headers: sec });
  const s2 = st.data.state;
  s2.paiements[0].annule = true;
  let refus = await request('/api/state', { method: 'PUT', headers: sec, body: JSON.stringify({ state: s2, base_version: st.data.version }) });
  assert.equal(refus.response.status, 403);
  s2.paiements[0].annule = undefined; delete s2.paiements[0].annule;
  s2.mouvements = [{ id: 'MVX', type: 'out', montant: 50000, mode: 'Espèces', date: '2026-10-06', lib: 'Retrait' }];
  refus = await request('/api/state', { method: 'PUT', headers: sec, body: JSON.stringify({ state: s2, base_version: st.data.version }) });
  assert.equal(refus.response.status, 403);
  s2.mouvements = []; s2.eleves[0].reductions = [{ type: 'Bourse', mode: 'pct', valeur: 100, sur: 'tout' }];
  refus = await request('/api/state', { method: 'PUT', headers: sec, body: JSON.stringify({ state: s2, base_version: st.data.version }) });
  assert.equal(refus.response.status, 403);

  // Un paiement plus grand que ce qui est dû est refusé.
  const s3 = (await request('/api/state', { headers: sec })).data.state;
  s3.paiements.push({ id: 'PA2', num: 'RC-2026-00002', eleveId: 'EL1', date: '2026-10-06', montant: 10, mode: 'Espèces', affectations: [{ chargeId: 'CH1', montant: 999999 }] });
  refus = await request('/api/state', { method: 'PUT', headers: sec, body: JSON.stringify({ state: s3, base_version: st.data.version }) });
  assert.equal(refus.response.status, 400);

  // Le censeur change la classe mais ne voit aucun montant et n'ajoute pas d'élève.
  st = await request('/api/state', { headers: cen });
  assert.equal(st.data.state.paiements, undefined);
  assert.equal(st.data.state.eleves[0].reductions, undefined);
  const s4 = st.data.state;
  s4.classes.push({ id: 'CL2', niveau: '6e', nom: '6e B', capacite: 50 });
  s4.eleves[0].classeId = 'CL2';
  saved = await request('/api/state', { method: 'PUT', headers: cen, body: JSON.stringify({ state: s4, base_version: st.data.version }) });
  assert.equal(saved.response.status, 200, JSON.stringify(saved.data));
  const s5 = (await request('/api/state', { headers: cen })).data;
  s5.state.eleves.push({ id: 'EL9', nom: 'X', prenom: 'Y', classeId: 'CL1' });
  refus = await request('/api/state', { method: 'PUT', headers: cen, body: JSON.stringify({ state: s5.state, base_version: s5.version }) });
  assert.equal(refus.response.status, 403);

  // Le professeur ne reçoit que les élèves de ses classes ; pour eux, seulement les noms
  // et les classes, sans aucun montant. Il ne peut pas noter une matière qui ne lui est pas attribuée.
  st = await request('/api/state', { headers: prof });
  assert.equal(st.data.state.eleves.length, 0, 'aucune classe attribuée : aucun élève');
  const profId = (await request('/api/auth/me', { headers: prof })).data.user.id;
  const sd = (await request('/api/state', { headers: dir })).data;
  sd.state.affectations = [...(sd.state.affectations || []), { id: 'AF-T', profId, classeId: 'CL2', matiereId: 'FR' }];
  assert.equal((await request('/api/state', { method: 'PUT', headers: dir, body: JSON.stringify({ state: sd.state, base_version: sd.version }) })).response.status, 200);
  st = await request('/api/state', { headers: prof });
  assert.deepEqual(st.data.state.eleves.map(e => e.id), ['EL1']);
  assert.deepEqual(Object.keys(st.data.state.eleves[0]).sort(), ['classeId', 'id', 'matricule', 'nom', 'prenom', 'sexe']);
  assert.equal(st.data.state.paiements, undefined);
  st.data.state.evaluations = [{ id: 'EV1', classeId: 'CL2', matiereId: 'MATH', trimestre: 'T1', type: 'devoir', sur: 20, notes: { EL1: 12 } }];
  refus = await request('/api/state', { method: 'PUT', headers: prof, body: JSON.stringify({ state: st.data.state, base_version: st.data.version }) });
  assert.equal(refus.response.status, 403);

  const full = (await request('/api/state', { headers: dir })).data.state;
  assert.equal(full.eleves[0].classeId, 'CL2');
  assert.equal(full.eleves[0].reductions.length, 0);
  assert.equal(full.paiements.length, 1);
  assert.equal(full.mouvements.filter(m => m.paiementId === 'PA1').length, 1);

  // Photos : le secrétariat les enregistre, le professeur ne peut pas.
  const photo = 'data:image/jpeg;base64,' + Buffer.from('photo').toString('base64');
  assert.equal((await request('/api/ecole/photos/EL1', { method: 'PUT', headers: sec, body: JSON.stringify({ data: photo }) })).response.status, 200);
  assert.equal((await request('/api/ecole/photos/EL1', { method: 'PUT', headers: prof, body: JSON.stringify({ data: photo }) })).response.status, 403);
  assert.equal((await request('/api/ecole/photos/lot', { method: 'POST', headers: dir, body: JSON.stringify({ ids: ['EL1'] }) })).data.photos.EL1, photo);
});
