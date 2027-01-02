'use strict';
// Retours de l'audit : échéances cumulées, moyennes identiques au bulletin, comptabilité de l'école, CSP.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const EC = require('../../assets/js/ecole-core');
const SC = require('../../assets/js/ecole-scolaire');
const DEMO = require('../../assets/js/ecole-demo');

const JOUR = '2026-12-30';
const etatDemo = () => JSON.parse(JSON.stringify(DEMO.etatDemo(JOUR)));

test('la prochaine échéance additionne tous les frais dus le même jour', () => {
  const charges = [
    { id: 'C1', eleveId: 'E', categorie: 'ecolage', libelle: 'Écolage janvier', montant: 7500, echeance: '2027-01-10' },
    { id: 'C2', eleveId: 'E', categorie: 'transport', libelle: 'Transport janvier', montant: 12500, echeance: '2027-01-10' },
    { id: 'C3', eleveId: 'E', categorie: 'ecolage', libelle: 'Écolage février', montant: 7500, echeance: '2027-02-10' },
    { id: 'C4', eleveId: 'E', categorie: 'ecolage', libelle: 'Écolage décembre', montant: 7500, echeance: '2026-12-10' }
  ];
  const paiements = [{ id: 'P1', eleveId: 'E', montant: 2500, date: '2026-12-01', affectations: [{ chargeId: 'C2', montant: 2500 }] }];
  const s = EC.situationEleve('E', charges, paiements, JOUR);
  assert.equal(s.prochaine.echeance, '2027-01-10');
  assert.equal(s.prochaine.reste, 17500, '7 500 d\'écolage + 10 000 de transport restant');
  assert.equal(s.prochaine.libelle, 'Écolage janvier + Transport janvier');
  const groupes = EC.grouperEcheances(EC.chargesOuvertes('E', charges, paiements), JOUR);
  assert.deepEqual(groupes.map(g => [g.echeance, g.reste, g.lignes.length, g.retard]), [['2026-12-10', 7500, 1, true], ['2027-01-10', 17500, 2, false], ['2027-02-10', 7500, 1, false]]);
});

test('famille : les échéances regroupées par date égalent le reste à payer', () => {
  const s = etatDemo(), v = SC.vueParents(s, JOUR);
  let familles = 0;
  for (const f of Object.values(v.familles)) for (const e of f.enfants){
    familles++;
    const F = e.finances, total = F.echeancesParDate.reduce((a, g) => a + g.reste, 0);
    assert.equal(total, F.reste, e.prenom);
    if (F.prochaine) assert.equal(F.prochaine.reste, F.echeancesParDate.find(g => !g.retard).reste, e.prenom);
  }
  assert.ok(familles > 20);
});

test('simulateur : la moyenne de départ est exactement celle du bulletin, même avec plus de 40 notes', () => {
  const s = etatDemo();
  let compares = 0, beaucoupDeNotes = 0;
  for (const e of EC.elevesActifs(s)){
    const x = SC.vueEleve(s, e.id, JOUR)?.eleve, classe = s.classes.find(c => c.id === e.classeId);
    const r = SC.resultatsClasse(s, classe, x.trimestreEnCours), b = r.eleves.find(y => y.id === e.id);
    if (r.maternelle || b?.moyenne === null || b?.moyenne === undefined) continue;
    compares++;
    if (s.evaluations.filter(ev => ev.classeId === e.classeId && ev.notes?.[e.id] !== undefined).length > 40) beaucoupDeNotes++;
    assert.equal(SC.moyenneGeneraleLignes(x.moyennesEnCours), b.moyenne, x.prenom + ' ' + x.classe);
  }
  assert.ok(compares > 50 && beaucoupDeNotes > 0, 'le cas qui donnait 6,74 au lieu de 6,76 est couvert');
});

test('comptabilité : les encaissements et les produits du mois se rapprochent au franc près', () => {
  const s = etatDemo();
  for (const mois of ['2026-10', '2026-11', '2026-12']){
    const r = EC.rapprochementMois(s, mois);
    assert.ok(r.produits > 0 && r.encaisse > 0, mois);
    assert.equal(r.encaisse, r.duMoisPayeDansLeMois + r.arrieres + r.avances + r.nonAffecte, mois + ' encaissements');
    assert.equal(r.produits, r.duMoisPayeDansLeMois + r.duMoisPayeAvant + r.duMoisPayeApres + r.duMoisImpaye, mois + ' produits');
    const recus = s.paiements.filter(p => !p.annule && p.date.startsWith(mois)).reduce((a, p) => a + p.montant, 0);
    assert.equal(r.encaisse, recus, 'même total que le module des paiements');
  }
  const ecr = EC.ecrituresEcole(s), total = t => ecr.filter(e => e.type === t).reduce((a, e) => a + e.montant, 0);
  assert.ok(ecr.length > 0);
  assert.equal(total('debit'), total('credit'), 'les écritures de l\'école sont équilibrées');
  const produits706 = ecr.filter(e => e.compte === '706').reduce((a, e) => a + e.montant, 0);
  assert.equal(produits706, s.charges.filter(c => !c.annulee).reduce((a, c) => a + c.montant, 0), 'tous les frais sont des produits');
  assert.equal(EC.compteTresorerie('Mobile Money (MTN)'), '55');
  assert.equal(EC.compteTresorerie('Versement bancaire'), '52');
  assert.equal(EC.compteTresorerie('Espèces'), '57');
});

