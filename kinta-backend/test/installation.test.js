'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ENV } = require('../../installateur/lanceur');

const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'kinta-installe-')), PORT = '43177', BASE = 'http://127.0.0.1:' + PORT + '/api/auth';
let serveur;
const ENV_TEST = { ...ENV, PORT, KINTA_PORT_DEMO: '43178', DB_PATH: path.join(dossier, 'kinta.db') };
const creer = (nom, login) => fetch(BASE + '/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ boutique_nom: nom, admin_login: login, admin_password: 'Pointe-Noire-2027' }) });
const config = () => fetch(BASE + '/config').then(r => r.json());

test.before(async () => {
  serveur = spawn(process.execPath, ['src/server.js'], { cwd: path.resolve(__dirname, '..'), env: ENV_TEST, stdio: 'ignore' });
  for (let i = 0; i < 80; i++){ try { if ((await fetch('http://127.0.0.1:' + PORT + '/health')).ok) return; } catch (_) {} await new Promise(r => setTimeout(r, 150)); }
  throw new Error('Serveur non démarré');
});
test.after(async () => { serveur.kill(); await new Promise(r => serveur.once('exit', r)); fs.rmSync(dossier, { recursive: true, force: true }); });

const connecter = (login, password) => fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login, password }) });

test('un téléphone du Wi-Fi ne peut pas créer une école', { skip: !Object.values(os.networkInterfaces()).flat().some(x => x.family === 'IPv4' && !x.internal) }, async () => {
  const ip = Object.values(os.networkInterfaces()).flat().find(x => x.family === 'IPv4' && !x.internal).address;
  assert.equal((await fetch('http://' + ip + ':' + PORT + '/api/auth/config').then(r => r.json())).registration_enabled, false);
  assert.equal((await config()).registration_enabled, true);
});

test('les comptes connus ouvrent la démonstration, jamais une vraie école', async () => {
  assert.equal((await config()).premiere_ecole, true);
  for (const [login, mdp] of [['admin', 'kinta2026'], ['secretaire', 'ecole2026'], ['prof.maths', 'ecole2026']]){
    const d = await connecter(login, mdp).then(r => r.json());
    assert.equal(d.demonstration.port, Number(ENV_TEST.KINTA_PORT_DEMO)); assert.equal(d.token, undefined);
    const lire = base => fetch(base + '/api/state', { headers: { Authorization: 'Bearer ' + d.demonstration.token } });
    const demo = await lire('http://127.0.0.1:' + d.demonstration.port).then(r => r.json());
    assert.equal(demo.state.settings.nom, 'Groupe scolaire Les Lauréats');
    assert.equal((await lire('http://127.0.0.1:' + PORT)).status, 401);
  }
  assert.equal((await connecter('admin', 'ecole2026')).status, 401);
  assert.equal((await connecter('inconnu', 'kinta2026')).status, 401);
  assert.equal((await config()).premiere_ecole, true);
});

test('plusieurs écoles sur le même ordinateur, chacune avec ses comptes', async () => {
  assert.equal((await creer('École pilote', 'directeur')).status, 200);
  assert.equal((await creer('Deuxième', 'directeur')).status, 409);
  assert.equal((await creer('Deuxième', 'directrice')).status, 200);
  assert.equal((await config()).premiere_ecole, false);
  const comptes = {};
  for (const [dir, mdp] of [['directeur', 'Secretariat-un'], ['directrice', 'Secretariat-deux']]){
    const { token, user } = await connecter(dir, 'Pointe-Noire-2027').then(r => r.json());
    const r = await fetch('http://127.0.0.1:' + PORT + '/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ login: 'secretaire', password: mdp, role: 'secretaire', nom: 'Secrétaire' }) });
    assert.ok(r.ok, await r.text()); comptes[mdp] = user.boutiqueNom;
    assert.equal((await fetch('http://127.0.0.1:' + PORT + '/api/ecole/sauvegardes', { headers: { Authorization: 'Bearer ' + token } })).status, 200);
  }
  for (const [mdp, ecole] of Object.entries(comptes)) assert.equal((await connecter('secretaire', mdp).then(r => r.json())).user.boutiqueNom, ecole);
});
