'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — OUTILS DU QUOTIDIEN
   · Mes tâches : ce qui reste à faire pour chaque rôle, calculé tout seul à partir des données ;
   · Recherche dans le menu (Ctrl+K) : élèves, classes, pages, reçus, événements ;
   · Une classe en un clic : la liste de ses élèves, puis la fiche complète de chacun ;
   · Fiche élève : résultats, absences, discipline, convocations, messages et alertes ;
   · Cloche : paiements faits par les parents depuis leur espace (direction et secrétariat) ;
   · Besoin d'aide : demande au support Kinta, suivi des réponses ;
   · Photos de l'école sur l'écran de connexion et l'accueil.
════════════════════════════════════════════ */

/* ════════════════ PHOTOS ════════════════ */
const PHOTOS_ROLE = { admin: 'direction', secretaire: 'famille', censeur: 'corde', professeur: 'classe' };
const photoDuRole = () => 'assets/img/' + (PHOTOS_ROLE[CU?.role] || 'marelle') + '.jpg';

/* ════════════════ MES TÂCHES ════════════════ */
const NIVEAUX_TACHE = { urgent: ['Urgent', 'b-red', 0], afaire: ['À faire', 'b-amber', 1], info: ['À suivre', 'b-blue', 2] };
const listeNoms = (l, max = 5) => l.slice(0, max).join(', ') + (l.length > max ? ' et ' + (l.length - max) + ' autre(s)' : '');
// Trimestres dont les bulletins devraient être prêts : terminés, ou compositions passées depuis une semaine.
const trimestresABulletins = () => (db.calendrier?.trimestres || []).filter(t => (t.fin && t.fin < today()) || (t.compositions && EC.addDays(t.compositions, 7) <= today()));
const classesAvecEleves = () => classesTriees().filter(c => effectif(c.id) > 0);
function ouvrirConseil(classeId, tri){
  nav('bulletins'); switchBullTab('conseil');
  g('bu-tri').dataset.init = '1'; g('bu-tri').value = tri; renderConseil();
  if (classeId){ g('bu-classe').value = classeId; renderConseil(); }
}

