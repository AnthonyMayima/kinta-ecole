'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const EC = require('../../assets/js/ecole-core');
const SC = require('../../assets/js/ecole-scolaire');

const racine = path.resolve(__dirname, '..');
// Charge la clé dans un processus neuf, comme au démarrage du serveur.
function cle(dossier, env = {}){
  const { JWT_SECRET, NODE_ENV, KINTA_CLE_LOCALE, ...reste } = process.env;
  return spawnSync(process.execPath, ['-e', "console.log(require('./src/cle').CLE)"], { cwd: racine, encoding: 'utf8', env: { ...reste, DB_PATH: path.join(dossier, 'ecole.db'), ...env } });
}

test('chaque école a sa propre clé, gardée d\'un démarrage à l\'autre', () => {
  const a = fs.mkdtempSync(path.join(os.tmpdir(), 'cle-')), b = fs.mkdtempSync(path.join(os.tmpdir(), 'cle-'));
  try {
    const premiere = cle(a).stdout.trim();
    assert.match(premiere, /^[0-9a-f]{96}$/);
    assert.equal(cle(a).stdout.trim(), premiere);
    assert.notEqual(cle(b).stdout.trim(), premiere);
    assert.equal(cle(a, { JWT_SECRET: 'cle-du-serveur-en-ligne' }).stdout.trim(), 'cle-du-serveur-en-ligne');
  } finally { for (const d of [a, b]) fs.rmSync(d, { recursive: true, force: true }); }
});

test('en production sans clé, le serveur refuse, sauf sur l\'ordinateur d\'une école', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cle-'));
  try {
    const refus = cle(d, { NODE_ENV: 'production' });
    assert.notEqual(refus.status, 0);
    assert.match(refus.stderr, /JWT_SECRET est obligatoire/);
    assert.match(cle(d, { NODE_ENV: 'production', KINTA_CLE_LOCALE: 'true' }).stdout.trim(), /^[0-9a-f]{96}$/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('les fichiers de démarrage ne contiennent ni clé commune ni mot de passe facultatif', () => {
  for (const f of ['demarrer-ecole.bat', 'demarrer-nouvelle-ecole.bat']){
    const texte = fs.readFileSync(path.resolve(racine, '..', f), 'utf8');
    assert.doesNotMatch(texte, /JWT_SECRET=|MDP_FACULTATIF=true/, f);
  }
});

test('le CEPE disparaît en 2026-2027 et reste dans les années archivées', () => {
  assert.equal(EC.examenNiveau('CM2', '2025-2026'), 'CEPE');
  assert.equal(EC.examenNiveau('CM2', '2026-2027'), '');
  assert.equal(EC.examenNiveau('3e', '2026-2027'), 'BEPC');
  assert.equal(EC.examenNiveau('Tle', '2026-2027'), 'BAC');
  assert.equal(EC.examenNiveau('CE1', '2025-2026'), '');
  const annee = debut => ({ annee: EC.anneeParDefaut(debut), classes: [{ id: 'C', niveau: 'CM2', nom: 'CM2' }], eleves: [{ id: 'E', classeId: 'C', statut: 'Inscrit' }], examens: { E: { resultat: 'Admis' } } });
  assert.deepEqual(Object.keys(SC.syntheseAnnee(annee('2025-10-01'), '2026-06-30').examens), ['CEPE']);
  assert.deepEqual(Object.keys(SC.syntheseAnnee(annee('2026-10-01'), '2027-06-30').examens), []);
});
