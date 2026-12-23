'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const EC = require('../../assets/js/ecole-core');
const SC = require('../../assets/js/ecole-scolaire');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kinta-scolaire-test-'));
const servers = [];
async function start(port, extra = {}){
  const s = spawn(process.execPath, ['src/server.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT: String(port), DB_PATH: path.join(dir, port + '.db'), NODE_ENV: 'test', ALLOW_BOUTIQUE_REGISTRATION: 'true', JWT_SECRET: 'kinta-scolaire-test-' + port, MDP_FACULTATIF: 'true', ...extra }, stdio: ['ignore', 'ignore', 'pipe'] });
  servers.push(s);
  for (let i = 0; i < 250; i++){ try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return; } catch (_) {} await new Promise(r => setTimeout(r, 100)); }
  throw new Error('serveur ' + port);
}
const api = port => async (endpoint, { method = 'GET', token, body } = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/api${endpoint}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json() };
};
test.before(async () => { await start(43151); await start(43152, { ALLOW_PARENTS_SYNC: 'true' }); });
test.after(() => { servers.forEach(s => s.kill()); fs.rmSync(dir, { recursive: true, force: true }); });

test('moyennes, coefficients, rangs ex æquo et paie', () => {
  const ev = [
    { type: 'devoir', sur: 20, notes: { A: 10, B: 14 } }, { type: 'devoir', sur: 10, notes: { A: 7, B: 'abs' } },
    { type: 'composition', sur: 20, notes: { A: 16, B: 12 } }
  ];
  assert.equal(SC.moyenneMatiere(ev, 'A', '50-50').moyenne, 14); // devoirs (10+14)/2 = 12, compo 16
  assert.equal(SC.moyenneMatiere(ev, 'A', '1-2').moyenne, 14.67);
  assert.equal(SC.moyenneMatiere(ev, 'A', 'toutes').moyenne, 13.33);
  assert.equal(SC.moyenneMatiere(ev, 'B', '50-50').moyenne, 13, 'absence ignorée');
  const r = SC.rangs([{ id: 1, moyenne: 15 }, { id: 2, moyenne: 12.5 }, { id: 3, moyenne: 12.5 }, { id: 4, moyenne: 9 }]);
  assert.deepEqual([1, 2, 3, 4].map(i => r.get(i).rang), [1, 2, 2, 4]);
  const paie = SC.calculPaie(200000, SC.reglagesPaieParDefaut(), 20000);
  assert.equal(paie.cnss, 8000);
  assert.equal(paie.net, 200000 - 8000 - paie.its - 20000);
  assert.equal(SC.conflitsCreneau([{ id: 'a', jour: 1, debut: '08:00', fin: '09:00', profId: 'P', classeId: 'C1' }], { id: 'b', jour: 1, debut: '08:30', fin: '09:30', profId: 'P', classeId: 'C2' }).length, 1);
});