test('aucun eval ni new Function dans les pages : la politique de sécurité les interdit', () => {
  const dossiers = [path.resolve(__dirname, '../../assets/js'), path.resolve(__dirname, '../../kinta-admin')];
  for (const d of dossiers) for (const f of fs.readdirSync(d).filter(n => n.endsWith('.js'))){
    const code = fs.readFileSync(path.join(d, f), 'utf8');
    assert.ok(!/\bnew Function\s*\(|[^.\w]eval\s*\(/.test(code), f);
  }
});

test('le serveur envoie une politique de sécurité du contenu stricte et répond 404 aux adresses inconnues', async () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'kinta-csp-')), port = '43171', base = 'http://127.0.0.1:' + port;
  const server = spawn(process.execPath, ['src/server.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT: port, DB_PATH: path.join(dossier, 'test.db'), NODE_ENV: 'test', JWT_SECRET: 'kinta-csp-test', MDP_FACULTATIF: 'true' }, stdio: 'ignore' });
  try {
    let pret = false;
    for (let i = 0; i < 250 && !pret; i++){ try { pret = (await fetch(base + '/health')).ok; } catch (_) { await new Promise(r => setTimeout(r, 100)); } }
    assert.ok(pret, 'le serveur démarre');
    for (const chemin of ['/', '/app', '/kinta-admin', '/health']){
      const csp = (await fetch(base + chemin)).headers.get('content-security-policy') || '';
      assert.match(csp, /default-src 'self'/, chemin);
      assert.match(csp, /script-src 'self' 'unsafe-inline'/, chemin);
      assert.match(csp, /object-src 'none'/, chemin);
      assert.match(csp, /frame-ancestors 'self'/, chemin);
      assert.match(csp, /connect-src 'self'/, chemin);
      assert.doesNotMatch(csp, /unsafe-eval/, chemin);
      assert.doesNotMatch(csp, /upgrade-insecure-requests/, chemin + ' : l\'école doit pouvoir rester en http sur son Wi-Fi');
    }
    // L'écran de connexion affiche le nom de l'école, sans connexion et sans rien d'autre sur elle.
    const config = await (await fetch(base + '/api/auth/config')).json();
    assert.equal(config.ecole, 'Groupe scolaire Les Lauréats');
    assert.deepEqual(Object.keys(config).sort(), ['ecole', 'registration_enabled', 'test_clock_enabled']);
    // Une adresse inconnue ne doit jamais recevoir la page de l'application avec un code 200.
    const jeton = (await (await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: 'admin', password: 'kinta2026' }) })).json()).token;
    assert.ok(jeton, 'connexion de la direction');
    const auth = { Authorization: 'Bearer ' + jeton };
    for (const [methode, chemin] of [['GET', '/api/messagerie/utilisateurs'], ['GET', '/api/adresse-inconnue'], ['POST', '/api/messagerie/messages']]){
      const r = await fetch(base + chemin, { method: methode, headers: { ...auth, 'Content-Type': 'application/json' }, body: methode === 'GET' ? undefined : '{}' });
      assert.equal(r.status, 404, methode + ' ' + chemin);
      assert.match((await r.json()).error, /Adresse inconnue/, chemin);
    }
    assert.equal((await fetch(base + '/api/adresse-inconnue')).status, 401, 'sans connexion, rien ne dit si l\'adresse existe');
    for (const chemin of ['/assets/js/absent.js', '/kinta-admin/assets/absent.css']) assert.equal((await fetch(base + chemin)).status, 404, chemin);
    assert.equal((await fetch(base + '/assets/js/app.js')).status, 200, 'les vrais fichiers sont toujours servis');
    assert.equal((await fetch(base + '/une-page')).headers.get('content-type')?.split(';')[0], 'text/html', 'les autres adresses ouvrent toujours l\'application');
  } finally {
    // Sous Windows, la base reste verrouillée tant que le serveur n'est pas vraiment arrêté.
    const fin = server.exitCode === null && server.signalCode === null ? new Promise(r => server.once('exit', r)) : Promise.resolve();
    server.kill();
    await fin;
    fs.rmSync(dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
