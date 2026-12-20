'use strict';
// Données fictives, règles des notes, documents, notifications, espaces parents et élèves.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const EC = require('../../assets/js/ecole-core');
const SC = require('../../assets/js/ecole-scolaire');
const DEMO = require('../../assets/js/ecole-demo');

const baseUrl = 'http://127.0.0.1:43149', dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'kinta-espaces-'));
const JOUR = new Date().toISOString().slice(0, 10), PDF = { nom: 'document.pdf', data: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 test').toString('base64') };
let server;
async function req(chemin, { jeton, corps, methode } = {}){
  const r = await fetch(baseUrl + chemin, { method: methode || (corps ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: 'Bearer ' + jeton } : {}) }, body: corps && JSON.stringify(corps) });
  return { statut: r.status, d: await r.json().catch(() => ({})) };
}
const login = async (login, password) => { const r = await req('/api/auth/login', { corps: { login, password } }); assert.equal(r.statut, 200, login + ' ' + JSON.stringify(r.d)); return r.d.token; };
const etat = async jeton => (await req('/api/state', { jeton })).d;
const ecrire = (jeton, e) => req('/api/state', { jeton, methode: 'PUT', corps: { state: e.state, base_version: e.version } });

test.before(async () => {
  server = spawn(process.execPath, ['src/server.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT: '43149', DB_PATH: path.join(dossier, 'test.db'), NODE_ENV: 'test', JWT_SECRET: 'kinta-espaces-test' }, stdio: 'ignore' });
  for (let i = 0; i < 250; i++){ try { if ((await fetch(baseUrl + '/health')).ok) return; } catch (_) {} await new Promise(r => setTimeout(r, 100)); }
  throw new Error('Le serveur de test ne démarre pas');
});
test.after(() => { server?.kill(); fs.rmSync(dossier, { recursive: true, force: true }); });

test('données fictives : trois années valides, toutes les notes entre 0 et 20, aucun conflit d\'horaire', () => {
  const s = DEMO.ecoleDemo('2026-12-20'), c = DEMO.ecoleDemoComplet('2026-12-20', { nom: 'École' });
  assert.deepEqual(c.archives.map(a => a.anneeId).sort(), ['2024-2025', '2025-2026']);
  for (const a of [s, ...c.archives]){
    assert.equal(EC.validerEtat(a), null);
    assert.ok(a.emploiDuTemps.length > 300 && a.evaluations.length);
    assert.ok(a.emploiDuTemps.every(x => !SC.conflitsCreneau(a.emploiDuTemps, x).length));
    for (const ev of a.evaluations){ assert.equal(ev.sur, 20); for (const n of Object.values(ev.notes)) if (Number.isFinite(Number(n))) assert.ok(n >= 0 && n <= 20); }
  }
  assert.ok(!s.evaluations.some(e => e.trimestre !== 'T1'), 'aucune note pour un trimestre à venir');
});

test('trimestre à venir, réouverture par matière, fusion de deux saisies', () => {
  const s = DEMO.ecoleDemo('2026-12-20'), a = s.affectations.find(x => s.validations[x.classeId + '|T1']), ev = t => ({ classeId: a.classeId, matiereId: a.matiereId, trimestre: t });
  assert.match(EC.refusSaisie(s, ev('T2'), a.profId, '2026-12-20'), /pas encore commencé/);
  assert.equal(EC.refusSaisie(s, ev('T2'), a.profId, '2027-01-10'), null);
  assert.ok(EC.refusSaisie(s, ev('T1'), a.profId, '2026-12-20'), 'notes validées');
  s.validations[a.classeId + '|T1'].rouvertes = [a.matiereId];
  assert.equal(EC.refusSaisie(s, ev('T1'), a.profId, '2026-12-20'), null);
  const base = { absences: [{ id: '1' }] }, f = EC.fusionner3(base, { absences: [{ id: '1' }, { id: 'local' }] }, { absences: [{ id: '1' }, { id: 'serveur' }] });
  assert.deepEqual(f.state.absences.map(x => x.id).sort(), ['1', 'local', 'serveur']); assert.equal(f.conflits.length, 0);
});

test('activités, incidents et notifications : chaque public ne voit que ce qui le concerne', () => {
  const s = DEMO.ecoleDemo('2026-12-20'), e = s.eleves[0], autre = s.eleves.find(x => x.classeId !== e.classeId);
  s.calendrier.evenements = [{ id: 'P', date: '2027-02-01', titre: 'Réunion', publics: ['parents'], classeIds: [] }, { id: 'E', date: '2027-02-02', titre: 'Jeu', publics: ['eleves'], classeIds: [e.classeId] }];
  const vus = (x, p) => SC.vueEnfant(s, x, '2026-12-20', p).evenements.map(v => v.id);
  assert.deepEqual([vus(e, 'parents'), vus(e, 'eleves'), vus(autre, 'eleves')], [['P'], ['E'], []]);
  const inc = { id: 'I', eleveId: e.id, classeId: e.classeId, date: '2026-12-18', type: 'Bagarre', description: 'x', statut: 'Signalé' }; s.incidents = [inc];
  const a = p => SC.notificationsEleve(s, e, p, '2026-12-20').some(n => n.id === 'INC-I');
  assert.equal(a('parents'), false, 'l\'administration n\'a pas encore prévenu la famille');
  inc.parentsInformes = { le: '2026-12-18', par: 'Censeur' };
  assert.equal(a('parents'), true); assert.equal(a('eleves'), false);
  assert.equal(SC.vueEleve(s, e.id, '2026-12-20').eleve.finances, undefined, 'l\'élève ne voit aucun montant');
});

test('école, professeur, parent et élève travaillent ensemble', async () => {
  const admin = await login('admin', 'kinta2026');
  const complet = DEMO.ecoleDemoComplet(JOUR, { nom: 'École' }), avant = await etat(admin);
  const charge = await req('/api/ecole/demo', { jeton: admin, corps: { state: { ...avant.state, ...DEMO.ecoleDemo(JOUR) }, ...complet } });
  assert.equal(charge.statut, 200, JSON.stringify(charge.d));
  assert.equal((await req('/api/ecole/synthese', { jeton: admin })).d.annees.length, 3);

  // La direction ne modifie pas une note, même directement par le serveur.
  let e = await etat(admin); const ev = e.state.evaluations.find(x => Object.keys(x.notes).length);
  ev.notes[Object.keys(ev.notes)[0]] = 19.5;
  assert.equal((await ecrire(admin, e)).statut, 403);

  // Le professeur publie un document pour sa classe ; un autre rôle n'y perd rien.
  const prof = await login('prof.maths', 'ecole2026'), fichier = await req('/api/ecole/fichiers', { jeton: prof, corps: { ...PDF, contexte: 'ressource' } });
  assert.equal(fichier.statut, 200);
  let p = await etat(prof); const aff = p.state.affectations.find(a => a.profId === 'demo-prof-maths');
  const r = { id: 'RTEST', titre: 'Exercices', type: 'Exercices', matiereId: aff.matiereId, classeIds: [aff.classeId], profId: aff.profId, profNom: 'M. Samba', publieLe: JOUR, dateLimite: EC.addDays(JOUR, 5), rendu: true, fichier: fichier.d.fichier };
  p.state.ressources.push(r); assert.equal((await ecrire(prof, p)).statut, 200);
  assert.equal((await req('/api/ecole/demandes', { jeton: prof })).statut, 403, 'le professeur ne traite pas les demandes des familles');

  // L'élève le télécharge et rend sa copie ; un élève d'une autre classe n'y accède pas.
  e = await etat(admin); const eleve = e.state.eleves.find(x => x.classeId === aff.classeId && e.state.codesEleves[x.id]), hors = e.state.eleves.find(x => x.classeId !== aff.classeId && e.state.codesEleves[x.id]);
  const entrer = async x => (await req('/api/eleves/connexion', { corps: { codeEcole: 'LAU482', matricule: x.matricule, code: e.state.codesEleves[x.id].code } })).d.token;
  const jE = await entrer(eleve), jH = await entrer(hors), telecharge = j => fetch(baseUrl + '/api/eleves/fichiers/' + r.fichier.id, { headers: { Authorization: 'Bearer ' + j } });
  assert.ok((await req('/api/eleves/espace', { jeton: jE })).d.eleve.ressources.some(x => x.id === 'RTEST'));
  assert.equal((await telecharge(jE)).status, 200); assert.equal((await telecharge(jH)).status, 404);
  assert.equal((await req('/api/eleves/rendus', { jeton: jE, corps: { ressourceId: 'RTEST', fichier: PDF } })).statut, 200);
  assert.equal((await req('/api/eleves/rendus', { jeton: jH, corps: { ressourceId: 'RTEST', fichier: PDF } })).statut, 400);
  assert.equal((await req('/api/ecole/rendus/RTEST', { jeton: prof })).d.rendus.length, 1);
  assert.equal((await req('/api/eleves/connexion', { corps: { codeEcole: 'LAU482', matricule: eleve.matricule, code: '000' } })).statut, 401);

  // Le parent justifie une absence avec un document ; un parent ne peut pas agir pour l'enfant d'un autre.
  const abs = e.state.absences.find(a => a.type === 'absence' && e.state.eleves.find(x => x.id === a.eleveId)?.parents.some(q => e.state.codesParents[SC.telCle(q.tel)]));
  const enfant = e.state.eleves.find(x => x.id === abs.eleveId), tel = enfant.parents.map(q => SC.telCle(q.tel)).find(t => e.state.codesParents[t]);
  const jP = (await req('/api/parents/connexion', { corps: { codeEcole: 'LAU482', tel, code: e.state.codesParents[tel].code } })).d.token;
  const envoi = eleveId => req('/api/parents/messages', { jeton: jP, corps: { type: 'justificatif', eleveId, refId: abs.id, texte: 'Malade', fichier: PDF } });
  assert.equal((await envoi(enfant.id)).statut, 200);
  const etranger = e.state.eleves.find(x => !x.parents.some(q => SC.telCle(q.tel) === tel)); assert.equal((await envoi(etranger.id)).statut, 400);
  const demande = (await req('/api/ecole/demandes', { jeton: admin })).d.demandes.find(d => d.ref_id === abs.id);
  assert.ok(demande.fichier_id);
  assert.equal((await req('/api/ecole/demandes/' + demande.id, { jeton: admin, methode: 'PATCH', corps: { reponse: 'Accepté' } })).statut, 200);
  assert.equal((await req('/api/parents/espace', { jeton: jP })).d.envois[0].reponse, 'Accepté');
  // Un programme déguisé en PDF est refusé.
  assert.equal((await req('/api/ecole/fichiers', { jeton: prof, corps: { nom: 'virus.exe', data: PDF.data, contexte: 'ressource' } })).statut, 400);
});
