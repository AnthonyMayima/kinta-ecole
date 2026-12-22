'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — MON BUREAU
   Le travail du jour, préparé tout seul, pour chaque rôle :
   · Direction : inscriptions tardives à approuver ou refuser ;
   · Secrétariat : dossiers à compléter, rappels de paiement groupés, documents en un clic ;
   · Censeur général : professeurs absents et remplaçants proposés, appels oubliés, absences répétées ;
   · Tous, professeurs compris : « Mes tâches », la liste de ce qui reste à faire (ecole-outils.js).
════════════════════════════════════════════ */
Object.assign(PAGE_TITLES, { bureau: 'Mon bureau' });
Object.assign(PAGE_RENDERERS, { bureau: () => switchBureau(buTab) });
// « Mes tâches » (ecole-outils.js) vient en premier : ce qui reste à faire, pour chaque rôle.
const BUREAU_ONGLETS = { taches: ['admin', 'secretaire', 'censeur', 'professeur'], direction: ['admin'], secretariat: ['admin', 'secretaire'], censeur: ['admin', 'censeur'] };
const BUREAU_LABELS = { taches: 'Mes tâches', direction: 'Inscriptions à approuver', secretariat: 'Secrétariat', censeur: 'Censeur général' };
let buTab = '';
const ongletsBureau = () => Object.keys(BUREAU_ONGLETS).filter(t => roleIs(...BUREAU_ONGLETS[t]));
function switchBureau(tab){
  ensureEcole();
  const l = ongletsBureau(); buTab = l.includes(tab) ? tab : l[0]; if (!buTab) return;
  g('bx-tabs').innerHTML = l.length > 1 ? l.map(t => `<button class="ptab${t === buTab ? ' on' : ''}" onclick="switchBureau('${t}')">${BUREAU_LABELS[t]}</button>`).join('') : '';
  g('bx-tabs').style.display = l.length > 1 ? '' : 'none';
  ({ taches: bureauTaches, direction: bureauDirection, secretariat: bureauSecretariat, censeur: bureauCenseur, demandes: () => bureauDemandes() })[buTab]();
}
const totauxBureau = l => `<div class="ec-totals">${l.map(([t, v, s, fort]) => `<div class="ec-total ${fort ? 'main' : ''}"><span>${esc(t)}</span><strong>${esc(v)}</strong>${s ? `<em>${esc(s)}</em>` : ''}</div>`).join('')}</div>`;
const carteBureau = (titre, aide, corps, action = '') => `<div class="card" style="margin-bottom:12px"><div class="card-hdr"><div><div class="card-title">${titre}</div>${aide ? `<div class="sec-sub">${aide}</div>` : ''}</div>${action}</div>${corps}</div>`;

/* ════════════════ DIRECTION ════════════════ */
function bureauDirection(){
  const attente = EC.inscriptionsEnAttente(db), decidees = (db.eleves || []).filter(e => e.demande?.decision).sort((a, b) => String(b.demande.decideLe).localeCompare(String(a.demande.decideLe))).slice(0, 10);
  g('bx-body').innerHTML = totauxBureau([['En attente de votre décision', attente.length, '', attente.length], ['Fin des inscriptions', fmtDate(EC.finInscriptions(db)), 'modifiable dans Paramètres'], ['Élèves inscrits', actifs().length]])
    + carteBureau('Inscriptions faites après la période', 'L\'élève n\'entre dans la classe, et ses frais ne sont créés, qu\'après votre accord.', attente.map(e => {
      const c = classeById(e.classeId), n = effectif(e.classeId), p = parentPrincipal(e), id = esc(e.id), plein = c?.capacite && n >= c.capacite;
      return `<div class="ca-row"><div style="flex:1"><strong>${esc(nomEleve(e))}</strong> → ${esc(c?.nom || '—')} <span class="badge ${plein ? 'b-red' : 'b-gray'}">${n}${c?.capacite ? '/' + c.capacite : ''} élèves</span>${e.nouveau ? ' <span class="badge b-blue">Nouveau</span>' : ''}<div class="sec-sub">Demandée le ${esc(fmtDate(e.demande?.le || ''))} par ${esc(e.demande?.par || '—')}${p ? ' · Parent : ' + esc(p.nom || '') + ' ' + esc(p.tel || '') : ' · Aucun parent renseigné'}${e.ancienneEcole ? ' · Vient de : ' + esc(e.ancienneEcole) : ''}</div>${e.demande?.motif ? `<div class="sec-sub">${esc(e.demande.motif)}</div>` : ''}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-green btn-sm" onclick="approuverInscription('${id}')">Approuver</button><button class="btn btn-outline btn-sm" onclick="refuserInscription('${id}')">Refuser</button><button class="btn btn-outline btn-sm" onclick="openFiche('${id}')">Dossier</button></div></div>`;
    }).join('') || '<div class="sec-empty">Aucune inscription n\'attend votre décision</div>')
    + (decidees.length ? carteBureau('Dernières décisions', '', decidees.map(e => `<div class="ca-row"><span><strong>${esc(nomEleve(e))}</strong> · ${esc(nomClasse(e.classeId))}</span><span><span class="badge ${e.demande.decision === 'Refusée' ? 'b-red' : 'b-green'}">${esc(e.demande.decision)}</span> <span class="sec-sub">le ${esc(fmtDate(e.demande.decideLe || ''))}</span></span></div>`).join('')) : '');
}

