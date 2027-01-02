'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — ÉTAPE 3 : VIE SCOLAIRE
   Appel en classe (téléphone), absences et retards, justificatifs, assiduité,
   discipline et convocations, emploi du temps.
════════════════════════════════════════════ */
const canVS = () => roleIs('admin', 'censeur');
Object.assign(PAGE_TITLES, { appel: 'Appel & absences', discipline: 'Discipline', edt: 'Emploi du temps' });
Object.assign(PAGE_RENDERERS, { appel: () => switchAppelTab(appelTab), discipline: () => renderDiscipline(), edt: () => renderEDT(true) });
const CRENEAUX_DEFAUT = ['07:30-08:25', '08:25-09:20', '09:20-10:15', '10:30-11:25', '11:25-12:20', '12:20-13:15', '15:00-15:55', '15:55-16:50'];
const creneaux = () => (db.reglagesEcole?.creneaux?.length ? db.reglagesEcole.creneaux : CRENEAUX_DEFAUT);
const jourSemaine = date => new Date(date + 'T12:00:00').getDay(); // 0 = dimanche

/* ════════════════ APPEL ════════════════ */
// appelEtat : absences et retards ; appelPresents : présents confirmés. Un élève absent des deux
// est « non renseigné » : l'appel ne s'enregistre pas tant qu'il en reste.
let appelTab = 'appel', appelEtat = {}, appelPresents = new Set();
function switchAppelTab(tab){
  if (tab === 'stats' && !canVS()) tab = 'appel';
  appelTab = tab; ensureEcole();
  ['appel', 'liste', 'stats'].forEach(t => { g('ap-tab-' + t)?.classList.toggle('on', t === tab); const p = g('ap-pane-' + t); if (p) p.style.display = t === tab ? '' : 'none'; });
  if (tab === 'appel') renderAppel(); else if (tab === 'liste') renderAbsences(); else renderAssiduite();
}
const appelFait = (classeId, date, seance) => (db.appels || []).some(a => a.classeId === classeId && a.date === date && (a.seance || '') === seance);
function renderAppel(){
  const classes = classesPedagogie();
  remplirSelect(g('ap-classe'), classes.map(c => ({ value: c.id, label: c.nom })));
  if (!g('ap-date').value) g('ap-date').value = today();
  const classe = classeById(gv('ap-classe')), date = gv('ap-date');
  if (!classe){ g('ap-list').innerHTML = '<div class="sec-empty">' + (roleIs('professeur') ? 'Aucune classe ne vous est attribuée.' : 'Aucune classe') + '</div>'; g('ap-info').innerHTML = ''; return; }
  // Séances du jour d'après l'emploi du temps, sinon appel de la journée.
  const jour = jourSemaine(date);
  const seances = (db.emploiDuTemps || []).filter(c => c.classeId === classe.id && c.jour === jour && (!roleIs('professeur') || c.profId === CU.id)).sort((a, b) => SC.minutes(a.debut) - SC.minutes(b.debut));
  remplirSelect(g('ap-seance'), [{ value: '', label: 'Journée entière' }, ...seances.map(s => ({ value: s.debut + '-' + s.fin, label: s.debut + ' – ' + s.fin + ' · ' + nomMatiere(s.matiereId) }))]);
  const seance = gv('ap-seance');
  const sansCours = EC.jourSansCours(db.calendrier, date) || (jour === 0 ? 'Dimanche' : null);
  const existants = (db.absences || []).filter(a => a.classeId === classe.id && a.date === date && (a.seance || '') === seance);
  g('ap-info').innerHTML = (sansCours ? `<div class="alert-box ab-amber" style="margin-bottom:10px"><span>⚠</span><span>${esc(fmtDate(date))} : ${esc(sansCours)}, normalement pas de cours.</span></div>` : '') + (existants.length || appelFait(classe.id, date, seance) ? `<div class="sec-sub" style="margin-bottom:8px">Appel déjà enregistré pour cette séance : vous pouvez le corriger.</div>` : '');
  appelEtat = {}; appelPresents = new Set();
  existants.forEach(a => { appelEtat[a.eleveId] = { type: a.type, minutes: a.minutes, id: a.id, orig: a, parId: a.parId }; });
  const eleves = elevesClasse(classe.id);
  // Appel déjà enregistré : les élèves non signalés avaient été confirmés présents.
  const dejaFait = existants.length || appelFait(classe.id, date, seance);
  if (dejaFait) eleves.forEach(e => { if (!appelEtat[e.id]) appelPresents.add(e.id); });
  g('ap-list').innerHTML = eleves.map((e, i) => `<div class="ap-row" data-eleve="${esc(e.id)}"><span class="mn-n">${i + 1}</span><span class="ap-name"><span class="ec-av ${e.sexe === 'F' ? 'f' : 'm'}">${esc((e.prenom || '?')[0])}</span>${esc(nomEleve(e))}</span><div class="ap-btns" role="group" aria-label="${esc('Présence de ' + nomEleve(e))}">${['present', 'absence', 'retard'].map(t => `<button type="button" class="ap-b ap-${t}" aria-pressed="false" onclick="marquer('${esc(e.id)}','${t}')">${t === 'present' ? 'Présent' : t === 'absence' ? 'Absent' : 'Retard'}</button>`).join('')}</div></div>`).join('') || '<div class="sec-empty">Aucun élève</div>';
  eleves.forEach(e => majLigneAppel(e.id));
  g('ap-apres').innerHTML = '';
}
function marquer(eleveId, type){
  if (type === 'present'){ delete appelEtat[eleveId]; appelPresents.add(eleveId); }
  else { appelEtat[eleveId] = { ...(appelEtat[eleveId] || {}), type }; appelPresents.delete(eleveId); }
  majLigneAppel(eleveId);
}
// Geste volontaire : seuls les élèves encore non renseignés deviennent présents.
function toutLeMondePresent(){
  document.querySelectorAll('#ap-list .ap-row').forEach(r => { const id = r.dataset.eleve; if (!appelEtat[id]) appelPresents.add(id); majLigneAppel(id); });
}
const nonRenseignes = () => [...document.querySelectorAll('#ap-list .ap-row')].map(r => r.dataset.eleve).filter(id => !appelEtat[id] && !appelPresents.has(id));
function majLigneAppel(eleveId){
  const row = document.querySelector(`#ap-list .ap-row[data-eleve="${CSS.escape(eleveId)}"]`); if (!row) return;
  const t = appelEtat[eleveId]?.type || (appelPresents.has(eleveId) ? 'present' : '');
  row.classList.toggle('ap-vide', !t);
  row.querySelectorAll('.ap-b').forEach(b => { const on = !!t && b.classList.contains('ap-' + t); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  const n = Object.values(appelEtat), reste = nonRenseignes().length;
  sg('ap-compte', appelPresents.size + ' présent(s) · ' + n.filter(x => x.type === 'absence').length + ' absent(s) · ' + n.filter(x => x.type === 'retard').length + ' retard(s)' + (reste ? ' · ' + reste + ' non renseigné(s)' : ''));
}
async function saveAppel(){
  const classe = classeById(gv('ap-classe')), date = gv('ap-date'), seance = gv('ap-seance');
  if (!classe || !date) return;
  if (date > today()){ toast('On ne fait pas l\'appel d\'un jour à venir', 'red'); return; }
  const reste = nonRenseignes().length;
  if (reste){ toast(reste + ' élève(s) non renseigné(s) : marquez-les, ou cliquez sur « Tout le monde présent »', 'red'); return; }
  const nA = Object.values(appelEtat).filter(a => a.type === 'absence').length, nR = Object.values(appelEtat).filter(a => a.type === 'retard').length;
  if (!confirm(`Enregistrer l'appel de ${classe.nom} — ${fmtDate(date)}${seance ? ' (' + seance + ')' : ''} ?\n\n${appelPresents.size} présent(s) · ${nA} absent(s) · ${nR} retard(s)`)) return;
  const nouvelles = Object.entries(appelEtat).map(([eleveId, a]) => ({ ...(a.orig || {}), id: a.id || nid('AB'), date, classeId: classe.id, eleveId, type: a.type, seance, justifie: !!a.orig?.justifie, motif: a.orig?.motif || '', parId: a.parId || CU?.id, parNom: CU?.label || '' }));
  const ok = await commitEcole(() => {
    // Remplace l'appel de cette séance (pour un professeur : seulement ses propres saisies).
    db.absences = [...db.absences.filter(a => !(a.classeId === classe.id && a.date === date && (a.seance || '') === seance && (!roleIs('professeur') || a.parId === CU.id))), ...nouvelles];
    // Trace de l'appel, même sans absent : le censeur voit ainsi les appels qui manquent.
    const limite = EC.addDays(today(), -EC.JOURS_APPELS);
    db.appels = [...(db.appels || []).filter(a => a.date >= limite && !(a.classeId === classe.id && a.date === date && (a.seance || '') === seance && a.parId === CU?.id)), { id: nid('AP'), classeId: classe.id, date, seance, parId: CU?.id, parNom: CU?.label || '' }];
  }, 'Appel enregistré : ' + nouvelles.filter(a => a.type === 'absence').length + ' absent(s), ' + nouvelles.filter(a => a.type === 'retard').length + ' retard(s)');
  if (!ok) return;
  const absents = nouvelles.filter(a => a.type === 'absence');
  if (roleIs('professeur')){ g('ap-apres').innerHTML = absents.length ? '<div class="alert-box ab-blue" style="margin-top:12px"><span>ℹ</span><span>L\'administration voit ces absences et préviendra les parents.</span></div>' : ''; return; }
  g('ap-apres').innerHTML = absents.length ? `<div class="card" style="margin-top:12px"><div class="card-title" style="margin-bottom:8px">Prévenir les parents des absents</div>${absents.map(a => { const e = eleveById(a.eleveId), p = parentPrincipal(e); const msg = EC.remplir(db.reglagesEcole.modeles?.absence || EC.MODELES_MESSAGES.absence, { parent: p?.nom || 'Madame, Monsieur', eleve: e.prenom + ' ' + e.nom, classe: classe.nom, ecole: db.settings.nom, date: fmtDate(date) + (seance ? ' (' + seance + ')' : '') }); return `<div class="ca-row"><div><strong>${esc(nomEleve(e))}</strong><div class="sec-sub">${esc(p?.nom || '')} ${esc(p?.tel || '')}</div></div>${p?.tel ? boutonsMessage(p.tel, msg) : '<span class="sec-sub">Pas de téléphone</span>'}</div>`; }).join('')}</div>` : '';
}

/* ── Liste des absences et justificatifs ── */
function renderAbsences(){
  remplirSelect(g('al-classe'), [{ value: '', label: 'Toutes les classes' }, ...classesPedagogie().map(c => ({ value: c.id, label: c.nom }))]);
  if (!g('al-du').value){ const t = (db.calendrier.trimestres || []).find(x => x.id === trimestreCourant()); g('al-du').value = t?.debut || today().slice(0, 8) + '01'; }
  if (!g('al-au').value) g('al-au').value = today();
  const q = (gv('al-q') || '').toLocaleLowerCase('fr'), classe = gv('al-classe'), f = gv('al-filtre'), du = gv('al-du'), au = gv('al-au');
  const mesClasses = new Set(classesPedagogie().map(c => c.id));
  const liste = (db.absences || []).filter(a => mesClasses.has(a.classeId) && a.date >= du && a.date <= au && (!classe || a.classeId === classe) && (!f || (f === 'retard' ? a.type === 'retard' : a.type === 'absence' && !a.justifie)) && (!q || nomEleve(eleveById(a.eleveId)).toLocaleLowerCase('fr').includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const rows = liste.map(a => { const e = eleveById(a.eleveId), p = parentPrincipal(e); return `<tr><td>${esc(fmtDate(a.date))}</td><td class="bold">${esc(nomEleve(e))}</td><td>${esc(nomClasse(a.classeId))}</td><td>${a.type === 'absence' ? '<span class="badge b-red">Absence</span>' : '<span class="badge b-amber">Retard</span>'}</td><td>${esc(a.seance || 'Journée')}</td>
    <td>${a.justifie ? `<span class="badge b-green">Justifiée</span> <span class="sec-sub">${esc(a.motif || '')}</span>` : a.type === 'absence' ? '<span class="badge b-gray">Non justifiée</span>' : ''}${a.fichier && !roleIs('professeur') ? ` <button class="btn btn-outline btn-xs" onclick="ouvrirFichier('${esc(a.fichier.id)}','${esc(a.fichier.nom)}')">${icon('clip')} Document</button>` : ''}${canVS() && a.type === 'absence' ? ` <button class="btn btn-outline btn-xs" onclick="justifierAbsence('${esc(a.id)}')">${a.justifie ? 'Modifier' : 'Justifier'}</button>` : ''}</td>
    <td class="ec-adm">${p?.tel ? boutonsMessage(p.tel, EC.remplir(db.reglagesEcole.modeles?.absence || EC.MODELES_MESSAGES.absence, { parent: p.nom || 'Madame, Monsieur', eleve: e.prenom + ' ' + e.nom, classe: nomClasse(a.classeId), ecole: db.settings.nom, date: fmtDate(a.date) })) : '—'}</td></tr>`; });
  renderPaginatedTable('t-absences', rows, 'Aucune absence sur cette période', 7);
}
function justifierAbsence(id){
  const a = db.absences.find(x => x.id === id); if (!a) return;
  ecModal('Justifier l\'absence — ' + nomEleve(eleveById(a.eleveId)), `<label class="sec-check"><input type="checkbox" id="ja-ok" checked/> Absence justifiée</label><div class="fg" style="margin-top:10px"><label class="fl">Motif</label><input class="fi" id="ja-motif" value="${esc(a.motif || '')}" placeholder="Maladie (certificat), deuil…"/></div>
    <div class="fg"><label class="fl">Document (facultatif : certificat en PDF, photo…)</label><input class="fi" type="file" id="ja-fichier" accept="${TYPES_FICHIERS}"/></div>${a.fichier ? `<div class="sec-sub">Document actuel : <strong>${esc(a.fichier.nom)}</strong> <label class="sec-check" style="margin-left:10px"><input type="checkbox" id="ja-retirer"/> Retirer</label></div>` : ''}`, async () => {
    let fichier; try { fichier = await envoyerFichier(g('ja-fichier'), 'justificatif'); } catch (e) { toast(e.message, 'red'); return; }
    const justifie = g('ja-ok').checked, motif = gv('ja-motif').trim(), retirer = g('ja-retirer')?.checked;
    const ok = await commitEcole(() => { const x = db.absences.find(y => y.id === id); x.justifie = justifie; x.motif = motif; if (fichier) x.fichier = fichier; else if (retirer) delete x.fichier; }, 'Absence mise à jour');
    if (ok) closeM('m-ec');
  });
}
function renderAssiduite(){
  const t = (db.calendrier.trimestres || []).find(x => x.id === trimestreCourant()) || { debut: annee().debut, fin: today() };
  const fin = today() < t.fin ? today() : t.fin;
  const global = SC.tauxAssiduite(db, null, t.debut, fin);
  const jour = (db.absences || []).filter(a => a.date === today());
  g('as-totaux').innerHTML = `<div class="ec-total main"><span>Assiduité du trimestre</span><strong>${global.taux} %</strong><em>${global.absences} absence(s) sur ${global.jours} jour(s) de classe</em></div><div class="ec-total ${jour.filter(a => a.type === 'absence').length ? 'bad' : ''}"><span>Aujourd'hui</span><strong>${jour.filter(a => a.type === 'absence').length} absent(s)</strong><em>${jour.filter(a => a.type === 'retard').length} retard(s)</em></div><div class="ec-total"><span>Absences non justifiées</span><strong>${(db.absences || []).filter(a => a.type === 'absence' && !a.justifie && a.date >= t.debut).length}</strong><em>ce trimestre</em></div>`;
  g('as-classes').innerHTML = classesTriees().map(c => { const r = SC.tauxAssiduite(db, c.id, t.debut, fin); const color = r.taux >= 95 ? '#16a34a' : r.taux >= 90 ? '#f59e0b' : '#ef4444'; return `<div class="ec-bar"><span>${esc(c.nom)}</span><div class="ec-bar-track"><div style="width:${r.taux}%;background:${color}"></div></div><strong>${r.taux} %</strong></div>`; }).join('') || '<div class="sec-empty">Aucune classe</div>';
  const parEleve = {}; (db.absences || []).filter(a => a.type === 'absence' && a.date >= t.debut).forEach(a => parEleve[a.eleveId] = (parEleve[a.eleveId] || 0) + 1);
  g('as-top').innerHTML = Object.entries(parEleve).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, n]) => { const e = eleveById(id); return `<div class="ca-row"><div><strong>${esc(nomEleve(e))}</strong><div class="sec-sub">${esc(nomClasse(e?.classeId))}</div></div><div class="ca-r"><strong>${n} absence(s)</strong></div></div>`; }).join('') || '<div class="sec-empty">Aucune absence ce trimestre</div>';
}

/* ════════════════ DISCIPLINE ════════════════ */
function renderDiscipline(){
  ensureEcole(); g('di-new').textContent = roleIs('professeur') ? '+ Signaler à l\'administration' : '+ Enregistrer un incident';
  const q = (gv('di-q') || '').toLocaleLowerCase('fr'), statut = gv('di-statut');
  const liste = (db.incidents || []).filter(i => (!statut || i.statut === statut) && (!q || (nomEleve(eleveById(i.eleveId)) + ' ' + i.type).toLocaleLowerCase('fr').includes(q))).sort((a, b) => b.date.localeCompare(a.date));
  const rows = liste.map(i => { const e = eleveById(i.eleveId); return `<tr><td>${esc(fmtDate(i.date))}</td><td class="bold">${esc(nomEleve(e))}</td><td>${esc(nomClasse(i.classeId || e?.classeId))}</td><td><strong>${esc(i.type)}</strong><div class="sec-sub">${esc(i.description || '')}</div></td><td>${esc(i.signalePar || '')}</td>
    <td>${i.statut === 'Traité' ? `<span class="badge ${['Exclusion temporaire', 'Exclusion définitive', 'Blâme'].includes(i.sanction) ? 'b-red' : 'b-amber'}">${esc(i.sanction)}${i.jours ? ' · ' + esc(i.jours) + ' j' : ''}</span>${i.convocation?.date ? `<div class="sec-sub">Parents convoqués le ${esc(fmtDate(i.convocation.date))} ${esc(i.convocation.heure || '')}</div>` : ''}` : '<span class="badge b-gray">À traiter</span>'}${i.urgent ? ' <span class="badge b-red">Urgent</span>' : ''}${i.parentsInformes ? `<div class="sec-sub txt-green">Parents informés le ${esc(fmtDate(i.parentsInformes.le))}</div>` : ''}${convocationsIncident(i.id).map(c => `<div class="sec-sub">Parents convoqués le ${esc(fmtDate(c.date))} ${esc(c.heure || '')} · ${esc(c.statut)}</div>`).join('')}</td>
    <td><div style="display:flex;gap:5px;flex-wrap:wrap">${canVS() ? `<button class="btn btn-outline btn-xs" onclick="traiterIncident('${esc(i.id)}')">${i.statut === 'Traité' ? 'Modifier' : 'Traiter'}</button>${i.parentsInformes ? '' : `<button class="btn btn-green btn-xs" onclick="openInformerParents('${esc(i.id)}')">Informer les parents</button>`}<button class="btn btn-outline btn-xs" onclick="openConvocation({eleveId:'${esc(i.eleveId)}',cible:'parent',incidentId:'${esc(i.id)}'})">Convoquer</button>` : ''}${i.convocation?.date ? `<button class="btn btn-outline btn-xs" onclick="imprimerConvocation('${esc(i.id)}')">${icon('printer')} Convocation</button>` : ''}${(canVS() || (i.signaleParId === CU?.id && i.statut === 'Signalé')) ? `<button class="btn btn-danger btn-xs" onclick="supprimerIncident('${esc(i.id)}')">×</button>` : ''}</div></td></tr>`; });
  renderPaginatedTable('t-incidents', rows, 'Aucun incident', 7);
  updateVSBadges();
}
const convocationsIncident = id => (db.convocations || []).filter(c => c.incidentId === id && c.statut !== 'Annulée');
const parentsInformes = message => ({ le: today(), par: CU?.label || '', ...(message ? { message } : {}) });
// Le texte peut citer d'autres élèves : l'administration le relit avant l'envoi aux parents.
const champInformer = (coche, texte) => `<label class="sec-check"><input type="checkbox" id="in-informer"${coche ? ' checked' : ''} onchange="g('in-msg-wrap').style.display=this.checked?'':'none'"/> Informer les parents (notification dans leur espace)</label><div class="fg" id="in-msg-wrap" style="margin-top:8px;${coche ? '' : 'display:none'}"><label class="fl">Message aux parents (ne citez pas les autres élèves)</label><textarea class="fi" rows="2" id="in-msg">${esc(texte || '')}</textarea></div>`;
function proposerMessage(i, titre = 'Parents informés'){
  const e = eleveById(i.eleveId), p = parentPrincipal(e); if (!p?.tel) return;
  const msg = EC.remplir(db.reglagesEcole.modeles?.incident || EC.MODELES_MESSAGES.incident, { parent: p.nom || 'Madame, Monsieur', eleve: e.prenom + ' ' + e.nom, classe: nomClasse(e.classeId), ecole: db.settings.nom, type: i.type.toLowerCase(), date: fmtDate(i.date) });
  ecModal(titre, `<p>La notification est dans l'espace parents. Pour être sûr qu'elle soit vue, prévenez aussi ${esc(p.nom || '')} (${esc(p.tel)}) :</p><div class="alert-box ab-blue" style="margin:10px 0"><span>✉</span><span>${esc(msg)}</span></div>${boutonsMessage(p.tel, msg)}`, () => closeM('m-ec'), 'Fermer');
}
function openIncident(){
  const classes = classesPedagogie(), adm = canVS();
  ecModal(adm ? 'Enregistrer un incident' : 'Signaler à l\'administration', `<div class="frow ec-frow"><div class="fg"><label class="fl" for="in-classe">Classe *</label><select class="fs" id="in-classe" onchange="remplirSelect(g('in-eleve'),[{value:'',label:'— Choisir l\\'élève —'},...elevesClasse(this.value).map(e=>({value:e.id,label:nomEleve(e)}))],'')">${classes.length > 1 ? '<option value="">— Choisir la classe —</option>' : ''}${classes.map(c => `<option value="${esc(c.id)}">${esc(c.nom)}</option>`).join('')}</select></div><div class="fg"><label class="fl" for="in-eleve">Élève *</label><select class="fs" id="in-eleve"></select></div></div>
    <div class="frow ec-frow"><div class="fg"><label class="fl" for="in-type">Type *</label><select class="fs" id="in-type" onchange="if(SCOLAIRE.INCIDENTS_SANTE.includes(this.value))g('in-urgent').checked=true"><option value="">— Choisir le type —</option>${SC.TYPES_INCIDENT.map(t => `<option>${esc(t)}</option>`).join('')}</select></div><div class="fg"><label class="fl">Date</label><input class="fi" type="date" id="in-date" max="${today()}" value="${today()}"/></div></div>
    <div class="fg"><label class="fl" for="in-desc">Ce qui s'est passé *</label><textarea class="fi" rows="3" id="in-desc"${adm ? ' oninput="if(!g(\'in-msg\').dataset.modifie)g(\'in-msg\').value=this.value"' : ''}></textarea></div>
    <label class="sec-check" style="margin-bottom:10px"><input type="checkbox" id="in-urgent"/> Urgent : l'administration doit agir tout de suite</label><br>
    ${adm ? champInformer(true, '') : '<div class="alert-box ab-blue"><span>ℹ</span><span>L\'administration reçoit ce signalement et contacte elle-même les parents.</span></div>'}`, async () => {
    const eleveId = gv('in-eleve'), desc = gv('in-desc').trim(), type = gv('in-type');
    if (!eleveId || !type || !desc){ toast('Choisissez l\'élève et le type, puis décrivez ce qui s\'est passé', 'red'); return; }
    const urgent = g('in-urgent').checked;
    // Relecture avant envoi : un signalement touche un élève et peut être lu par sa famille.
    if (!confirm(`${adm ? 'Enregistrer' : 'Envoyer à l\'administration'} ce signalement ?\n\nÉlève : ${nomEleve(eleveById(eleveId))} (${nomClasse(gv('in-classe'))})\nType : ${type}${urgent ? ' — URGENT' : ''}\nDate : ${fmtDate(gv('in-date') || today())}\n\n${desc}`)) return;
    const informer = adm && g('in-informer').checked;
    const inc = { id: nid('IN'), date: gv('in-date') || today(), eleveId, classeId: gv('in-classe'), type, description: desc, urgent, sanction: '', statut: 'Signalé', signaleParId: CU?.id, signalePar: CU?.label || '' };
    if (informer) inc.parentsInformes = parentsInformes(gv('in-msg').trim());
    const ok = await commitEcole(() => { db.incidents.push(inc); }, informer ? 'Incident enregistré, parents informés' : adm ? 'Incident enregistré' : 'Signalement envoyé à l\'administration');
    if (!ok) return;
    closeM('m-ec'); if (informer) proposerMessage(inc);
  }, adm ? 'Enregistrer' : 'Envoyer');
  if (adm) g('in-msg').addEventListener('input', () => { g('in-msg').dataset.modifie = '1'; });
  g('in-classe').dispatchEvent(new Event('change'));
}
function openInformerParents(id){
  const i = db.incidents.find(x => x.id === id); if (!i) return;
  ecModal('Informer les parents — ' + nomEleve(eleveById(i.eleveId)), `<div class="sec-sub" style="margin-bottom:8px">${esc(i.type)} le ${esc(fmtDate(i.date))}, signalé par ${esc(i.signalePar || '—')}</div><div class="fg"><label class="fl">Message aux parents (ne citez pas les autres élèves)</label><textarea class="fi" rows="3" id="ip-msg">${esc(i.description || '')}</textarea></div>`, async () => {
    const message = gv('ip-msg').trim();
    const ok = await commitEcole(() => { db.incidents.find(x => x.id === id).parentsInformes = parentsInformes(message); }, 'Parents informés');
    if (ok){ closeM('m-ec'); proposerMessage(i); }
  }, 'Informer');
}
function traiterIncident(id){
  const i = db.incidents.find(x => x.id === id); if (!i) return;
  const e = eleveById(i.eleveId), conv = convocationsIncident(id)[0] || i.convocation || {};
  ecModal('Traiter l\'incident — ' + nomEleve(e), `<div class="alert-box ab-blue" style="margin-bottom:12px"><span>ℹ</span><span><strong>${esc(i.type)}</strong> le ${esc(fmtDate(i.date))} (signalé par ${esc(i.signalePar || '—')}) : ${esc(i.description || '')}</span></div>
    <div class="frow ec-frow"><div class="fg"><label class="fl">Sanction</label><select class="fs" id="ti-sanction">${SC.SANCTIONS.map(s => `<option${i.sanction === s ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></div><div class="fg"><label class="fl">Nombre de jours (exclusion, retenue)</label><input class="fi" type="number" min="0" id="ti-jours" value="${esc(i.jours || '')}"/></div></div>
    ${i.parentsInformes ? `<div class="sec-sub txt-green">Parents informés le ${esc(fmtDate(i.parentsInformes.le))} par ${esc(i.parentsInformes.par || '')}</div>` : champInformer(true, i.description)}
    <div class="sec-subtitle">Convoquer les parents <span>facultatif</span></div><div class="frow ec-frow"><div class="fg"><label class="fl">Date</label><input class="fi" type="date" id="ti-cdate" value="${esc(conv.date || '')}"/></div><div class="fg"><label class="fl">Heure</label><input class="fi" type="time" id="ti-cheure" value="${esc(conv.heure || '')}"/></div></div>`, async () => {
    const cdate = gv('ti-cdate'), heure = gv('ti-cheure'), informer = !i.parentsInformes && g('in-informer').checked, message = informer ? gv('in-msg').trim() : '';
    let convoc = null;
    const ok = await commitEcole(() => {
      const x = db.incidents.find(y => y.id === id);
      Object.assign(x, { sanction: gv('ti-sanction'), jours: Number(gv('ti-jours')) || 0, statut: 'Traité', traitePar: CU?.label, traiteLe: today() });
      if (informer) x.parentsInformes = parentsInformes(message);
      const existante = convocationsIncident(id)[0];
      if (cdate && existante) Object.assign(existante, { date: cdate, heure });
      else if (cdate) db.convocations.push(convoc = nouvelleConvocation({ cible: 'parent', eleveId: x.eleveId, date: cdate, heure, motif: x.type + (message || x.parentsInformes?.message ? ' : ' + (message || x.parentsInformes.message) : ''), incidentId: id }));
    }, 'Incident traité');
    if (!ok) return;
    closeM('m-ec');
    if (convoc) proposerEnvoiConvocation(convoc.id); else if (informer) proposerMessage(i);
  });
}
function supprimerIncident(id){ confirmDo('Supprimer cet incident ?', () => commitEcole(() => { db.incidents = db.incidents.filter(x => x.id !== id); }, 'Incident supprimé')); }
// Anciennes convocations, enregistrées dans l'incident lui-même.
function imprimerConvocation(id){ const i = db.incidents.find(x => x.id === id); imprimerLettreConvocation({ ...i.convocation, cible: 'parent', eleveId: i.eleveId, motif: i.type + (i.description ? ' : ' + i.description : '') }); }

/* ════════════════ EMPLOI DU TEMPS ════════════════ */
function renderEDT(changeVue){
  ensureEcole();
  const vue = gv('edt-vue') || 'classe';
  if (roleIs('professeur') && changeVue && !g('edt-vue').dataset.init){ g('edt-vue').value = 'prof'; g('edt-vue').dataset.init = '1'; return renderEDT(false); }
  sg('edt-cible-lbl', vue === 'classe' ? 'Classe' : 'Professeur');
  if (vue === 'classe') remplirSelect(g('edt-cible'), classesTriees().map(c => ({ value: c.id, label: c.nom })));
  else { const profs = roleIs('professeur') ? [{ id: CU.id, nom: CU.label }] : [...new Map([...PROFS.filter(p => p.role === 'professeur'), ...(db.emploiDuTemps || []).filter(c => c.profId).map(c => ({ id: c.profId, nom: c.profNom }))].map(p => [p.id, p])).values()]; remplirSelect(g('edt-cible'), profs.map(p => ({ value: p.id, label: p.nom || p.login }))); }
  const cible = gv('edt-cible');
  const cours = (db.emploiDuTemps || []).filter(c => vue === 'classe' ? c.classeId === cible : c.profId === cible);
  const edit = canVS() && vue === 'classe';
  const slots = creneaux();
  g('edt-grid').innerHTML = !cible ? '<div class="sec-empty">Rien à afficher</div>' : `<table class="edt"><thead><tr><th>Horaire</th>${[1, 2, 3, 4, 5, 6].map(j => `<th>${SC.JOURS[j]}</th>`).join('')}</tr></thead><tbody>${slots.map(s => { const [debut, fin] = s.split('-'); return `<tr><td class="edt-h">${esc(debut)}<br><span>${esc(fin)}</span></td>${[1, 2, 3, 4, 5, 6].map(j => { const c = cours.find(x => x.jour === j && x.debut === debut); const conflit = c && SC.conflitsCreneau(db.emploiDuTemps, c).length;
      return `<td class="edt-c${c ? ' full' : ''}${conflit ? ' conflit' : ''}${edit || (canVS() && c) ? ' edit' : ''}"${canVS() && c && !edit ? ` onclick="openCoursLibre('${esc(c.id)}')"` : ''}${edit ? ` onclick="openCours('${esc(cible)}',${j},'${esc(debut)}','${esc(fin)}')"` : ''}>${c ? `<strong>${esc(nomMatiere(c.matiereId))}</strong><span>${esc(vue === 'classe' ? (c.profNom || '') : nomClasse(c.classeId))}</span>${c.salle ? `<em>${esc(c.salle)}</em>` : ''}` : ''}</td>`; }).join('')}</tr>`; }).join('')}</tbody></table>` + horsHoraires(cours, slots, vue) + (cours.length ? bilanHeures(vue, cours) : '');
  // Téléphone : ceux qui consultent sans modifier voient un jour à la fois (la grille reste pour placer les cours).
  const parJour = cible && !canVS() ? edtParJour(cours, c => vue === 'classe' ? [nomMatiere(c.matiereId), [c.profNom, c.salle].filter(Boolean).join(' · ')] : [nomClasse(c.classeId), [nomMatiere(c.matiereId), c.salle].filter(Boolean).join(' · ')]) : '';
  g('edt-grid').classList.toggle('edt-avec-jours', !!parJour);
  if (g('edt-jours')) g('edt-jours').innerHTML = parJour;
}
/* Cours dont l'heure n'existe plus dans « Horaires des séances » : ils ne tiennent dans aucune case. */
function horsHoraires(cours, slots, vue){
  const l = cours.filter(c => !slots.some(s => s.split('-')[0] === c.debut)); if (!l.length) return '';
  return `<div class="sec-subtitle">Cours hors des horaires du tableau</div>${l.map(c => `<div class="ca-row"><span><strong>${esc(nomMatiere(c.matiereId))}</strong> · ${SC.JOURS[c.jour]} ${esc(c.debut)}–${esc(c.fin)} · ${esc(vue === 'classe' ? c.profNom || '' : nomClasse(c.classeId))}</span>${canVS() ? `<button class="btn btn-outline btn-xs" onclick="openCoursLibre('${esc(c.id)}')">Modifier</button>` : ''}</div>`).join('')}`;
}
/* Heures placées dans la semaine : par matière pour une classe, par classe pour un professeur. */
const heuresParSemaine = cours => cours.reduce((s, c) => s + SC.minutes(c.fin) - SC.minutes(c.debut), 0) / 60;
function bilanHeures(vue, cours){
  const m = new Map(), h = n => String(Math.round(n * 10) / 10).replace('.', ',') + ' h';
  cours.forEach(c => { const k = vue === 'classe' ? nomMatiere(c.matiereId) : nomClasse(c.classeId); m.set(k, [...(m.get(k) || []), c]); });
  const classe = vue === 'classe' && classeById(gv('edt-cible')), manque = classe ? SC.matieresClasse(db, classe).filter(x => !cours.some(c => c.matiereId === x.matiereId)).map(x => x.matiere.nom) : [];
  return `<div class="sec-subtitle">Heures par semaine : ${h(heuresParSemaine(cours))} en ${cours.length} séance(s)</div><div class="ev-publics">${[...m].sort((a, b) => b[1].length - a[1].length).map(([k, l]) => `<span class="badge b-blue">${esc(k)} : ${h(heuresParSemaine(l))}</span>`).join(' ')} ${manque.map(x => `<span class="badge b-amber">${esc(x)} : pas encore placé</span>`).join(' ')}</div>`;
}
/* Ajouter un cours, ou en déplacer un : classe, jour, heure, professeur et salle au choix. */
function openCoursLibre(id){
  if (gv('edt-annee')){ toast('Revenez à l\'année en cours pour modifier l\'emploi du temps', 'amber'); return; }
  const s0 = (creneaux()[0] || '07:30-08:25').split('-'), vue = gv('edt-vue');
  const c = (id && db.emploiDuTemps.find(x => x.id === id)) || { classeId: vue === 'classe' ? gv('edt-cible') : '', profId: vue === 'prof' ? gv('edt-cible') : '', jour: 1, debut: s0[0], fin: s0[1] };
  const profs = PROFS.filter(p => ['professeur', 'censeur'].includes(p.role));
  ecModal(id ? 'Modifier le cours' : 'Ajouter un cours', `<div class="frow ec-frow"><div class="fg"><label class="fl" for="cl-classe">Classe</label><select class="fs" id="cl-classe" onchange="majCoursLibre(true)">${classesTriees().map(x => `<option value="${esc(x.id)}"${x.id === c.classeId ? ' selected' : ''}>${esc(x.nom)}</option>`).join('')}</select></div><div class="fg"><label class="fl" for="cl-mat">Matière</label><select class="fs" id="cl-mat" data-choix="${esc(c.matiereId || '')}" onchange="majCoursLibre(true)"></select></div></div>
    <div class="frow ec-frow"><div class="fg"><label class="fl" for="cl-jour">Jour</label><select class="fs" id="cl-jour" onchange="verifierCoursLibre()">${[1, 2, 3, 4, 5, 6].map(j => `<option value="${j}"${j === c.jour ? ' selected' : ''}>${SC.JOURS[j]}</option>`).join('')}</select></div><div class="fg"><label class="fl" for="cl-seance">Séance</label><select class="fs" id="cl-seance" onchange="verifierCoursLibre()">${[...new Set([...creneaux(), c.debut + '-' + c.fin])].sort().map(s => `<option${s === c.debut + '-' + c.fin ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></div></div>
    <div class="frow ec-frow"><div class="fg"><label class="fl" for="cl-prof">Professeur</label><select class="fs" id="cl-prof" onchange="verifierCoursLibre()"><option value="">—</option>${profs.map(p => `<option value="${esc(p.id)}"${p.id === c.profId ? ' selected' : ''}>${esc(p.nom || p.login)}</option>`).join('')}${c.profId && !profs.some(p => p.id === c.profId) ? `<option value="${esc(c.profId)}" selected>${esc(c.profNom || 'Professeur')}</option>` : ''}</select></div><div class="fg"><label class="fl" for="cl-salle">Salle</label><input class="fi" id="cl-salle" value="${esc(c.salle || '')}" oninput="verifierCoursLibre()"/></div></div>
    <input type="hidden" id="cl-id" value="${esc(id || nid('ED'))}"/><div id="cl-conflit"></div>${id ? `<button class="btn btn-outline btn-xs" style="margin-top:10px" onclick="retirerCours('${esc(id)}')">Retirer ce cours</button>` : ''}`, async () => {
    const x = lireCoursLibre(); if (!x.matiereId){ toast('Choisissez la matière', 'red'); return; }
    if (conflitsCoursLibre(x).length && !confirm('Ce cours tombe en même temps qu\'un autre. Enregistrer quand même ?')) return;
    if (await commitEcole(() => { db.emploiDuTemps = [...db.emploiDuTemps.filter(y => y.id !== x.id), x]; }, 'Cours enregistré')) closeM('m-ec');
  });
  majCoursLibre(!id && !c.profId);
}
async function retirerCours(id){ if (await commitEcole(() => { db.emploiDuTemps = db.emploiDuTemps.filter(x => x.id !== id); }, 'Cours retiré')) closeM('m-ec'); }
const siteClasse = id => classeById(id)?.site || '';
const conflitsCoursLibre = x => SC.conflitsCreneau(db.emploiDuTemps.filter(y => y.id !== x.id), x, siteClasse);
// Même professeur sur un autre site juste avant ou juste après : on le signale, sans bloquer.
function alerteTrajet(liste, c, profNom){
  const l = SC.enchainementsSites(liste, c, siteClasse);
  return l.length ? `<div class="alert-box ab-amber" style="margin-top:8px"><span>🚶</span><span>${l.map(({ cours: y, ecart, avant }) => `${esc(profNom || y.profNom || 'Le professeur')} a cours en ${esc(nomClasse(y.classeId))} (site ${esc(siteClasse(y.classeId))}) ${avant ? 'jusqu\'à ' + esc(y.fin) : 'dès ' + esc(y.debut)} : ${ecart ? ecart + ' min' : 'aucun temps'} pour se déplacer jusqu'au site ${esc(siteClasse(c.classeId))}.`).join('<br>')}</span></div>` : '';
}
function lireCoursLibre(){
  const [debut, fin] = gv('cl-seance').split('-'), profId = gv('cl-prof');
  return { id: gv('cl-id'), classeId: gv('cl-classe'), jour: Number(gv('cl-jour')), debut, fin, matiereId: gv('cl-mat'), profId, profNom: profId ? g('cl-prof').selectedOptions[0].textContent : '', salle: gv('cl-salle').trim() };
}
function majCoursLibre(profAuto){
  const classe = classeById(gv('cl-classe')), s = g('cl-mat');
  remplirSelect(s, SC.matieresClasse(db, classe).map(m => ({ value: m.matiereId, label: m.matiere.nom })), s.value || s.dataset.choix);
  const a = SC.profDe(db, gv('cl-classe'), gv('cl-mat')); if (profAuto && a) g('cl-prof').value = a.profId;
  if (!gv('cl-salle')) g('cl-salle').value = classe?.salle || '';
  verifierCoursLibre();
}
function verifierCoursLibre(){
  const x = lireCoursLibre(), l = conflitsCoursLibre(x), trajet = x.matiereId ? alerteTrajet(db.emploiDuTemps.filter(y => y.id !== x.id), x, x.profNom) : '';
  g('cl-conflit').innerHTML = (l.length ? `<div class="alert-box ab-amber" style="margin-top:8px"><span>⚠</span><span>Déjà occupé à ce moment : ${l.map(y => esc(nomMatiere(y.matiereId)) + ' en ' + esc(nomClasse(y.classeId)) + (y.profNom ? ' avec ' + esc(y.profNom) : '')).join(' ; ')}.</span></div>` : x.matiereId && !trajet ? '<div class="alert-box ab-green" style="margin-top:8px"><span>✓</span><span>La classe, le professeur et la salle sont libres à cette heure.</span></div>' : '') + trajet;
}
function openCours(classeId, jour, debut, fin){
  const classe = classeById(classeId), c = db.emploiDuTemps.find(x => x.classeId === classeId && x.jour === jour && x.debut === debut);
  const matieres = SC.matieresClasse(db, classe);
  const profs = PROFS.filter(p => ['professeur', 'censeur'].includes(p.role));
  ecModal(classe.nom + ' — ' + SC.JOURS[jour] + ' ' + debut + '–' + fin, `<div class="fg"><label class="fl">Matière</label><select class="fs" id="co-mat" onchange="const a=SCOLAIRE.profDe(db,'${esc(classeId)}',this.value);if(a)g('co-prof').value=a.profId;verifierCours('${esc(classeId)}',${jour},'${esc(debut)}','${esc(fin)}')"><option value="">— Pas de cours —</option>${matieres.map(m => `<option value="${esc(m.matiereId)}"${c?.matiereId === m.matiereId ? ' selected' : ''}>${esc(m.matiere.nom)}</option>`).join('')}</select></div>
    <div class="frow ec-frow"><div class="fg"><label class="fl">Professeur</label><select class="fs" id="co-prof" onchange="verifierCours('${esc(classeId)}',${jour},'${esc(debut)}','${esc(fin)}')"><option value="">—</option>${profs.map(p => `<option value="${esc(p.id)}"${c?.profId === p.id ? ' selected' : ''}>${esc(p.nom || p.login)}</option>`).join('')}${c?.profId && !profs.some(p => p.id === c.profId) ? `<option value="${esc(c.profId)}" selected>${esc(c.profNom)}</option>` : ''}</select></div><div class="fg"><label class="fl">Salle</label><input class="fi" id="co-salle" value="${esc(c?.salle ?? classe.salle ?? '')}" oninput="verifierCours('${esc(classeId)}',${jour},'${esc(debut)}','${esc(fin)}')"/></div></div><div id="co-conflit"></div>`, async () => {
    const matiereId = gv('co-mat');
    const ok = await commitEcole(() => {
      db.emploiDuTemps = db.emploiDuTemps.filter(x => !(x.classeId === classeId && x.jour === jour && x.debut === debut));
      if (matiereId){ const p = PROFS.find(x => x.id === gv('co-prof')); db.emploiDuTemps.push({ id: c?.id || nid('ED'), classeId, jour, debut, fin, matiereId, profId: gv('co-prof') || '', profNom: p?.nom || p?.login || (gv('co-prof') === c?.profId ? c.profNom : ''), salle: gv('co-salle').trim() }); }
    }, matiereId ? 'Cours enregistré' : 'Créneau libéré');
    if (ok) closeM('m-ec');
  });
  verifierCours(classeId, jour, debut, fin);
}
function verifierCours(classeId, jour, debut, fin){
  const box = g('co-conflit'); if (!box) return;
  const c = { id: db.emploiDuTemps.find(x => x.classeId === classeId && x.jour === jour && x.debut === debut)?.id || 'nouveau', classeId, jour, debut, fin, profId: gv('co-prof'), salle: gv('co-salle').trim() };
  const autres = db.emploiDuTemps.filter(x => !(x.classeId === classeId && x.jour === jour && x.debut === debut));
  const conflits = gv('co-mat') ? SC.conflitsCreneau(autres, c, siteClasse) : [];
  box.innerHTML = (conflits.length ? `<div class="alert-box ab-amber" style="margin-top:8px"><span>⚠</span><span>Déjà occupé à ce moment : ${conflits.map(x => esc(nomMatiere(x.matiereId)) + ' en ' + esc(nomClasse(x.classeId)) + (x.profNom ? ' avec ' + esc(x.profNom) : '') + (x.salle ? ' (' + esc(x.salle) + ')' : '')).join(' ; ')}.</span></div>` : '') + (gv('co-mat') ? alerteTrajet(autres, c, g('co-prof')?.selectedOptions[0]?.textContent) : '');
}
function openCreneaux(){
  ecModal('Horaires des séances', `<div class="sec-sub" style="margin-bottom:8px">Une séance par ligne, au format 07:30-08:25.</div><textarea class="fi" rows="10" id="cr-liste">${esc(creneaux().join('\n'))}</textarea>`, async () => {
    const liste = gv('cr-liste').split('\n').map(l => l.trim()).filter(Boolean);
    if (liste.some(l => !/^\d{2}:\d{2}-\d{2}:\d{2}$/.test(l))){ toast('Format attendu : 07:30-08:25', 'red'); return; }
    const ok = await commitEcole(() => { db.reglagesEcole = { ...db.reglagesEcole, creneaux: liste.sort() }; }, 'Horaires enregistrés');
    if (ok) closeM('m-ec');
  });
}
function imprimerEDT(){
  const vue = gv('edt-vue'), cible = gv('edt-cible'); if (!cible) return;
  const titre = vue === 'classe' ? 'Classe de ' + nomClasse(cible) : 'Professeur : ' + (g('edt-cible').selectedOptions[0]?.textContent || '');
  imprimer('Emploi du temps — ' + titre, `<h2 class="doc-title">EMPLOI DU TEMPS — ${esc(titre.toUpperCase())}</h2>${g('edt-grid').innerHTML}`, { paysage: true });
}
function updateVSBadges(){
  const b = g('badge-incidents'); if (!b) return;
  const n = canVS() ? (db.incidents || []).filter(i => i.statut === 'Signalé').length : 0;
  b.hidden = !n; b.textContent = String(n);
}
const _vieBadges = updateEcoleBadges;
window.updateEcoleBadges = function(){ _vieBadges(); updateVSBadges(); };
