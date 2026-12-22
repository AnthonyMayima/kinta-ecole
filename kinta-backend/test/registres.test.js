'use strict';
// Registres de l'école : documents signés et vérifiables, demandes internes, sujets, notes de service, courrier.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const SC = require('../../assets/js/ecole-scolaire');
const DEMO = require('../../assets/js/ecole-demo');

const PORT = '43163', base = 'http://127.0.0.1:' + PORT, dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'kinta-registres-'));
const JOUR = new Date().toISOString().slice(0, 10);
let server, admin, sec, cen, prof, etat;
async function req(chemin, { jeton, corps, methode } = {}){
  const r = await fetch(base + chemin, { method: methode || (corps ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: 'Bearer ' + jeton } : {}) }, body: corps && JSON.stringify(corps) });
  return { statut: r.status, d: await r.json().catch(() => ({})) };
}
const login = async (nom, password) => { const r = await req('/api/auth/login', { corps: { login: nom, password } }); assert.equal(r.statut, 200, nom); return r.d.token; };
const reussi = r => { assert.equal(r.statut, 200, JSON.stringify(r.d)); return r.d; };
const creer = (jeton, type, data, plus = {}) => req('/api/registres', { jeton, corps: { type, data, ...plus } });
const geste = (jeton, id, g, corps = {}) => req('/api/registres/' + id, { jeton, methode: 'PATCH', corps: { geste: g, ...corps } });
const liste = async (jeton, type) => reussi(await req('/api/registres', { jeton })).registres.filter(f => !type || f.type === type);

