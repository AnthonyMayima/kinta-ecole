'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — PÉDAGOGIE, VIE SCOLAIRE, PAIE ET ESPACE PARENT
   Règles partagées par le navigateur et le serveur : programme et coefficients,
   moyennes, rangs, décisions, absences, emploi du temps, paie, vue des parents.
════════════════════════════════════════════ */
(function(root, factory){
  const api = factory(root.ECOLE || (typeof require === 'function' ? require('./ecole-core') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SCOLAIRE = api;
})(typeof self !== 'undefined' ? self : this, function(EC){

  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round(n * 100) / 100;
  const TRIMESTRES = ['T1', 'T2', 'T3'];

  /* ── PROGRAMME CONGOLAIS PROPOSÉ (modifiable par chaque école) ── */
  const MATIERES_DEFAUT = [
    ['FR', 'Français'], ['MATH', 'Mathématiques'], ['ANG', 'Anglais'], ['ESP', 'Espagnol'], ['HG', 'Histoire-Géographie'],
    ['SVT', 'Sciences de la vie et de la Terre'], ['PC', 'Physique-Chimie'], ['PHILO', 'Philosophie'], ['ECM', 'Éducation civique et morale'],
    ['EPS', 'Éducation physique et sportive'], ['SO', 'Sciences d\'observation'], ['ARTS', 'Dessin et activités artistiques'], ['INFO', 'Informatique'],
    ['LANG', 'Langage'], ['EMATH', 'Éveil mathématique'], ['GRAPH', 'Graphisme et écriture'], ['DECOUV', 'Découverte du monde'], ['MOTR', 'Motricité'], ['CHANT', 'Chant et comptines']
  ].map(([id, nom]) => ({ id, nom }));
  function programmeParDefaut(){
    const p = {};
    const mat = [['LANG', 1], ['EMATH', 1], ['GRAPH', 1], ['DECOUV', 1], ['MOTR', 1], ['CHANT', 1]];
    ['PS', 'MS', 'GS'].forEach(n => p[n] = mat.map(([m, c]) => ({ matiereId: m, coef: c })));
    const prim = [['FR', 3], ['MATH', 3], ['SO', 1], ['HG', 1], ['ECM', 1], ['ARTS', 1], ['EPS', 1]];
    ['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'].forEach(n => p[n] = prim.map(([m, c]) => ({ matiereId: m, coef: c })));
    const col = [['FR', 4], ['MATH', 4], ['ANG', 2], ['HG', 2], ['SVT', 2], ['PC', 2], ['ECM', 1], ['EPS', 1]];
    ['6e', '5e'].forEach(n => p[n] = col.map(([m, c]) => ({ matiereId: m, coef: m === 'PC' ? 1 : c })));
    ['4e', '3e'].forEach(n => p[n] = [...col, ['ESP', 1]].map(([m, c]) => ({ matiereId: m, coef: c })));
    const lycee = {
      A: [['FR', 4], ['PHILO', 3], ['ANG', 3], ['ESP', 2], ['HG', 3], ['MATH', 2], ['SVT', 1], ['EPS', 1]],
      C: [['MATH', 5], ['PC', 5], ['SVT', 2], ['FR', 2], ['ANG', 2], ['PHILO', 2], ['HG', 2], ['EPS', 1]],
      D: [['MATH', 4], ['PC', 4], ['SVT', 4], ['FR', 2], ['ANG', 2], ['PHILO', 2], ['HG', 2], ['EPS', 1]]
    };
    for (const niveau of ['2nde', '1re', 'Tle']) for (const serie of Object.keys(lycee)){
      if (niveau === '2nde' && serie === 'D') continue;
      p[niveau + '|' + serie] = lycee[serie].filter(([m]) => niveau !== '2nde' || m !== 'PHILO').map(([m, c]) => ({ matiereId: m, coef: niveau === 'Tle' && serie === 'A' && m === 'PHILO' ? 5 : c }));
    }
    return p;
  }
  const cleProgramme = classe => classe ? classe.niveau + (classe.serie ? '|' + classe.serie : '') : '';
  const estMaternelle = classe => ['PS', 'MS', 'GS'].includes(classe?.niveau);
  function matieresClasse(state, classe){
    const liste = state.programme?.[cleProgramme(classe)] || state.programme?.[classe?.niveau] || [];
    return liste.map(x => ({ ...x, matiere: (state.matieres || []).find(m => m.id === x.matiereId) })).filter(x => x.matiere);
  }
  const profDe = (state, classeId, matiereId) => (state.affectations || []).find(a => a.classeId === classeId && a.matiereId === matiereId) || null;

  /* ── NOTES ET MOYENNES ── */
  const COMPETENCES = { A: 'Acquis', EC: 'En cours d\'acquisition', NA: 'Non acquis' };
  const surVingt = (note, sur) => num(note) * 20 / (num(sur) || 20);
  function notesEleve(evals, eleveId){
    return evals.map(e => ({ e, v: e.notes?.[eleveId] })).filter(x => x.v !== undefined && x.v !== null && x.v !== '' && x.v !== 'abs');
  }
  /* Moyenne d'une matière pour un trimestre, selon le calcul choisi par l'école :
     50-50 (devoirs et composition à parts égales), 1-2 (composition comptant double)
     ou toutes (moyenne de toutes les notes). */
  const notesChiffrees = (evaluations, eleveId) => notesEleve(evaluations, eleveId).filter(x => typeof x.v === 'number' || /^\d+([.,]\d+)?$/.test(String(x.v)));
  function moyenneMatiere(evaluations, eleveId, mode){
    const notes = notesChiffrees(evaluations, eleveId);
    if (!notes.length) return { moyenne: null, devoirs: null, composition: null };
    const val = x => surVingt(String(x.v).replace(',', '.'), x.e.sur);
    const dev = notes.filter(x => x.e.type !== 'composition'), comp = notes.filter(x => x.e.type === 'composition');
    const moy = list => list.length ? list.reduce((s, x) => s + val(x), 0) / list.length : null;
    const d = moy(dev), c = moy(comp);
    let m;
    if (mode === 'toutes') m = moy(notes);
    else if (d === null) m = c;
    else if (c === null) m = d;
    else m = mode === '1-2' ? (d + 2 * c) / 3 : (d + c) / 2;
    return { moyenne: r2(m), devoirs: d === null ? null : r2(d), composition: c === null ? null : r2(c) };
  }
  /* Moyenne générale : chaque matière donne ses points (moyenne × coefficient, arrondis au
     centième), puis le total est divisé par la somme des coefficients et arrondi au centième.
     Le bulletin, l'espace élève et le simulateur utilisent tous cette même fonction. */
  function moyenneGeneraleLignes(lignes){
    const notees = (lignes || []).filter(l => l.moyenne !== null && l.moyenne !== undefined && num(l.coef) > 0);
    const coefs = notees.reduce((s, l) => s + num(l.coef), 0);
    return coefs ? r2(notees.reduce((s, l) => s + r2(num(l.moyenne) * num(l.coef)), 0) / coefs) : null;
  }
  function competenceMatiere(evaluations, eleveId){
    const notes = notesEleve(evaluations, eleveId).map(x => x.v).filter(v => COMPETENCES[v]);
    return notes.length ? notes[notes.length - 1] : null;
  }
  const APPRECIATIONS = [[16, 'Très bien'], [14, 'Bien'], [12, 'Assez bien'], [10, 'Passable'], [8, 'Insuffisant'], [0, 'Faible']];
  const appreciation = m => m === null || m === undefined ? '' : APPRECIATIONS.find(([s]) => m >= s)[1];
  const DECISIONS_CONSEIL = ['Félicitations', 'Encouragements', 'Tableau d\'honneur', 'Avertissement (travail)', 'Avertissement (conduite)', 'Blâme (travail)', 'Blâme (conduite)'];
  function decisionProposee(m){
    if (m === null) return '';
    if (m >= 16) return 'Félicitations';
    if (m >= 14) return 'Encouragements';
    if (m >= 12) return 'Tableau d\'honneur';
    if (m < 7) return 'Avertissement (travail)';
    return '';
  }
  // Rangs avec ex æquo : deux élèves à 12,50 sont tous deux 3e, le suivant est 5e.
  function rangs(liste){
    const tries = liste.filter(x => x.moyenne !== null).sort((a, b) => b.moyenne - a.moyenne);
    const out = new Map(); let rang = 0, prec = null;
    tries.forEach((x, i) => { if (x.moyenne !== prec){ rang = i + 1; prec = x.moyenne; } out.set(x.id, { rang, exaequo: tries.filter(y => y.moyenne === x.moyenne).length > 1 }); });
    return out;
  }
  /* Résultats d'une classe pour un trimestre : moyenne par matière, moyenne générale
     pondérée par les coefficients, rangs et statistiques de la classe. */
  function resultatsClasse(state, classe, trimestre, mode){
    return calculResultats(state, classe, (state.evaluations || []).filter(e => e.classeId === classe.id && e.trimestre === trimestre), mode || state.reglagesEcole?.calculMoyenne || '50-50', { trimestre });
  }
  /* ── BULLETIN DU MOIS ──
     Dans les écoles congolaises, chaque mois se termine par une composition. Le bulletin du
     mois compte seulement les compositions de ce mois (« mensuelle » ou de fin de trimestre).
     Dans la moyenne du trimestre, une composition mensuelle compte avec les devoirs. */
  const estCompo = ev => ev.type === 'composition' || ev.type === 'mensuelle';
  const evalsDuMois = (state, classe, mois) => (state.evaluations || []).filter(ev => ev.classeId === classe.id && String(ev.date).slice(0, 7) === mois && (estCompo(ev) || estMaternelle(classe)));
  const resultatsMois = (state, classe, mois) => calculResultats(state, classe, evalsDuMois(state, classe, mois), 'toutes', { mois });
  const moisComposes = (state, classe) => [...new Set((state.evaluations || []).filter(ev => ev.classeId === classe.id && ev.date && (estCompo(ev) || estMaternelle(classe))).map(ev => String(ev.date).slice(0, 7)))].sort();
  function calculResultats(state, classe, evals, mode, periode){
    const eleves = EC.elevesActifs(state).filter(e => e.classeId === classe.id);
    const matieres = matieresClasse(state, classe);
    const maternelle = estMaternelle(classe);
    const parEleve = eleves.map(e => {
      const lignes = matieres.map(m => {
        const ev = evals.filter(x => x.matiereId === m.matiereId);
        if (maternelle) return { matiereId: m.matiereId, nom: m.matiere.nom, coef: m.coef, competence: competenceMatiere(ev, e.id) };
        const r = moyenneMatiere(ev, e.id, mode);
        return { matiereId: m.matiereId, nom: m.matiere.nom, coef: num(m.coef), ...r, points: r.moyenne === null ? null : r2(r.moyenne * num(m.coef)), appreciation: appreciation(r.moyenne) };
      });
      const notees = lignes.filter(l => l.moyenne !== null && l.moyenne !== undefined);
      const coefs = notees.reduce((s, l) => s + l.coef, 0);
      const moyenne = maternelle ? null : moyenneGeneraleLignes(lignes);
      return { id: e.id, eleve: e, lignes, moyenne, totalCoef: coefs, totalPoints: r2(notees.reduce((s, l) => s + (l.points || 0), 0)) };
    });
    const rg = rangs(parEleve);
    parEleve.forEach(x => { const r = rg.get(x.id); x.rang = r?.rang || null; x.exaequo = !!r?.exaequo; });
    // Rang par matière
    matieres.forEach(m => {
      const liste = parEleve.map(x => ({ id: x.id, moyenne: x.lignes.find(l => l.matiereId === m.matiereId)?.moyenne ?? null }));
      const rm = rangs(liste);
      parEleve.forEach(x => { const l = x.lignes.find(l => l.matiereId === m.matiereId); if (l) l.rang = rm.get(x.id)?.rang || null; });
    });
    const moyennes = parEleve.map(x => x.moyenne).filter(m => m !== null);
    const stats = {
      effectif: eleves.length, classes: moyennes.length,
      moyenneClasse: moyennes.length ? r2(moyennes.reduce((s, m) => s + m, 0) / moyennes.length) : null,
      plusForte: moyennes.length ? Math.max(...moyennes) : null, plusFaible: moyennes.length ? Math.min(...moyennes) : null,
      reussite: moyennes.length ? Math.round(moyennes.filter(m => m >= 10).length / moyennes.length * 100) : null
    };
    const parMatiere = matieres.map(m => { const ms = parEleve.map(x => x.lignes.find(l => l.matiereId === m.matiereId)?.moyenne).filter(v => v !== null && v !== undefined); return { matiereId: m.matiereId, nom: m.matiere.nom, coef: m.coef, moyenne: ms.length ? r2(ms.reduce((s, v) => s + v, 0) / ms.length) : null, prof: profDe(state, classe.id, m.matiereId)?.profNom || '' }; });
    return { classe, ...periode, maternelle, eleves: parEleve, stats, parMatiere };
  }
  // Moyenne annuelle : moyenne des trimestres qui ont des notes.
  function resultatsAnnuels(state, classe, mode){
    const parTri = TRIMESTRES.map(t => resultatsClasse(state, classe, t, mode));
    const eleves = EC.elevesActifs(state).filter(e => e.classeId === classe.id).map(e => {
      const ms = parTri.map(r => r.eleves.find(x => x.id === e.id)?.moyenne).filter(m => m !== null && m !== undefined);
      return { id: e.id, eleve: e, trimestres: parTri.map(r => r.eleves.find(x => x.id === e.id)?.moyenne ?? null), moyenne: ms.length ? r2(ms.reduce((s, m) => s + m, 0) / ms.length) : null };
    });
    const rg = rangs(eleves); eleves.forEach(x => { x.rang = rg.get(x.id)?.rang || null; });
    return { classe, eleves };
  }
  // Avancement de la saisie : matières qui ont au moins une composition par trimestre.
  function avancementSaisie(state, classe, trimestre){
    const matieres = matieresClasse(state, classe);
    const evals = (state.evaluations || []).filter(e => e.classeId === classe.id && e.trimestre === trimestre);
    const avecCompo = matieres.filter(m => evals.some(e => e.matiereId === m.matiereId && (e.type === 'composition' || estMaternelle(classe)))).length;
    const avecNote = matieres.filter(m => evals.some(e => e.matiereId === m.matiereId)).length;
    return { total: matieres.length, avecNote, avecCompo, pct: matieres.length ? Math.round(avecCompo / matieres.length * 100) : 0 };
  }
  function trimestreDeLaDate(calendrier, date){
    const t = (calendrier?.trimestres || []).find(x => date >= x.debut && date <= x.fin);
    if (t) return t.id;
    const passes = (calendrier?.trimestres || []).filter(x => date > x.fin);
    return passes.length ? passes[passes.length - 1].id : 'T1';
  }

  /* ── ABSENCES ET DISCIPLINE ── */
  function absencesEleve(state, eleveId, debut, fin){
    const liste = (state.absences || []).filter(a => a.eleveId === eleveId && (!debut || a.date >= debut) && (!fin || a.date <= fin));
    const abs = liste.filter(a => a.type === 'absence'), ret = liste.filter(a => a.type === 'retard');
    return { absences: abs.length, absencesJustifiees: abs.filter(a => a.justifie).length, retards: ret.length, heures: abs.reduce((s, a) => s + (num(a.heures) || 0), 0), liste };
  }
  // Jours de classe entre deux dates (sans dimanches, vacances ni jours fériés).
  function joursDeClasse(calendrier, debut, fin){
    const out = []; let d = debut;
    while (d <= fin){ const dt = new Date(d + 'T12:00:00'); if (dt.getDay() !== 0 && !EC.jourSansCours(calendrier, d)) out.push(d); d = EC.addDays(d, 1); }
    return out;
  }
  function tauxAssiduite(state, classeId, debut, fin){
    const eleves = EC.elevesActifs(state).filter(e => !classeId || e.classeId === classeId);
    const jours = joursDeClasse(state.calendrier, debut, fin).length;
    const absences = (state.absences || []).filter(a => a.type === 'absence' && a.date >= debut && a.date <= fin && eleves.some(e => e.id === a.eleveId)).length;
    const attendu = eleves.length * jours;
    return { jours, absences, taux: attendu ? Math.round((1 - absences / attendu) * 1000) / 10 : 100 };
  }
  const TYPES_INCIDENT = ['Maladie / malaise', 'Blessure / accident', 'Retards répétés', 'Bavardage', 'Indiscipline', 'Insolence', 'Bagarre', 'Tricherie', 'Absence injustifiée', 'Tenue non conforme', 'Dégradation', 'Difficultés scolaires', 'Autre'];
  const TYPES_RESSOURCE = ['Cours', 'Devoir à faire', 'Exercices', 'Fascicule', 'Livre', 'Corrigé', 'Autre'];
  // Compte rendu à l'administration qui n'est pas une faute de l'élève (pas de sanction à prévoir).
  const INCIDENTS_SANTE = ['Maladie / malaise', 'Blessure / accident'];
  const SANCTIONS = ['Aucune', 'Rappel à l\'ordre', 'Avertissement', 'Blâme', 'Retenue', 'Travail d\'intérêt général', 'Exclusion temporaire', 'Exclusion définitive'];
  const JOURS = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const minutes = h => { const [a, b] = String(h || '0:0').split(':').map(Number); return a * 60 + (b || 0); };
  // Conflits d'emploi du temps : même professeur, même salle ou même classe à la même heure.
  /* siteDe(classeId) donne le site de la classe : deux salles du même nom sur deux sites
     différents sont deux salles différentes. Sans site renseigné, le nom suffit. */
  const autreSite = (siteDe, a, b) => { const sa = siteDe(a), sb = siteDe(b); return !!sa && !!sb && sa !== sb; };
  function conflitsCreneau(liste, c, siteDe = () => ''){
    return liste.filter(x => x.id !== c.id && x.jour === c.jour && minutes(x.debut) < minutes(c.fin) && minutes(c.debut) < minutes(x.fin) && ((c.profId && x.profId === c.profId) || (c.salle && x.salle && x.salle === c.salle && !autreSite(siteDe, x.classeId, c.classeId)) || x.classeId === c.classeId));
  }
  /* Le même professeur a cours sur un autre site juste avant ou juste après : moins de
     « marge » minutes pour changer de site. */
  function enchainementsSites(liste, c, siteDe = () => '', marge = 30){
    if (!c.profId || !siteDe(c.classeId)) return [];
    return liste.filter(x => x.id !== c.id && x.profId === c.profId && x.jour === c.jour && autreSite(siteDe, x.classeId, c.classeId))
      .map(x => ({ cours: x, ecart: minutes(x.fin) <= minutes(c.debut) ? minutes(c.debut) - minutes(x.fin) : minutes(x.debut) - minutes(c.fin), avant: minutes(x.fin) <= minutes(c.debut) }))
      .filter(e => e.ecart >= 0 && e.ecart < marge);
  }

  /* ── PAIE (taux réglables : à faire vérifier par un comptable) ── */
  function reglagesPaieParDefaut(){
    return { cnssTaux: 4, cnssPlafond: 1200000, cnssEmployeurTaux: 20.28, itsAbattement: 20, itsTranches: [{ jusqua: 464000, taux: 1 }, { jusqua: 1000000, taux: 10 }, { jusqua: 3000000, taux: 25 }, { jusqua: null, taux: 40 }], verifie: false };
  }
  // ITS : barème annuel appliqué au revenu imposable (brut − CNSS − abattement), ramené au mois.
  function calculPaie(brut, reglages, avances = 0){
    const r = { ...reglagesPaieParDefaut(), ...(reglages || {}) };
    const cnss = Math.round(Math.min(num(brut), num(r.cnssPlafond)) * num(r.cnssTaux) / 100);
    const imposableAnnuel = Math.max(0, (num(brut) - cnss) * 12 * (1 - num(r.itsAbattement) / 100));
    let impot = 0, bas = 0;
    for (const t of r.itsTranches || []){
      const haut = t.jusqua === null || t.jusqua === '' ? Infinity : num(t.jusqua);
      if (imposableAnnuel > bas) impot += (Math.min(imposableAnnuel, haut) - bas) * num(t.taux) / 100;
      bas = haut; if (bas === Infinity) break;
    }
    const its = Math.round(impot / 12);
    const chargesEmployeur = Math.round(Math.min(num(brut), num(r.cnssPlafond)) * num(r.cnssEmployeurTaux) / 100);
    return { brut: Math.round(num(brut)), cnss, its, avances: Math.round(num(avances)), net: Math.round(num(brut) - cnss - its - num(avances)), chargesEmployeur };
  }

  /* ── ESPACE PARENT ── */
  // Les codes sont comparés par empreinte : seul le code imprimé par l'école permet d'entrer.
  const telCle = tel => EC.numeroInternational(tel) || String(tel || '').replace(/\D/g, '');
  /* Notifications d'un élève, pour ses parents ou pour lui-même. Les incidents n'y apparaissent
     qu'une fois transmis par l'administration : un professeur ne contacte pas les parents. */
  // Une communication de l'école concerne-t-elle cet élève (ou ses parents) ?
  const communicationPour = (n, e, public_) => (n.publics || ['parents']).includes(public_) && (n.eleveId ? n.eleveId === e.id : !(n.classeIds || []).length || n.classeIds.includes(e.classeId));
  function notificationsEleve(state, e, public_, aujourdhui){
    const out = [], prenom = e.prenom || '';
    if (public_ === 'parents') for (const i of state.incidents || []){
      if (i.eleveId !== e.id || !i.parentsInformes) continue;
      out.push({ id: 'INC-' + i.id, type: 'incident', date: i.parentsInformes.le, titre: i.type + ' — ' + prenom, lien: { page: 'vie' }, texte: (i.parentsInformes.message || i.description || '') + (i.sanction && i.sanction !== 'Aucune' ? ' Sanction : ' + i.sanction + (i.jours ? ' (' + i.jours + ' j)' : '') + '.' : '') });
    }
    for (const c of state.convocations || []){
      if (c.eleveId !== e.id || c.statut === 'Annulée') continue;
      if (public_ === 'eleves' ? c.cible !== 'eleve' : !(c.cible === 'parent' || c.parentsInformes)) continue;
      out.push({ id: 'CONV-' + c.id, type: 'convocation', date: c.creeLe, convocationId: c.id, cible: c.cible, statut: c.statut, rdv: c.date, heure: c.heure || '', lieu: c.lieu || '', lien: { page: 'vie' }, titre: c.cible === 'parent' ? 'Convocation à l\'école' : 'Convocation de l\'élève', texte: c.motif || '' });
    }
    for (const n of state.notifications || []){
      if (!communicationPour(n, e, public_)) continue;
      out.push({ id: n.id, type: n.type || 'information', date: n.date, titre: n.titre, texte: n.texte || '', ...(n.lien ? { lien: n.lien } : {}), ...(n.fichier ? { fichier: { id: n.fichier.id, nom: n.fichier.nom, taille: n.fichier.taille } } : {}) });
    }
    for (const t of TRIMESTRES){ const c = state.conseils?.[e.classeId + '|' + t]; if (c?.publie) out.push({ id: 'BUL-' + e.id + '-' + (state.annee?.id || '') + t, type: 'bulletin', lien: { page: 'bulletin', trimestre: t }, date: c.publieLe || c.date || '', titre: 'Bulletin disponible — ' + ({ T1: '1er', T2: '2e', T3: '3e' })[t] + ' trimestre', texte: 'Les résultats de ' + prenom + ' sont publiés.' }); }
    for (const [cle, b] of Object.entries(state.bulletinsMensuels || {})){ const [classeId, mois] = cle.split('|'); if (b?.publie && classeId === e.classeId) out.push({ id: 'BUL-' + e.id + '-' + mois, type: 'bulletin', lien: { page: 'bulletin', mois }, date: b.publieLe || '', titre: 'Bulletin ' + EC.deMois(mois) + ' disponible', texte: 'Les résultats de la composition du mois de ' + prenom + ' sont publiés.' }); }
    if (public_ === 'eleves') for (const r of state.ressources || []) if ((r.classeIds || []).includes(e.classeId)) out.push({ id: 'RES-' + r.id, type: 'ressource', lien: { page: 'matiere', matiereId: r.matiereId, ressourceId: r.id }, date: r.publieLe, titre: r.type + ' : ' + r.titre, texte: r.profNom + (r.dateLimite ? ' · à rendre avant le ' + r.dateLimite.split('-').reverse().join('/') : '') });
    void aujourdhui;
    return out.sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 60);
  }
  // Ce qu'une famille (public « parents ») ou l'élève lui-même (public « eleves ») peut consulter.
  function vueEnfant(state, e, aujourdhui, public_ = 'parents'){
    const classe = (state.classes || []).find(c => c.id === e.classeId);
    const s = EC.situationEleve(e.id, state.charges, state.paiements, aujourdhui);
    const nomMat = id => (state.matieres || []).find(m => m.id === id)?.nom || '';
    const bulletinBloque = !!state.reglagesEcole?.bloquerBulletinImpaye && !e.derogation && s.echu > 0;
    const publies = bulletinBloque ? [] : TRIMESTRES.filter(t => state.conseils?.[e.classeId + '|' + t]?.publie);
    const tri = id => (state.calendrier?.trimestres || []).find(x => x.id === id);
    const bulletins = classe ? publies.map(t => {
      const r = resultatsClasse(state, classe, t), x = r.eleves.find(y => y.id === e.id); if (!x) return null;
      const c = state.conseils[e.classeId + '|' + t], a = absencesEleve(state, e.id, tri(t)?.debut, tri(t)?.fin);
      return { trimestre: t, maternelle: r.maternelle, moyenne: x.moyenne, rang: x.rang, effectif: r.stats.effectif, moyenneClasse: r.stats.moyenneClasse, plusForte: r.stats.plusForte, plusFaible: r.stats.plusFaible, decision: c?.decisions?.[e.id] || '', observation: c?.observations?.[e.id] || '', absences: a.absences, retards: a.retards,
        lignes: x.lignes.map(l => ({ matiereId: l.matiereId, nom: l.nom, coef: l.coef, devoirs: l.devoirs ?? null, composition: l.composition ?? null, moyenne: l.moyenne ?? null, rang: l.rang || null, competence: l.competence || null, appreciation: l.appreciation || '', prof: profDe(state, classe.id, l.matiereId)?.profNom || '' })) };
    }).filter(Boolean) : [];
    const mensuels = classe && !bulletinBloque ? Object.entries(state.bulletinsMensuels || {}).filter(([k, b]) => b?.publie && k.startsWith(classe.id + '|')).map(([k, b]) => {
      const mois = k.split('|')[1], r = resultatsMois(state, classe, mois), x = r.eleves.find(y => y.id === e.id); if (!x) return null;
      return { mois, label: EC.labelMois(mois), maternelle: r.maternelle, moyenne: x.moyenne, rang: x.rang, effectif: r.stats.effectif, moyenneClasse: r.stats.moyenneClasse, plusForte: r.stats.plusForte, plusFaible: r.stats.plusFaible, observation: b.observations?.[e.id] || appreciation(x.moyenne),
        lignes: x.lignes.filter(l => l.competence || (l.moyenne ?? null) !== null).map(l => ({ nom: l.nom, coef: l.coef, moyenne: l.moyenne ?? null, rang: l.rang || null, competence: l.competence || null, appreciation: l.appreciation || '', prof: profDe(state, classe.id, l.matiereId)?.profNom || '' })) };
    }).filter(Boolean).sort((a, b) => b.mois.localeCompare(a.mois)) : [];
    const notesRecentes = (state.evaluations || []).filter(ev => ev.classeId === e.classeId && ev.notes?.[e.id] !== undefined && ev.publiee !== false).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 40)
      .map(ev => { const v = ev.notes[e.id], n = Number(String(v).replace(',', '.')); return { date: ev.date, trimestre: ev.trimestre, matiereId: ev.matiereId, matiere: nomMat(ev.matiereId), libelle: ev.libelle, type: ev.type, note: Number.isFinite(n) && v !== '' ? r2(surVingt(n, ev.sur)) : v, sur: 20 }; });
    /* Moyennes du trimestre en cours avec toutes les notes publiées (et pas seulement les
       dernières affichées) : le simulateur part ainsi des mêmes chiffres que le bulletin. */
    const triEnCours = trimestreDeLaDate(state.calendrier, aujourdhui);
    const evalsEnCours = classe ? (state.evaluations || []).filter(ev => ev.classeId === e.classeId && ev.trimestre === triEnCours && ev.publiee !== false) : [];
    const moyennesEnCours = classe && !estMaternelle(classe) ? matieresClasse(state, classe).map(m => {
      const ev = evalsEnCours.filter(x => x.matiereId === m.matiereId), n = notesChiffrees(ev, e.id), r = moyenneMatiere(ev, e.id, state.reglagesEcole?.calculMoyenne || '50-50');
      return { matiereId: m.matiereId, coef: num(m.coef), moyenne: r.moyenne, devoirs: r.devoirs, composition: r.composition, nbDevoirs: n.filter(x => x.e.type !== 'composition').length, nbCompositions: n.filter(x => x.e.type === 'composition').length };
    }) : [];
    const abs = absencesEleve(state, e.id);
    const debutCahier = EC.addDays(aujourdhui, -21);
    const vue = {
      id: e.id, nom: e.nom, prenom: e.prenom, sexe: e.sexe, matricule: e.matricule, classe: classe?.nom || '', salle: classe?.salle || '', titulaire: classe?.titulaire || '', trimestreEnCours: trimestreDeLaDate(state.calendrier, aujourdhui),
      niveau: classe?.niveau || '', maternelle: estMaternelle(classe), calculMoyenne: state.reglagesEcole?.calculMoyenne || '50-50',
      matieres: classe ? matieresClasse(state, classe).map(m => ({ id: m.matiereId, nom: m.matiere.nom, coef: num(m.coef), prof: profDe(state, classe.id, m.matiereId)?.profNom || '' })) : [],
      bulletins, bulletinsMensuels: mensuels, bulletinBloque: public_ === 'parents' && bulletinBloque, notesRecentes, moyennesEnCours,
      absences: { total: abs.absences, justifiees: abs.absencesJustifiees, retards: abs.retards, dernieres: abs.liste.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20).map(a => ({ id: a.id, date: a.date, seance: a.seance || '', type: a.type, justifie: !!a.justifie, motif: a.motif || '' })) },
      discipline: (state.incidents || []).filter(i => i.eleveId === e.id && i.statut === 'Traité' && i.sanction && i.sanction !== 'Aucune').map(i => ({ date: i.date, type: i.type, sanction: i.sanction + (i.jours ? ' (' + i.jours + ' j)' : '') })),
      emploiDuTemps: (state.emploiDuTemps || []).filter(c => c.classeId === e.classeId).map(c => ({ jour: c.jour, debut: c.debut, fin: c.fin, matiereId: c.matiereId, matiere: nomMat(c.matiereId), prof: c.profNom || '', salle: c.salle || '' })),
      remplacements: (state.remplacements || []).filter(r => r.classeId === e.classeId && r.date >= aujourdhui).map(r => ({ date: r.date, debut: r.debut, fin: r.fin, matiere: nomMat(r.matiereId), absent: r.absentNom || '', prof: r.profNom || '' })),
      cahier: (state.cahierTextes || []).filter(c => c.classeId === e.classeId && (c.date >= debutCahier || (c.pourLe && c.pourLe >= aujourdhui))).sort((a, b) => b.date.localeCompare(a.date)).map(c => ({ id: c.id, date: c.date, matiereId: c.matiereId, matiere: nomMat(c.matiereId), prof: c.profNom || '', contenu: c.contenu || '', devoirs: c.devoirs || '', pourLe: c.pourLe || '' })),
      ressources: (state.ressources || []).filter(r => (r.classeIds || []).includes(e.classeId)).sort((a, b) => String(b.publieLe).localeCompare(String(a.publieLe))).map(r => ({ id: r.id, titre: r.titre, type: r.type, matiereId: r.matiereId, matiere: nomMat(r.matiereId), prof: r.profNom || '', description: r.description || '', dateLimite: r.dateLimite || '', publieLe: r.publieLe, lien: r.lien || '', rendu: !!r.rendu, fichier: r.fichier ? { id: r.fichier.id, nom: r.fichier.nom, taille: r.fichier.taille } : null })),
      evenements: (state.calendrier?.evenements || []).filter(ev => EC.evenementVisible(ev, public_, [e.classeId])).map(ev => ({ id: ev.id, date: ev.date, heure: ev.heure || '', titre: ev.titre, type: ev.type || '', lieu: ev.lieu || '', description: ev.description || '' })),
      notifications: notificationsEleve(state, e, public_, aujourdhui)
    };
    const ouvertes = public_ === 'parents' ? EC.chargesOuvertes(e.id, state.charges, state.paiements) : [];
    if (public_ === 'parents') vue.finances = { du: s.du, paye: s.paye, reste: s.reste, echu: s.echu, prochaine: s.prochaine,
      echeances: ouvertes.map(c => ({ libelle: c.libelle, echeance: c.echeance, reste: c.reste, retard: c.echeance <= aujourdhui })),
      echeancesParDate: EC.grouperEcheances(ouvertes, aujourdhui),
      paiements: (state.paiements || []).filter(p => p.eleveId === e.id && !p.annule).map(p => ({ num: p.num, date: p.date, montant: p.montant, mode: p.mode, ref: p.ref || '', par: p.par || '', lignes: EC.detailPaiement(p, state.charges).map(l => ({ libelle: l.libelle, montant: l.montant, total: l.totalCharge })) })) };
    return vue;
  }
  const enteteVue = state => ({ nom: state.settings?.nom || '', slogan: state.settings?.slogan || '', tel: state.settings?.tel || '', adresse: state.settings?.adresse || '', ville: state.settings?.ville || '', annee: state.annee?.id || '' });
  const calendrierVue = state => ({ trimestres: state.calendrier?.trimestres || [], conges: state.calendrier?.conges || [], feries: state.calendrier?.feries || [] });
  // seulTel : ne calcule que cette famille (connexion d'un parent) ; sinon toutes (publication).
  function vueParents(state, aujourdhui, seulTel){
    const familles = {};
    for (const e of EC.elevesActifs(state)){
      for (const p of e.parents || []){
        for (const tel of [p.tel, p.tel2]){
          const cle = telCle(tel); if (!cle || (seulTel && cle !== seulTel)) continue;
          familles[cle] = familles[cle] || { nom: p.nom || '', enfants: [] };
          if (!familles[cle].enfants.some(x => x.id === e.id)) familles[cle].enfants.push(vueEnfant(state, e, aujourdhui));
        }
      }
    }
    return { ecole: enteteVue(state), calendrier: calendrierVue(state), familles };
  }
  function vueEleve(state, eleveId, aujourdhui){
    const e = EC.elevesActifs(state).find(x => x.id === eleveId);
    return e ? { ecole: enteteVue(state), calendrier: calendrierVue(state), eleve: vueEnfant(state, e, aujourdhui, 'eleves') } : null;
  }

  /* ── INDICATEURS D'UNE ANNÉE (comparaison entre années) ── */
  function syntheseAnnee(state, aujourdhui){
    const eleves = EC.elevesActifs(state), debut = state.annee?.debut || '', fin = aujourdhui < (state.annee?.fin || aujourdhui) ? aujourdhui : state.annee.fin;
    const rec = EC.recouvrement(state, aujourdhui), moy = [], parTrimestre = {};
    for (const c of state.classes || []){
      if (estMaternelle(c)) continue;
      resultatsAnnuels(state, c).eleves.forEach(x => { if (x.moyenne !== null) moy.push(x.moyenne); x.trimestres.forEach((m, i) => { if (m !== null) (parTrimestre[TRIMESTRES[i]] = parTrimestre[TRIMESTRES[i]] || []).push(m); }); });
    }
    const moyenne = l => l.length ? r2(l.reduce((s, x) => s + x, 0) / l.length) : null;
    const ass = tauxAssiduite(state, null, debut, fin), examens = {};
    for (const e of eleves){ const ex = EC.examenNiveau((state.classes || []).find(c => c.id === e.classeId)?.niveau, state.annee?.id), r = state.examens?.[e.id]?.resultat; if (!ex) continue; const x = examens[ex] = examens[ex] || { candidats: 0, presents: 0, admis: 0 }; x.candidats++; if (r && r !== 'Absent') x.presents++; if (r === 'Admis') x.admis++; }
    return { anneeId: state.annee?.id || '', effectif: eleves.length, filles: eleves.filter(e => e.sexe === 'F').length, nouveaux: eleves.filter(e => e.nouveau).length, classes: (state.classes || []).length,
      attendu: rec.attenduTotal, encaisse: rec.encaisse, taux: rec.taux, moyenne: moyenne(moy), reussite: moy.length ? Math.round(moy.filter(m => m >= 10).length / moy.length * 100) : null,
      parTrimestre: Object.fromEntries(Object.entries(parTrimestre).map(([k, l]) => [k, moyenne(l)])), assiduite: ass.taux, absences: ass.absences, incidents: (state.incidents || []).length, examens };
  }

  return {
    TRIMESTRES, MATIERES_DEFAUT, programmeParDefaut, cleProgramme, estMaternelle, matieresClasse, profDe,
    COMPETENCES, moyenneMatiere, competenceMatiere, appreciation, DECISIONS_CONSEIL, decisionProposee, rangs,
    moyenneGeneraleLignes, resultatsClasse, resultatsMois, moisComposes, evalsDuMois, estCompo, communicationPour, resultatsAnnuels, avancementSaisie, trimestreDeLaDate,
    absencesEleve, joursDeClasse, tauxAssiduite, TYPES_INCIDENT, SANCTIONS, JOURS, minutes, conflitsCreneau, enchainementsSites,
    reglagesPaieParDefaut, calculPaie, telCle, vueEnfant, vueParents, vueEleve, notificationsEleve, syntheseAnnee, TYPES_RESSOURCE, INCIDENTS_SANTE
  };
});