/* Bulletins d'un trimestre : saisie complète, notes validées, publication aux familles. */
function tachesBulletins(T, role){
  for (const t of trimestresABulletins()){
    const cles = c => c.id + '|' + t.id, classes = classesAvecEleves();
    const incompletes = classes.filter(c => SC.avancementSaisie(db, c, t.id).pct < 100);
    const nonValidees = classes.filter(c => !db.validations?.[cles(c)] && !incompletes.includes(c));
    // Publiables : notes complètes et validées, il ne manque que l'accord du directeur.
    const nonPubliees = classes.filter(c => !db.conseils?.[cles(c)]?.publie), aPublier = nonPubliees.filter(c => db.validations?.[cles(c)] && !incompletes.includes(c));
    const fini = t.fin && t.fin < today();
    if (incompletes.length) T.push({ niveau: role === 'censeur' && fini ? 'urgent' : 'afaire', titre: `Notes du ${t.nom} incomplètes : ${incompletes.length} classe(s)`, detail: listeNoms(incompletes.map(c => c.nom)) + ' — des matières n\'ont pas encore de composition', action: `ouvrirConseil('${esc(incompletes[0].id)}','${t.id}')`, bouton: 'Voir l\'avancement', groupe: 'Bulletins' });
    if (nonValidees.length) T.push({ niveau: role === 'censeur' ? 'afaire' : 'info', titre: `Notes du ${t.nom} à valider : ${nonValidees.length} classe(s)`, detail: listeNoms(nonValidees.map(c => c.nom)) + ' — la saisie est complète, il reste à verrouiller les notes', action: `ouvrirConseil('${esc(nonValidees[0].id)}','${t.id}')`, bouton: 'Valider', groupe: 'Bulletins' });
    if (role === 'admin' && aPublier.length) T.push({ niveau: fini ? 'urgent' : 'afaire', titre: `Bulletins du ${t.nom} à publier : ${aPublier.length} classe(s)`, detail: listeNoms(aPublier.map(c => c.nom)) + ' — notes complètes et validées, il ne manque que votre accord', action: `ouvrirConseil('${esc(aPublier[0].id)}','${t.id}')`, bouton: 'Publier', groupe: 'Bulletins' });
    else if (nonPubliees.length && role !== 'admin') T.push({ niveau: 'info', titre: `Bulletins du ${t.nom} non publiés : ${nonPubliees.length} classe(s) sur ${classes.length}`, detail: listeNoms(nonPubliees.map(c => c.nom)) + ' — le directeur les publie une fois les notes validées', action: `ouvrirConseil('${esc(nonPubliees[0].id)}','${t.id}')`, bouton: 'Ouvrir', groupe: 'Bulletins' });
  }
}
function tachesReouvertures(T){
  const l = (db.demandesReouverture || []).filter(d => d.statut === 'En attente');
  if (l.length) T.push({ niveau: 'urgent', titre: `${l.length} demande(s) de réouverture des notes`, detail: listeNoms(l.map(d => d.profNom + ' (' + nomMatiere(d.matiereId) + ', ' + nomClasse(d.classeId) + ')'), 3), action: `nav('bulletins');switchBullTab('conseil')`, bouton: 'Décider', groupe: 'Notes' });
}
function tachesIncidents(T){
  const l = (db.incidents || []).filter(i => i.statut === 'Signalé');
  if (l.length) T.push({ niveau: l.some(i => i.date <= EC.addDays(today(), -2)) ? 'urgent' : 'afaire', titre: `${l.length} incident(s) signalé(s) à traiter`, detail: listeNoms(l.map(i => nomEleve(eleveById(i.eleveId)) + ' — ' + i.type), 3), action: `nav('discipline')`, bouton: 'Traiter', groupe: 'Vie scolaire' });
}
function tachesEvenements(T){
  const fin = EC.addDays(today(), 7), l = (db.calendrier?.evenements || []).filter(ev => ev.date >= today() && ev.date <= fin).sort((a, b) => a.date.localeCompare(b.date));
  if (l.length) T.push({ niveau: 'info', titre: `${l.length} événement(s) cette semaine`, detail: listeNoms(l.map(ev => ev.titre + ' (' + fmtDate(ev.date).slice(0, 5) + ')'), 3), action: `nav('calendrier')`, bouton: 'Calendrier', groupe: 'Calendrier' });
}
function tachesDirection(T){
  const att = EC.inscriptionsEnAttente(db);
  if (att.length) T.push({ niveau: 'urgent', titre: `${att.length} inscription(s) attendent votre décision`, detail: listeNoms(att.map(e => nomEleve(e) + ' → ' + nomClasse(e.classeId)), 3), action: `nav('bureau');switchBureau('direction')`, bouton: 'Décider', groupe: 'Inscriptions' });
  tachesReouvertures(T); tachesBulletins(T, 'admin'); tachesIncidents(T);
  const s = etatServeur?.sauvegarde;
  if (s?.alerte && !db.reglagesEcole?.donneesFictives) T.push({ niveau: 'urgent', titre: s.configuree ? 'Aucune copie des données depuis plus de 3 jours' : 'Les données ne sont pas sauvegardées hors de l\'ordinateur', detail: 'Branchez la clé de sauvegarde et vérifiez la copie automatique.', action: `svTab='sauvegardes';nav('services')`, bouton: 'Sauvegardes', groupe: 'Sécurité' });
  const sansProf = []; classesAvecEleves().forEach(c => SC.matieresClasse(db, c).forEach(m => { if (!SC.profDe(db, c.id, m.matiereId)) sansProf.push(c.nom + ' : ' + m.matiere.nom); }));
  if (sansProf.length) T.push({ niveau: 'afaire', titre: `${sansProf.length} matière(s) sans professeur`, detail: listeNoms(sansProf, 4), action: `nav('programme')`, bouton: 'Attribuer', groupe: 'Pédagogie' });
  const sansTitulaire = classesAvecEleves().filter(c => !String(c.titulaire || '').trim());
  if (sansTitulaire.length) T.push({ niveau: 'info', titre: `${sansTitulaire.length} classe(s) sans professeur principal`, detail: listeNoms(sansTitulaire.map(c => c.nom)), action: `nav('classes')`, bouton: 'Classes', groupe: 'Pédagogie' });
  const jour = Number(today().slice(8, 10)), mois = today().slice(0, 7);
  if (jour >= 25 && typeof employesActifs === 'function'){
    const aPayer = employesActifs().filter(e => !(db.paies || []).some(p => p.employeId === e.id && p.mois === mois && p.payeLe));
    if (aPayer.length) T.push({ niveau: 'afaire', titre: `Paie de ${EC.labelMois(mois)} : ${aPayer.length} salarié(s) à payer`, detail: 'Vérifiez les présences et les avances, puis payez depuis Paie & présences.', action: `nav('paie')`, bouton: 'Paie', groupe: 'Personnel' });
  }
  const retard = listeImpayes(1, '', '');
  if (retard.length) T.push({ niveau: 'info', titre: `${retard.length} élève(s) en retard de paiement`, detail: money(retard.reduce((s, x) => s + x.s.echu, 0)) + ' échus. Le secrétariat envoie les rappels.', action: `nav('scolarite');switchScolTab('impayes')`, bouton: 'Impayés', groupe: 'Finances' });
  tachesPaiementsParents(T, 'info'); tachesEvenements(T);
}
function tachesPaiementsParents(T, niveau){
  const l = alertesNonLues();
  if (l.length) T.push({ niveau, titre: `${l.length} paiement(s) reçu(s) depuis l'espace parents`, detail: listeNoms(l.map(a => a.eleve + ' : ' + money(a.montant)), 3), action: `ouvrirCloche()`, bouton: 'Voir', groupe: 'Finances' });
}
function tachesSecretariat(T){
  tachesPaiementsParents(T, 'urgent');
  if (demandesNouvelles) T.push({ niveau: 'urgent', titre: `${demandesNouvelles} demande(s) des familles à traiter`, detail: 'Justificatifs d\'absence, réponses aux convocations, messages.', action: `nav('communication');switchComTab('demandes')`, bouton: 'Traiter', groupe: 'Familles' });
  const limite = EC.addDays(today(), -7), retard = listeImpayes(1, '', ''), aRappeler = retard.filter(x => !(rappelRecent(x.e.id) >= limite));
  if (aRappeler.length) T.push({ niveau: 'afaire', titre: `${aRappeler.length} rappel(s) de paiement à envoyer`, detail: money(aRappeler.reduce((s, x) => s + x.s.echu, 0)) + ' en retard. Un clic envoie tous les rappels.', action: `nav('bureau');switchBureau('secretariat')`, bouton: 'Envoyer', groupe: 'Finances' });
  const refusees = (db.eleves || []).filter(e => e.statut === EC.REFUSE);
  if (refusees.length) T.push({ niveau: 'afaire', titre: `${refusees.length} inscription(s) refusée(s) par le directeur`, detail: listeNoms(refusees.map(nomEleve)) + ' — prévenez les familles', action: `nav('bureau');switchBureau('secretariat')`, bouton: 'Voir', groupe: 'Inscriptions' });
  const incomplets = actifs().filter(e => manquesDossier(e).length);
  if (incomplets.length) T.push({ niveau: 'afaire', titre: `${incomplets.length} dossier(s) d'élève à compléter`, detail: listeNoms(incomplets.map(e => nomEleve(e) + ' (' + manquesDossier(e).join(', ') + ')'), 3), action: `nav('bureau');switchBureau('secretariat')`, bouton: 'Compléter', groupe: 'Inscriptions' });
  const convoc = (db.convocations || []).filter(c => c.statut === 'Envoyée' && c.date >= today() && c.date <= EC.addDays(today(), 1));
  if (convoc.length) T.push({ niveau: 'info', titre: `${convoc.length} rendez-vous avec des familles aujourd'hui ou demain`, detail: listeNoms(convoc.map(c => nomEleve(eleveById(c.eleveId)) + ' ' + (c.heure || '')), 3), action: `nav('communication');switchComTab('convocations')`, bouton: 'Voir', groupe: 'Familles' });
  const sansCode = typeof familles === 'function' ? familles().filter(f => !db.codesParents?.[f.cle]).length : 0;
  if (sansCode) T.push({ niveau: 'info', titre: `${sansCode} famille(s) sans code pour l'application`, detail: 'Remettez-leur un code pour qu\'elles suivent notes, absences et frais.', action: `nav('parents')`, bouton: 'Codes', groupe: 'Familles' });
  tachesEvenements(T);
}
function tachesCenseur(T){
  tachesReouvertures(T);
  const manquants = appelsManquants(today());
  if (manquants.length) T.push({ niveau: 'urgent', titre: `${manquants.length} cours sans appel aujourd'hui`, detail: listeNoms([...new Set(manquants.map(c => nomClasse(c.classeId) + ' ' + c.debut))], 4), action: `nav('bureau');switchBureau('censeur')`, bouton: 'Relancer', groupe: 'Vie scolaire' });
  tachesIncidents(T);
  const rep = absencesRepetees().filter(x => !x.convoque);
  if (rep.length) T.push({ niveau: 'afaire', titre: `${rep.length} élève(s) avec des absences répétées`, detail: listeNoms(rep.map(x => nomEleve(x.e) + ' (' + x.n + ')'), 3) + ' — convocation des parents à envoyer', action: `nav('bureau');switchBureau('censeur')`, bouton: 'Convoquer', groupe: 'Vie scolaire' });
  tachesBulletins(T, 'censeur'); tachesEvenements(T);
}
function tachesProfesseur(T){
  const mesManquants = appelsManquants(today()).filter(c => c.profId === CU?.id);
  for (const c of mesManquants) T.push({ niveau: 'urgent', titre: `Appel à faire : ${nomClasse(c.classeId)} (${c.debut})`, detail: nomMatiere(c.matiereId), action: `nav('appel');switchAppelTab('appel');g('ap-date').value=today();g('ap-classe').value='${esc(c.classeId)}';renderAppel()`, bouton: 'Faire l\'appel', groupe: 'Appel' });
  if (typeof tachesProf === 'function') for (const [titre, lieu, action] of tachesProf()) T.push({ niveau: /copie/.test(titre) ? 'urgent' : 'afaire', titre, detail: lieu, action, bouton: 'Ouvrir', groupe: /copie/.test(titre) ? 'Copies' : /Cahier/.test(titre) ? 'Cahier de textes' : 'Notes' });
  const rouvertes = (db.demandesReouverture || []).filter(d => d.profId === CU?.id && d.statut === 'Acceptée' && (d.traiteLe || '') >= EC.addDays(today(), -10));
  for (const d of rouvertes) T.push({ niveau: 'afaire', titre: `Saisie rouverte : ${nomMatiere(d.matiereId)} en ${nomClasse(d.classeId)}`, detail: 'La direction a accepté votre demande. Corrigez puis prévenez le censeur.', action: `allerNotes('${esc(d.classeId)}','${esc(d.matiereId)}','${esc(d.trimestre)}')`, bouton: 'Corriger', groupe: 'Notes' });
  const rempl = (db.remplacements || []).filter(r => r.profId === CU?.id && r.date >= today() && r.date <= EC.addDays(today(), 7));
  for (const r of rempl) T.push({ niveau: 'info', titre: `Remplacement le ${fmtDate(r.date)} à ${r.debut}`, detail: nomMatiere(r.matiereId) + ' en ' + nomClasse(r.classeId) + ' (à la place de ' + (r.absentNom || '') + ')', action: `nav('espace')`, bouton: 'Voir', groupe: 'Emploi du temps' });
  tachesEvenements(T);
}
/* Tâches personnelles : notées par la personne elle-même (gardées sur cet appareil). */
const cleTachesPerso = () => 'kinta_taches_perso_' + (CU?.id || '');
const tachesPerso = () => { try { return JSON.parse(localStorage.getItem(cleTachesPerso()) || '[]'); } catch (_) { return []; } };
const garderTachesPerso = l => { try { localStorage.setItem(cleTachesPerso(), JSON.stringify(l.slice(-100))); } catch (_) {} };
function ajouterTachePerso(){
  const texte = (gv('tp-texte') || '').trim(), pour = gv('tp-pour') || ''; if (!texte){ g('tp-texte')?.focus(); return; }
  garderTachesPerso([...tachesPerso(), { id: 'TP' + Date.now().toString(36), texte: texte.slice(0, 200), pour, fait: false }]);
  rafraichirTaches(); setTimeout(() => g('tp-texte')?.focus(), 30);
}
function cocherTachePerso(id, fait){ garderTachesPerso(tachesPerso().map(t => t.id === id ? { ...t, fait, faitLe: fait ? today() : '' } : t)); rafraichirTaches(); }
function retirerTachePerso(id){ garderTachesPerso(tachesPerso().filter(t => t.id !== id)); rafraichirTaches(); }
function rafraichirTaches(){ if (buTab === 'taches' && g('page-bureau')?.classList.contains('on')) bureauTaches(); if (g('page-dashboard')?.classList.contains('on')) renderHeroTaches(); updateEcoleBadges(); }

