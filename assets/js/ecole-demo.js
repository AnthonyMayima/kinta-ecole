'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — DONNÉES FICTIVES
   Une école de Pointe-Noire de la maternelle à la terminale, sur trois années
   scolaires : l'année en cours et les deux précédentes (archivées). Les mêmes
   élèves montent de classe d'une année à l'autre. Frais, moyennes et échéances
   sont calculés avec les règles réelles de ecole-core.js et ecole-scolaire.js.
════════════════════════════════════════════ */
(function(root, factory){
  const noeud = typeof module === 'object' && module.exports;
  const api = factory(noeud ? require('./ecole-core') : root.ECOLE, noeud ? require('./ecole-scolaire') : root.SCOLAIRE, noeud ? require('./mini-pdf') : root.KPDF);
  if (noeud) module.exports = api; else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : this, function(E, S, PDF){

  function aleatoire(seed){
    const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    return { rnd, pick: l => l[Math.floor(rnd() * l.length)], ent: (a, b) => a + Math.floor(rnd() * (b - a + 1)) };
  }
  const PRENOMS_F = ['Grâce', 'Merveille', 'Divine', 'Exaucée', 'Prisca', 'Chancelvie', 'Ornella', 'Bénédicte', 'Josiane', 'Rosine', 'Dorcas', 'Fortunée', 'Emmanuelle', 'Naomie', 'Plamedie', 'Ruth', 'Clarisse', 'Fideline', 'Darlène', 'Jolie'];
  const PRENOMS_G = ['Christ', 'Dieuveil', 'Junior', 'Prince', 'Bienvenu', 'Rodrigue', 'Brice', 'Exaucé', 'Glad', 'Destin', 'Chancel', 'Hermann', 'Yannick', 'Gédéon', 'Beni', 'Cédric', 'Aristide', 'Loïc', 'Précieux', 'Trésor'];
  const NOMS = ['MAKOSSO', 'MBOUNGOU', 'TCHICAYA', 'LOEMBA', 'NGOMA', 'MOUANDA', 'BAKALA', 'MAVOUNGOU', 'SITOU', 'KIMBEMBE', 'POATY', 'NZAOU', 'GOMA', 'MASSAMBA', 'BOUITY', 'ITOUA', 'OKEMBA', 'PAMBOU', 'MALONGA', 'NKOUKA'];
  const QUARTIERS = ['Loandjili', 'Tié-Tié', 'Mvou-Mvou', 'Lumumba', 'Mpaka', 'Centre-ville', 'Ngoyo'];
  const METIERS = ['Commerçant(e)', 'Enseignant(e)', 'Agent pétrolier', 'Fonctionnaire', 'Infirmier(ère)', 'Chauffeur', 'Couturier(ère)', 'Mécanicien(ne)'];
  const AGES = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

  /* ── Équipe enseignante ── Les quatre premiers comptes existent depuis l'installation. */
  const ENSEIGNANTS = [
    ['demo-prof-maths', 'prof.maths', 'M. Samba'], ['demo-prof-lettres', 'prof.lettres', 'Mme Makaya'], ['demo-prof-sciences', 'prof.sciences', 'M. Ngoma'], ['demo-prof-primaire', 'prof.primaire', 'Mme Tchibinda'],
    ['demo-prof-goma', 'prof.goma', 'M. Goma'], ['demo-prof-itoua', 'prof.itoua', 'M. Itoua'], ['demo-prof-moukoko', 'prof.moukoko', 'M. Moukoko'], ['demo-prof-okemba', 'prof.okemba', 'Mme Okemba'],
    ['demo-prof-malonga', 'prof.malonga', 'Mme Malonga'], ['demo-prof-nkounkou', 'prof.nkounkou', 'M. Nkounkou'], ['demo-prof-nkouka', 'prof.nkouka', 'Mme Nkouka'], ['demo-prof-massamba', 'prof.massamba', 'M. Massamba'],
    ['demo-prof-bouanga', 'prof.bouanga', 'Mme Bouanga'], ['demo-prof-pena', 'prof.pena', 'Mme Pena'], ['demo-prof-loemba', 'prof.loemba', 'Mme Loemba'], ['demo-prof-mavoungou', 'prof.mavoungou', 'M. Mavoungou'],
    ['demo-prof-poaty', 'prof.poaty', 'Mme Poaty'], ['demo-prof-kimbembe', 'prof.kimbembe', 'M. Kimbembe'], ['demo-prof-bakala', 'prof.bakala', 'Mme Bakala'], ['demo-prof-pambou', 'prof.pambou', 'M. Pambou']
  ].map(([id, login, nom]) => ({ id, login, nom, role: 'professeur' }));
  const prof = login => ENSEIGNANTS.find(p => p.login === 'prof.' + login);
  const INSTITUTEURS = { PS: 'bouanga', MS: 'pena', GS: 'loemba', CP1: 'mavoungou', CP2: 'poaty', CE1: 'kimbembe', CE2: 'primaire', CM1: 'bakala', CM2: 'pambou' };
  const BAS = ['6e', '5e', '4e'];
  function profPour(classe, m){
    if (INSTITUTEURS[classe.niveau]) return prof(INSTITUTEURS[classe.niveau]);
    const bas = BAS.includes(classe.niveau);
    return prof(m === 'MATH' ? (bas ? 'goma' : 'maths') : m === 'FR' ? (bas && classe.lettre !== 'B' ? 'itoua' : 'lettres') : m === 'ANG' ? (bas ? 'malonga' : 'okemba') : ['HG', 'ECM'].includes(m) ? (bas ? 'nkounkou' : 'nkouka') : m === 'SVT' ? 'sciences' : m === 'PC' ? 'moukoko' : m === 'EPS' ? 'massamba' : 'okemba');
  }
  const CLASSES = [['PS'], ['MS'], ['GS'], ['CP1'], ['CP2'], ['CE1'], ['CE2'], ['CM1'], ['CM2'], ['6e', '', 'A'], ['6e', '', 'B'], ['5e'], ['4e'], ['3e'], ['2nde', 'C'], ['1re', 'D'], ['Tle', 'D']].map(([niveau, serie = '', lettre = ''], i) => {
    const titulaire = INSTITUTEURS[niveau] ? prof(INSTITUTEURS[niveau]).nom : ['Mme Malonga', 'Mme Makaya', 'M. Goma', 'M. Itoua', 'M. Moukoko', 'M. Ngoma', 'Mme Okemba', 'M. Samba'][i - 9];
    return { id: 'CL' + String(i + 1).padStart(2, '0'), niveau, serie, lettre, nom: niveau + (serie ? ' ' + serie : '') + (lettre ? ' ' + lettre : ''), capacite: i < 3 ? 30 : i < 9 ? 45 : 50, titulaire, salle: 'Salle ' + (i + 1) };
  });
  const RANG = E.NIVEAUX.map(n => n.code);

  /* ── Emploi du temps sans conflit : un professeur ou une salle n'est jamais à deux endroits ── */
  const CRENEAUX = ['07:30-08:25', '08:25-09:20', '09:20-10:15', '10:30-11:25', '11:25-12:20', '12:20-13:15'];
  const HEURES = {
    Maternelle: { LANG: 6, EMATH: 4, GRAPH: 5, DECOUV: 3, MOTR: 3, CHANT: 3 }, Primaire: { FR: 8, MATH: 7, SO: 3, HG: 2, ECM: 2, ARTS: 2, EPS: 2 },
    'Collège': { FR: 5, MATH: 5, ANG: 3, HG: 3, SVT: 2, PC: 2, ECM: 1, EPS: 2, ESP: 2 }, 'Lycée': { FR: 3, MATH: 6, ANG: 3, HG: 3, SVT: 3, PC: 4, EPS: 2, PHILO: 2 }
  };
  function emploiDuTempsDemo(classes, programme, matieres, seed){
    const places = [];
    for (let j = 1; j <= 5; j++) CRENEAUX.slice(0, j === 3 ? 4 : 6).forEach(c => places.push([j, c]));
    for (let essai = 0; essai < 60; essai++){
      const { rnd } = aleatoire(seed + essai * 977), out = [], pris = new Set();
      let ok = true, n = 0;
      for (const c of classes.slice().reverse()){
        const h = HEURES[E.niveau(c.niveau).cycle], primaire = !!INSTITUTEURS[c.niveau];
        for (const m of S.matieresClasse({ matieres, programme }, c).sort((a, b) => (h[b.matiereId] || 1) - (h[a.matiereId] || 1))){
          const p = profPour(c, m.matiereId), salle = primaire ? c.salle : m.matiereId === 'EPS' ? 'Terrain de sport' : m.matiereId === 'PC' ? 'Laboratoire' : c.salle;
          for (let k = 0; ok && k < (h[m.matiereId] || 1); k++){
            const libres = places.filter(([j, cr]) => ![c.id, p.id, salle].some(x => pris.has(x + j + cr)))
              .map(x => [x, out.filter(o => o.classeId === c.id && o.jour === x[0] && o.matiereId === m.matiereId).length * 2 + rnd()]).sort((a, b) => a[1] - b[1]);
            if (!libres.length){ ok = false; break; }
            const [j, cr] = libres[0][0], [debut, fin] = cr.split('-');
            [c.id, p.id, salle].forEach(x => pris.add(x + j + cr));
            out.push({ id: 'ED' + String(++n).padStart(4, '0'), classeId: c.id, jour: j, debut, fin, matiereId: m.matiereId, profId: p.id, profNom: p.nom, salle });
          }
        }
        if (!ok) break;
      }
      if (ok) return out;
    }
    return [];
  }

  /* ── Élèves : une seule population, suivie sur trois ans ──
     niveau0 : rang du niveau cette année (16 et 17 = bacheliers partis) ; entree : nombre d'années de présence. */
  function population(){
    const { rnd, pick, ent } = aleatoire(20262027), out = [], familles = [], tels = new Set();
    const numero = () => { let t; do { t = '06 ' + ent(400, 999) + ' ' + ent(10, 99) + ' ' + ent(10, 99); } while (tels.has(t)); tels.add(t); return t; };
    for (let niveau0 = 0; niveau0 < 18; niveau0++){
      const nb = niveau0 === 9 ? 15 : ent(7, 9);
      for (let i = 0; i < nb; i++){
        const proches = familles.filter(x => x.nb < 3 && !x.niveaux.includes(niveau0)).slice(-40);
        let f = proches.length && rnd() < 0.35 ? pick(proches) : null;
        if (!f){
          const nom = pick(NOMS), mere = rnd() < 0.5;
          f = { nom, nb: 0, niveaux: [], quartier: pick(QUARTIERS), parents: [{ nom: (mere ? 'Mme ' : 'M. ') + nom, lien: mere ? 'Mère' : 'Père', tel: numero(), profession: pick(METIERS) }] };
          if (rnd() < 0.4) f.parents.push({ nom: (mere ? 'M. ' : 'Mme ') + (mere ? nom : pick(NOMS)), lien: mere ? 'Père' : 'Mère', tel: numero(), profession: pick(METIERS) });
          familles.push(f);
        }
        f.nb++; f.niveaux.push(niveau0);
        const fille = rnd() < 0.52;
        out.push({
          id: 'EL' + String(out.length + 1).padStart(4, '0'), niveau0, lettre: i % 2 ? 'B' : 'A', entree: rnd() < 0.22 ? 0 : rnd() < 0.3 ? 1 : 2, nom: f.nom, prenom: pick(fille ? PRENOMS_F : PRENOMS_G), sexe: fille ? 'F' : 'M', quartier: f.quartier, parents: f.parents,
          naissance: [ent(1, 12), ent(1, 28)], lieu: rnd() < 0.8 ? 'Pointe-Noire' : pick(['Brazzaville', 'Dolisie', 'Nkayi']), force: 6.5 + rnd() * 9.5,
          reduction: rnd() < 0.12 ? [{ type: pick(['Fratrie', 'Enfant du personnel', 'Bourse']), mode: 'pct', valeur: pick([10, 25, 50]), sur: 'ecolage' }] : [],
          cantine: rnd() < 0.3, transport: rnd() < 0.2 ? pick(['FA-TRANSPORT-A', 'FA-TRANSPORT-B']) : null, payeur: rnd(), absent: 0.004 + rnd() * rnd() * 0.05, codeEleve: String(ent(100000, 999999)), codeParent: String(ent(100000, 999999))
        });
      }
    }
    return out;
  }

  const DESCRIPTIONS = {
    'Bavardage': 'Bavardages répétés pendant le cours malgré plusieurs rappels.', 'Bagarre': 'Bagarre dans la cour à la récréation. Les deux élèves ont été séparés.', 'Maladie / malaise': 'S\'est plaint(e) de maux de tête et de fièvre. Gardé(e) à l\'infirmerie.',
    'Blessure / accident': 'Chute pendant le cours de sport, genou écorché. Premiers soins donnés à l\'école.', 'Tenue non conforme': 'Venu(e) sans la tenue scolaire.', 'Retards répétés': 'Troisième retard de la semaine.', 'Insolence': 'Réponse déplacée à un professeur.',
    'Tricherie': 'Surpris(e) avec une feuille de notes pendant la composition.', 'Difficultés scolaires': 'Baisse nette des résultats depuis un mois, un suivi serait utile.', 'Dégradation': 'A cassé une vitre en jouant au ballon.'
  };
  const SANCTION = { 'Bavardage': 'Avertissement', 'Bagarre': 'Exclusion temporaire', 'Tenue non conforme': 'Rappel à l\'ordre', 'Retards répétés': 'Retenue', 'Insolence': 'Blâme', 'Tricherie': 'Avertissement', 'Dégradation': 'Travail d\'intérêt général' };
  const LECONS = {
    MATH: [['Les fractions : simplifier et comparer', 'Exercices 4 à 8 page 32'], ['Résolution de problèmes', 'Problème 3 page 51']],
    FR: [['Lecture suivie et questions de compréhension', 'Relire le texte et répondre aux questions 1 à 5'], ['L\'accord du participe passé', 'Exercice 6 page 40']],
    ANG: [['Present simple and daily routines', 'Write 8 sentences about your day'], ['Vocabulary: school and family', 'Learn the vocabulary list']],
    HG: [['Les grands fleuves d\'Afrique centrale', 'Compléter la carte du bassin du Congo'], ['L\'indépendance du Congo, 15 août 1960', 'Résumé à apprendre']],
    SVT: [['La cellule, observation au microscope', 'Schéma légendé à terminer'], ['La digestion', 'Apprendre le schéma']],
    PC: [['Les états de la matière', 'Exercices 1 à 3 page 18'], ['Le circuit électrique simple', 'Faire le schéma du circuit']]
  };
  const OBSERVATIONS = [[14, ['Excellent trimestre, continuez ainsi.', 'Élève sérieux et régulier.']], [10, ['Ensemble satisfaisant, peut encore progresser.', 'Bon travail, participation à encourager.']], [0, ['Des efforts sont attendus au prochain trimestre.', 'Doit revoir ses leçons régulièrement.']]];

  /* Une année complète. decalage = 0 pour l'année en cours, 1 ou 2 pour les années passées. */
  function anneeDemo(pop, annee, decalage, aujourdhui){
    const { rnd, pick, ent } = aleatoire(7000 + Number(annee.id.slice(0, 4)));
    const an = annee.id.slice(2, 4), archive = decalage > 0;
    const base = { ...E.etatEcoleVide(annee.debut), annee, calendrier: E.calendrierParDefaut(annee) }, cal = base.calendrier;
    let n = 0;
    const id = p => p + an + (++n).toString(36).toUpperCase().padStart(4, '0');
    const jourSem = d => new Date(d + 'T12:00:00').getDay();
    const jourClasse = d => { let x = d, k = 0; while (k++ < 25 && (jourSem(x) % 6 === 0 || E.jourSansCours(cal, x))) x = E.addDays(x, -1); return x; };
    const passe = jours => { const d = jourClasse(E.addDays(aujourdhui, -jours)); return d < annee.debut ? (annee.debut < aujourdhui ? annee.debut : aujourdhui) : d; };
    const classes = CLASSES.map(c => ({ ...c })), matieres = S.MATIERES_DEFAUT.map(m => ({ ...m })), programme = S.programmeParDefaut();
    const cl = (...noms) => classes.filter(c => noms.includes(c.nom)).map(c => c.id);
    const classeDe = p => { const r = p.niveau0 - decalage; if (r < 0 || r > 15 || p.entree < decalage) return null; return classes.find(c => c.niveau === RANG[r] && (!c.lettre || c.lettre === p.lettre)); };

    /* ── Élèves, frais et paiements ── */
    const eleves = [], charges = [], paiements = [], mouvements = [], mois = E.moisDeLAnnee(annee);
    for (const p of pop){
      const classe = classeDe(p); if (!classe) continue;
      const nouveau = p.entree === decalage, abonnements = [], rang = RANG.indexOf(classe.niveau), date = annee.debut, idGen = () => id('CH');
      const e = {
        id: p.id, matricule: 'E' + (26 - p.entree) + '-' + p.id.slice(2), nom: p.nom, prenom: p.prenom, sexe: p.sexe, dateNaissance: (Number(annee.id.slice(0, 4)) - AGES[rang]) + '-' + p.naissance.map(x => String(x).padStart(2, '0')).join('-'), lieuNaissance: p.lieu, quartier: p.quartier,
        classeId: classe.id, anneeId: annee.id, statut: 'Inscrit', nouveau, dateInscription: annee.debut, parents: p.parents.map(x => ({ ...x })), reductions: p.reduction.map(r => ({ ...r })), abonnements
      };
      eleves.push(e);
      const frais = x => base.fraisAnnexes.find(f => f.id === x), miennes = E.chargesInscription({ eleve: e, classe, annee, bareme: base.bareme, nouveau, date, idGen });
      for (const f of [p.cantine && rang > 0 ? 'FA-CANTINE' : null, p.transport].filter(Boolean)){ abonnements.push({ fraisId: f, depuis: mois[0].cle }); miennes.push(...E.chargesFrais({ eleve: e, frais: frais(f), annee, depuisMois: mois[0].cle, date, idGen })); }
      miennes.push(...E.chargesFrais({ eleve: e, frais: frais('FA-ASSURANCE'), annee, date, idGen }));
      charges.push(...miennes);
      const somme = l => l.reduce((s, c) => s + c.montant, 0), total = somme(miennes), echu = somme(miennes.filter(c => c.echeance <= aujourdhui)), arr = x => Math.round(x / 5000) * 5000;
      // Profil de paiement : à jour, en retard ou payé d'avance ; presque tout est réglé pour une année passée.
      let restant = Math.min(total, archive ? (p.payeur < 0.9 ? total : arr(total * 0.8)) : p.payeur < 0.6 ? echu : p.payeur < 0.85 ? arr(echu * (0.4 + rnd() * 0.4)) : echu + 2 * E.fraisNiveau(base.bareme, classe.niveau).ecolage);
      const siens = [], nb = archive ? ent(4, 8) : ent(1, 4), duree = Math.max(10, Math.round((new Date(aujourdhui) - new Date(annee.debut)) / 86400000) - 8);
      for (let k = 0; restant > 0 && k < nb; k++){
        const montant = k === nb - 1 ? restant : Math.min(restant, Math.max(5000, arr(restant / (nb - k))));
        const { affectations } = E.affecterPaiement(montant, E.chargesOuvertes(e.id, miennes, siens)), verse = affectations.reduce((s, a) => s + a.montant, 0);
        if (!verse) break;
        let jour = jourClasse(E.addDays(annee.debut, Math.round(duree * k / nb) + ent(0, 8)));
        if (jour < annee.debut) jour = annee.debut;
        if (jour > aujourdhui) jour = aujourdhui;
        siens.push({ id: id('PA'), num: '', eleveId: e.id, date: jour, montant: verse, mode: pick(['Espèces', 'Espèces', 'Espèces', 'Mobile Money (MTN)', 'Mobile Money (Airtel)', 'Versement bancaire']), ref: '', par: 'Secrétariat', affectations });
        restant -= verse;
      }
      paiements.push(...siens);
    }
    paiements.sort((a, b) => a.date.localeCompare(b.date)).forEach((p, i) => {
      p.num = 'RC-' + annee.id.slice(0, 4) + '-' + String(i + 1).padStart(5, '0');
      const e = eleves.find(x => x.id === p.eleveId);
      mouvements.push({ id: 'MV' + p.id, date: p.date, lib: 'Scolarité ' + p.num + ' — ' + e.nom + ' ' + e.prenom, type: 'in', montant: p.montant, mode: p.mode, paiementId: p.id });
    });
    if (archive) mois.forEach(m => mouvements.push(
      { id: id('MV'), date: m.cle + '-28', lib: 'Salaires ' + m.label, type: 'out', montant: 1850000 + ent(0, 10) * 10000, mode: 'Espèces' },
      { id: id('MV'), date: m.cle + '-15', lib: 'Eau, électricité et fournitures ' + m.label, type: 'out', montant: 90000 + ent(0, 12) * 5000, mode: 'Espèces' }));

    /* ── Professeurs, emploi du temps, notes des trimestres commencés ── */
    const affectations = [], evaluations = [], validations = {}, conseils = {}, etat = { ...base, classes, eleves, matieres, programme, affectations, evaluations, validations, conseils };
    classes.forEach(c => S.matieresClasse(etat, c).forEach(m => { const p = profPour(c, m.matiereId); affectations.push({ id: id('AF'), classeId: c.id, matiereId: m.matiereId, profId: p.id, profNom: p.nom }); }));
    const emploiDuTemps = emploiDuTempsDemo(classes, programme, matieres, 31 + decalage), force = Object.fromEntries(pop.map(p => [p.id, p.force]));
    const hasardMois = aleatoire(4211), bulletinsMensuels = {};
    for (const t of cal.trimestres){
      if (aujourdhui < t.debut) continue;
      const duree = Math.round((new Date(t.compositions) - new Date(t.debut)) / 86400000), fini = aujourdhui > t.fin;
      classes.forEach(c => {
        const mat = S.estMaternelle(c), elevesC = eleves.filter(e => e.classeId === c.id);
        S.matieresClasse(etat, c).forEach(m => {
          const p = profPour(c, m.matiereId), ecart = (rnd() - 0.5) * 2;
          const plan = mat ? [['Observation 1', 'devoir', 0.4], ['Observation 2', 'devoir', 0.9]] : [['Devoir n°1', 'devoir', 0.3], ['Interrogation', 'devoir', 0.65], ['Composition', 'composition', 1]];
          plan.forEach(([libelle, type, part]) => {
            const date = jourClasse(E.addDays(t.debut, Math.round(duree * part) + (type === 'composition' ? ent(0, 4) : 0)));
            if (date > aujourdhui) return;
            const notes = {};
            elevesC.forEach(e => {
              if (rnd() < 0.03){ notes[e.id] = 'abs'; return; }
              const v = Math.max(1, Math.min(20, force[e.id] + ecart + (rnd() - 0.45) * 6));
              notes[e.id] = mat ? (v >= 11 ? 'A' : v >= 7.5 ? 'EC' : 'NA') : Math.round(v * 2) / 2;
            });
            evaluations.push({ id: id('EV'), classeId: c.id, matiereId: m.matiereId, trimestre: t.id, type, libelle, date, sur: 20, notes, parId: p.id, parNom: p.nom });
          });
          // Une composition par mois en octobre et en novembre, pour les bulletins du mois.
          if (!archive && !mat && t.id === 'T1') [['10', 'd\'octobre', '27'], ['11', 'de novembre', '24']].forEach(([mm, nom, jj]) => {
            const date = jourClasse(annee.id.slice(0, 4) + '-' + mm + '-' + jj); if (date > aujourdhui || date < t.debut) return;
            const notes = Object.fromEntries(elevesC.map(e => [e.id, Math.round(Math.max(2, Math.min(20, force[e.id] + ecart + (hasardMois.rnd() - 0.45) * 5)) * 2) / 2]));
            evaluations.push({ id: id('EV'), classeId: c.id, matiereId: m.matiereId, trimestre: t.id, type: 'mensuelle', libelle: 'Composition ' + nom, date, sur: 20, notes, parId: p.id, parNom: p.nom });
          });
        });
        // Année en cours : deux classes restent ouvertes pour que leurs professeurs puissent encore corriger.
        if (!fini || (!archive && t.id === 'T1' && ['6e B', 'Tle D'].includes(c.nom) && aujourdhui < cal.trimestres[1].debut)) return;
        const cle = c.id + '|' + t.id;
        validations[cle] = { par: 'M. Ngoma (censeur)', date: E.addDays(t.fin, -5) };
        const res = S.resultatsClasse(etat, c, t.id);
        conseils[cle] = {
          decisions: Object.fromEntries(res.eleves.map(x => [x.id, S.decisionProposee(x.moyenne)])),
          observations: Object.fromEntries(res.eleves.filter(x => x.moyenne !== null).map(x => [x.id, pick(OBSERVATIONS.find(([s]) => x.moyenne >= s)[1])])),
          date: E.addDays(t.fin, -3), publieLe: E.addDays(t.fin, -1), publie: true, par: 'Direction'
        };
      });
    }

    // Bulletins du mois publiés, sauf novembre en 6e B : la direction peut essayer de le publier.
    if (!archive) classes.filter(c => !S.estMaternelle(c)).forEach(c => ['10', '11'].forEach(mm => {
      const mois = annee.id.slice(0, 4) + '-' + mm, le = E.addDays(mois + '-28', 5);
      if (le <= aujourdhui && !(mm === '11' && c.nom === '6e B') && evaluations.some(v => v.classeId === c.id && v.type === 'mensuelle' && v.date.startsWith(mois))) bulletinsMensuels[c.id + '|' + mois] = { publie: true, publieLe: le, par: 'Direction', observations: {} };
    }));

    /* ── Absences, incidents, convocations ── */
    const absences = [], incidents = [], convocations = [], notifications = [];
    const jours = S.joursDeClasse(cal, annee.debut, aujourdhui < annee.fin ? aujourdhui : annee.fin).filter(j => jourSem(j) !== 6);
    const tauxAbsence = Object.fromEntries(pop.map(p => [p.id, p.absent]));
    for (const jour of jours) for (const e of eleves){
      const x = rnd(), a = tauxAbsence[e.id], commun = { date: jour, classeId: e.classeId, eleveId: e.id, seance: '', parId: 'demo-censeur', parNom: 'M. Ngoma' };
      if (x < a){ const justifie = rnd() < 0.5; absences.push({ id: id('AB'), ...commun, type: 'absence', justifie, motif: justifie ? pick(['Maladie', 'Certificat médical', 'Raison familiale', 'Deuil']) : '' }); }
      else if (x < a * 1.6) absences.push({ id: id('AB'), ...commun, type: 'retard', justifie: false, motif: '' });
    }
    const grands = eleves.filter(e => RANG.indexOf(classes.find(c => c.id === e.classeId).niveau) >= 5), types = Object.keys(DESCRIPTIONS), nbInc = archive ? 26 : Math.min(16, Math.floor(jours.length / 3));
    for (let i = 0; i < nbInc; i++){
      const type = types[i % types.length], sante = S.INCIDENTS_SANTE.includes(type), e = pick(sante ? eleves : grands), aff = pick(affectations.filter(a => a.classeId === e.classeId));
      const date = archive ? pick(jours) : jours[Math.min(jours.length - 1, Math.floor(jours.length * (i + 0.5) / nbInc))];
      const inc = { id: id('IN'), date, eleveId: e.id, classeId: e.classeId, type, description: DESCRIPTIONS[type], urgent: sante, sanction: '', statut: 'Signalé', signaleParId: aff.profId, signalePar: aff.profNom };
      incidents.push(inc);
      if (!archive && i >= nbInc - 4) continue; // les derniers attendent encore l'administration
      Object.assign(inc, { statut: 'Traité', sanction: SANCTION[type] || 'Aucune', jours: type === 'Bagarre' ? 2 : 0, traitePar: 'M. Ngoma', traiteLe: date, parentsInformes: { le: date, par: 'M. Ngoma' } });
      let rdv = E.addDays(date, 3); while ([0, 6].includes(new Date(rdv + 'T12:00:00').getDay())) rdv = E.addDays(rdv, 1);
      if (['Bagarre', 'Insolence', 'Difficultés scolaires'].includes(type)) convocations.push({ id: id('CV'), cible: 'parent', eleveId: e.id, classeId: e.classeId, date: rdv, heure: '10:00', lieu: 'Bureau du censeur', motif: type + ' : ' + DESCRIPTIONS[type], statut: rdv < aujourdhui ? pick(['Honorée', 'Honorée', 'Absent']) : 'Envoyée', incidentId: inc.id, creeLe: date, par: 'M. Ngoma', parId: 'demo-censeur' });
    }

    /* ── Activités : chacune avec son public et ses classes ── */
    const [t1, t2, t3] = cal.trimestres, tous = ['parents', 'eleves', 'professeurs'], secondaire = cl('6e A', '6e B', '5e', '4e', '3e', '2nde C', '1re D', 'Tle D');
    cal.evenements = [
      ['Réunion de rentrée avec les parents', E.addDays(t1.debut, 9), '15:30', 'Réunion', ['parents', 'professeurs'], [], 'Cour principale'],
      ['Élection des délégués de classe', E.addDays(t1.debut, 15), '09:20', 'Activité', ['eleves', 'professeurs'], secondaire, ''],
      ['Journée du livre', E.addDays(t1.debut, 42), '08:30', 'Activité', tous, [], 'Bibliothèque'],
      ['Conseils de classe du 1er trimestre', E.addDays(t1.fin, -3), '14:30', 'Conseil de classe', ['professeurs'], [], 'Salle des professeurs'],
      ['Remise des bulletins du 1er trimestre', E.addDays(t1.fin, -1), '09:00', 'Réunion', ['parents'], [], 'Salles de classe'],
      ['Réunion pédagogique des professeurs', E.addDays(t2.debut, 2), '14:30', 'Réunion', ['professeurs'], [], 'Salle des professeurs'],
      ['Entretiens avec les parents de 3e et de terminale', E.addDays(t2.debut, 11), '15:00', 'Réunion', ['parents'], cl('3e', 'Tle D'), 'Bureau du censeur'],
      ['Sortie au Musée Mâ Loango de Diosso', E.addDays(t2.debut, 18), '08:00', 'Activité', tous, cl('CM1', 'CM2', '6e A', '6e B'), 'Diosso'],
      ['Tournoi de football interclasses', E.addDays(t2.debut, 25), '15:00', 'Activité', ['eleves', 'professeurs'], cl('5e', '4e', '3e', '2nde C', '1re D', 'Tle D'), 'Terrain de sport'],
      ['Examen blanc (' + (E.examenNiveau('CM2', annee.id) ? 'CEPE, ' : '') + 'BEPC, BAC)', E.addDays(t2.debut, 39), '07:30', 'Examen', tous, cl(...(E.examenNiveau('CM2', annee.id) ? ['CM2'] : []), '3e', 'Tle D'), ''],
      ['Carnaval de la maternelle', E.addDays(t2.debut, 46), '09:00', 'Activité', ['parents', 'professeurs'], cl('PS', 'MS', 'GS'), 'Cour de la maternelle'],
      ['Conseils de classe du 2e trimestre', E.addDays(t2.fin, -3), '14:30', 'Conseil de classe', ['professeurs'], [], 'Salle des professeurs'],
      ['Fête de fin d\'année et remise des prix', E.addDays(t3.fin, -4), '10:00', 'Activité', tous, [], 'Cour principale']
    ].map(([titre, date, heure, type, publics, classeIds, lieu]) => ({ id: id('EV'), titre, date, heure, type, publics, classeIds, lieu }));

    const examens = {}, decisionsAnnuelles = {};
    if (archive) classes.forEach(c => S.resultatsAnnuels(etat, c).eleves.forEach(x => {
      decisionsAnnuelles[x.id] = 'Admis';
      if (!E.examenNiveau(c.niveau, annee.id)) return;
      const ok = (x.moyenne ?? 0) >= 9.5;
      // Résultats publiés par l'État en été (le CEPE d'abord, puis le BEPC et le BAC), reportés ensuite par l'école.
      const ex = E.examenNiveau(c.niveau, annee.id), fin = annee.id.slice(5, 9);
      examens[x.id] = { resultat: ok ? 'Admis' : 'Ajourné', mention: !ok ? '' : x.moyenne >= 16 ? 'Très bien' : x.moyenne >= 14 ? 'Bien' : x.moyenne >= 12 ? 'Assez bien' : 'Passable',
        publieLe: fin + (ex === 'CEPE' ? '-07-04' : ex === 'BEPC' ? '-07-18' : '-08-01'), source: 'Liste officielle de la Direction des examens et concours' };
    }));

    /* ── Cours publiés (avec de vrais PDF pour l'année en cours) et cahier de textes ── */
    const ressources = [], cahierTextes = [], documents = [];
    function publier(noms, matiereId, type, titre, description, jour, { contenu, ...plus } = {}){
      const visees = classes.filter(x => noms.includes(x.nom)), p = profPour(visees[0], matiereId), rid = id('RS');
      const r = { id: rid, titre, type, matiereId, classeIds: visees.filter(x => profPour(x, matiereId).id === p.id).map(x => x.id), profId: p.id, profNom: p.nom, description, publieLe: passe(jour), dateLimite: '', lien: '', rendu: false, fichier: null, ...plus };
      if (contenu && !archive){ documents.push({ cle: rid, nom: titre.replace(/[^\p{L}\p{N} -]/gu, '').trim() + '.pdf', contenu: [type.toUpperCase() + ' — ' + matieres.find(m => m.id === matiereId).nom.toUpperCase(), titre, contenu] }); r.fichier = { cle: rid }; }
      ressources.push(r);
    }
    const exo = (...l) => l.map((x, i) => ['Exercice ' + (i + 1), x]), rendre = E.addDays(t2.debut, 4) > aujourdhui ? E.addDays(t2.debut, 4) : E.addDays(aujourdhui, 10);
    publier(['6e A', '6e B', '5e'], 'MATH', 'Fascicule', 'Fascicule de calcul : fractions et décimaux', 'À garder toute l\'année.', 48, { contenu: [['1. Simplifier une fraction', 'On divise le numérateur et le dénominateur par un même nombre. Exemple : 12/18 = 2/3.'], ['2. Comparer', 'Au même dénominateur, la plus grande fraction a le plus grand numérateur.'], ...exo('Simplifier 15/25, 18/24 et 42/56.', 'Ranger dans l\'ordre croissant : 1/2, 2/3, 3/8.')] });
    publier(['6e A', '6e B'], 'MATH', 'Devoir à faire', 'Devoir de vacances : fractions', 'À rendre sur papier à la rentrée.', 4, { dateLimite: rendre, contenu: exo('Calculer 1/4 + 3/8, puis 5/6 - 1/3.', 'Une mangue coûte 150 FCFA. Combien coûtent 2 douzaines ?', 'Tracer un rectangle de 6 cm sur 4 cm et calculer son aire.') });
    publier(['4e'], 'MATH', 'Devoir à faire', 'Devoir de vacances : calcul littéral', 'À rendre en ligne (photo ou PDF).', 4, { dateLimite: rendre, rendu: true, contenu: exo('Développer et réduire 3(2x + 5) - 4(x - 1).', 'Factoriser 6x + 18 puis 5x - 35.', 'Résoudre 4x - 7 = 2x + 9.') });
    publier(['3e'], 'MATH', 'Exercices', 'Préparation BEPC : théorème de Thalès', 'Série corrigée en classe à la rentrée.', 12, { contenu: exo('ABC est un triangle, M sur [AB], N sur [AC], (MN) parallèle à (BC). AM = 3, AB = 9, AC = 12. Calculer AN.', 'Démontrer que deux droites sont parallèles avec la réciproque.') });
    publier(['Tle D'], 'MATH', 'Cours', 'Limites et continuité', 'Cours complet avec exemples.', 35, { contenu: [['Définition', 'Une fonction f est continue en a si la limite de f(x) quand x tend vers a est égale à f(a).'], ['Théorème des valeurs intermédiaires', 'Si f est continue sur [a ; b] et k compris entre f(a) et f(b), alors il existe c dans [a ; b] tel que f(c) = k.']] });
    publier(['Tle D'], 'MATH', 'Devoir à faire', 'Devoir maison n°2 : étude de fonction', 'Soigner la rédaction.', 6, { dateLimite: rendre, rendu: true, contenu: exo('Étudier les variations de f(x) = x^3 - 3x + 1.', 'Montrer que l\'équation f(x) = 0 a trois solutions réelles.') });
    publier(['6e B'], 'FR', 'Exercices', 'Accord du participe passé', '', 20, { contenu: exo('Accorder : Les lettres que j\'ai (écrire). Elle est (partir).', 'Rédiger cinq phrases avec l\'auxiliaire avoir.') });
    publier(['3e', 'Tle D'], 'FR', 'Livre', 'Liste de lectures : auteurs congolais', 'Tchicaya U Tam\'si, Sony Labou Tansi, Emmanuel Dongala, Alain Mabanckou : choisir un livre à la bibliothèque.', 60);
    publier(['3e', '2nde C'], 'PC', 'Fascicule', 'Fascicule de physique : le circuit électrique', '', 28, { contenu: [['Loi des nœuds', 'La somme des intensités qui arrivent à un nœud est égale à la somme de celles qui en repartent.'], ['Loi d\'Ohm', 'U = R x I, avec U en volts, R en ohms et I en ampères.'], ...exo('Calculer U pour R = 100 ohms et I = 0,2 A.')] });
    publier(['1re D', 'Tle D'], 'SVT', 'Cours', 'La cellule et la division cellulaire', '', 25, { contenu: [['La mitose', 'Une cellule mère donne deux cellules filles identiques, en quatre phases : prophase, métaphase, anaphase, télophase.']] });
    publier(['CE2'], 'FR', 'Exercices', 'Dictée préparée de la semaine', 'À préparer avec les parents.', 8, { contenu: [['Texte', 'Le matin, Grâce prend son cartable et marche vers l\'école avec son frère. Les oiseaux chantent dans les manguiers.']] });
    publier(['CE2'], 'MATH', 'Devoir à faire', 'Les tables de multiplication', 'Apprendre les tables de 6, 7 et 8.', 5, { dateLimite: rendre });
    publier(['6e A', '6e B', '5e', '4e'], 'ANG', 'Cours', 'English vocabulary: school and family', '', 30, { contenu: [['School', 'classroom, teacher, pupil, book, pen, blackboard'], ['Family', 'mother, father, brother, sister, grandmother, uncle, aunt']] });
    publier(['6e A', '6e B', '5e', '4e'], 'HG', 'Cours', 'Le bassin du Congo', 'Carte à compléter en classe.', 18, { contenu: [['Le fleuve', 'Le fleuve Congo mesure environ 4 700 km. C\'est le deuxième fleuve du monde par son débit, après l\'Amazone.'], ['La forêt', 'La forêt du bassin du Congo est la deuxième forêt tropicale du monde.']] });
    for (const c of classes) for (const m of S.matieresClasse(etat, c)){
      const p = profPour(c, m.matiereId), mat = S.estMaternelle(c), joursCours = emploiDuTemps.filter(x => x.classeId === c.id && x.matiereId === m.matiereId).map(x => x.jour);
      jours.filter(j => joursCours.includes(jourSem(j))).slice(-2).forEach((date, i) => {
        const [contenu, devoirs] = mat ? ['Activité en atelier', ''] : (LECONS[m.matiereId] || [['Leçon et exercices d\'application', ''], ['Révisions', '']])[i % 2];
        cahierTextes.push({ id: id('CT'), classeId: c.id, matiereId: m.matiereId, profId: p.id, profNom: p.nom, date, contenu, devoirs, pourLe: !devoirs ? '' : aujourdhui > t1.fin && aujourdhui < t2.debut ? t2.debut : E.addDays(date, 7) });
      });
    }

    /* ── Messages de l'école et accès ── */
    const demandesReouverture = [], remplacements = [];
    if (!archive){
      const sixA = eleves.filter(e => e.classeId === cl('4e')[0]), troisieme = cl('3e')[0], dir = { par: 'Direction', parId: 'demo-direction' };
      convocations.push(
        { id: id('CV'), cible: 'eleve', eleveId: sixA[0].id, classeId: sixA[0].classeId, date: rendre, heure: '09:20', lieu: 'Bureau du censeur', motif: 'Remise du prix de la meilleure progression.', statut: 'Envoyée', creeLe: passe(2), ...dir },
        { id: id('CV'), cible: 'parent', eleveId: sixA[1].id, classeId: sixA[1].classeId, date: rendre, heure: '10:00', lieu: 'Bureau du directeur', motif: 'Point sur les absences du trimestre.', statut: 'Envoyée', creeLe: passe(3), ...dir });
      const info = (jour, titre, texte, publics, classeIds, par, plus = {}) => notifications.push({ id: id('NO'), type: 'information', date: passe(jour), titre, texte, publics, classeIds, par, ...plus });
      info(4, 'Reprise des cours', 'Les cours du 2e trimestre commencent le ' + PDF.dateFr(t2.debut) + ' à 7 h 30.', ['parents', 'eleves'], [], 'Direction');
      info(6, 'Autorisation de sortie à signer', 'Merci de retourner l\'autorisation pour la sortie au Musée de Diosso.', ['parents'], cl('CM1', 'CM2', '6e A', '6e B'), 'Secrétariat');
      info(9, 'Bibliothèque ouverte le mercredi', 'La bibliothèque est ouverte chaque mercredi de 11 h 30 à 13 h.', ['eleves'], [], 'M. Ngoma');
      info(3, 'Objet retrouvé', 'Ta trousse a été retrouvée, passe au secrétariat.', ['eleves'], [], 'Secrétariat', { eleveId: sixA[2].id });
      const rentree = 'com-rentree';
      documents.push({ cle: rentree, nom: 'Consignes de la rentree du 2e trimestre.pdf', contenu: ['COMMUNICATION DE LA DIRECTION', 'Rentrée du 2e trimestre', [['Horaires', 'Les cours reprennent le ' + PDF.dateFr(t2.debut) + ' à 7 h 30. Le portail ferme à 7 h 45.'], ['Tenue', 'La tenue scolaire est obligatoire pour tous les élèves.'], ['Fournitures', 'Chaque élève apporte ses cahiers du 1er trimestre et une boîte de géométrie.'], ['Contact', 'Le secrétariat répond du lundi au vendredi, de 8 h à 15 h.']]] });
      info(2, 'Consignes pour la rentrée du 2e trimestre', 'Le document joint donne les horaires et les fournitures.', ['parents', 'eleves', 'professeurs'], [], 'Direction', { fichier: { cle: rentree } });
      // Un professeur absent à la prochaine journée de cours, remplacé par un collègue libre.
      let j = E.addDays(aujourdhui, 1); for (let i = 0; i < 60 && (jourClasse(j) !== j || jourSem(j) > 5 || jourSem(j) < 1); i++) j = E.addDays(j, 1);
      const manque = emploiDuTemps.find(c => c.profId === prof('okemba').id && c.jour === jourSem(j));
      if (manque){
        const libre = ENSEIGNANTS.find(p => affectations.some(a => a.profId === p.id && a.classeId === manque.classeId) && p.id !== manque.profId && !emploiDuTemps.some(c => c.profId === p.id && c.jour === manque.jour && c.debut === manque.debut));
        remplacements.push({ id: id('RP'), date: j, creneauId: manque.id, classeId: manque.classeId, debut: manque.debut, fin: manque.fin, matiereId: manque.matiereId, absentId: manque.profId, absentNom: prof('okemba').nom, profId: libre?.id || '', profNom: libre?.nom || '', motif: '' });
      }
      // Une inscription faite après la période : elle attend l'accord du directeur.
      if (E.inscriptionTardive({ ...etat, annee, calendrier: cal, reglagesEcole: base.reglagesEcole }, aujourdhui)) eleves.push({ id: id('EL'), matricule: 'E' + annee.id.slice(2, 4) + '-0900', nom: 'BANZOUZI', prenom: 'Orline', sexe: 'F', dateNaissance: (Number(annee.id.slice(0, 4)) - 14) + '-03-12', lieuNaissance: 'Dolisie', quartier: 'Mpaka', ancienneEcole: 'Collège de Dolisie', parents: [{ nom: 'BANZOUZI Albert', lien: 'Père', tel: '06 990 14 27', metier: 'Commerçant(e)' }], classeId: cl('4e')[0], anneeId: annee.id, statut: E.ATTENTE, nouveau: true, dateInscription: passe(1), reductions: [], abonnements: [], demande: { nouveau: true, depuisMois: '', fraisIds: [], le: passe(1), par: 'Secrétariat', parId: 'demo-secretaire' } });
      if (validations[troisieme + '|T1']) demandesReouverture.push({ id: id('DR'), classeId: troisieme, trimestre: 'T1', matiereId: 'MATH', profId: 'demo-prof-maths', profNom: 'M. Samba', motif: 'Erreur de saisie sur la composition d\'un élève.', statut: 'En attente', date: passe(2) });
    }
    const parId = new Map(pop.map(p => [p.id, p])), codesEleves = {}, codesParents = {};
    eleves.filter(e => parId.has(e.id)).forEach(e => {
      if (E.niveauEspaceEleve(classes.find(c => c.id === e.classeId)?.niveau)) codesEleves[e.id] = { code: parId.get(e.id).codeEleve, creeLe: annee.debut };
      const tel = S.telCle(e.parents[0].tel);
      if (!codesParents[tel]) codesParents[tel] = { code: parId.get(e.id).codeParent, creeLe: annee.debut };
    });
    return { documents, state: { ...etat, reglagesEcole: { ...base.reglagesEcole, codeEcole: 'LAU482', donneesFictives: 2 }, charges, paiements, mouvements, decisionsAnnuelles, examens, absences, incidents, convocations, notifications, ressources, cahierTextes, demandesReouverture, bulletinsMensuels, remplacements, appels: [], emploiDuTemps, codesParents, codesEleves, reglagesPaie: S.reglagesPaieParDefaut() } };
  }

  const ANNEES_PASSEES = 2;
  let memo = null;
  function courante(aujourdhui){
    if (memo?.jour !== aujourdhui){ const pop = population(); memo = { jour: aujourdhui, pop, res: anneeDemo(pop, E.anneeParDefaut(aujourdhui), 0, aujourdhui) }; }
    return memo.res;
  }
  const ecoleDemo = aujourdhui => courante(aujourdhui).state;
  // Le reste, calculé seulement au chargement des données fictives : années archivées, comptes, PDF.
  function ecoleDemoComplet(aujourdhui, ecole){
    const res = courante(aujourdhui), y = Number(res.state.annee.id.slice(0, 4)), archives = [];
    for (let k = ANNEES_PASSEES; k >= 1; k--){
      const annee = E.anneeParDefaut((y - k) + '-10-01'), { state } = anneeDemo(memo.pop, annee, k, annee.fin);
      delete state.codesParents; delete state.codesEleves; delete state.reglagesEcole;
      archives.push({ anneeId: annee.id, archiveLe: (y - k + 1) + '-07-05T09:00:00.000Z', ...state });
    }
    return { archives, comptes: ENSEIGNANTS, documents: res.documents.map(d => ({ cle: d.cle, nom: d.nom, data: PDF.cours({ ...ecole, annee: res.state.annee.id }, ...d.contenu).dataURL() })) };
  }
  // État complet d'une école fictive : la scolarité, la boutique et le personnel.
  function etatDemo(aujourdhui){
    const DEMO_ECOLE = ecoleDemo(aujourdhui);
    const DEF = {
      settings:{nom:'Groupe scolaire Les Lauréats',slogan:'Maternelle · Primaire · Collège · Lycée',adresse:'Quartier Loandjili, Pointe-Noire',ville:'Pointe-Noire',tel:'+242 06 XXX XX XX',email:'',rccm:'',niu:'',devise:'XAF',tva:18,mentions:'Les frais de scolarité versés ne sont pas remboursables.'},
      ...DEMO_ECOLE,
      clients:[],produits:[],fournisseurs:[],factures:[],
      mouvements:[...DEMO_ECOLE.mouvements,
        {id:'MVD1',date:DEMO_ECOLE.annee.debut,lib:'Achat de craies, cahiers de textes et registres',type:'out',montant:85000,mode:'Espèces',expenseId:'D001'}],
      depenses:[{id:'D001',date:DEMO_ECOLE.annee.debut,lib:'Achat de craies, cahiers de textes et registres',cat:'Fournitures',montant:85000,mode:'Espèces'}],
      employes:[
        {id:'E001',prenom:'Albert',nom:'Moukoko',poste:'Directeur des études',salaire:200000,tel:'+242 06 111 22 33',date:'2018-09-01',pres:100},
        {id:'E002',prenom:'Jeanne',nom:'Mabiala',poste:'Secrétaire comptable',salaire:130000,tel:'+242 06 444 55 66',date:'2021-09-01',pres:98},
        {id:'E003',prenom:'Patrick',nom:'Ngoma',poste:'Censeur',salaire:160000,tel:'+242 05 777 88 99',date:'2019-09-01',pres:97},
        {id:'E006',prenom:'Marcel',nom:'Bakala',poste:'Gardien',salaire:70000,tel:'+242 06 321 00 11',date:'2017-09-01',pres:100},
        ...ENSEIGNANTS.map((p,i)=>{const [civ,nom]=p.nom.split(' '),f=civ==='Mme';return {id:'EP'+String(i+1).padStart(2,'0'),prenom:(f?['Sylvie','Aline','Huguette','Nadège','Clémence','Viviane','Solange','Edwige','Pauline','Irène']:['Rodrigue','Patrice','Serge','Fabrice','Landry','Guy','Arsène','Jonas','Thierry','Roland'])[i%10],nom,poste:f?'Professeure':'Professeur',salaire:70000+(i*7%6)*5000,tel:'+242 06 '+(500+i*13)+' '+(10+i*4)+' '+(20+i*3),date:(2014+i%11)+'-10-01',pres:92+i%9};}),
      ],
      pos_day:{count:0,ca:0,cash:0,mm:0},
      inventaires:[],reglements_clients:[],admin_notifications:[],conges:[],journal:[],commandes:[],achats:[],retours:[],
    };
    // Boutique de l'école et personnel (présences, avance, paie du mois dernier).
    (function(){
      const d=DEMO_ECOLE.annee.debut, ceMois=aujourdhui.slice(0,7),moisPayes=E.moisDeLAnnee(DEMO_ECOLE.annee).map(m=>m.cle).filter(m=>m<ceMois);
      DEF.produits=[
        {id:'P001',nom:'Tenue scolaire (chemise + pantalon/jupe)',ref:'TEN-001',bc:'',cat:'Tenues',scat:'Tenue',stk:60,min:15,pa:5500,pv:8000,lot:'',exp:''},
        {id:'P002',nom:'Polo de sport',ref:'TEN-002',bc:'',cat:'Tenues',scat:'Sport',stk:40,min:10,pa:2500,pv:4000,lot:'',exp:''},
        {id:'P003',nom:'Cahier 200 pages',ref:'CAH-003',bc:'',cat:'Fournitures',scat:'Cahiers',stk:150,min:40,pa:450,pv:750,lot:'',exp:''},
        {id:'P004',nom:'Cahier de textes',ref:'CAH-004',bc:'',cat:'Fournitures',scat:'Cahiers',stk:12,min:20,pa:600,pv:1000,lot:'',exp:''},
        {id:'P005',nom:'Stylo à bille (lot de 4)',ref:'STY-005',bc:'',cat:'Fournitures',scat:'Stylos',stk:80,min:20,pa:250,pv:500,lot:'',exp:''},
        {id:'P006',nom:'Manuel de mathématiques 6e',ref:'MAN-006',bc:'',cat:'Manuels',scat:'Collège',stk:25,min:5,pa:4500,pv:6500,lot:'',exp:''},
        {id:'P007',nom:'Manuel de français 6e',ref:'MAN-007',bc:'',cat:'Manuels',scat:'Collège',stk:22,min:5,pa:4500,pv:6500,lot:'',exp:''},
      ];
      const brut=e=>Number(e.salaire)||0;
      DEF.presencesPersonnel=[{id:'PP1',date:E.addDays(aujourdhui,-3),employeId:'EP02',statut:'Absent',motif:'Maladie'},{id:'PP2',date:E.addDays(aujourdhui,-1),employeId:'E006',statut:'Retard',motif:''}];
      DEF.avances=[{id:'AV1',employeId:'E006',montant:20000,date:E.addDays(d,40),moisRetenue:aujourdhui.slice(0,7),motif:'Frais médicaux',mode:'Espèces'}];
      DEF.mouvements.unshift({id:'MVAV1',date:DEF.avances[0].date,lib:'Avance sur salaire — Marcel Bakala',type:'out',montant:20000,mode:'Espèces',avanceId:'AV1'});
      DEF.paies=moisPayes.flatMap(mois=>DEF.employes.map(e=>{const c=S.calculPaie(brut(e),S.reglagesPaieParDefaut(),0);return {id:'PY'+mois.replace('-','')+e.id,employeId:e.id,mois,salaireBase:brut(e),primes:0,...c,payeLe:mois+'-28',mode:'Espèces',par:'Direction'};}));
      DEF.paies.forEach(p=>DEF.mouvements.push({id:'MV'+p.id,date:p.payeLe,lib:'Salaire '+E.labelMois(p.mois)+' — '+(DEF.employes.find(e=>e.id===p.employeId)||{}).prenom,type:'out',montant:p.net,mode:'Espèces',paieId:p.id}));
    })();
    return DEF;
  }
  return { ecoleDemo, ecoleDemoComplet, etatDemo };
});