/* ════════════════ SECRÉTARIAT ════════════════ */
function manquesDossier(e){
  const p = parentPrincipal(e), out = [];
  if (!e.dateNaissance) out.push('date de naissance'); if (!e.lieuNaissance) out.push('lieu de naissance');
  if (!p) out.push('parent'); else if (!SC.telCle(p.tel)) out.push('téléphone du parent');
  return out;
}
const rappelRecent = id => (db.notifications || []).filter(n => n.eleveId === id && n.rappel).map(n => n.date).sort().pop();
function bureauSecretariat(){
  const attente = (db.eleves || []).filter(e => [EC.ATTENTE, EC.REFUSE].includes(e.statut)), incomplets = actifs().map(e => ({ e, m: manquesDossier(e) })).filter(x => x.m.length);
  const retard = listeImpayes(1, '', ''), limite = EC.addDays(today(), -7), aRappeler = retard.filter(x => !(rappelRecent(x.e.id) >= limite)), sansCode = familles().filter(f => !db.codesParents[f.cle]).length;
  g('bx-body').innerHTML = totauxBureau([['Demandes des familles', demandesNouvelles || 0, 'à traiter', demandesNouvelles], ['Rappels de paiement à faire', aRappeler.length, retard.length + ' élève(s) en retard'], ['Dossiers à compléter', incomplets.length], ['Familles sans code', sansCode]])
    + carteBureau('Document en un clic', 'Tapez le nom, puis choisissez le document : il est rempli tout seul.', '<input class="fi" id="bx-q" placeholder="Nom ou matricule de l\'élève" oninput="chercherDocument()" aria-label="Élève"/><div id="bx-docs"></div>')
    + carteBureau(`Rappels de paiement (${aRappeler.length})`, 'Un seul clic place un rappel personnel, avec le montant exact, dans l\'application de chaque parent. Une famille n\'est pas relancée deux fois en 7 jours.', aRappeler.slice(0, 8).map(({ e, s }) => `<div class="ca-row"><div><strong>${esc(nomEleve(e))}</strong> <span class="sec-sub">${esc(nomClasse(e.classeId))}</span><div class="sec-sub">${s.moisRetard} mois de retard</div></div><div class="ca-r"><strong>${money(s.echu)}</strong>${boutonsMessage(parentPrincipal(e)?.tel, messageRappel(e))}</div></div>`).join('') + (aRappeler.length > 8 ? `<div class="sec-sub">et ${aRappeler.length - 8} autre(s)</div>` : '') || '<div class="sec-empty">Aucun rappel à faire ✓</div>', aRappeler.length ? `<button class="btn btn-green btn-sm" onclick="rappelsGroupes()">${icon('send')} Envoyer les ${aRappeler.length} rappels</button>` : '')
    + (attente.length ? carteBureau('Inscriptions envoyées au directeur', '', attente.map(e => `<div class="ca-row"><div><strong>${esc(nomEleve(e))}</strong> · ${esc(nomClasse(e.classeId))}<div class="sec-sub">Demandée le ${esc(fmtDate(e.demande?.le || ''))}${e.demande?.motif ? '. ' + esc(e.demande.motif) : ''}</div></div><div class="ca-r"><span class="badge ${badgeStatut(e.statut)}">${esc(e.statut)}</span><button class="btn btn-outline btn-xs" onclick="openFiche('${esc(e.id)}')">Dossier</button></div></div>`).join('')) : '')
    + carteBureau(`Dossiers à compléter (${incomplets.length})`, '', incomplets.slice(0, 12).map(({ e, m }) => `<div class="ca-row"><div><strong>${esc(nomEleve(e))}</strong> <span class="sec-sub">${esc(nomClasse(e.classeId))}</span><div class="sec-sub">Manque : ${esc(m.join(', '))}</div></div><button class="btn btn-outline btn-xs" onclick="openInscription('${esc(e.id)}')">Compléter</button></div>`).join('') + (incomplets.length > 12 ? `<div class="sec-sub">et ${incomplets.length - 12} autre(s)</div>` : '') || '<div class="sec-empty">Tous les dossiers sont complets ✓</div>')
    + (demandesNouvelles || sansCode ? carteBureau('À suivre', '', (demandesNouvelles ? `<div class="ca-row"><span>${demandesNouvelles} demande(s) des familles à traiter</span><button class="btn btn-outline btn-xs" onclick="nav('communication');switchComTab('demandes')">Ouvrir</button></div>` : '') + (sansCode ? `<div class="ca-row"><span>${sansCode} famille(s) sans code pour l'application</span><button class="btn btn-outline btn-xs" onclick="nav('parents')">Ouvrir</button></div>` : '')) : '');
}
function chercherDocument(){
  const q = gv('bx-q').trim().toLocaleLowerCase('fr');
  g('bx-docs').innerHTML = q.length < 2 ? '' : actifs().filter(e => (nomEleve(e) + ' ' + e.prenom + ' ' + e.nom + ' ' + (e.matricule || '')).toLocaleLowerCase('fr').includes(q)).slice(0, 6).map(e => `<div class="ca-row"><span><strong>${esc(nomEleve(e))}</strong> <span class="sec-sub">${esc(nomClasse(e.classeId))} · ${esc(e.matricule || '')}</span></span><div style="display:flex;gap:5px;flex-wrap:wrap"><button class="btn btn-outline btn-xs" onclick="imprimerCertificat('${esc(e.id)}')">Certificat</button><button class="btn btn-outline btn-xs" onclick="imprimerCartes(['${esc(e.id)}'])">Carte</button><button class="btn btn-outline btn-xs" onclick="imprimerFicheInscription('${esc(e.id)}')">Fiche</button></div></div>`).join('') || '<div class="sec-empty">Aucun élève trouvé</div>';
}
function rappelsGroupes(){
  const limite = EC.addDays(today(), -7), l = listeImpayes(1, '', '').filter(x => !(rappelRecent(x.e.id) >= limite)); if (!l.length) return;
  confirmDo(`Envoyer un rappel de paiement à ${l.length} famille(s) dans l'application Parents ?`, () => commitEcole(() => {
    for (const { e } of l) db.notifications.push({ id: nid('NO'), type: 'information', rappel: true, date: today(), titre: 'Rappel de paiement', texte: messageRappel(e), publics: ['parents'], classeIds: [], eleveId: e.id, lien: { page: 'frais' }, par: CU?.label || '' });
  }, l.length + ' rappel(s) envoyé(s)'));
}

