'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), zlib = require('node:zlib');
const IMPORT = require('../../assets/js/ecole-import'), EC = require('../../assets/js/ecole-core'), DEMO = require('../../assets/js/ecole-demo');
const JOUR = '2025-12-15', etat = () => ({ ...EC.etatParDefaut?.(JOUR), ...DEMO.ecoleDemo(JOUR) });

test('le modèle Excel se relit, et un exemple laissé dedans est ignoré', async () => {
  const classes = [{ id: 'c1', nom: 'CP1' }, { id: 'c2', nom: '6e A' }], lignes = await IMPORT.lire('m.xlsx', IMPORT.modele(classes));
  assert.equal(lignes[0][0], 'Nom *'); assert.equal(lignes[1][12], '06 123 45 67');
  assert.throws(() => IMPORT.analyser(lignes, { classes, eleves: [] }, JOUR), /Aucun élève/);
});

test('un classeur compressé par Excel, avec textes partagés et dates en nombre', async () => {
  // Petit .xlsx compressé (deflate) comme ceux d'Excel.
  const fichiers = { 'xl/sharedStrings.xml': '<sst><si><t>Nom</t></si><si><t>Prénom</t></si><si><t>Classe</t></si><si><t>Né le</t></si><si><r><t>N&apos;GOMA</t></r></si><si><t>Ève &amp; Léa</t></si></sst>', 'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row><row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c><c r="C2" t="inlineStr"><is><t>6ème a</t></is></c><c r="D2"><v>41640</v></c></row></sheetData></worksheet>' };
  const blocs = [], rep = []; let pos = 0;
  for (const [nom, t] of Object.entries(fichiers)){
    const n = Buffer.from(nom), d = zlib.deflateRawSync(t), l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50); l.writeUInt16LE(8, 8); l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(Buffer.byteLength(t), 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
    blocs.push(l, n, d); rep.push(c, n); pos += 30 + n.length + d.length;
  }
  const r = Buffer.concat(rep), f = Buffer.alloc(22); f.writeUInt32LE(0x06054b50); f.writeUInt16LE(2, 10); f.writeUInt32LE(r.length, 12); f.writeUInt32LE(pos, 16);
  const a = IMPORT.analyser(await IMPORT.lire('x.xlsx', Buffer.concat([...blocs, r, f])), { classes: [{ id: 'c2', nom: '6e A' }], eleves: [] }, JOUR).lignes[0];
  assert.deepEqual(a.erreurs, []); assert.equal(a.eleve.nom, "N'GOMA"); assert.equal(a.eleve.prenom, 'Ève & Léa'); assert.equal(a.eleve.classeId, 'c2'); assert.equal(a.eleve.dateNaissance, '2014-01-01');
});

test('contrôle des lignes : classes, doublons, dates, téléphones ; CSV d\'un Excel français', async () => {
  const csv = Buffer.from('Nom;Prénom;Classe;Sexe;Date de naissance;Téléphone\r\nMBEMBA;Chloé;6e A;fille;31/02/2014;066123456\r\nMBEMBA;Chloé;6e A;F;;\r\nOKO;Jean;7e Z;M;;\r\n;Paul;6e A;M;;\r\nDEJA;Là;6e A;M;;\r\n', 'latin1');
  const r = IMPORT.analyser(await IMPORT.lire('x.csv', csv), { annee: { id: 'a' }, classes: [{ id: 'c2', nom: '6e A' }], eleves: [{ id: 'e', nom: 'Déjà', prenom: 'la', classeId: 'c2', anneeId: 'a', statut: 'Inscrit', matricule: 'M1' }] }, JOUR).lignes;
  assert.deepEqual(r[0].erreurs, []); assert.match(r[0].remarques.join(), /date de naissance illisible/); assert.equal(r[0].eleve.sexe, 'F'); assert.equal(r[0].eleve.parents[0].tel, '06 612 34 56');
  assert.match(r[1].erreurs.join(), /en double dans le fichier \(ligne 2\)/); assert.match(r[2].erreurs.join(), /classe inconnue : 7e Z/); assert.match(r[3].erreurs.join(), /nom manquant/); assert.match(r[4].erreurs.join(), /déjà inscrit/);
  await assert.rejects(IMPORT.lire('x.xls', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])), /Ancien format/);
});

test('inscription : matricules uniques et frais du barème à partir du mois choisi', () => {
  const s = etat(), avant = s.eleves.length, classe = s.classes.find(c => c.niveau === 'CP1') || s.classes[0]; let n = 0;
  const a = IMPORT.analyser([['Nom', 'Prénom', 'Classe', 'Nouveau'], ['ZED', 'Un', classe.nom, 'oui'], ['ZED', 'Deux', classe.nom, '']], s, JOUR), mois = EC.moisDeLAnnee(s.annee);
  const faits = IMPORT.inscrire(s, a.lignes, { depuisMois: mois[3].cle, aujourdhui: JOUR, idGen: p => p + 'imp' + n++ });
  assert.equal(s.eleves.length, avant + 2); assert.equal(new Set(s.eleves.map(e => e.matricule)).size, s.eleves.length);
  const frais = s.charges.filter(c => c.eleveId === faits[0].id); assert.equal(frais.filter(c => c.mois).length, mois.length - 3); assert.ok(frais.some(c => !c.mois));
});