function mesTaches(){
  const T = [];
  try { ({ admin: tachesDirection, secretaire: tachesSecretariat, censeur: tachesCenseur, professeur: tachesProfesseur })[CU?.role]?.(T); } catch (e) { console.error('Tâches', e); }
  return T.sort((a, b) => NIVEAUX_TACHE[a.niveau][2] - NIVEAUX_TACHE[b.niveau][2]);
}
const ligneTache = t => `<div class="tk-row tk-${t.niveau}"><span class="tk-dot" aria-hidden="true"></span><div class="tk-c"><strong>${esc(t.titre)}</strong>${t.detail ? `<span>${esc(t.detail)}</span>` : ''}</div><span class="badge ${NIVEAUX_TACHE[t.niveau][1]}">${NIVEAUX_TACHE[t.niveau][0]}</span>${t.action ? `<button class="btn ${t.niveau === 'urgent' ? 'btn-green' : 'btn-outline'} btn-xs" onclick="${t.action}">${esc(t.bouton || 'Ouvrir')}</button>` : ''}</div>`;
function blocTachesPerso(){
  const l = tachesPerso(), ouvertes = l.filter(t => !t.fait).sort((a, b) => (a.pour || '9').localeCompare(b.pour || '9')), faites = l.filter(t => t.fait).slice(-5).reverse();
  const ligne = t => `<label class="tk-perso${t.fait ? ' fait' : ''}${!t.fait && t.pour && t.pour < today() ? ' retard' : ''}"><input type="checkbox"${t.fait ? ' checked' : ''} onchange="cocherTachePerso('${esc(t.id)}',this.checked)"/><span>${esc(t.texte)}</span>${t.pour ? `<em>${t.pour < today() && !t.fait ? 'en retard · ' : ''}${esc(fmtDate(t.pour))}</em>` : ''}<button type="button" class="tk-x" title="Retirer" aria-label="Retirer" onclick="event.preventDefault();retirerTachePerso('${esc(t.id)}')">×</button></label>`;
  return `<div class="tk-ajout"><input class="fi" id="tp-texte" maxlength="200" placeholder="Ajouter une tâche : appeler un parent, préparer la réunion…" onkeydown="if(event.key==='Enter')ajouterTachePerso()" aria-label="Nouvelle tâche"/><input class="fi" type="date" id="tp-pour" aria-label="Pour le" title="Pour le"/><button class="btn btn-green btn-sm" onclick="ajouterTachePerso()">Ajouter</button></div>`
    + (ouvertes.map(ligne).join('') || '<div class="sec-empty">Aucune tâche personnelle en cours</div>') + (faites.length ? `<div class="sec-subtitle">Faites récemment</div>${faites.map(ligne).join('')}` : '');
}
function bureauTaches(){
  const T = mesTaches(), n = k => T.filter(t => t.niveau === k).length, perso = tachesPerso().filter(t => !t.fait).length;
  const groupes = [...T.reduce((m, t) => m.set(t.groupe, [...(m.get(t.groupe) || []), t]), new Map())];
  g('bx-body').innerHTML = totauxBureau([['Urgent', n('urgent'), 'à traiter aujourd\'hui', n('urgent')], ['À faire', n('afaire'), 'dans les prochains jours'], ['À suivre', n('info')], ['Mes notes personnelles', perso, 'sur cet appareil']])
    + `<div class="tk-grid"><div>${groupes.map(([gr, l]) => carteBureau(esc(gr), '', l.map(ligneTache).join(''))).join('') || carteBureau('Tout est à jour', '', '<div class="tk-vide"><strong>Rien ne vous attend pour le moment ✓</strong><span>Kinta vérifie vos classes, bulletins, appels et paiements à chaque ouverture : les nouvelles tâches apparaîtront ici.</span></div>')}</div>`
    + `<div>${carteBureau('Mes tâches personnelles', 'Vos propres rappels, à cocher quand c\'est fait.', blocTachesPerso())}</div></div>`;
}
/* Pastille de « Mon bureau » : tâches urgentes et à faire. */
const _badgesAvantTaches = window.updateEcoleBadges;
window.updateEcoleBadges = function(){
  _badgesAvantTaches();
  const b = g('badge-bureau'); if (!b || !CU) return;
  const T = mesTaches(), n = T.filter(t => t.niveau !== 'info').length + tachesPerso().filter(t => !t.fait && t.pour && t.pour <= today()).length;
  b.hidden = !n; b.textContent = String(n); b.classList.toggle('sb-badge-urgent', T.some(t => t.niveau === 'urgent'));
  majCloche();
};

