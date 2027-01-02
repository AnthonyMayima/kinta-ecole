'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — STATISTIQUES
   Élèves, résultats, assiduité, finances, personnel et comparaison des années.
   Les années archivées se consultent avec les mêmes calculs que l'année en cours.
════════════════════════════════════════════ */
const ST_ONGLETS = [['eleves', 'Élèves'], ['resultats', 'Résultats'], ['presence', 'Présence & discipline'], ['finances', 'Finances'], ['equipe', 'Équipe & travail'], ['annees', 'Comparer les années']];
const ENCRE = '#2563eb', AMBRE = '#d97706';
let stTab = 'eleves', archivesCache = {}, anneesArchivees = null, syntheseCache = null;

/* ── Lecture d'une année archivée ── */
async function listeAnnees(){
  if (!anneesArchivees) anneesArchivees = (await apiCall('GET', '/ecole/archives')).archives.map(a => a.annee_id);
  return anneesArchivees.filter(a => a !== annee()?.id);
}
const chargerArchive = async id => archivesCache[id] = archivesCache[id] || (await apiCall('GET', '/ecole/archives/' + encodeURIComponent(id))).archive;
const oublierArchives = () => { archivesCache = {}; anneesArchivees = null; syntheseCache = null; };
const ANNEE_VIDE = ['remplacements', 'appels', 'affectations', 'evaluations', 'emploiDuTemps', 'absences', 'incidents', 'presencesPersonnel', 'paies', 'convocations', 'notifications', 'ressources', 'cahierTextes', 'mouvements', 'charges', 'paiements', 'eleves', 'classes'];
// Exécute un affichage (synchrone) avec les données d'une autre année, puis revient à l'année en cours.
function avecAnnee(archive, fn){
  if (!archive) return fn(today());
  const courant = db;
  db = { ...courant, ...Object.fromEntries(ANNEE_VIDE.map(k => [k, []])), validations: {}, conseils: {}, examens: {}, bulletinsMensuels: {}, ...archive };
  try { return fn(archive.annee?.fin || today()); } finally { db = courant; }
}
async function remplirAnnees(sel){
  let l = []; try { l = await listeAnnees(); } catch (_) {}
  remplirSelect(sel, [{ value: '', label: annee().id + ' (en cours)' }, ...l.map(a => ({ value: a, label: a }))]);
}

