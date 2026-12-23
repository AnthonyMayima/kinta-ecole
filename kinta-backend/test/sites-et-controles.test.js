'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const EC = require('../../assets/js/ecole-core');
const SC = require('../../assets/js/ecole-scolaire');

const sites = { A1: 'Centre', A2: 'Centre', B1: 'Gare' };
const siteDe = id => sites[id] || '';

test('une salle du même nom sur deux sites n\'est pas un conflit, sur le même site si', () => {
  const cours = [{ id: 'x', jour: 3, debut: '07:30', fin: '08:25', classeId: 'A1', profId: 'P1', salle: 'Salle 1' }];
  const autreSite = { id: 'y', jour: 3, debut: '07:30', fin: '08:25', classeId: 'B1', profId: 'P2', salle: 'Salle 1' };
  const memeSite = { ...autreSite, classeId: 'A2' };
  assert.equal(SC.conflitsCreneau(cours, autreSite, siteDe).length, 0);
  assert.equal(SC.conflitsCreneau(cours, memeSite, siteDe).length, 1);
  // Sans site renseigné, le nom de la salle suffit (comportement d'avant).
  assert.equal(SC.conflitsCreneau(cours, autreSite).length, 1);
  // Le même professeur reste en conflit, quel que soit le site.
  assert.equal(SC.conflitsCreneau(cours, { ...autreSite, profId: 'P1', salle: '' }, siteDe).length, 1);
});

test('un professeur qui change de site sans temps de trajet est signalé', () => {
  const cours = [{ id: 'x', jour: 2, debut: '08:25', fin: '09:20', classeId: 'A1', profId: 'P1' }];
  const suite = { id: 'y', jour: 2, debut: '09:20', fin: '10:15', classeId: 'B1', profId: 'P1' };
  const l = SC.enchainementsSites(cours, suite, siteDe);
  assert.equal(l.length, 1);
  assert.equal(l[0].ecart, 0);
  assert.equal(l[0].avant, true);
  // Une heure d'écart, le même site, un autre professeur ou un autre jour : rien à signaler.
  assert.equal(SC.enchainementsSites(cours, { ...suite, debut: '10:20', fin: '11:15' }, siteDe).length, 0);
  assert.equal(SC.enchainementsSites(cours, { ...suite, classeId: 'A2' }, siteDe).length, 0);
  assert.equal(SC.enchainementsSites(cours, { ...suite, profId: 'P2' }, siteDe).length, 0);
  assert.equal(SC.enchainementsSites(cours, { ...suite, jour: 3 }, siteDe).length, 0);
  // Le cours d'avant est sur l'autre site, juste après celui qu'on place.
  const avant = { id: 'z', jour: 2, debut: '07:30', fin: '08:25', classeId: 'B1', profId: 'P1' };
  assert.equal(SC.enchainementsSites(cours, avant, siteDe)[0].avant, false);
});

test('les refus du serveur disent ce qui empêche la suppression', () => {
  const charges = [{ id: 'CH1', eleveId: 'E1', montant: 5000, libelle: 'Écolage' }];
  const paiements = [{ id: 'PA1', num: 'RC-2026-00001', eleveId: 'E1', montant: 5000, affectations: [{ chargeId: 'CH1', montant: 5000 }] }];
  const sansFrais = EC.validerEtat({ charges: [], paiements, classes: [], eleves: [] });
  assert.match(sansFrais, /RC-2026-00001/);
  assert.match(sansFrais, /ne peuvent pas être supprimés/);
  const sansClasse = EC.validerEtat({ charges, paiements, classes: [], eleves: [{ id: 'E1', nom: 'GANGA', prenom: 'Exaucé', classeId: 'CL1' }] });
  assert.match(sansClasse, /GANGA Exaucé/);
  assert.match(sansClasse, /classe qui a des élèves ne peut pas être supprimée/);
});

test('chaque niveau donne l\'âge habituel de ses élèves', () => {
  assert.ok(EC.NIVEAUX.every(n => Number.isInteger(n.age)));
  assert.equal(EC.niveau('CP1').age, 6);
  assert.equal(EC.niveau('Tle').age, 18);
});
