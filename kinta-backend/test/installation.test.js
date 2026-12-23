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
const creer = nom => fetch(BASE + '/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ boutique_nom: nom, admin_login: 'directeur', admin_password: 'Pointe-Noire-2027' }) });
const config = () => fetch(BASE + '/config').then(r => r.json());

test.before(async () => {
  serveur = spawn(process.execPath, ['src/server.js'], { cwd: path.resolve(__dirname, '..'), env: { ...ENV, PORT, DB_PATH: path.join(dossier, 'kinta.db') }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++){ try { if ((await fetch('http://127.0.0.1:' + PORT + '/health')).ok) return; } catch (_) {} await new Promise(r => setTimeout(r, 150)); }
  throw new Error('Serveur non démarré');
});
test.after(() => { serveur.kill(); fs.rmSync(dossier, { recursive: true, force: true }); });

test('un téléphone du Wi-Fi ne peut pas créer l\'école', { skip: !Object.values(os.networkInterfaces()).flat().some(x => x.family === 'IPv4' && !x.internal) }, async () => {
  const ip = Object.values(os.networkInterfaces()).flat().find(x => x.family === 'IPv4' && !x.internal).address;
  assert.equal((await fetch('http://' + ip + ':' + PORT + '/api/auth/config').then(r => r.json())).registration_enabled, false);
  assert.equal((await config()).registration_enabled, true);
});

test('Kinta installé : vide au départ, une seule école, sans compte connu', async () => {
  assert.deepEqual(await config(), { registration_enabled: true, premiere_ecole: true, comptes_essai: false, test_clock_enabled: false });
  const connu = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: 'admin', password: 'kinta2026' }) });
  assert.equal(connu.status, 401);
  assert.equal((await creer('École pilote')).status, 200);
  assert.equal((await config()).registration_enabled, false);
  assert.equal((await creer('Deuxième école')).status, 403);
});