/* ════════════════ CENSEUR GÉNÉRAL ════════════════ */
/* Professeurs libres à l'heure d'un cours, du plus adapté au moins adapté. */
function remplacantsPossibles(cours, date, absentId){
  const occupe = (id, c) => (db.emploiDuTemps || []).some(x => x.profId === id && x.jour === c.jour && SC.minutes(x.debut) < SC.minutes(c.fin) && SC.minutes(c.debut) < SC.minutes(x.fin))
    || (db.remplacements || []).some(r => r.date === date && r.creneauId !== c.id && (r.profId === id || r.absentId === id) && SC.minutes(r.debut) < SC.minutes(c.fin) && SC.minutes(c.debut) < SC.minutes(r.fin));
  return PROFS.filter(p => p.role === 'professeur' && p.id !== absentId && !(db.remplacements || []).some(r => r.date === date && r.absentId === p.id) && !occupe(p.id, cours)).map(p => {
    const matiere = (db.affectations || []).some(a => a.profId === p.id && a.matiereId === cours.matiereId), classe = (db.affectations || []).some(a => a.profId === p.id && a.classeId === cours.classeId), present = (db.emploiDuTemps || []).some(x => x.profId === p.id && x.jour === cours.jour);
    return { p, points: (matiere ? 4 : 0) + (classe ? 2 : 0) + (present ? 1 : 0), raison: [matiere && 'même matière', classe && 'connaît la classe', present && 'déjà à l\'école ce jour'].filter(Boolean).join(', ') || 'libre à cette heure' };
  }).sort((a, b) => b.points - a.points);
}
const coursDuProf = (profId, date) => (db.emploiDuTemps || []).filter(c => c.profId === profId && c.jour === jourSemaine(date)).sort((a, b) => SC.minutes(a.debut) - SC.minutes(b.debut));
/* Cours déjà commencés aujourd'hui, ou d'un autre jour, dont l'appel n'a pas été fait. */
function appelsManquants(date){
  if (EC.jourSansCours(db.calendrier, date)) return [];
  const d = new Date(), ici = d.getHours() * 60 + d.getMinutes();
  return (db.emploiDuTemps || []).filter(c => c.jour === jourSemaine(date) && classeById(c.classeId) && (date < today() || SC.minutes(c.debut) + 15 < ici)
    && !(db.appels || []).some(a => a.classeId === c.classeId && a.date === date && (!a.seance || a.seance === c.debut + '-' + c.fin)) && !(db.absences || []).some(a => a.classeId === c.classeId && a.date === date && (!a.seance || a.seance === c.debut + '-' + c.fin)));
}
function absencesRepetees(){
  const depuis = EC.addDays(today(), -30), m = new Map();
  (db.absences || []).filter(a => a.type === 'absence' && !a.justifie && a.date >= depuis).forEach(a => m.set(a.eleveId, [...(m.get(a.eleveId) || []), a]));
  return [...m].filter(([id, l]) => l.length >= 3 && actifs().some(e => e.id === id)).map(([id, l]) => ({ e: eleveById(id), n: l.length, dernier: l.map(a => a.date).sort().pop(), convoque: (db.convocations || []).some(c => c.eleveId === id && c.creeLe >= depuis && c.statut !== 'Annulée') })).sort((a, b) => a.convoque - b.convoque || b.n - a.n);
}
let bxDate = '', bxProf = '';
function bureauCenseur(){
  const date = bxDate || (bxDate = today()), profs = PROFS.filter(p => p.role === 'professeur'), manquants = appelsManquants(date), repetees = absencesRepetees();
  const parClasse = [...manquants.reduce((m, c) => m.set(c.classeId, [...(m.get(c.classeId) || []), c]), new Map())], poses = (db.remplacements || []).filter(r => r.date >= today()).sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut));
  g('bx-body').innerHTML = totauxBureau([['Cours sans appel', manquants.length, fmtDate(date), manquants.length], ['Absences répétées', repetees.filter(x => !x.convoque).length, '3 absences non justifiées en 30 jours'], ['Remplacements à venir', poses.length], ['Incidents à traiter', (db.incidents || []).filter(i => i.statut === 'Signalé').length]])
    + carteBureau('Professeur absent', 'Choisissez le professeur : Kinta trouve qui est libre à chaque heure et propose le mieux placé. Le remplaçant, les parents et les élèves sont prévenus dans leur espace.', `<div class="ec-filters"><div class="fg"><label class="fl" for="bx-date">Jour</label><input class="fi" type="date" id="bx-date" value="${esc(date)}" onchange="bxDate=this.value;bureauCenseur()"/></div><div class="fg"><label class="fl" for="bx-prof">Professeur absent</label><select class="fs" id="bx-prof" onchange="bxProf=this.value;bureauCenseur()"><option value="">— Choisir —</option>${profs.map(p => `<option value="${esc(p.id)}"${p.id === bxProf ? ' selected' : ''}>${esc(p.nom || p.login)}</option>`).join('')}</select></div></div>${grilleRemplacement(date)}`)
    + (poses.length ? carteBureau('Remplacements prévus', '', poses.map(r => `<div class="ca-row"><div><strong>${esc(fmtDate(r.date))} · ${esc(r.debut)}–${esc(r.fin)}</strong> · ${esc(nomMatiere(r.matiereId))} en ${esc(nomClasse(r.classeId))}<div class="sec-sub">${esc(r.absentNom || '')} absent(e) → ${r.profId ? 'remplacé(e) par ' + esc(r.profNom) : 'étude surveillée'}</div></div><button class="btn btn-outline btn-xs" onclick="commitEcole(()=>{db.remplacements=db.remplacements.filter(r=>r.id!=='${esc(r.id)}')},'Remplacement annulé')">Annuler</button></div>`).join('')) : '')
    + carteBureau(`Appels non faits (${manquants.length})`, fmtDate(date), parClasse.sort((a, b) => EC.ordreNiveau(classeById(a[0])?.niveau) - EC.ordreNiveau(classeById(b[0])?.niveau)).slice(0, 15).map(([id, l]) => `<div class="ca-row"><div><strong>${esc(nomClasse(id))}</strong><div class="sec-sub">${l.map(c => esc(c.debut + ' ' + nomMatiere(c.matiereId) + (c.profNom ? ' (' + c.profNom + ')' : ''))).join(' · ')}</div></div><button class="btn btn-outline btn-xs" onclick="nav('appel');switchAppelTab('appel');g('ap-date').value='${esc(date)}';g('ap-classe').value='${esc(id)}';renderAppel()">Faire l'appel</button></div>`).join('') || '<div class="sec-empty">Tous les appels sont faits, ou aucun cours n\'a encore commencé ✓</div>')
    + carteBureau(`Absences répétées (${repetees.length})`, 'La convocation est écrite d\'avance : vérifiez la date et envoyez.', repetees.slice(0, 15).map(x => `<div class="ca-row"><div><strong>${esc(nomEleve(x.e))}</strong> <span class="sec-sub">${esc(nomClasse(x.e.classeId))}</span><div class="sec-sub">${x.n} absences non justifiées, la dernière le ${esc(fmtDate(x.dernier))}</div></div><div style="display:flex;gap:6px;flex-wrap:wrap">${x.convoque ? '<span class="badge b-green">Parent déjà convoqué</span>' : `<button class="btn btn-green btn-xs" onclick="openConvocation({eleveId:'${esc(x.e.id)}',cible:'parent',motif:'${x.n} absences non justifiées en 30 jours'})">Convoquer le parent</button>`}<button class="btn btn-outline btn-xs" onclick="openFiche('${esc(x.e.id)}')">Fiche</button></div></div>`).join('') || '<div class="sec-empty">Aucun élève concerné ✓</div>');
}
function grilleRemplacement(date){
  if (!bxProf) return '';
  const cours = coursDuProf(bxProf, date), sans = EC.jourSansCours(db.calendrier, date);
  if (sans) return `<div class="sec-empty">${esc(sans)} : pas de cours ce jour</div>`;
  if (!cours.length) return '<div class="sec-empty">Ce professeur n\'a pas cours ce jour</div>';
  return cours.map(c => {
    const deja = (db.remplacements || []).find(r => r.date === date && r.creneauId === c.id), l = remplacantsPossibles(c, date, bxProf);
    return `<div class="ca-row" data-cours="${esc(c.id)}"><div style="flex:1"><strong>${esc(c.debut)}–${esc(c.fin)}</strong> · ${esc(nomMatiere(c.matiereId))} en ${esc(nomClasse(c.classeId))}<div class="sec-sub">${l.length ? 'Proposé : ' + esc(l[0].p.nom || l[0].p.login) + ' (' + esc(l[0].raison) + ')' : 'Aucun professeur libre à cette heure'}</div></div><select class="fs" style="max-width:260px" aria-label="Remplaçant">${l.map((x, i) => `<option value="${esc(x.p.id)}"${(deja ? deja.profId === x.p.id : !i) ? ' selected' : ''}>${esc(x.p.nom || x.p.login)}</option>`).join('')}<option value=""${(deja && !deja.profId) || !l.length ? ' selected' : ''}>Étude surveillée</option></select></div>`;
  }).join('') + `<div class="modal-ftr" style="border:0"><button class="btn btn-green" onclick="saveRemplacements()">Enregistrer et prévenir</button></div>`;
}
async function saveRemplacements(){
  const date = gv('bx-date'), absent = PROFS.find(p => p.id === bxProf); if (!absent || !date) return;
  const lignes = [...document.querySelectorAll('#bx-body [data-cours]')].map(el => {
    const c = db.emploiDuTemps.find(x => x.id === el.dataset.cours), p = PROFS.find(x => x.id === el.querySelector('select').value);
    return { id: nid('RP'), date, creneauId: c.id, classeId: c.classeId, debut: c.debut, fin: c.fin, matiereId: c.matiereId, absentId: absent.id, absentNom: absent.nom || absent.login, profId: p?.id || '', profNom: p ? p.nom || p.login : '', motif: '' };
  });
  for (const a of lignes) for (const b of lignes) if (a !== b && a.profId && a.profId === b.profId && SC.minutes(a.debut) < SC.minutes(b.fin) && SC.minutes(b.debut) < SC.minutes(a.fin)){ toast('Le même remplaçant est choisi pour deux cours en même temps', 'red'); return; }
  const ids = new Set(lignes.map(l => l.creneauId));
  if (await commitEcole(() => { db.remplacements = [...db.remplacements.filter(r => !(r.date === date && ids.has(r.creneauId))), ...lignes]; }, lignes.length + ' cours réorganisé(s)')){ bxProf = ''; bureauCenseur(); }
}

/* Pastille du menu : ce qui attend une action de la personne connectée. */
const _bureauBadges = window.updateEcoleBadges;
window.updateEcoleBadges = function(){
  _bureauBadges();
  const b = g('badge-bureau'); if (!b) return;
  // Le nombre affiché est celui des tâches (voir ecole-outils.js, qui complète cette fonction).
};