/* ════════════════ ACCUEIL : PHOTO ET TÂCHES DU JOUR ════════════════ */
const MOMENT = () => { const h = new Date().getHours(); return h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir'; };
function heroHTML(T){
  const n = k => T.filter(t => t.niveau === k).length, jour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const sansCours = EC.jourSansCours(db.calendrier, today());
  return `<div class="ec-hero-photo" style="background-image:url('${photoDuRole()}')" aria-hidden="true"></div>
    <div class="ec-hero-txt"><span class="ec-hero-date">${esc(jour.charAt(0).toUpperCase() + jour.slice(1))}${sansCours ? ' · ' + esc(sansCours) : ''}</span>
      <h2>${MOMENT()}, ${esc(CU?.label || '')}</h2><p>${esc(db.settings?.nom || 'Kinta École')} · ${esc(ROLE_LABELS[CU?.role] || '')} · Année ${esc(annee().id || '')}</p>
      <div class="ec-hero-chips">${n('urgent') ? `<span class="u">${n('urgent')} urgente(s)</span>` : ''}${n('afaire') ? `<span class="a">${n('afaire')} à faire</span>` : ''}${!n('urgent') && !n('afaire') ? '<span class="ok">Tout est à jour ✓</span>' : ''}</div>
      <button type="button" class="ec-hero-btn" onclick="nav('bureau');switchBureau('taches')">Voir toutes mes tâches</button></div>`;
}
function renderHeroTaches(){
  const hero = g('ec-hero'), box = g('ed-taches'); if (!hero || !CU) return;
  const T = mesTaches(); hero.innerHTML = heroHTML(T); hero.hidden = false;
  if (box){
    const top = T.filter(t => t.niveau !== 'info').slice(0, 5);
    box.innerHTML = top.length ? `<div class="card tk-dash"><div class="card-hdr"><div><div class="card-title">Mes tâches du jour</div><div class="sec-sub">Calculées par Kinta : elles disparaissent quand c'est fait.</div></div><button class="btn btn-outline btn-xs" onclick="nav('bureau');switchBureau('taches')">Tout voir (${T.length})</button></div>${top.map(ligneTache).join('')}</div>` : '';
  }
}
const _dashAvantHero = window.renderDash;
window.renderDash = function(){ _dashAvantHero(); try { renderHeroTaches(); } catch (e) { console.error(e); } };
// Espace du professeur : même bandeau, au-dessus de sa semaine.
const _espaceAvantHero = PAGE_RENDERERS.espace;
PAGE_RENDERERS.espace = () => { _espaceAvantHero(); const h = g('pr-hero'); if (h && CU){ h.innerHTML = heroHTML(mesTaches()); h.hidden = false; } };

/* ════════════════ RECHERCHE DANS LE MENU ════════════════ */
const sansAccent = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let rsResultats = [], rsIndex = 0, rsRegistresDemandes = false;
/* Mots courants qui mènent à une page, même s'ils ne sont pas dans son nom. */
const MOTS_PAGES = {
  eleves: 'inscription réinscription fiche élève matricule dossier transfert nouvel élève',
  classes: 'effectif salle titulaire liste de classe niveau division',
  scolarite: 'frais écolage scolarité paiement encaisser reçu impayés relance tarif mobile money dette arriéré réduction bourse',
  calendrier: 'vacances congés jours fériés trimestre événement rentrée agenda date compositions',
  notes: 'saisie des notes devoir composition interrogation évaluation moyenne note',
  bulletins: 'bulletin conseil de classe rang examen cepe bepc bac passage redoublement procès-verbal résultats mention publication',
  programme: 'matière coefficient professeur attribution programme enseignant',
  appel: 'absence retard présence justificatif assiduité appel',
  discipline: 'incident sanction exclusion avertissement renvoi bagarre comportement',
  edt: 'emploi du temps horaire cours séance planning salle de classe heure',
  paie: 'salaire paie cnss impôt avance bulletin de paie présence du personnel',
  employes: 'personnel employé enseignant contrat agent',
  communication: 'convocation notification message aux parents annonce information familles demande des familles',
  parents: 'code parent code élève accès application famille identifiant connexion parent',
  utilisateurs: 'compte mot de passe utilisateur rôle collaborateur accès équipe',
  parametres: 'logo adresse nom de l\'école réglages téléphone en-tête paramètres devise',
  stats: 'statistiques graphique taux de réussite rapport chiffres évolution',
  services: 'sauvegarde restauration historique des notes paiements en ligne alertes sms whatsapp',
  tresorerie: 'trésorerie banque solde caisse mouvement argent',
  caisse: 'tenue uniforme fourniture vente boutique',
  accueil: 'courrier visiteur sortie certificat de scolarité attestation document rendez-vous exeat radiation dossier',
  direction: 'parapheur signature budget rapport de l\'école dossier du personnel',
  reunions: 'note de service réunion compte rendu procès-verbal décision ordre du jour',
  cours: 'sujet épreuve corrigé progression fiche de préparation visite de classe',
  bureau: 'tâches à faire demandes permission photocopies matériel',
  espace: 'ma semaine cahier de textes devoirs cours publiés élèves à suivre',
  messagerie: 'message discussion écrire',
  comptabilite: 'comptabilité journal balance grand livre bilan'
};
/* Fiches des registres : où les retrouver, et comment les ouvrir. */
const RS_REGISTRES = { document: ['accueil', 'documents', 'Document'], courrier: ['accueil', 'courrier', 'Courrier', 'voirCourrier'], rdv: ['accueil', 'rdv', 'Rendez-vous'], visite: ['accueil', 'visites', 'Visite'],
  sujet: ['cours', 'sujets', 'Sujet'], progression: ['cours', 'progression', 'Progression'], preparation: ['cours', 'preparations', 'Fiche de préparation'],
  note: ['reunions', 'notes', 'Note de service', 'lireNoteService'], reunion: ['reunions', 'pv', 'Réunion', 'voirReunion'] };
const visibleDansPage = el => { for (let x = el; x && !x.classList?.contains('page'); x = x.parentElement) if (x.hidden || getComputedStyle(x).display === 'none') return false; return true; };
function rechercheSources(q){
  // « absences » trouve « absence », « bulletins » trouve « bulletin » : on ignore le s ou le x final.
  const R = [], vus = new Set(), pagesVues = new Set(), mots = sansAccent(q).split(/\s+/).filter(Boolean).map(m => m.length > 3 ? m.replace(/[sx]$/, '') : m), ok = txt => { const t = sansAccent(txt); return mots.every(m => t.includes(m)); };
  const ajoute = (groupe, titre, detail, action, ic) => { const k = groupe + '|' + titre + '|' + action; if (vus.has(k)) return; vus.add(k); R.push({ groupe, titre, detail, action, ic }); };
  const titrePage = p => PAGE_TITLES[p] || p, libre = p => canAccessPage(p);
  document.querySelectorAll('.sb-item[data-p]').forEach(it => { if (!it.hidden && ok(it.textContent)){ pagesVues.add(it.dataset.p); ajoute('Pages', it.textContent.trim().replace(/\s*\d+$/, ''), 'Ouvrir la page', `nav('${it.dataset.p}')`, 'list'); } });
  // Onglets à l'intérieur des pages (« Bulletins du mois », « Taux CNSS et impôt », « Courrier »…).
  document.querySelectorAll('.page[id^="page-"]').forEach(pg => {
    const p = pg.id.slice(5); if (!libre(p)) return;
    pg.querySelectorAll('.ptab[onclick]').forEach(t => { const nom = t.textContent.trim().replace(/\s*\d+$/, ''); if (nom && visibleDansPage(t) && ok(nom + ' ' + titrePage(p))) ajoute('Rubriques', nom, 'Dans ' + titrePage(p), `nav('${p}');${t.getAttribute('onclick')}`, 'list'); });
  });
  if (typeof PAGES_REG !== 'undefined') for (const [p, l] of Object.entries(PAGES_REG)) if (libre(p)) l.filter(o => o[2].includes(CU?.role)).forEach(([k, nom]) => { if (ok(nom + ' ' + titrePage(p))) ajoute('Rubriques', nom, 'Dans ' + titrePage(p), `allerReg('${p}','${k}')`, 'list'); });
  for (const [p, txt] of Object.entries(MOTS_PAGES)) if (libre(p) && !pagesVues.has(p) && ok(txt + ' ' + titrePage(p))) ajoute('Rubriques', titrePage(p), 'Ouvrir la page', p === 'utilisateurs' ? "welcomeGo('utilisateurs')" : `nav('${p}')`, 'list');
  const actions = [[canFin(), 'Inscrire un élève', 'openInscription()'], [canFin(), 'Encaisser un paiement', "nav('scolarite');openEncaissement()"], [canEvenements(), 'Ajouter un événement', "nav('calendrier');openEvenement()"], [true, 'Mes tâches', "nav('bureau');switchBureau('taches')"], [true, 'Contacter le support Kinta', 'openHelpCenter()'], [canFin(), 'Imprimer la liste des impayés', "nav('scolarite');switchScolTab('impayes')"], [canAccessPage('bulletins'), 'Liste des candidats aux examens', "nav('bulletins');switchBullTab('examens')"], [canAccessPage('edt') && canVS(), 'Ajouter un cours à l\'emploi du temps', "nav('edt');openCoursLibre()"], [canAccessPage('appel'), 'Faire l\'appel', "nav('appel');switchAppelTab('appel')"]];
  actions.forEach(([peut, t, a]) => { if (peut && (canAccessPage('bureau') || !/bureau/.test(a)) && ok(t)) ajoute('Actions', t, '', a, 'send'); });
  const eleves = (db.eleves || []).filter(e => ok([e.nom, e.prenom, e.matricule, nomClasse(e.classeId), ...(e.parents || []).flatMap(p => [p.nom, p.tel])].join(' ')));
  const parNom = e => ok([e.nom, e.prenom, e.matricule].join(' ')) ? 0 : 1;
  eleves.sort((a, b) => parNom(a) - parNom(b) || ((a.statut || 'Inscrit') !== 'Inscrit') - ((b.statut || 'Inscrit') !== 'Inscrit') || nomEleve(a).localeCompare(nomEleve(b), 'fr')).slice(0, 7)
    .forEach(e => ajoute('Élèves', nomEleve(e), [nomClasse(e.classeId), e.matricule, (e.statut || 'Inscrit') !== 'Inscrit' ? e.statut : ''].filter(Boolean).join(' · '), `openFiche('${esc(e.id)}')`, 'users'));
  if (eleves.length > 7) ajoute('Élèves', 'Voir les ' + eleves.length + ' élèves trouvés', 'Liste complète', `nav('eleves');g('el-q').value='${esc(q.replace(/['\\]/g, ''))}';g('el-statut').value='';renderEleves()`, 'users');
  // Parents : par leur nom ou leur numéro de téléphone.
  let nParents = 0;
  for (const e of db.eleves || []){ if (nParents >= 4) break; for (const p of e.parents || []) if (nParents < 4 && (p.nom || p.tel) && ok([p.nom, p.tel].join(' '))){ nParents++; ajoute('Parents', p.nom || p.tel, [(p.lien || 'Parent') + ' de ' + nomEleve(e), nomClasse(e.classeId), p.tel].filter(Boolean).join(' · '), `openFiche('${esc(e.id)}')`, 'users'); } }
  (roleIs('professeur') ? classesPedagogie() : classesTriees()).filter(c => ok(c.nom + ' ' + (EC.niveau(c.niveau)?.nom || '') + ' ' + (c.titulaire || '') + ' ' + (c.salle || ''))).slice(0, 4)
    .forEach(c => ajoute('Classes', c.nom, effectif(c.id) + ' élève(s)' + (c.titulaire ? ' · ' + c.titulaire : ''), `openClasseVue('${esc(c.id)}')`, 'book'));
  // Professeurs : par leur nom, ou par la matière qu'ils enseignent. On ouvre leur emploi du temps.
  if (typeof PROFS !== 'undefined' && !roleIs('professeur')) PROFS.filter(p => ['professeur', 'censeur'].includes(p.role)).map(p => {
    const aff = (db.affectations || []).filter(a => a.profId === p.id), mats = [...new Set(aff.map(a => nomMatiere(a.matiereId)))], cls = [...new Set(aff.map(a => nomClasse(a.classeId)))];
    return { p, mats, cls, txt: [p.nom, p.login, ...mats].join(' ') };
  }).filter(x => ok(x.txt)).slice(0, 4).forEach(({ p, mats, cls }) => ajoute('Professeurs', p.nom || p.login, [mats.slice(0, 3).join(', '), cls.length ? cls.length + ' classe(s)' : ''].filter(Boolean).join(' · ') || ROLE_LABELS[p.role] || '', canAccessPage('edt') ? `voirEdtProf('${esc(p.id)}')` : `nav('programme');switchProgTab('profs')`, 'users'));
  if (canAccessPage('programme')) (db.matieres || []).filter(m => ok(m.nom + ' ' + (m.id || ''))).slice(0, 3).forEach(m => ajoute('Matières', m.nom, 'Coefficients et professeurs', `nav('programme');switchProgTab('coef')`, 'book'));
  if (canFin() && mots.length && q.length >= 3) (db.paiements || []).filter(p => ok(p.num + ' ' + (p.ref || ''))).slice(0, 3).forEach(p => ajoute('Reçus', 'Reçu ' + p.num, nomEleve(eleveById(p.eleveId)) + ' · ' + money(p.montant) + ' · ' + fmtDate(p.date), `openFiche('${esc(p.eleveId)}')`, 'receipt'));
  (db.calendrier?.evenements || []).filter(ev => ok(ev.titre + ' ' + (ev.type || '') + ' ' + (ev.lieu || ''))).slice(0, 3).forEach(ev => ajoute('Événements', ev.titre, fmtDate(ev.date) + (ev.lieu ? ' · ' + ev.lieu : ''), `nav('calendrier')`, 'calendar'));
  if (canAccessPage('discipline')) (db.incidents || []).filter(i => ok([i.type, i.description, i.sanction, nomEleve(eleveById(i.eleveId))].join(' '))).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 3)
    .forEach(i => ajoute('Discipline', (i.type || 'Incident') + ' — ' + nomEleve(eleveById(i.eleveId)), [fmtDate(i.date), i.statut, i.sanction && i.sanction !== 'Aucune' ? i.sanction : ''].filter(Boolean).join(' · '), `nav('discipline')`, 'flag'));
  if (canAccessPage('communication')) (db.notifications || []).filter(n => ok([n.titre, n.texte].join(' '))).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 3)
    .forEach(n => ajoute('Communications', n.titre, fmtDate(n.date), `nav('communication');switchComTab('notifications')`, 'send'));
  if (roleIs('professeur') && canAccessPage('espace')) (db.ressources || []).filter(r => r.profId === CU?.id && ok([r.titre, r.type, r.description, nomMatiere(r.matiereId)].join(' '))).slice(0, 3)
    .forEach(r => ajoute('Cours & devoirs', r.titre, [r.type, nomMatiere(r.matiereId)].filter(Boolean).join(' · '), `nav('espace');switchProfTab('ressources')`, 'book'));
  // Registres : courrier, attestations, sujets, notes de service, procès-verbaux…
  if (typeof REG !== 'undefined'){
    if (!REG_CHARGE && !rsRegistresDemandes && typeof chargerRegistres === 'function' && PERSONNEL_ECOLE.includes(CU?.role)){ rsRegistresDemandes = true; chargerRegistres().then(() => { if (!g('rs-panel')?.hidden) rechercheGlobale(); }); }
    REG.filter(f => { const r = RS_REGISTRES[f.type]; return r && canAccessPage(r[0]) && PAGES_REG[r[0]]?.some(o => o[0] === r[1] && o[2].includes(CU?.role)); })
      .filter(f => ok([f.numero, f.auteur, f.statut, f.data?.titre, f.data?.objet, f.data?.correspondant, f.data?.reference, f.data?.eleveNom, f.data?.nom, f.data?.motif].filter(Boolean).join(' '))).slice(0, 5)
      .forEach(f => { const [p, k, nom, voir] = RS_REGISTRES[f.type]; ajoute('Registres', f.data?.titre || f.data?.objet || f.data?.nom || f.data?.eleveNom || f.numero || nom, [nom, f.numero, f.statut].filter(Boolean).join(' · '), `allerReg('${p}','${k}')` + (voir ? `;${voir}('${esc(f.id)}')` : ''), 'list'); });
  }
  if (canAccessPage('employes')) (db.employes || []).filter(e => ok((e.nom || '') + ' ' + (e.poste || '') + ' ' + (e.tel || ''))).slice(0, 3).forEach(e => ajoute('Personnel', e.nom, e.poste || '', `nav('employes')`, 'users'));
  return R;
}
// Emploi du temps d'un professeur trouvé par la recherche.
async function voirEdtProf(id){ if (!nav('edt')) return; g('edt-vue').value = 'prof'; await renderEDT(); g('edt-cible').value = id; await renderEDT(); }
function placerPanneauRecherche(){
  const p = g('rs-panel'), i = g('sb-q'); if (!p || !i) return;
  const r = i.getBoundingClientRect(), largeur = Math.min(window.innerWidth - 16, Math.max(r.width, 360));
  p.style.left = Math.max(8, Math.min(r.left, window.innerWidth - largeur - 8)) + 'px'; p.style.top = (r.bottom + 6) + 'px'; p.style.width = largeur + 'px';
  p.style.maxHeight = Math.max(200, window.innerHeight - r.bottom - 20) + 'px';
}
function rechercheGlobale(){
  const q = (gv('sb-q') || '').trim(), p = g('rs-panel'); if (!p) return;
  if (q.length < 2){ p.hidden = true; rsResultats = []; return; }
  rsResultats = rechercheSources(q); rsIndex = 0; placerPanneauRecherche();
  let groupe = '';
  p.innerHTML = rsResultats.map((r, i) => { const titre = r.groupe !== groupe ? `<div class="rs-g">${esc(groupe = r.groupe)}</div>` : ''; return `${titre}<button type="button" class="rs-item${i === rsIndex ? ' on' : ''}" role="option" data-i="${i}" onmousedown="event.preventDefault()" onclick="choisirRecherche(${i})"><span class="rs-ic">${icon(r.ic)}</span><span class="rs-t"><strong>${esc(r.titre)}</strong>${r.detail ? `<em>${esc(r.detail)}</em>` : ''}</span></button>`; }).join('')
    || `<div class="rs-vide">Aucun résultat pour « ${esc(q)} »<span>Essayez un nom d'élève, de parent ou de professeur, une matière, un matricule, un numéro de reçu ou un mot comme « absences », « salaire », « bulletin ».</span></div>`;
  p.hidden = false;
}
function choisirRecherche(i){
  const r = rsResultats[i]; if (!r) return;
  g('rs-panel').hidden = true; g('sb-q').value = ''; g('sb-q').blur(); closeMobileMenu();
  try { new Function(r.action)(); } catch (e) { console.error(e); }
}
function rechercheClavier(ev){
  const p = g('rs-panel');
  if (ev.key === 'Escape'){ p.hidden = true; ev.target.value = ''; ev.target.blur(); return; }
  if (p.hidden || !rsResultats.length) return;
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp'){ ev.preventDefault(); rsIndex = (rsIndex + (ev.key === 'ArrowDown' ? 1 : -1) + rsResultats.length) % rsResultats.length; p.querySelectorAll('.rs-item').forEach(b => b.classList.toggle('on', Number(b.dataset.i) === rsIndex)); p.querySelector('.rs-item.on')?.scrollIntoView({ block: 'nearest' }); }
  if (ev.key === 'Enter'){ ev.preventDefault(); choisirRecherche(rsIndex); }
}
function ouvrirRecherche(){
  if (document.body.classList.contains('sidebar-collapsed')) setSidebarCollapsed(false);
  if (window.innerWidth <= 900) document.body.classList.add('sidebar-open');
  setTimeout(() => g('sb-q')?.focus(), 60);
}
document.addEventListener('keydown', ev => {
  if (!CU || g('app')?.style.display === 'none') return;
  const saisie = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable;
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k'){ ev.preventDefault(); ouvrirRecherche(); }
  else if (ev.key === '/' && !saisie && !document.querySelector('.modal-overlay.open')){ ev.preventDefault(); ouvrirRecherche(); }
});
document.addEventListener('click', ev => { if (!ev.target.closest?.('#rs-panel, #sb-q')){ const p = g('rs-panel'); if (p) p.hidden = true; } });
window.addEventListener('resize', () => { if (!g('rs-panel')?.hidden) placerPanneauRecherche(); });