test('notes des professeurs, validation, appel, bulletins publiés et espace parent synchronisé', async () => {
  const A = api(43151), B = api(43152);
  const reg = await A('/auth/register', { method: 'POST', body: { boutique_nom: 'Lycée test', admin_login: 'dir', admin_password: 'direction-2026' } });
  const dirT = reg.data.token, boutique_id = reg.data.user.boutiqueId;
  const creer = async (login, role) => { await A('/users', { method: 'POST', token: dirT, body: { login, password: 'motdepasse-2026', role, nom: login } }); const r = await A('/auth/login', { method: 'POST', body: { login, password: 'motdepasse-2026', boutique_id } }); return r.data; };
  const prof = await creer('prof', 'professeur'), cen = await creer('censeur', 'censeur');
  let st = await A('/state', { token: dirT });
  const s = st.data.state;
  assert.ok(s.programme['6e'].length && s.matieres.length, 'programme congolais proposé');
  s.classes = [{ id: 'C6', niveau: '6e', nom: '6e A', capacite: 50 }];
  s.eleves = [
    { id: 'E1', nom: 'MAKOSSO', prenom: 'Grâce', sexe: 'F', classeId: 'C6', statut: 'Inscrit', parents: [{ nom: 'Mme Makosso', tel: '06 123 45 67' }] },
    { id: 'E2', nom: 'NGOMA', prenom: 'Brice', sexe: 'M', classeId: 'C6', statut: 'Inscrit', parents: [{ nom: 'M. Ngoma', tel: '05 222 33 44' }] }
  ];
  s.affectations = [{ id: 'AF1', classeId: 'C6', matiereId: 'MATH', profId: prof.user.id, profNom: 'prof' }];
  s.reglagesEcole = { ...s.reglagesEcole, codeEcole: 'LYC26', urlEnLigne: 'http://127.0.0.1:43152', cleSynchro: 'cle-secrete-tres-longue-2026' };
  s.codesParents = { '242061234567': { code: '482913' } };
  assert.equal((await A('/state', { method: 'PUT', token: dirT, body: { state: s, base_version: st.data.version } })).status, 200);

  // Le professeur saisit ses notes de mathématiques et fait l'appel dans sa classe.
  st = await A('/state', { token: prof.token });
  const p = st.data.state;
  p.evaluations.push({ id: 'EV1', classeId: 'C6', matiereId: 'MATH', trimestre: 'T1', type: 'composition', libelle: 'Composition', date: '2026-12-07', sur: 20, notes: { E1: 15, E2: 9 }, parId: prof.user.id });
  p.absences.push({ id: 'AB1', date: '2026-12-08', classeId: 'C6', eleveId: 'E2', type: 'absence', parId: prof.user.id });
  let r = await A('/state', { method: 'PUT', token: prof.token, body: { state: p, base_version: st.data.version } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  // Une note hors barème est refusée.
  st = await A('/state', { token: prof.token });
  st.data.state.evaluations[0].notes.E1 = 25;
  assert.equal((await A('/state', { method: 'PUT', token: prof.token, body: { state: st.data.state, base_version: st.data.version } })).status, 400);

  // Le censeur valide le trimestre et tient le conseil : le professeur ne peut plus modifier.
  st = await A('/state', { token: cen.token });
  const c = st.data.state;
  c.validations = { 'C6|T1': { par: 'censeur', date: '2026-12-15' } };
  c.conseils = { 'C6|T1': { decisions: { E1: 'Tableau d\'honneur' } } };
  assert.equal((await A('/state', { method: 'PUT', token: cen.token, body: { state: c, base_version: st.data.version } })).status, 200);
  // Le censeur ne publie pas aux familles : c'est le dernier accord du directeur.
  st = await A('/state', { token: cen.token });
  st.data.state.conseils['C6|T1'].publie = true;
  assert.equal((await A('/state', { method: 'PUT', token: cen.token, body: { state: st.data.state, base_version: st.data.version } })).status, 403);
  st = await A('/state', { token: dirT });
  st.data.state.conseils['C6|T1'].publie = true;
  assert.equal((await A('/state', { method: 'PUT', token: dirT, body: { state: st.data.state, base_version: st.data.version } })).status, 200);
  st = await A('/state', { token: prof.token });
  st.data.state.evaluations[0].notes.E1 = 18;
  assert.equal((await A('/state', { method: 'PUT', token: prof.token, body: { state: st.data.state, base_version: st.data.version } })).status, 403);

  const full = (await A('/state', { token: dirT })).data.state;
  const res = SC.resultatsClasse(full, full.classes[0], 'T1');
  assert.equal(res.eleves.find(x => x.id === 'E1').moyenne, 15);
  assert.equal(res.eleves.find(x => x.id === 'E1').rang, 1);
  assert.equal(SC.absencesEleve(full, 'E2').absences, 1);

  // Espace parent sur le serveur de l'école.
  assert.equal((await A('/parents/connexion', { method: 'POST', body: { codeEcole: 'LYC26', tel: '061234567', code: '000000' } })).status, 401);
  const lp = await A('/parents/connexion', { method: 'POST', body: { codeEcole: 'lyc26', tel: '06 123 45 67', code: '482913' } });
  assert.equal(lp.status, 200);
  const espace = await A('/parents/espace', { token: lp.data.token });
  assert.equal(espace.data.famille.enfants.length, 1);
  assert.equal(espace.data.famille.enfants[0].bulletins[0].moyenne, 15);
  assert.equal(espace.data.famille.enfants[0].bulletins[0].decision, 'Tableau d\'honneur');
  // Les parents de l'autre élève n'ont pas reçu de code : pas d'accès.
  assert.equal((await A('/parents/connexion', { method: 'POST', body: { codeEcole: 'LYC26', tel: '05 222 33 44', code: '482913' } })).status, 401);

  // Publication vers le serveur en ligne, puis connexion du parent sur ce serveur.
  const sync = await A('/ecole/parents/synchroniser', { method: 'POST', token: dirT });
  assert.equal(sync.status, 200, JSON.stringify(sync.data));
  assert.equal(sync.data.familles, 1);
  const enLigne = await B('/parents/connexion', { method: 'POST', body: { codeEcole: 'LYC26', tel: '+242 06 123 45 67', code: '482913' } });
  assert.equal(enLigne.status, 200);
  const espaceEnLigne = await B('/parents/espace', { token: enLigne.data.token });
  assert.equal(espaceEnLigne.data.famille.enfants[0].prenom, 'Grâce');
  assert.equal(JSON.stringify(espaceEnLigne.data).includes('482913'), false, 'le code n\'est jamais publié en clair');
  // Une autre école ne peut pas écraser la publication sans la clé.
  const pirate = await fetch('http://127.0.0.1:43152/api/parents-sync/LYC26', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Kinta-Cle': 'une-autre-cle-de-16-car' }, body: JSON.stringify({ data: { familles: {} } }) });
  assert.equal(pirate.status, 403);
  void EC;
});