/* ── Graphiques ── */
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const pourcent = v => v === null || v === undefined ? '—' : v.toLocaleString('fr-FR') + ' %';
const moyenneDe = l => l.length ? l.reduce((s, x) => s + x, 0) / l.length : null;
const court = n => Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' M' : Math.abs(n) >= 1e3 ? Math.round(n / 1e3) + ' k' : String(Math.round(n));
const vide = txt => `<div class="sec-empty">${esc(txt)}</div>`;
// donnees : [{label, v}], ou [{label, v:[a, b]}] avec series [{nom, couleur}]
function colonnes(donnees, { series, hauteur = 150, format = v => String(v), max } = {}){
  const s = series || [{ couleur: ENCRE }], vals = d => Array.isArray(d.v) ? d.v : [d.v], top = max || Math.max(1, ...donnees.flatMap(d => vals(d).map(v => v || 0)));
  const legende = series ? `<div class="st-leg">${series.map(x => `<span><i style="background:${x.couleur}"></i>${esc(x.nom)}</span>`).join('')}</div>` : '';
  const col = d => `<div class="st-col">${vals(d).map((v, i) => v === null ? '' : `<i style="height:${v ? Math.max(1.5, v / top * 100) : 0}%;background:${s[i].couleur}" title="${esc(d.label + (s[i].nom ? ' — ' + s[i].nom : '') + ' : ' + format(v))}"><b>${esc(format(v))}</b></i>`).join('')}</div>`;
  return `${legende}<div class="st-cols" style="height:${hauteur}px">${donnees.map(col).join('')}</div><div class="st-x">${donnees.map(d => `<span title="${esc(d.label)}">${esc(d.label)}</span>`).join('')}</div>`;
}
const barre = (label, v, max, txt, couleur = ENCRE) => `<div class="ec-bar" title="${esc(label)} : ${esc(txt)}"><span>${esc(label)}</span><div class="ec-bar-track"><div style="width:${max ? Math.min(100, Math.round(v / max * 100)) : 0}%;background:${couleur}"></div></div><strong>${esc(txt)}</strong></div>`;
const barres = (liste, { max, format = v => String(v), couleur, rien = 'Aucune donnée' } = {}) => liste.length ? liste.map(([l, v, txt]) => barre(l, v, max || Math.max(...liste.map(x => x[1]), 1), txt || format(v), couleur)).join('') : vide(rien);
const bloc = (titre, corps, note) => `<div class="card"><div class="card-title" style="margin-bottom:8px">${esc(titre)}</div>${corps}${note ? `<div class="sec-sub" style="margin-top:8px">${esc(note)}</div>` : ''}</div>`;
const total = (nom, v, note = '', cls = '') => `<div class="ec-total ${cls}"><span>${esc(nom)}</span><strong>${esc(v)}</strong>${note ? `<em>${esc(note)}</em>` : ''}</div>`;
const table = (tetes, lignes) => `<div class="tbl-wrap"><table><thead><tr>${tetes.map(t => `<th>${esc(t)}</th>`).join('')}</tr></thead><tbody>${lignes.map(l => `<tr>${l.map((c, i) => `<td${i ? '' : ' class="bold"'}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const compter = (liste, cle) => { const m = new Map(); for (const x of liste){ const k = cle(x); if (k === undefined || k === null || k === '') continue; m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
function moisAnnee(t){
  const out = [], fin = (t < annee().fin ? t : annee().fin).slice(0, 7); let m = annee().debut.slice(0, 7);
  while (m <= fin && out.length < 13){ out.push(m); const [y, k] = m.split('-').map(Number); m = k === 12 ? (y + 1) + '-01' : y + '-' + String(k + 1).padStart(2, '0'); }
  return out;
}
const moisCourt = m => ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][Number(m.slice(5)) - 1];
const cycleDe = e => EC.niveau(classeById(e.classeId)?.niveau)?.cycle;
const nbEleves = id => elevesClasse(id).length;

/* ── 1. Élèves ── */
function stEleves(){
  const el = actifs(), classes = classesTriees(), places = classes.reduce((s, c) => s + Number(c.capacite || 0), 0), filles = l => l.filter(e => e.sexe === 'F').length;
  const cyc = EC.CYCLES.map(cy => ({ cy, l: el.filter(e => cycleDe(e) === cy) })).filter(x => x.l.length);
  const ages = compter(el, e => { const a = /^\d{4}/.test(e.dateNaissance || '') ? Number(annee().debut.slice(0, 4)) - Number(e.dateNaissance.slice(0, 4)) : 0; return a > 0 && a < 30 ? a : null; }).sort((a, b) => a[0] - b[0]);
  const enfantsFratrie = new Set(familles().filter(f => f.enfants.length > 1).flatMap(f => f.enfants.map(e => e.id)));
  const incomplets = el.filter(e => !(e.parents || []).some(p => p.tel) || !e.dateNaissance), nouveaux = el.filter(e => e.nouveau).length;
  return `<div class="ec-totals">${total('Élèves inscrits', el.length, filles(el) + ' filles · ' + (el.length - filles(el)) + ' garçons', 'main')}${total('Nouveaux élèves', nouveaux, pct(nouveaux, el.length) + ' % de l\'effectif')}${total('Places occupées', pct(el.length, places) + ' %', el.length + ' sur ' + places)}${total('Moyenne par classe', classes.length ? Math.round(el.length / classes.length) : 0, classes.length + ' classes')}${total('Enfants en fratrie', enfantsFratrie.size, pct(enfantsFratrie.size, el.length) + ' % de l\'effectif')}${total('Dossiers incomplets', incomplets.length, 'téléphone ou naissance manquant', incomplets.length ? 'bad' : '')}${total('Départs', db.eleves.filter(e => e.statut && e.statut !== 'Inscrit').length, 'cette année')}</div>
  <div class="ec-stats-grid">
    ${bloc('Effectifs par cycle', table(['Cycle', 'Élèves', 'Filles', 'Garçons', 'Nouveaux'], cyc.map(({ cy, l }) => [cy, l.length, filles(l), l.length - filles(l), l.filter(e => e.nouveau).length])))}
    ${bloc('Filles et garçons par cycle', cyc.length ? colonnes(cyc.map(({ cy, l }) => ({ label: cy, v: [filles(l), l.length - filles(l)] })), { series: [{ nom: 'Filles', couleur: ENCRE }, { nom: 'Garçons', couleur: AMBRE }] }) : vide('Aucun élève'))}
    ${bloc('Répartition par âge', ages.length ? colonnes(ages.map(([a, v]) => ({ label: a, v }))) : vide('Dates de naissance non renseignées'), 'En années, âge atteint dans l\'année de la rentrée')}
    ${bloc('Remplissage des classes', barres(classes.map(c => [c.nom, c.capacite ? nbEleves(c.id) / c.capacite : 0, nbEleves(c.id) + ' / ' + (c.capacite || '—')]), { max: 1 }))}
    ${bloc('Quartiers des élèves', barres(compter(el, e => e.quartier).slice(0, 10), { rien: 'Quartiers non renseignés' }))}
    ${bloc('Lieu de naissance', barres(compter(el, e => e.lieuNaissance).slice(0, 8), { rien: 'Non renseigné' }))}
    ${bloc('Métiers des parents', barres(compter(el, e => parentPrincipal(e)?.profession).slice(0, 10), { rien: 'Non renseigné' }))}
    ${bloc('Inscriptions par mois', el.length ? colonnes(compter(el, e => (e.dateInscription || '').slice(0, 7)).sort((a, b) => a[0].localeCompare(b[0])).slice(-12).map(([m, v]) => ({ label: moisCourt(m), v }))) : vide('Aucun élève'))}
  </div>`;
}

/* ── 2. Résultats ── */
function stResultats(t, tri){
  const classes = classesTriees().filter(c => !SC.estMaternelle(c));
  const parTri = Object.fromEntries(SC.TRIMESTRES.map(x => [x, classes.map(c => ({ c, r: SC.resultatsClasse(db, c, x) })).filter(y => y.r.stats.classes)]));
  const res = parTri[tri], notes = res.flatMap(({ c, r }) => r.eleves.filter(x => x.moyenne !== null).map(x => ({ e: eleveById(x.id), m: x.moyenne, c }))).filter(x => x.e);
  const prec = { T2: 'T1', T3: 'T2' }[tri], avant = new Map(prec ? parTri[prec].flatMap(({ r }) => r.eleves.map(x => [x.id, x.moyenne])) : []);
  const ecarts = notes.filter(x => avant.get(x.e.id) != null).map(x => ({ ...x, d: x.m - avant.get(x.e.id) })).sort((a, b) => b.d - a.d);
  const evolution = colonnes(SC.TRIMESTRES.map(x => ({ label: TRI_LABEL[x], v: moyenneDe(parTri[x].flatMap(({ r }) => r.eleves.filter(y => y.moyenne !== null).map(y => y.moyenne))) })), { max: 20, format: fmtNote });
  if (!notes.length) return vide('Pas encore de notes pour le ' + TRI_LABEL[tri]) + `<div class="ec-stats-grid" style="margin-top:12px">${bloc('Moyenne de l\'école par trimestre', evolution)}</div>`;
  const parMatiere = {}; res.forEach(({ r }) => r.parMatiere.forEach(m => { if (m.moyenne !== null) (parMatiere[m.nom] = parMatiere[m.nom] || []).push(m.moyenne); }));
  const tranche = (a, b) => notes.filter(x => x.m >= a && x.m < b).length, moy = l => moyenneDe(l.map(x => x.m)), reussite = l => pct(l.filter(x => x.m >= 10).length, l.length);
  const F = notes.filter(x => x.e.sexe === 'F'), G = notes.filter(x => x.e.sexe !== 'F'), tries = [...notes].sort((a, b) => b.m - a.m), faibles = tries.filter(x => x.m < 8).reverse(), hauts = tranche(14, 21);
  const ligne = x => [nomEleve(x.e), x.c.nom, fmtNote(x.m)], evo = x => [nomEleve(x.e), x.c.nom, (x.d > 0 ? '+' : '−') + fmtNote(Math.abs(x.d))];
  const exam = {}; classes.filter(c => EC.examenNiveau(c.niveau, annee().id)).forEach(c => elevesClasse(c.id).forEach(e => { const k = EC.examenNiveau(c.niveau, annee().id), r = db.examens?.[e.id]?.resultat, x = exam[k] = exam[k] || { n: 0, admis: 0, res: 0 }; x.n++; if (r && r !== 'Absent') x.res++; if (r === 'Admis') x.admis++; }));
  return `<div class="ec-totals">${total('Moyenne de l\'école', fmtNote(moy(notes)) + ' / 20', TRI_LABEL[tri], 'main')}${total('Ont la moyenne', reussite(notes) + ' %', tranche(10, 21) + ' élèves sur ' + notes.length)}${total('Filles', fmtNote(moy(F)), reussite(F) + ' % ont la moyenne')}${total('Garçons', fmtNote(moy(G)), reussite(G) + ' % ont la moyenne')}${total('14 et plus', hauts, pct(hauts, notes.length) + ' % des élèves')}${total('Moins de 7', tranche(0, 7), 'en grande difficulté', 'bad')}</div>
  <div class="ec-stats-grid">
    ${bloc('Répartition des moyennes', colonnes([['0 à 5', 0, 5], ['5 à 7', 5, 7], ['7 à 10', 7, 10], ['10 à 12', 10, 12], ['12 à 14', 12, 14], ['14 à 16', 14, 16], ['16 à 20', 16, 21]].map(([label, a, b]) => ({ label, v: tranche(a, b) }))), 'Nombre d\'élèves par tranche de moyenne')}
    ${bloc('Moyenne de l\'école par trimestre', evolution)}
    ${bloc('Moyenne par classe', barres(res.map(({ c, r }) => [c.nom, r.stats.moyenneClasse || 0, fmtNote(r.stats.moyenneClasse) + ' · ' + r.stats.reussite + ' % ≥ 10']), { max: 20 }))}
    ${bloc('Moyenne par matière', barres(Object.entries(parMatiere).map(([m, l]) => [m, moyenneDe(l), fmtNote(moyenneDe(l))]).sort((a, b) => b[1] - a[1]), { max: 20 }))}
    ${bloc('Meilleurs élèves de l\'école', table(['Élève', 'Classe', 'Moyenne'], tries.slice(0, 10).map(ligne)))}
    ${bloc('Élèves à soutenir', faibles.length ? table(['Élève', 'Classe', 'Moyenne'], faibles.slice(0, 10).map(ligne)) : vide('Aucune moyenne sous 8'))}
    ${ecarts.length ? bloc('Plus belles progressions', table(['Élève', 'Classe', 'Évolution'], ecarts.filter(x => x.d > 0).slice(0, 8).map(evo)), 'Par rapport au trimestre précédent') + bloc('Plus fortes baisses', table(['Élève', 'Classe', 'Évolution'], ecarts.filter(x => x.d < 0).slice(-8).reverse().map(evo)), 'Par rapport au trimestre précédent') : ''}
    ${bloc('Examens d\'État', barres(Object.entries(exam).map(([k, x]) => [k, pct(x.admis, x.res), x.res ? pct(x.admis, x.res) + ' % (' + x.admis + '/' + x.res + ')' : x.n + ' candidat(s)']), { max: 100, rien: 'Aucune classe d\'examen' }))}
  </div>`;
}

/* ── 3. Présence et discipline ── */
function stPresence(t){
  const abs = db.absences.filter(a => a.type === 'absence'), retards = db.absences.length - abs.length, fin = t < annee().fin ? t : annee().fin, inc = db.incidents, conv = db.convocations || [];
  const just = abs.filter(a => a.justifie).length, informes = inc.filter(i => i.parentsInformes).length, presents = new Set(actifs().map(e => e.id));
  return `<div class="ec-totals">${total('Assiduité', SC.tauxAssiduite(db, null, annee().debut, fin).taux.toLocaleString('fr-FR') + ' %', 'depuis la rentrée', 'main')}${total('Absences', abs.length, pct(just, abs.length) + ' % justifiées')}${total('Sans justificatif', abs.length - just, '', abs.length - just ? 'bad' : '')}${total('Retards', retards)}${total('Incidents signalés', inc.length, inc.filter(i => SC.INCIDENTS_SANTE.includes(i.type)).length + ' de santé')}${total('Parents informés', informes, 'sur ' + inc.length + ' incidents')}${total('Convocations', conv.length, conv.filter(c => c.statut === 'Honorée').length + ' honorées')}</div>
  <div class="ec-stats-grid">
    ${bloc('Absences par mois', colonnes(moisAnnee(t).map(m => ({ label: moisCourt(m), v: [abs.filter(a => a.date.startsWith(m) && a.justifie).length, abs.filter(a => a.date.startsWith(m) && !a.justifie).length] })), { series: [{ nom: 'Justifiées', couleur: ENCRE }, { nom: 'Non justifiées', couleur: AMBRE }] }))}
    ${bloc('Absences par jour de la semaine', colonnes([1, 2, 3, 4, 5, 6].map(j => ({ label: SC.JOURS[j], v: abs.filter(a => jourSemaine(a.date) === j).length })).filter((x, i) => i < 5 || x.v)))}
    ${bloc('Assiduité par classe', barres(classesTriees().map(c => { const a = SC.tauxAssiduite(db, c.id, annee().debut, fin); return [c.nom, a.taux, a.taux.toLocaleString('fr-FR') + ' %']; }), { max: 100 }))}
    ${bloc('Élèves les plus absents', table(['Élève', 'Classe', 'Absences', 'Non justifiées'], compter(abs.filter(a => presents.has(a.eleveId)), a => a.eleveId).slice(0, 10).map(([id, n]) => [nomEleve(eleveById(id)), nomClasse(eleveById(id).classeId), n, abs.filter(a => a.eleveId === id && !a.justifie).length])))}
    ${bloc('Incidents par type', barres(compter(inc, i => i.type), { rien: 'Aucun incident' }))}
    ${bloc('Incidents par classe', barres(compter(inc, i => i.classeId).map(([c, n]) => [nomClasse(c), n]), { rien: 'Aucun incident' }))}
    ${bloc('Sanctions prononcées', barres(compter(inc, i => i.sanction !== 'Aucune' ? i.sanction : ''), { rien: 'Aucune sanction' }))}
    ${bloc('Motifs des absences justifiées', barres(compter(abs.filter(a => a.justifie), a => a.motif || 'Non précisé').slice(0, 8), { rien: 'Aucune absence justifiée' }))}
  </div>`;
}

/* ── 4. Finances ── */
const estSalaire = m => /salaire|paie\b/i.test(m.lib || '');
function stFinances(t){
  const somme = l => l.reduce((s, m) => s + Number(m.montant || 0), 0), dansAnnee = m => m.date >= annee().debut && m.date <= annee().fin, mois = moisAnnee(t);
  const rec = EC.recouvrement(db, t), pays = db.paiements.filter(p => !p.annule), mouv = (db.mouvements || []).filter(dansAnnee), ent = mouv.filter(m => m.type === 'in'), sor = mouv.filter(m => m.type === 'out');
  const paye = new Map(), frais = {}; pays.forEach(p => (p.affectations || []).forEach(a => paye.set(a.chargeId, (paye.get(a.chargeId) || 0) + a.montant)));
  db.charges.filter(c => !c.annulee).forEach(c => { const x = frais[c.categorie] = frais[c.categorie] || { du: 0, p: 0 }; x.du += c.montant; x.p += Math.min(c.montant, paye.get(c.id) || 0); });
  const situer = situations(t), retards = actifs().map(e => ({ e, s: situer(e) })).filter(x => x.s.echu > 0).sort((a, b) => b.s.echu - a.s.echu);
  const grouper = (l, cle) => { const m = new Map(); l.forEach(x => m.set(cle(x), (m.get(cle(x)) || 0) + Number(x.montant || 0))); return [...m].sort((a, b) => b[1] - a[1]); };
  return `<div class="ec-totals">${total('Recouvrement à cette date', rec.taux.toLocaleString('fr-FR') + ' %', 'reste échu ' + money(rec.resteEchu), rec.taux >= 85 ? 'main' : 'bad')}${total('Scolarité encaissée', money(rec.encaisse), 'sur ' + money(rec.attenduTotal) + ' attendus')}${total('Entrées moins sorties', money(somme(ent) - somme(sor)), money(somme(ent)) + ' − ' + money(somme(sor)))}${total('Par élève', money(rec.encaisse / (actifs().length || 1)), 'encaissé en moyenne')}${total('Réductions accordées', money(db.charges.filter(c => !c.annulee).reduce((s, c) => s + Number(c.remise || 0), 0)))}${total('Élèves en retard', retards.length, pct(retards.length, actifs().length) + ' % de l\'effectif', retards.length ? 'bad' : '')}${total('Reçus émis', pays.length, 'moyenne ' + money(pays.length ? somme(pays) / pays.length : 0))}</div>
  <div class="ec-stats-grid">
    ${bloc('Entrées et sorties par mois (FCFA)', colonnes(mois.map(m => ({ label: moisCourt(m), v: [somme(ent.filter(x => x.date.startsWith(m))), somme(sor.filter(x => x.date.startsWith(m)))] })), { series: [{ nom: 'Entrées', couleur: ENCRE }, { nom: 'Sorties', couleur: AMBRE }], format: court }))}
    ${bloc('Scolarité encaissée par mois (FCFA)', colonnes(mois.map(m => ({ label: moisCourt(m), v: somme(pays.filter(p => p.date.startsWith(m))) })), { format: court }))}
    ${bloc('Recouvrement par classe', barres(classesTriees().map(c => { const r = EC.recouvrement(db, t, e => e.classeId === c.id); return [c.nom, r.taux, r.taux + ' % · reste ' + court(r.resteEchu)]; }), { max: 100 }))}
    ${bloc('Payé par type de frais', barres(Object.entries(frais).map(([k, x]) => [EC.CATEGORIES_FRAIS[k] || k, pct(x.p, x.du), pct(x.p, x.du) + ' % · ' + court(x.p) + ' sur ' + court(x.du)]), { max: 100 }))}
    ${bloc('Modes de paiement', barres(grouper(pays, p => p.mode), { format: money, rien: 'Aucun encaissement' }))}
    ${bloc('Principales dépenses', barres(grouper(sor, m => estSalaire(m) ? 'Salaires' : String(m.lib || 'Autre').split(/ — | - |:/)[0].trim()).slice(0, 8), { format: money, rien: 'Aucune dépense' }))}
    ${bloc('Plus gros retards de paiement', retards.length ? table(['Élève', 'Classe', 'En retard'], retards.slice(0, 10).map(x => [nomEleve(x.e), nomClasse(x.e.classeId), money(x.s.echu)])) : vide('Aucun retard'))}
  </div>`;
}

/* ── 5. Équipe et travail pédagogique ── */
function stEquipe(t, tri){
  const profs = new Map(), prof = (id, nom) => { if (!profs.has(id)) profs.set(id, { nom: nom || id, h: 0, classes: new Set(), ev: 0, res: 0, cahier: 0 }); return profs.get(id); };
  const duree = c => (SC.minutes(c.fin) - SC.minutes(c.debut)) / 60, h = v => fmtNote(Math.round(v * 10) / 10) + ' h', pers = db.presencesPersonnel || [], matieres = new Map();
  db.affectations.forEach(a => a.profId && prof(a.profId, a.profNom).classes.add(a.classeId));
  db.emploiDuTemps.forEach(c => { if (c.profId) prof(c.profId, c.profNom).h += duree(c); matieres.set(c.matiereId, (matieres.get(c.matiereId) || 0) + duree(c)); });
  db.evaluations.forEach(e => { if (profs.has(e.parId)) profs.get(e.parId).ev++; }); db.ressources.forEach(r => { if (profs.has(r.profId)) profs.get(r.profId).res++; }); db.cahierTextes.forEach(c => { if (profs.has(c.profId)) profs.get(c.profId).cahier++; });
  const l = [...profs.values()].sort((a, b) => b.h - a.h), heures = l.reduce((s, x) => s + x.h, 0), salaires = (db.mouvements || []).filter(m => m.type === 'out' && estSalaire(m)), evs = db.evaluations.filter(e => e.trimestre === tri);
  return `<div class="ec-totals">${total('Professeurs', l.length, l.length ? Math.round(actifs().length / l.length) + ' élèves par professeur' : '', 'main')}${total('Heures de cours par semaine', h(heures), 'moyenne ' + h(l.length ? heures / l.length : 0) + ' par professeur')}${total('Évaluations', evs.length, TRI_LABEL[tri])}${total('Classes aux notes validées', classesTriees().filter(c => db.validations?.[c.id + '|' + tri]).length + ' / ' + classesTriees().length, TRI_LABEL[tri])}${total('Documents publiés', db.ressources.length, db.ressources.filter(r => r.rendu).length + ' travaux à rendre')}${total('Séances au cahier de textes', db.cahierTextes.length)}${total('Absences du personnel', pers.filter(x => x.statut === 'Absent').length, pers.filter(x => x.statut === 'Retard').length + ' retards')}</div>
  <div class="ec-stats-grid">
    ${bloc('Heures de cours par professeur', barres(l.map(x => [x.nom, x.h, h(x.h)])))}
    ${bloc('Activité des professeurs', table(['Professeur', 'Classes', 'Évaluations', 'Documents', 'Cahier'], l.map(x => [x.nom, x.classes.size, x.ev, x.res, x.cahier])))}
    ${bloc('Heures par matière (toute l\'école)', barres([...matieres].sort((a, b) => b[1] - a[1]).map(([m, v]) => [nomMatiere(m), v, h(v)])))}
    ${bloc('Évaluations par classe — ' + TRI_LABEL[tri], barres(classesTriees().map(c => [c.nom, evs.filter(e => e.classeId === c.id).length])))}
    ${bloc('Documents publiés par type', barres(compter(db.ressources, r => r.type), { rien: 'Aucun document publié' }))}
    ${bloc('Salaires et avances versés par mois (FCFA)', salaires.length ? colonnes(moisAnnee(t).map(m => ({ label: moisCourt(m), v: salaires.filter(x => x.date.startsWith(m)).reduce((s, x) => s + Number(x.montant || 0), 0) })), { format: court }) : vide('Aucune paie enregistrée'))}
  </div>`;
}

/* ── 6. Comparer les années ── */
function stAnnees(){
  const l = syntheseCache; if (!l) return vide('Calcul en cours…');
  const nom = a => a.anneeId + (a.enCours ? ' *' : ''), P = { max: 100, format: v => pourcent(v) };
  const graphe = (titre, f, o) => bloc(titre, colonnes(l.map(a => ({ label: nom(a), v: f(a) ?? null })), o)), examens = [...new Set(l.flatMap(a => Object.keys(a.examens || {})))];
  const lignes = [['Élèves', a => a.effectif], ['Filles', a => a.filles], ['Nouveaux', a => a.nouveaux], ['Classes', a => a.classes], ['Frais attendus', a => money(a.attendu)], ['Frais encaissés', a => money(a.encaisse)], ['Recouvrement', a => a.taux.toLocaleString('fr-FR') + ' %'], ['Moyenne générale', a => fmtNote(a.moyenne)], ...SC.TRIMESTRES.map(x => ['Moyenne du ' + TRI_LABEL[x], a => fmtNote(a.parTrimestre?.[x])]), ['Ont la moyenne', a => a.reussite === null ? '—' : a.reussite + ' %'], ['Assiduité', a => pourcent(a.assiduite)], ['Absences', a => a.absences], ['Incidents', a => a.incidents]];
  return `<div class="ec-stats-grid">${graphe('Effectif', a => a.effectif)}${graphe('Moyenne de l\'école sur 20', a => a.moyenne, { max: 20, format: fmtNote })}${graphe('Élèves ayant la moyenne', a => a.reussite, P)}${graphe('Assiduité', a => a.assiduite, P)}${graphe('Scolarité encaissée (FCFA)', a => a.encaisse, { format: court })}${graphe('Recouvrement', a => a.taux, P)}${examens.map(k => graphe('Réussite au ' + k, a => a.examens?.[k]?.presents ? pct(a.examens[k].admis, a.examens[k].presents) : null, P)).join('')}</div>
    <div style="margin-top:12px">${bloc('Tableau comparatif', table(['Indicateur', ...l.map(nom)], lignes.map(([k, f]) => [k, ...l.map(f)])), '* année en cours : les chiffres évoluent encore')}</div>`;
}

const ST_VUES = { eleves: stEleves, resultats: stResultats, presence: stPresence, finances: stFinances, equipe: stEquipe, annees: stAnnees };
async function renderStats(onglet){
  ensureEcole(); if (onglet) stTab = onglet;
  g('st-tabs').innerHTML = ST_ONGLETS.map(([k, n]) => `<button class="ptab${k === stTab ? ' on' : ''}" onclick="renderStats('${k}')">${esc(n)}</button>`).join('');
  if (!g('st-tri').dataset.init){ g('st-tri').value = trimestreCourant(); g('st-tri').dataset.init = '1'; }
  remplirAnnees(g('st-annee'));
  g('st-fa').style.display = stTab === 'annees' ? 'none' : ''; g('st-ft').style.display = ['resultats', 'equipe'].includes(stTab) ? '' : 'none';
  const demande = stTab, id = gv('st-annee');
  try {
    if (demande === 'annees' && !syntheseCache){ g('st-body').innerHTML = stAnnees(); syntheseCache = (await apiCall('GET', '/ecole/synthese')).annees; setTimeout(() => { syntheseCache = null; }, 120000); }
    const archive = id ? await chargerArchive(id) : null;
    if (demande === stTab) g('st-body').innerHTML = avecAnnee(archive, t => ST_VUES[stTab](t, gv('st-tri')));
  } catch (e) { g('st-body').innerHTML = vide('Statistiques indisponibles : ' + e.message); }
}
async function imprimerStats(){
  const id = gv('st-annee'), tri = gv('st-tri');
  try {
    const archive = id ? await chargerArchive(id) : null;
    const corps = avecAnnee(archive, t => ST_ONGLETS.filter(([k]) => k !== 'annees').map(([k, n]) => `<h3>${esc(n)}</h3>${ST_VUES[k](t, tri)}`).join(''));
    imprimer('Rapport statistique', `<h2 class="doc-title">RAPPORT STATISTIQUE ${esc(id || annee().id)} — ${esc(fmtDate(today()))}</h2><div class="stats-print">${corps}</div>`);
  } catch (e) { toast(e.message, 'red'); }
}

/* ── Emploi du temps des années passées (direction, censeur, secrétariat) ── */
const _edtCourant = window.renderEDT;
window.renderEDT = async function(changeVue){
  if (!roleIs('admin', 'censeur', 'secretaire')){ g('edt-fa').style.display = 'none'; return _edtCourant(changeVue); }
  const sel = g('edt-annee'); remplirAnnees(sel);
  let archive = null;
  try { archive = sel.value ? await chargerArchive(sel.value) : null; } catch (e) { toast(e.message, 'red'); sel.value = ''; }
  avecAnnee(archive, () => _edtCourant(changeVue));
  document.querySelectorAll('#page-edt .ec-vs-edit').forEach(x => { x.style.display = archive ? 'none' : ''; });
  if (archive) g('edt-grid').querySelectorAll('[onclick]').forEach(x => { x.removeAttribute('onclick'); x.classList.remove('edit'); });
};