test.before(async () => {
  server = spawn(process.execPath, ['src/server.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT, DB_PATH: path.join(dossier, 'test.db'), NODE_ENV: 'test', JWT_SECRET: 'kinta-registres-test' }, stdio: 'ignore' });
  let pret = false;
  for (let i = 0; i < 250 && !pret; i++){ try { pret = (await fetch(base + '/health')).ok; } catch (_) {} if (!pret) await new Promise(r => setTimeout(r, 100)); }
  assert.ok(pret, 'Le serveur de test ne démarre pas');
  admin = await login('admin', 'kinta2026');
  const avant = (await req('/api/state', { jeton: admin })).d;
  reussi(await req('/api/ecole/demo', { jeton: admin, corps: { state: { ...avant.state, ...DEMO.ecoleDemo(JOUR) }, ...DEMO.ecoleDemoComplet(JOUR, { nom: 'École' }) } }));
  [sec, cen, prof] = await Promise.all([login('secretaire', 'ecole2026'), login('censeur', 'ecole2026'), login('prof.maths', 'ecole2026')]);
  etat = (await req('/api/state', { jeton: admin })).d.state;
});
test.after(() => { server?.kill(); try { fs.rmSync(dossier, { recursive: true, force: true }); } catch (_) {} });

test('attestation : préparée par le secrétariat, signée par la direction, vérifiable puis annulée', async () => {
  const e = etat.eleves.find(x => (x.statut || 'Inscrit') === 'Inscrit');
  assert.equal((await creer(prof, 'document', { titre: 'Faux' })).statut, 403, 'un professeur ne délivre pas de document');
  const doc = reussi(await creer(sec, 'document', { sorte: 'inscription', titre: 'Attestation d\'inscription', eleveNom: e.nom + ' ' + e.prenom, classe: 'X', signature: { code: 'PIRATE' } }, { eleveId: e.id })).fiche;
  assert.match(doc.numero, /^DOC-\d{4}-0001$/); assert.equal(doc.statut, 'À signer'); assert.equal(doc.data.signature, undefined, 'une signature ne s\'invente pas');
  assert.equal((await geste(sec, doc.id, 'signer')).statut, 403, 'le secrétariat ne signe pas');
  const signe = reussi(await geste(admin, doc.id, 'signer')).fiche;
  assert.equal(signe.statut, 'Signé'); assert.match(signe.data.signature.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await req('/api/registres/' + doc.id, { jeton: sec, methode: 'DELETE' })).statut, 409, 'un document signé ne se supprime pas');
  assert.equal((await req('/api/registres/' + doc.id, { jeton: sec, methode: 'PATCH', corps: { data: { ...signe.data, eleveNom: 'Autre' } } })).statut, 409, 'ni ne se modifie');
  // Vérification publique, sans compte.
  let page = await (await fetch(base + '/verifier?code=' + signe.data.signature.code)).text();
  assert.match(page, /Document authentique/); assert.ok(page.includes(signe.numero));
  assert.match(await (await fetch(base + '/verifier?code=AAAA-AAAA')).text(), /Aucun document/);
  reussi(await geste(sec, doc.id, 'remettre', { a: 'Le père' }));
  assert.equal((await geste(admin, doc.id, 'annuler', {})).statut, 400, 'une annulation a un motif');
  reussi(await geste(admin, doc.id, 'annuler', { motif: 'Erreur de classe' }));
  page = await (await fetch(base + '/verifier?code=' + signe.data.signature.code)).text();
  assert.match(page, /Document annulé/); assert.match(page, /Erreur de classe/);
  assert.equal((await creer(sec, 'document', { sorte: 'autre' })).d.fiche.numero.slice(-4), '0002', 'numérotation continue');
});

test('demandes internes : chacun la sienne, la direction décide, le secrétariat traite les photocopies', async () => {
  const perm = reussi(await creer(prof, 'demande', { sorte: 'permission', du: JOUR, au: JOUR, motif: 'Rendez-vous médical' })).fiche;
  const copies = reussi(await creer(prof, 'demande', { sorte: 'photocopies', nombre: 40 })).fiche;
  assert.equal((await creer(prof, 'demande', { sorte: 'n-importe-quoi' })).statut, 400);
  const vuSec = (await liste(sec, 'demande')).map(d => d.id);
  assert.ok(vuSec.includes(copies.id) && !vuSec.includes(perm.id), 'le secrétariat voit les photocopies, pas les permissions');
  assert.ok((await liste(cen, 'demande')).some(d => d.id === perm.id), 'le censeur voit les permissions pour organiser le remplacement');
  assert.equal((await geste(prof, perm.id, 'decider', { statut: 'Accordée' })).statut, 403, 'on ne s\'accorde pas sa propre permission');
  assert.equal((await geste(sec, copies.id, 'decider', { statut: 'Accordée' })).statut, 403);
  reussi(await geste(sec, copies.id, 'decider', { statut: 'Faite', reponse: 'Dans votre casier' }));
  reussi(await geste(admin, perm.id, 'decider', { statut: 'Accordée', reponse: 'Bon rétablissement' }));
  const mes = await liste(prof, 'demande');
  assert.equal(mes.find(d => d.id === perm.id).statut, 'Accordée'); assert.equal(mes.find(d => d.id === copies.id).data.decision.reponse, 'Dans votre casier');
});

test('sujets : validés par le censeur avant le tirage, partagés entre professeurs de la même matière', async () => {
  const a = etat.affectations.find(x => x.profId === 'demo-prof-maths');
  const collegue = etat.affectations.find(x => x.matiereId === a.matiereId && x.profId !== a.profId && x.profId.startsWith('demo-prof-'));
  const s = reussi(await creer(prof, 'sujet', { titre: 'Composition', classeId: a.classeId, matiereId: a.matiereId, fichierSujet: { id: 'x', nom: 'sujet.pdf' } }, { statut: 'À valider' })).fiche;
  assert.ok(!(await liste(sec, 'sujet')).some(x => x.id === s.id), 'le secrétariat ne voit pas un sujet non validé');
  assert.equal((await geste(prof, s.id, 'valider', { statut: 'Validé' })).statut, 403, 'le professeur ne valide pas son propre sujet');
  assert.equal((await geste(cen, s.id, 'valider', { statut: 'À revoir' })).statut, 400, 'un renvoi s\'explique');
  reussi(await geste(cen, s.id, 'valider', { statut: 'À revoir', commentaire: 'Barème manquant' }));
  reussi(await req('/api/registres/' + s.id, { jeton: prof, methode: 'PATCH', corps: { data: { ...s.data, titre: 'Composition corrigée' }, statut: 'À valider' } }));
  reussi(await geste(cen, s.id, 'valider', { statut: 'Validé' }));
  assert.equal((await req('/api/registres/' + s.id, { jeton: prof, methode: 'PATCH', corps: { data: { titre: 'Changé après validation' } } })).statut, 409);
  assert.ok((await liste(sec, 'sujet')).some(x => x.id === s.id && x.statut === 'Validé'), 'validé : le secrétariat fait le tirage');
  reussi(await geste(sec, s.id, 'tirer', { copies: 35 }));
  if (collegue){
    const autre = await login(etat.settings?.users?.find?.(u => u.id === collegue.profId)?.login || collegue.profId.replace('demo-prof-', 'prof.'), 'ecole2026');
    assert.ok((await liste(autre, 'sujet')).some(x => x.id === s.id), 'banque de sujets : le collègue de la même matière le voit');
  }
});

test('notes de service et courrier : accusé de lecture, courrier visible seulement par qui le reçoit', async () => {
  assert.equal((await creer(sec, 'note', { titre: 'x', texte: 'y' })).statut, 403, 'seule la direction diffuse une note');
  const n = reussi(await creer(admin, 'note', { titre: 'Horaires', texte: 'Entrée à 7 h 15.', publics: ['professeur'] })).fiche;
  assert.ok(!(await liste(sec, 'note')).some(x => x.id === n.id), 'note réservée aux professeurs');
  reussi(await geste(prof, n.id, 'lu'));
  assert.deepEqual((await liste(admin, 'note')).find(x => x.id === n.id).data.lectures.map(l => l.nom), ['M. Samba']);
  const c = reussi(await creer(sec, 'courrier', { sens: 'arrivee', objet: 'Inspection', correspondant: 'DDEN' })).fiche;
  assert.ok(!(await liste(prof, 'courrier')).length, 'un professeur ne lit pas le courrier');
  assert.equal((await geste(sec, c.id, 'instruire', { transmisA: 'demo-prof-maths' })).statut, 403, 'seule la direction oriente');
  reussi(await geste(admin, c.id, 'instruire', { transmisA: 'demo-prof-maths', instruction: 'Préparez la visite' }));
  const vu = await liste(prof, 'courrier'); assert.equal(vu.length, 1); assert.equal(vu[0].statut, 'Transmis');
  reussi(await geste(prof, c.id, 'traiter', { suite: 'Cahiers prêts', classer: true }));
  assert.equal((await liste(sec, 'courrier')).find(x => x.id === c.id).statut, 'Classé');
});

test('parents : demande d\'attestation depuis l\'application, reçue par le secrétariat', async () => {
  const e = etat.eleves.find(x => (x.statut || 'Inscrit') === 'Inscrit' && x.parents.some(p => etat.codesParents[SC.telCle(p.tel)]));
  const tel = e.parents.map(p => SC.telCle(p.tel)).find(t => etat.codesParents[t]);
  const jeton = (await req('/api/parents/connexion', { corps: { codeEcole: 'LAU482', tel, code: etat.codesParents[tel].code } })).d.token;
  assert.equal((await req('/api/parents/messages', { jeton, corps: { type: 'document', eleveId: e.id, refId: 'diplome-du-bac', texte: 'x' } })).statut, 400);
  reussi(await req('/api/parents/messages', { jeton, corps: { type: 'document', eleveId: e.id, refId: 'inscription', texte: 'Attestation d\'inscription : bourse' } }));
  assert.ok(reussi(await req('/api/ecole/demandes', { jeton: sec })).demandes.some(d => d.type === 'document' && d.eleve_id === e.id && d.ref_id === 'inscription'));
});