/* ════════════════ UNE CLASSE EN UN CLIC ════════════════ */
let kvClasse = '', kvTri = '';
function openClasseVue(id){
  const c = classeById(id); if (!c){ toast('Classe introuvable', 'red'); return; }
  kvClasse = id; kvTri = typeof trimestreCourant === 'function' ? trimestreCourant() : 'T1';
  g('kv-q').value = ''; renderClasseVue(); openM('m-classe-vue');
}
function renderClasseVue(){
  const c = classeById(kvClasse); if (!c) return;
  const n = EC.niveau(c.niveau), eleves = elevesClasse(c.id), f = eleves.filter(e => e.sexe === 'F').length, prof = roleIs('professeur');
  const res = !prof && SC ? SC.resultatsClasse(db, c, kvTri) : null, maternelle = SC.estMaternelle(c);
  const situer = canFin() ? situations() : null, depuis = EC.addDays(today(), -30);
  const abs = id => (db.absences || []).filter(a => a.eleveId === id && a.type === 'absence' && a.date >= depuis).length;
  sg('kv-title', c.nom + (n?.examen ? ' · classe d\'examen (' + (typeof examenDe === 'function' ? examenDe(c) : n.examen) + ')' : ''));
  sg('kv-sub', [n?.nom, n?.cycle, c.titulaire ? 'Professeur principal : ' + c.titulaire : '', c.salle ? (/^salle/i.test(c.salle) ? c.salle : 'Salle ' + c.salle) : ''].filter(Boolean).join(' · '));
  const enRetard = situer ? eleves.filter(e => !situer(e).aJour).length : 0;
  const tuiles = [['Élèves', eleves.length + (c.capacite ? ' / ' + c.capacite : ''), c.capacite && eleves.length >= c.capacite ? 'classe complète' : ''], ['Filles / garçons', f + ' / ' + (eleves.length - f), ''],
    res && !maternelle ? ['Moyenne de la classe', fmtNote(res.stats.moyenneClasse), TRI_LABEL[kvTri]] : null, ['Absences (30 jours)', eleves.reduce((s, e) => s + abs(e.id), 0), ''], situer ? ['Retards de paiement', enRetard, enRetard ? 'élève(s)' : 'tous à jour'] : null].filter(Boolean);
  g('kv-totaux').innerHTML = tuiles.map(([t, v, s]) => `<div class="ec-total"><span>${esc(t)}</span><strong>${esc(String(v))}</strong>${s ? `<em>${esc(s)}</em>` : ''}</div>`).join('');
  g('kv-tri').hidden = !res || maternelle; g('kv-tri').value = kvTri;
  const q = sansAccent(gv('kv-q')), liste = eleves.filter(e => !q || sansAccent(nomEleve(e) + ' ' + (e.matricule || '') + ' ' + (e.parents || []).map(p => p.nom + ' ' + p.tel).join(' ')).includes(q));
  const ligneRes = id => res?.eleves.find(x => x.id === id);
  g('kv-head').innerHTML = `<tr><th>N°</th><th>Élève</th><th>Matricule</th><th>Né(e) le</th>${prof ? '' : '<th>Parent</th>'}${res && !maternelle ? `<th>Moyenne</th><th>Rang</th>` : ''}<th>Absences</th>${situer ? '<th>Frais</th>' : ''}<th></th></tr>`;
  g('kv-liste').innerHTML = liste.map((e, i) => {
    const p = parentPrincipal(e), r = ligneRes(e.id), s = situer ? situer(e) : null, a = abs(e.id);
    return `<tr class="kv-row" tabindex="0" onclick="openFiche('${esc(e.id)}')" onkeydown="if(event.key==='Enter')openFiche('${esc(e.id)}')"><td class="sec-sub">${i + 1}</td>
      <td><div class="ec-who"><span class="ec-av ${e.sexe === 'F' ? 'f' : 'm'}">${esc((e.prenom || e.nom || '?')[0])}</span><div><strong>${esc(e.nom)} ${esc(e.prenom)}</strong>${e.nouveau ? ' <span class="badge b-blue">Nouveau</span>' : ''}</div></div></td>
      <td class="mono">${esc(e.matricule || '')}</td><td>${esc(fmtDate(e.dateNaissance || '')) || '—'}</td>
      ${prof ? '' : `<td>${p ? esc(p.nom || '') + `<div class="sec-sub mono">${esc(p.tel || '')}</div>` : '<span class="sec-sub">—</span>'}</td>`}
      ${res && !maternelle ? `<td class="bold ${r?.moyenne != null && r.moyenne < 10 ? 'txt-red' : ''}">${fmtNote(r?.moyenne)}</td><td>${esc(r?.rang || '—')}</td>` : ''}
      <td>${a ? `<span class="badge ${a >= 3 ? 'b-red' : 'b-amber'}">${a}</span>` : '<span class="sec-sub">0</span>'}</td>
      ${s ? `<td>${s.aJour ? '<span class="badge b-green">À jour</span>' : `<span class="badge b-red">${money(s.echu)}</span>`}</td>` : ''}
      <td><button class="btn btn-outline btn-xs" onclick="event.stopPropagation();openFiche('${esc(e.id)}')">Fiche</button></td></tr>`;
  }).join('') || emptyR(9, eleves.length ? 'Aucun élève ne correspond' : 'Aucun élève inscrit dans cette classe');
  g('kv-actions').innerHTML = `<button class="btn btn-outline" onclick="imprimerListeClasse('${esc(c.id)}')">${icon('printer')} Liste de classe</button><button class="btn btn-outline" onclick="imprimerFicheAppel('${esc(c.id)}')">${icon('list')} Fiche d'appel</button>${prof ? '' : `<button class="btn btn-outline" onclick="imprimerCartes(null,'${esc(c.id)}')">${icon('card')} Cartes scolaires</button>`}${canAccessPage('edt') ? `<button class="btn btn-outline" onclick="closeM('m-classe-vue');nav('edt')">${icon('calendar')} Emploi du temps</button>` : ''}<span style="flex:1"></span>${canClasses() ? `<button class="btn btn-outline" onclick="closeM('m-classe-vue');openClasse('${esc(c.id)}')">${icon('edit')} Modifier la classe</button>` : ''}${canFin() && canAccessPage('eleves') ? `<button class="btn btn-green" onclick="openInscription()">+ Inscrire un élève</button>` : ''}`;
}

/* ════════════════ FICHE ÉLÈVE : TOUT LE SUIVI ════════════════ */
let feOnglet = 'resultats';
// Une erreur dans le suivi ne doit jamais empêcher d'ouvrir la fiche.
function suiviEleveHTML(e){ try { return suiviEleve(e); } catch (err) { console.error('Suivi de l\'élève', err); return ''; } }
function suiviEleve(e){
  const id = e.id, classe = classeById(e.classeId), prof = roleIs('professeur');
  const onglets = [];
  // Résultats : moyenne et rang de chaque trimestre commencé, dernières notes.
  if (classe){
    const maternelle = SC.estMaternelle(classe), tris = (db.calendrier?.trimestres || []).filter(t => t.debut <= today());
    const lignes = prof ? [] : tris.map(t => { const r = SC.resultatsClasse(db, classe, t.id), x = r.eleves.find(y => y.id === id), c = db.conseils?.[classe.id + '|' + t.id] || {};
      return `<tr><td class="bold">${esc(t.nom)}</td><td>${maternelle ? '—' : fmtNote(x?.moyenne)}</td><td>${x?.rang ? esc(x.rang) + ' / ' + r.stats.effectif : '—'}</td><td>${maternelle ? '—' : fmtNote(r.stats.moyenneClasse)}</td><td>${esc(c.decisions?.[id] || '—')}</td><td>${c.publie ? '<span class="badge b-green">Publié</span>' : '<span class="badge b-gray">Non publié</span>'}</td></tr>`; }).join('');
    const notes = (db.evaluations || []).filter(ev => ev.classeId === e.classeId && ev.notes?.[id] !== undefined && ev.notes[id] !== '').sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 10);
    const ex = db.examens?.[id];
    onglets.push(['resultats', 'Résultats', '', (lignes ? `<div class="tbl-wrap"><table><thead><tr><th>Période</th><th>Moyenne</th><th>Rang</th><th>Moy. classe</th><th>Décision</th><th>Familles</th></tr></thead><tbody>${lignes}</tbody></table></div>` : '')
      + (ex ? `<div class="alert-box ${ex.resultat === 'Admis' ? 'ab-green' : 'ab-amber'}" style="margin-top:10px"><span>🎓</span><span>Examen d'État (${esc(typeof examenDe === 'function' ? examenDe(classe) : '')}) : <strong>${esc(ex.resultat)}</strong>${ex.mention ? ' · mention ' + esc(ex.mention) : ''}${ex.publieLe ? ' · résultat officiel publié le ' + esc(fmtDate(ex.publieLe)) : ''}${ex.source ? ' (' + esc(ex.source) + ')' : ''}</span></div>` : '')
      + `<div class="sec-subtitle">Dernières notes${prof ? ' de vos matières' : ''}</div>` + (notes.map(ev => { const v = typeof note20 === 'function' ? note20(ev, ev.notes[id]) : ev.notes[id], n = Number(String(v).replace(',', '.')); return `<div class="ca-row"><div><strong>${esc(nomMatiere(ev.matiereId))}</strong> <span class="sec-sub">${esc(ev.libelle || '')}</span><div class="sec-sub">${esc(fmtDate(ev.date))} · ${esc(TRI_LABEL[ev.trimestre] || '')}</div></div><strong class="${Number.isFinite(n) && n < 10 ? 'txt-red' : ''}">${v === 'abs' ? 'Absent' : esc(String(v)) + (Number.isFinite(n) ? '/20' : '')}</strong></div>`; }).join('') || '<div class="sec-empty">Aucune note pour le moment</div>')]);
  }
  // Absences et retards.
  const a = SC.absencesEleve(db, id), absL = a.liste.slice().sort((x, y) => y.date.localeCompare(x.date));
  onglets.push(['absences', 'Absences', a.absences + a.retards, `<div class="ec-totals"><div class="ec-total ${a.absences - a.absencesJustifiees >= 3 ? 'main' : ''}"><span>Absences</span><strong>${a.absences}</strong><em>${a.absencesJustifiees} justifiée(s)</em></div><div class="ec-total"><span>Retards</span><strong>${a.retards}</strong></div>${a.heures ? `<div class="ec-total"><span>Heures manquées</span><strong>${a.heures}</strong></div>` : ''}</div>`
    + (absL.slice(0, 15).map(x => `<div class="ca-row"><div><strong>${x.type === 'retard' ? 'Retard' : 'Absence'}</strong> <span class="sec-sub">${esc(fmtDate(x.date))}${x.seance ? ' · ' + esc(x.seance) : ''}</span>${x.motif ? `<div class="sec-sub">${esc(x.motif)}</div>` : ''}</div>${x.justifie ? '<span class="badge b-green">Justifiée</span>' : '<span class="badge b-red">Non justifiée</span>'}</div>`).join('') || '<div class="sec-empty">Aucune absence ni retard ✓</div>')]);
  // Discipline.
  const inc = (db.incidents || []).filter(i => i.eleveId === id).sort((x, y) => y.date.localeCompare(x.date));
  onglets.push(['discipline', 'Discipline', inc.length, inc.map(i => `<div class="ca-row"><div><strong>${esc(i.type)}</strong> <span class="sec-sub">${esc(fmtDate(i.date))}${i.signalePar ? ' · signalé par ' + esc(i.signalePar) : ''}</span>${i.description ? `<div class="sec-sub">${esc(i.description)}</div>` : ''}${i.sanction && i.sanction !== 'Aucune' ? `<div class="sec-sub">Sanction : <strong>${esc(i.sanction)}${i.jours ? ' (' + esc(i.jours) + ' j)' : ''}</strong></div>` : ''}</div><span class="badge ${i.statut === 'Signalé' ? 'b-amber' : 'b-gray'}">${esc(i.statut || '')}</span></div>`).join('') || '<div class="sec-empty">Aucun incident ✓</div>']);
  // Convocations.
  const conv = (db.convocations || []).filter(c => c.eleveId === id).sort((x, y) => String(y.date).localeCompare(String(x.date)));
  const badgeConv = s => ({ 'Honorée': 'b-green', 'Absent': 'b-red', 'Annulée': 'b-gray' })[s] || 'b-amber';
  onglets.push(['convocations', 'Convocations', conv.filter(c => c.statut === 'Envoyée').length || conv.length, conv.map(c => `<div class="ca-row"><div><strong>${c.cible === 'eleve' ? 'Élève convoqué' : 'Parent convoqué'}</strong> <span class="sec-sub">le ${esc(fmtDate(c.date))}${c.heure ? ' à ' + esc(c.heure) : ''}${c.lieu ? ' · ' + esc(c.lieu) : ''}</span><div class="sec-sub">${esc(c.motif || '')}</div></div><span class="badge ${badgeConv(c.statut)}">${esc(c.statut || '')}</span></div>`).join('') || '<div class="sec-empty">Aucune convocation</div>']);
  // Messages envoyés à la famille et alertes (paiements faits depuis l'espace parents).
  const msgs = (db.notifications || []).filter(n => n.eleveId === id).map(n => ({ date: n.date, titre: n.titre, texte: n.texte, badge: n.rappel ? ['Rappel de paiement', 'b-amber'] : [n.type === 'urgent' ? 'Urgent' : 'Message', n.type === 'urgent' ? 'b-red' : 'b-blue'] }));
  const alertes = canFin() ? alertesEquipe().filter(x => x.eleveId === id).map(x => ({ date: x.date.slice(0, 10), titre: 'Paiement depuis l\'espace parents', texte: texteAlerte(x), badge: ['Paiement en ligne', 'b-green'] })) : [];
  const tous = [...msgs, ...alertes].sort((x, y) => String(y.date).localeCompare(String(x.date)));
  if (!prof) onglets.push(['messages', 'Messages & alertes', tous.length, tous.slice(0, 20).map(m => `<div class="ca-row"><div><strong>${esc(m.titre)}</strong> <span class="badge ${m.badge[1]}">${esc(m.badge[0])}</span><div class="sec-sub" style="white-space:pre-line">${esc(m.texte || '')}</div></div><span class="sec-sub">${esc(fmtDate(m.date))}</span></div>`).join('') || '<div class="sec-empty">Aucun message envoyé à la famille</div>']);
  if (!onglets.some(o => o[0] === feOnglet)) feOnglet = onglets[0][0];
  return `<div class="fe-suivi"><div class="fe-tabs" role="tablist">${onglets.map(([k, t, n]) => `<button type="button" role="tab" class="fe-tab${k === feOnglet ? ' on' : ''}" aria-selected="${k === feOnglet}" onclick="ongletFiche('${k}')">${esc(t)}${n ? ` <em>${esc(String(n))}</em>` : ''}</button>`).join('')}</div>${onglets.map(([k, , , html]) => `<div class="fe-pane" data-o="${k}"${k === feOnglet ? '' : ' hidden'}>${html}</div>`).join('')}</div>`;
}
function ongletFiche(k){
  feOnglet = k;
  document.querySelectorAll('#fe-body .fe-tab').forEach(b => { const on = b.getAttribute('onclick').includes("'" + k + "'"); b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  document.querySelectorAll('#fe-body .fe-pane').forEach(p => { p.hidden = p.dataset.o !== k; });
}

/* ════════════════ CLOCHE : PAIEMENTS DES PARENTS ════════════════ */
const alertesEquipe = () => roleIs('admin', 'secretaire') ? (db.alertesEquipe || []) : [];
const cleAlertesLues = () => 'kinta_alertes_lues_' + (CU?.id || '');
const alertesLues = () => { try { return new Set(JSON.parse(localStorage.getItem(cleAlertesLues()) || '[]')); } catch (_) { return new Set(); } };
const marquerAlertes = ids => { const l = alertesLues(); ids.forEach(i => l.add(i)); try { localStorage.setItem(cleAlertesLues(), JSON.stringify([...l].slice(-500))); } catch (_) {} };
const alertesNonLues = () => { const l = alertesLues(); return alertesEquipe().filter(a => !l.has(a.id)); };
/* 242065028275 → 06 502 82 75 ; un numéro déjà écrit par l'école reste tel quel. */
const telLisible = t => { const n = String(t || '').replace(/\D/g, '').replace(/^242(?=\d{9}$)/, ''); return /^0\d{8}$/.test(n) ? n.replace(/^(\d{2})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4') : String(t || ''); };
const texteAlerte = a => `Le paiement de ${a.eleve}${a.classe ? ' (' + a.classe + ')' : ''} a été fait depuis l'espace parents de ${a.parent}${a.tel ? ' (' + telLisible(a.tel) + ')' : ''}, à hauteur de ${money(a.montant)}. Reste dû : ${money(a.reste)}.${a.recu ? ' Reçu ' + a.recu + ' créé automatiquement.' : ''}${a.excedent ? ' Trop-perçu de ' + money(a.excedent) + ' à régler.' : ''}${a.simulation ? ' (simulation)' : ''}`;
let alertesConnues = null;
function majCloche(){
  const wrap = g('notification-wrap'), badge = g('notif-num'); if (!wrap || !badge || !CU) return;
  const visible = roleIs('admin', 'secretaire'); wrap.style.display = visible ? 'block' : 'none'; if (!visible) return;
  const nonLues = alertesNonLues(), ventes = isDir() ? (db.admin_notifications || []).filter(n => !n.read).length : 0, n = nonLues.length + ventes;
  badge.textContent = n > 99 ? '99+' : String(n); badge.style.display = n ? 'block' : 'none';
  // Nouveau paiement arrivé pendant que l'écran est ouvert : prévenir tout de suite.
  const ids = alertesEquipe().map(a => a.id);
  if (alertesConnues) nonLues.filter(a => !alertesConnues.has(a.id)).slice(0, 3).forEach(a => toast('Paiement reçu : ' + a.eleve + ' — ' + money(a.montant) + ' (reste ' + money(a.reste) + ')', 'green'));
  alertesConnues = new Set(ids);
  if (g('notification-panel')?.classList.contains('open')) renderAdminNotifications();
}
updateAdminNotificationBell = majCloche;
renderAdminNotifications = function(){
  const list = g('notification-list'); if (!list || !roleIs('admin', 'secretaire')) return;
  const lues = alertesLues();
  const items = [...alertesEquipe().map(a => ({ id: a.id, date: a.date, lu: lues.has(a.id), html: `<div class="notification-item-title">${icon('wallet')} Paiement reçu — ${esc(a.eleve)}</div><div class="notification-item-detail">${esc(texteAlerte(a))}</div>` })),
    ...(isDir() ? (db.admin_notifications || []) : []).map(n => ({ id: n.id, date: n.createdAt, lu: n.read, html: `<div class="notification-item-title">Vente encaissée par ${esc(n.cashier)}</div><div class="notification-item-detail">${esc(n.invoice)} · ${esc(n.client)} · ${money(n.amount)}</div>` }))]
    .sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 60);
  list.innerHTML = items.map(n => `<button type="button" class="notification-item${n.lu ? '' : ' unread'}" onclick="openAdminNotification('${esc(n.id)}')">${n.html}<div class="notification-item-time">${esc(new Date(n.date).toLocaleString('fr-FR'))}</div></button>`).join('') || '<div class="notification-empty">Aucune notification</div>';
};
toggleAdminNotifications = function(event){ event?.stopPropagation(); if (!roleIs('admin', 'secretaire')) return; renderAdminNotifications(); g('notification-panel')?.classList.toggle('open'); };
const ouvrirCloche = () => { renderAdminNotifications(); g('notification-panel')?.classList.add('open'); };
openAdminNotification = function(id){
  const a = alertesEquipe().find(x => x.id === id);
  g('notification-panel')?.classList.remove('open');
  if (a){ marquerAlertes([id]); majCloche(); rafraichirTaches(); if (eleveById(a.eleveId)) openFiche(a.eleveId); else nav('scolarite'); return; }
  const v = (db.admin_notifications || []).find(n => n.id === id); if (v) v.read = true;
  saveAll(); majCloche(); nav('ventes');
};
markAllAdminNotificationsRead = function(event){
  event?.stopPropagation(); marquerAlertes(alertesEquipe().map(a => a.id));
  if (isDir() && (db.admin_notifications || []).some(n => !n.read)){ (db.admin_notifications || []).forEach(n => { n.read = true; }); saveAll(); }
  majCloche(); renderAdminNotifications(); rafraichirTaches();
};

/* ════════════════ BESOIN D'AIDE : SUPPORT KINTA ════════════════ */
const SUPPORT_CATEGORIES = [
  ['connexion', 'Connexion et mots de passe', 'key', 'Mot de passe oublié : la direction le réinitialise dans Paramètres → Utilisateurs (bouton clé). La direction elle-même peut contacter le support.'],
  ['eleves', 'Élèves et inscriptions', 'users', 'Un élève introuvable ? Dans Élèves & inscriptions, mettez le filtre « Statut » sur « Tous ». Une inscription tardive attend l\'accord du directeur dans Mon bureau.'],
  ['frais', 'Frais, paiements et reçus', 'receipt', 'Un reçu se réimprime depuis la fiche de l\'élève. Seule la direction peut annuler un paiement ou modifier des frais déjà créés.'],
  ['notes', 'Notes, bulletins et examens', 'book', 'Une matière validée est verrouillée : la direction la rouvre, puis le professeur corrige lui-même ses notes.'],
  ['vie', 'Appel, absences et discipline', 'list', 'L\'appel se fait par classe et par séance. Une absence se justifie dans Appel & absences, onglet « Absences & retards ».'],
  ['parents', 'Espace parents et application', 'phone', 'Le parent se connecte avec le code de l\'école, son numéro de téléphone et son code parent (page « Accès parents & élèves »).'],
  ['mobile', 'Paiement Mobile Money', 'wallet', 'Le paiement par les parents demande un contrat marchand MTN ou Airtel et les clés dans Sécurité & services → Paiements en ligne.'],
  ['donnees', 'Sauvegarde et données', 'save', 'Vérifiez la date de la dernière copie dans Sécurité & services → Sauvegardes. Ne supprimez jamais un fichier de la base vous-même.'],
  ['impression', 'Impression et documents', 'printer', 'Dans la fenêtre d\'impression, choisissez « Enregistrer au format PDF » pour garder le document ou l\'envoyer.'],
  ['suggestion', 'Suggestion d\'amélioration', 'flag', ''],
  ['autre', 'Autre question', 'globe', '']
];
const SUPPORT_URGENCES = [['bloquant', 'Je suis bloqué(e)', 'Je ne peux plus travailler'], ['gênant', 'C\'est gênant', 'Je contourne le problème'], ['question', 'Simple question', 'Rien ne presse']];
let spOnglet = 'nouvelle', spCategorie = '', spUrgence = 'gênant', spDonnees = null, spEnvoi = false;
async function chargerSupport(){ try { spDonnees = await apiCall('GET', '/support'); } catch (e) { spDonnees = spDonnees || { demandes: [], contact: {}, erreur: e.message }; } }
openHelpCenter = async function(onglet){
  spOnglet = onglet || (spOnglet === 'envoyee' ? 'nouvelle' : spOnglet); renderSupport(); openM('m-help');
  await chargerSupport(); renderSupport();
};
function ongletSupport(o){ spOnglet = o; renderSupport(); }
function contactSupportHTML(){
  const c = spDonnees?.contact || {}, wa = String(c.whatsapp || '').replace(/\D/g, '');
  const liens = [c.tel && `<a class="btn btn-outline btn-sm" href="tel:${esc(c.tel)}">${icon('phone')} Appeler ${esc(c.tel)}</a>`, wa && `<a class="btn btn-outline btn-sm" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">${icon('send')} WhatsApp</a>`, c.email && `<a class="btn btn-outline btn-sm" href="mailto:${esc(c.email)}">${icon('file')} ${esc(c.email)}</a>`].filter(Boolean);
  return liens.length ? `<div class="sp-contact"><div><strong>Une urgence ?</strong><span>${c.horaires ? esc(c.horaires) : 'Joignez directement l\'équipe Kinta.'}</span></div><div class="sp-contact-l">${liens.join('')}</div></div>` : '';
}
function renderSupport(){
  const body = g('sp-body'); if (!body) return;
  const mes = spDonnees?.demandes || [], ouvertes = mes.filter(d => d.statut !== 'Résolue').length;
  g('sp-tabs').innerHTML = [['nouvelle', 'Contacter le support'], ['mes', 'Mes demandes' + (mes.length ? ` <em>${ouvertes || mes.length}</em>` : '')], ['guides', 'Guides rapides']].map(([k, t]) => `<button type="button" class="ptab${spOnglet === k || (k === 'nouvelle' && spOnglet === 'envoyee') ? ' on' : ''}" onclick="ongletSupport('${k}')">${t}</button>`).join('');
  if (spOnglet === 'envoyee'){
    const d = mes[0];
    body.innerHTML = `<div class="sp-ok"><div class="sp-ok-ic">✓</div><h3>Demande envoyée${d ? ' — n° ' + esc(d.numero) : ''}</h3><p>L'équipe du support Kinta a reçu votre demande. La réponse apparaîtra dans « Mes demandes »${d?.contactMode && d.contactMode !== 'kinta' ? ' et vous serez recontacté(e) par ' + esc(d.contactMode) : ''}.</p><div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn btn-outline" onclick="ongletSupport('mes')">Voir mes demandes</button><button class="btn btn-green" onclick="spCategorie='';ongletSupport('nouvelle')">Nouvelle demande</button></div></div>${contactSupportHTML()}`;
    return;
  }
  if (spOnglet === 'mes'){
    const badge = s => s === 'Résolue' ? 'b-green' : s === 'En cours' ? 'b-blue' : 'b-amber';
    body.innerHTML = (spDonnees?.erreur ? `<div class="alert-box ab-amber"><span>⚠</span><span>${esc(spDonnees.erreur)}</span></div>` : '') + (mes.map(d => `<div class="sp-demande"><div class="sp-demande-h"><div><strong>${esc(d.sujet)}</strong><div class="sec-sub">${esc(d.numero)} · ${esc(d.categorieNom)} · ${esc(fmtDate(String(d.creeLe).slice(0, 10)))}${isDir() && d.auteur ? ' · par ' + esc(d.auteur) : ''}</div></div><span class="badge ${badge(d.statut)}">${esc(d.statut)}</span></div><div class="sec-sub" style="white-space:pre-line">${esc(d.description)}</div>${d.reponse ? `<div class="sp-reponse"><strong>Réponse du support${d.reponduPar ? ' (' + esc(d.reponduPar) + ')' : ''}</strong><span>${esc(d.reponse)}</span></div>` : ''}</div>`).join('') || '<div class="sec-empty">Vous n\'avez encore envoyé aucune demande.</div>');
    return;
  }
  if (spOnglet === 'guides'){
    const g2 = [[canFin(), 'users', 'Inscrire un élève', 'Fiche, parents, classe et premier paiement.', "closeM('m-help');openInscription()"],
      [canFin(), 'cash', 'Encaisser un paiement', 'Reçu numéroté avec le reste à payer.', "closeM('m-help');nav('scolarite');openEncaissement()"],
      [canEvenements(), 'calendar', 'Ajouter un événement', 'Réunion, conseil de classe, activité.', "closeM('m-help');nav('calendrier');openEvenement()"],
      [true, 'list', 'Voir mes tâches', 'Ce qui reste à faire aujourd\'hui.', "closeM('m-help');nav('bureau');switchBureau('taches')"],
      [isDir(), 'key', 'Ajouter un collaborateur', 'Un compte personnel pour chaque membre de l\'équipe.', "closeM('m-help');welcomeGo('utilisateurs')"]].filter(x => x[0] && (canAccessPage('bureau') || !/bureau/.test(x[4])));
    body.innerHTML = `<div class="help-actions">${g2.map(([, ic, t, s, a]) => `<button type="button" onclick="${a}"><strong>${icon(ic)} ${esc(t)}</strong><span>${esc(s)}</span></button>`).join('')}</div><div class="help-tip"><strong>Astuce</strong><span>Appuyez sur <kbd>Ctrl</kbd> + <kbd>K</kbd> (ou <kbd>/</kbd>) pour rechercher un élève, une classe ou une page depuis n'importe quel écran.</span></div><div class="help-tip" style="margin-top:8px"><strong>Conseil de sécurité</strong><span>Créez un compte personnel pour chaque membre de l'équipe. Ne partagez jamais le compte de la direction.</span></div>`;
    return;
  }
  // Nouvelle demande : 1. catégorie, 2. détails.
  const cat = SUPPORT_CATEGORIES.find(c => c[0] === spCategorie);
  if (!cat){
    body.innerHTML = `<div class="sp-etape">1. Quel est le sujet de votre demande ?</div><div class="sp-cats">${SUPPORT_CATEGORIES.map(([k, t, ic]) => `<button type="button" class="sp-cat" onclick="spCategorie='${k}';renderSupport()"><span>${icon(ic)}</span>${esc(t)}</button>`).join('')}</div>${contactSupportHTML()}`;
    return;
  }
  const page = PAGE_TITLES[document.querySelector('.page.on')?.id?.replace('page-', '')] || '';
  const modes = [['tel', 'Téléphone'], ['whatsapp', 'WhatsApp'], ['email', 'E-mail'], ['kinta', 'Réponse dans Kinta']];
  body.innerHTML = `<div class="sp-etape"><button type="button" class="btn btn-outline btn-xs" onclick="spCategorie='';renderSupport()">← Changer</button> 2. ${esc(cat[1])}</div>
    ${cat[3] ? `<div class="alert-box ab-blue" style="margin-bottom:12px"><span>💡</span><span><strong>Avant d'envoyer :</strong> ${esc(cat[3])}</span></div>` : ''}
    <div class="fg"><label class="fl">Est-ce que cela vous bloque ?</label><div class="sp-urg">${SUPPORT_URGENCES.map(([k, t, s]) => `<label class="sp-urg-o${spUrgence === k ? ' on' : ''} u-${k}"><input type="radio" name="sp-urg" value="${k}"${spUrgence === k ? ' checked' : ''} onchange="spUrgence=this.value;document.querySelectorAll('.sp-urg-o').forEach(l=>l.classList.toggle('on',l.querySelector('input').checked))"/><strong>${esc(t)}</strong><span>${esc(s)}</span></label>`).join('')}</div></div>
    <div class="fg"><label class="fl" for="sp-sujet">Résumé du problème *</label><input class="fi" id="sp-sujet" maxlength="140" placeholder="Ex. Le reçu ne s'imprime pas après un encaissement"/></div>
    <div class="fg"><label class="fl" for="sp-desc">Décrivez ce qui se passe *</label><textarea class="fi" id="sp-desc" rows="5" maxlength="4000" placeholder="Ce que vous faisiez, ce qui s'est passé, le message affiché à l'écran, l'élève ou la classe concernés…"></textarea></div>
    <div class="frow ec-frow"><div class="fg"><label class="fl" for="sp-page">Écran concerné</label><input class="fi" id="sp-page" value="${esc(page)}" maxlength="80"/></div>
      <div class="fg"><label class="fl" for="sp-mode">Comment vous recontacter ?</label><select class="fs" id="sp-mode" onchange="g('sp-contact').parentElement.hidden=this.value==='kinta'">${modes.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div>
      <div class="fg"><label class="fl" for="sp-contact">Numéro ou adresse</label><input class="fi" id="sp-contact" maxlength="120" value="${esc(db.settings?.tel || '')}"/></div></div>
    <label class="sec-check"><input type="checkbox" id="sp-tech" checked/> Joindre les informations techniques (navigateur, taille de l'écran, rôle) pour aider le support</label>
    <div class="modal-ftr"><button class="btn btn-outline" onclick="closeM('m-help')">Annuler</button><button class="btn btn-green" id="sp-envoyer" onclick="envoyerSupport()">${icon('send')} Envoyer au support Kinta</button></div>`;
}
async function envoyerSupport(){
  if (spEnvoi) return;
  const sujet = gv('sp-sujet').trim(), description = gv('sp-desc').trim(), contactMode = gv('sp-mode'), contact = gv('sp-contact').trim();
  if (sujet.length < 4){ toast('Résumez le problème en quelques mots', 'red'); g('sp-sujet').focus(); return; }
  if (description.length < 15){ toast('Décrivez un peu plus le problème', 'red'); g('sp-desc').focus(); return; }
  if (contactMode !== 'kinta' && !contact){ toast('Indiquez un numéro ou une adresse pour vous recontacter', 'red'); g('sp-contact').focus(); return; }
  const technique = g('sp-tech').checked ? [navigator.userAgent, 'écran ' + window.innerWidth + '×' + window.innerHeight, 'rôle ' + (CU?.role || ''), 'école ' + (db.settings?.nom || ''), navigator.onLine ? 'en ligne' : 'hors ligne'].join(' · ') : '';
  spEnvoi = true; const b = g('sp-envoyer'); if (b){ b.disabled = true; b.textContent = 'Envoi…'; }
  try {
    const r = await apiCall('POST', '/support', { categorie: spCategorie, urgence: spUrgence, sujet, description, page: gv('sp-page'), contactMode, contact: contactMode === 'kinta' ? '' : contact, technique });
    spDonnees = { ...(spDonnees || {}), demandes: [r.demande, ...(spDonnees?.demandes || [])] };
    spCategorie = ''; spOnglet = 'envoyee'; renderSupport(); toast('Demande envoyée au support Kinta', 'green');
  } catch (e) { toast(e.message || 'Envoi impossible', 'red'); if (b){ b.disabled = false; b.innerHTML = icon('send') + ' Envoyer au support Kinta'; } }
  finally { spEnvoi = false; }
}
