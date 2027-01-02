'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — COMMUNICATION ET ESPACE PROFESSEUR
   Pièces jointes, convocations, notifications, demandes des familles, accès des
   élèves, et l'espace du professeur : emploi du temps, cours, devoirs, cahier de textes.
════════════════════════════════════════════ */
const canCom = () => roleIs('admin', 'censeur', 'secretaire');
Object.assign(PAGE_TITLES, { communication: 'Convocations & notifications', espace: 'Mon espace' });
Object.assign(PAGE_RENDERERS, { communication: () => switchComTab(comTab), espace: () => switchProfTab(profTab) });

/* ════════════════ PIÈCES JOINTES ════════════════ */
const TYPES_FICHIERS = '.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.epub,.txt';
const TAILLE_MAX = 10 * 1024 * 1024;
function lireFichier(file){
  return new Promise((resolve, reject) => {
    if (file.size > TAILLE_MAX) return reject(new Error('Fichier trop lourd : 10 Mo au maximum'));
    const r = new FileReader(); r.onload = () => resolve({ nom: file.name, data: r.result }); r.onerror = () => reject(new Error('Fichier illisible')); r.readAsDataURL(file);
  });
}
// Envoie le fichier choisi dans un champ ; null si rien n'est choisi.
async function envoyerFichier(input, contexte){
  const file = input?.files?.[0]; if (!file) return null;
  return (await apiCall('POST', '/ecole/fichiers', { ...(await lireFichier(file)), contexte })).fichier;
}
async function ouvrirFichier(id, nom){
  const affichable = /\.(pdf|png|jpe?g|webp)$/i.test(nom), fenetre = affichable ? window.open('', '_blank') : null;
  try {
    const r = await fetch('/api/ecole/fichiers/' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + API_TOKEN } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Document indisponible');
    const url = URL.createObjectURL(await r.blob());
    if (fenetre) fenetre.location = url; else { const a = document.createElement('a'); a.href = url; a.download = nom; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { fenetre?.close(); toast(e.message, 'red'); }
}
const taille = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round((n || 0) / 1024)) + ' Ko';

/* ════════════════ COMMUNICATION ════════════════ */
let comTab = 'convocations', lecturesCom = {}, demandesCom = [];
function switchComTab(tab){
  comTab = tab; ensureEcole();
  ['convocations', 'notifications', 'demandes'].forEach(t => { g('cm-tab-' + t)?.classList.toggle('on', t === tab); g('cm-pane-' + t).style.display = t === tab ? '' : 'none'; });
  ({ convocations: renderConvocations, notifications: renderNotifications, demandes: renderDemandes })[tab]();
  if (tab === 'demandes') chargerDemandes();
  else apiCall('GET', '/ecole/lectures').then(r => { const neuf = JSON.stringify(r.lectures) !== JSON.stringify(lecturesCom); lecturesCom = r.lectures; if (neuf && comTab === tab) (tab === 'convocations' ? renderConvocations : renderNotifications)(); }).catch(() => {});
}
const lu = id => { const l = lecturesCom[id]; return l ? `<span class="badge b-green" title="Première lecture le ${esc(l.premiere)}">Lu${l.nombre > 1 ? ' × ' + l.nombre : ''}</span>` : '<span class="badge b-gray">Pas encore lu</span>'; };

/* ── Choix d'un élève dans une fenêtre ── */
function choixEleve(prefixe, eleveId){
  const e = eleveById(eleveId);
  if (e) return `<div class="alert-box ab-blue" style="margin-bottom:12px"><span>👤</span><span><strong>${esc(nomEleve(e))}</strong> — ${esc(nomClasse(e.classeId))}</span></div><input type="hidden" id="${prefixe}-eleve" value="${esc(e.id)}"/>`;
  return `<div class="frow ec-frow"><div class="fg"><label class="fl">Classe</label><select class="fs" id="${prefixe}-classe" onchange="majChoixEleve('${prefixe}')">${classesTriees().map(c => `<option value="${esc(c.id)}">${esc(c.nom)}</option>`).join('')}</select></div><div class="fg"><label class="fl">Élève *</label><select class="fs" id="${prefixe}-eleve"></select></div></div>`;
}
const majChoixEleve = prefixe => { if (g(prefixe + '-classe')) remplirSelect(g(prefixe + '-eleve'), elevesClasse(gv(prefixe + '-classe')).map(e => ({ value: e.id, label: nomEleve(e) }))); };

/* ── Convocations ── */
const nouvelleConvocation = c => ({ id: nid('CV'), classeId: eleveById(c.eleveId)?.classeId || '', heure: '', lieu: '', motif: '', statut: 'Envoyée', creeLe: today(), par: CU?.label || '', parId: CU?.id, ...c });
function renderConvocations(){
  const q = (gv('cv-q') || '').toLocaleLowerCase('fr'), statut = gv('cv-statut');
  const toutes = db.convocations || [], avenir = toutes.filter(c => c.statut === 'Envoyée' && c.date >= today());
  g('cv-totaux').innerHTML = `<div class="ec-total main"><span>Rendez-vous à venir</span><strong>${avenir.length}</strong></div><div class="ec-total"><span>À confirmer (date passée)</span><strong>${toutes.filter(c => c.statut === 'Envoyée' && c.date < today()).length}</strong></div><div class="ec-total"><span>Honorées</span><strong>${toutes.filter(c => c.statut === 'Honorée').length}</strong></div><div class="ec-total"><span>Absents</span><strong>${toutes.filter(c => c.statut === 'Absent').length}</strong></div>`;
  const rows = toutes.filter(c => (!statut || c.statut === statut) && (!q || (nomEleve(eleveById(c.eleveId)) + ' ' + c.motif).toLocaleLowerCase('fr').includes(q))).sort((a, b) => b.date.localeCompare(a.date)).map(c => {
    const id = esc(c.id), badge = { 'Envoyée': 'b-blue', 'Honorée': 'b-green', Absent: 'b-red', 'Annulée': 'b-gray' }[c.statut];
    return `<tr><td class="bold">${esc(fmtDate(c.date))}<div class="sec-sub">${esc(c.heure || '')} ${esc(c.lieu || '')}</div></td><td>${c.cible === 'parent' ? '<span class="badge b-purple">Parent</span>' : '<span class="badge b-amber">Élève</span>'}</td><td class="bold">${esc(nomEleve(eleveById(c.eleveId)))}<div class="sec-sub">${esc(nomClasse(c.classeId))}</div></td><td>${esc(c.motif || '')}<div class="sec-sub">Envoyée le ${esc(fmtDate(c.creeLe))} par ${esc(c.par || '')}</div></td><td><span class="badge ${badge}">${esc(c.statut)}</span> ${c.statut === 'Envoyée' ? lu('CONV-' + c.id) : ''}</td>
      <td><div style="display:flex;gap:5px;flex-wrap:wrap">${c.statut === 'Envoyée' ? `<button class="btn btn-green btn-xs" onclick="statutConvocation('${id}','Honorée')">Venu</button><button class="btn btn-outline btn-xs" onclick="statutConvocation('${id}','Absent')">Absent</button><button class="btn btn-outline btn-xs" onclick="openConvocation({id:'${id}'})">${icon('edit')}</button>` : ''}<button class="btn btn-outline btn-xs" onclick="imprimerLettreConvocation(db.convocations.find(c=>c.id==='${id}'))">${icon('printer')} Lettre</button>${c.statut === 'Envoyée' ? `<button class="btn btn-outline btn-xs" onclick="proposerEnvoiConvocation('${id}')">${icon('send')}</button><button class="btn btn-danger btn-xs" title="Annuler" onclick="confirmDo('Annuler cette convocation ?',()=>statutConvocation('${id}','Annulée'))">×</button>` : ''}</div></td></tr>`;
  });
  renderPaginatedTable('t-convocations', rows, 'Aucune convocation', 6);
}
const statutConvocation = (id, statut) => commitEcole(() => { db.convocations.find(c => c.id === id).statut = statut; }, 'Convocation : ' + statut.toLowerCase());
function openConvocation({ id, eleveId, cible = 'parent', incidentId, motif = '' } = {}){
  const c = id ? db.convocations.find(x => x.id === id) : { eleveId, cible, incidentId, motif, date: EC.addDays(today(), 2), heure: '10:00', lieu: 'Direction de l\'école' };
  ecModal(id ? 'Modifier la convocation' : 'Nouvelle convocation', `${choixEleve('cv', c.eleveId)}
    <div class="sec-subtitle" style="margin-top:0">Qui est convoqué ?</div><div class="choix"><label class="sec-check"><input type="radio" name="cv-cible" value="parent"${c.cible === 'parent' ? ' checked' : ''} onchange="g('cv-aussi').style.display='none'"/> Le parent</label><label class="sec-check"><input type="radio" name="cv-cible" value="eleve"${c.cible === 'eleve' ? ' checked' : ''} onchange="g('cv-aussi').style.display=''"/> L'élève</label><label class="sec-check" id="cv-aussi" style="${c.cible === 'eleve' ? '' : 'display:none'}"><input type="checkbox" id="cv-informer"${c.parentsInformes ? ' checked' : ''}/> Prévenir aussi ses parents</label></div>
    <div class="frow ec-frow" style="margin-top:12px"><div class="fg"><label class="fl">Date *</label><input class="fi" type="date" id="cv-date" value="${esc(c.date || '')}"/></div><div class="fg"><label class="fl">Heure</label><input class="fi" type="time" id="cv-heure" value="${esc(c.heure || '')}"/></div><div class="fg"><label class="fl">Lieu</label><input class="fi" id="cv-lieu" value="${esc(c.lieu || '')}"/></div></div>
    <div class="fg"><label class="fl">Motif *</label><textarea class="fi" rows="2" id="cv-motif" placeholder="Résultats, absences, comportement, félicitations…">${esc(c.motif || '')}</textarea></div>`, async () => {
    const data = { eleveId: gv('cv-eleve'), cible: document.querySelector('input[name=cv-cible]:checked').value, date: gv('cv-date'), heure: gv('cv-heure'), lieu: gv('cv-lieu').trim(), motif: gv('cv-motif').trim() };
    if (!data.eleveId || !data.date || !data.motif){ toast('Élève, date et motif requis', 'red'); return; }
    if (!id && data.date < today()){ toast('La date du rendez-vous est passée', 'red'); return; }
    if (data.cible === 'eleve') data.parentsInformes = g('cv-informer').checked;
    if (c.incidentId) data.incidentId = c.incidentId;
    const conv = id ? null : nouvelleConvocation(data);
    const ok = await commitEcole(() => { if (id) Object.assign(db.convocations.find(x => x.id === id), data); else db.convocations.push(conv); }, 'Convocation envoyée dans l\'espace ' + (data.cible === 'parent' ? 'parents' : 'élève'));
    if (!ok) return;
    closeM('m-ec'); if (!id) proposerEnvoiConvocation(conv.id);
  }, id ? 'Enregistrer' : 'Convoquer');
  majChoixEleve('cv');
}
function proposerEnvoiConvocation(id){
  const c = db.convocations.find(x => x.id === id), e = eleveById(c?.eleveId), p = parentPrincipal(e); if (!e) return;
  const msg = EC.remplir(db.reglagesEcole.modeles?.convocation || EC.MODELES_MESSAGES.convocation, { parent: p?.nom || 'Madame, Monsieur', eleve: e.prenom + ' ' + e.nom, classe: nomClasse(e.classeId), ecole: db.settings.nom, date: fmtDate(c.date) + (c.heure ? ' à ' + c.heure : '') });
  const versParent = c.cible === 'parent' || c.parentsInformes;
  ecModal('Convocation enregistrée', `<p>Elle apparaît dans l'espace ${c.cible === 'parent' ? 'parents' : 'élève'}. Vous pouvez aussi imprimer la lettre${versParent && p?.tel && c.cible === 'parent' ? ' ou écrire à ' + esc(p.nom || '') + ' (' + esc(p.tel) + ')' : ''} :</p>${c.cible === 'parent' && p?.tel ? `<div class="alert-box ab-blue" style="margin:10px 0"><span>✉</span><span>${esc(msg)}</span></div>` : ''}<div style="display:flex;gap:8px;margin-top:10px">${c.cible === 'parent' && p?.tel ? boutonsMessage(p.tel, msg) : ''}<button class="btn btn-outline btn-xs" onclick="imprimerLettreConvocation(db.convocations.find(c=>c.id==='${esc(id)}'))">${icon('printer')} Imprimer la lettre</button></div>`, () => closeM('m-ec'), 'Fermer');
}
function imprimerLettreConvocation(c){
  const e = eleveById(c.eleveId), p = parentPrincipal(e), st = db.settings || {}, parent = c.cible === 'parent';
  imprimer('Convocation — ' + nomEleve(e), `<h2 class="doc-title">CONVOCATION</h2><div class="cert"><p>${esc(st.ville || 'Pointe-Noire')}, le ${esc(fmtDate(c.creeLe || today()))}</p>
    <p>À l'attention de <strong>${esc(parent ? p?.nom || 'Madame, Monsieur le parent' : nomEleve(e))}</strong>${parent ? `, parent de l'élève <strong>${esc(nomEleve(e))}</strong>` : ''}, classe de <strong>${esc(nomClasse(e?.classeId))}</strong>.</p>
    <p>Vous êtes prié(e) de vous présenter le <strong>${esc(fmtDate(c.date))}</strong>${c.heure ? ' à <strong>' + esc(c.heure) + '</strong>' : ''}${c.lieu ? ' (' + esc(c.lieu) + ')' : ' à la direction de l\'établissement'}.</p><p>Motif : <strong>${esc(c.motif || '')}</strong></p><p>Comptant sur votre présence.</p><div class="sign"><div style="border:0"></div><div>La Direction</div></div></div>`);
}

/* ── Notifications ── */
const destinatairesNotif = n => n.eleveId ? nomEleve(eleveById(n.eleveId)) + ' (' + nomClasse(eleveById(n.eleveId)?.classeId) + ')' : libelleClasses(n.classeIds);
function renderNotifications(){
  g('cm-notifs').innerHTML = (db.notifications || []).slice().sort((a, b) => b.date.localeCompare(a.date)).map(n => `<div class="ca-row"><div><strong>${esc(n.titre)}</strong><div class="sec-sub" style="white-space:pre-line">${esc(n.texte || '')}</div>${n.fichier ? `<button class="btn btn-outline btn-xs" style="margin-top:5px" onclick="ouvrirFichier('${esc(n.fichier.id)}','${esc(n.fichier.nom)}')">${icon('clip')} ${esc(n.fichier.nom)} · ${taille(n.fichier.taille)}</button>` : ''}<div class="ev-publics">${(n.publics || []).map(p => `<span class="badge b-blue">${esc(EC.PUBLICS[p] || p)}</span>`).join('')}<span class="sec-sub">${esc(destinatairesNotif(n))} · par ${esc(n.par || '')}</span>${lu(n.id)}</div></div><div class="ca-r"><strong>${esc(fmtDate(n.date))}</strong><button class="btn btn-danger btn-xs" title="Retirer" onclick="confirmDo('Retirer cette notification des espaces parents et élèves ?',()=>commitEcole(()=>{db.notifications=db.notifications.filter(n=>n.id!=='${esc(n.id)}')},'Notification retirée'))">×</button></div></div>`).join('') || '<div class="sec-empty">Aucune communication envoyée</div>';
}
function openNotification({ eleveId } = {}){
  const e = eleveById(eleveId), publics = e ? ['parents', 'eleves'] : ['parents', 'eleves', 'professeurs'];
  const cible = e ? choixEleve('no', eleveId) + `<div class="sec-subtitle">Pour qui ?</div><div class="choix" id="no-publics">${publics.map(p => `<label class="sec-check"><input type="checkbox" value="${p}" checked/> ${p === 'parents' ? 'Ses parents' : 'L\'élève'}</label>`).join('')}</div>` : choixPublics('no', {}, publics);
  ecModal(e ? 'Notifier ' + nomEleve(e) : 'Nouvelle communication', `<div class="fg"><label class="fl" for="no-titre">Titre *</label><input class="fi" id="no-titre" placeholder="Réunion, sortie, matériel à apporter…"/></div><div class="fg"><label class="fl" for="no-texte">Message (facultatif si vous joignez un document)</label><textarea class="fi" rows="4" id="no-texte"></textarea></div><div class="fg"><label class="fl" for="no-fichier">Document à joindre : PDF, image, Word… (10 Mo au maximum)</label><input class="fi" type="file" id="no-fichier" accept="${TYPES_FICHIERS}"/></div>${cible}<label class="sec-check" style="margin-top:12px"><input type="checkbox" id="no-sms"/> Urgent : envoyer aussi par SMS / WhatsApp aux parents</label><div class="sec-sub">Seulement si les alertes sont activées dans « Sécurité &amp; services ». Un message payant par famille.</div>`, async () => {
    const titre = gv('no-titre').trim(), texte = gv('no-texte').trim(), p = coches('no-publics');
    if (!titre || !p.length || (!texte && !g('no-fichier').files.length)){ toast('Écrivez un titre, puis un message ou joignez un document, et choisissez les destinataires', 'red'); return; }
    const btn = g('ec-ok'); btn.disabled = true; let fichier = null;
    try { fichier = await envoyerFichier(g('no-fichier'), 'ressource'); } catch (err) { toast(err.message, 'red'); return; } finally { btn.disabled = false; }
    const n = { id: nid('NO'), type: 'information', date: today(), titre, texte, publics: p, classeIds: e ? [] : coches('no-classes'), par: CU?.label || '' }; if (fichier) n.fichier = fichier; if (e) n.eleveId = e.id; if (g('no-sms').checked && p.includes('parents')) n.sms = true;
    if (await commitEcole(() => db.notifications.push(n), 'Communication envoyée')) closeM('m-ec');
  }, 'Envoyer');
}

/* ── Demandes envoyées par les familles ── */
const TYPES_DEMANDE = { message: 'Message', rendezvous: 'Demande de rendez-vous', justificatif: 'Justificatif d\'absence', reponse: 'Réponse à une convocation', absence: 'Absence annoncée par la famille' };
const periodeAbsence = d => { const [du, au] = String(d.ref_id || '').split('|'); return du ? (au && au !== du ? 'Du ' + fmtDate(du) + ' au ' + fmtDate(au) : 'Le ' + fmtDate(du)) : ''; };
async function chargerDemandes(){ try { demandesCom = (await apiCall('GET', '/ecole/demandes')).demandes || []; renderDemandes(); } catch (e) { toast(e.message, 'red'); } }
function renderDemandes(){
  const f = gv('dm-filtre');
  g('cm-demandes').innerHTML = demandesCom.filter(d => !f || d.statut === f).map(d => {
    const e = eleveById(d.eleve_id), a = d.type === 'justificatif' && db.absences.find(x => x.id === d.ref_id), c = d.type === 'reponse' && db.convocations.find(x => x.id === d.ref_id), nouveau = d.statut !== 'Traité', id = esc(d.id);
    return `<div class="ca-row"><div style="flex:1"><span class="badge ${nouveau ? 'b-amber' : 'b-green'}">${nouveau ? 'À traiter' : 'Traité'}</span> <strong>${esc(TYPES_DEMANDE[d.type] || d.type)}</strong> — ${esc(d.auteur_nom || 'Parent')}, pour ${esc(nomEleve(e))} (${esc(nomClasse(e?.classeId))})
      ${a ? `<div class="sec-sub">Absence du ${esc(fmtDate(a.date))} ${esc(a.seance || '')}${a.justifie ? ' · déjà justifiée' : ''}</div>` : ''}${c ? `<div class="sec-sub">Rendez-vous du ${esc(fmtDate(c.date))} ${esc(c.heure || '')} : ${esc(c.motif)}</div>` : ''}${d.type === 'absence' ? `<div class="sec-sub"><strong>${esc(periodeAbsence(d))}</strong></div>` : ''}<div style="margin:4px 0;font-size:13px;white-space:pre-line">${esc(d.texte || '')}</div>${d.reponse ? `<div class="sec-sub">Réponse de ${esc(d.traite_par || '')} : ${esc(d.reponse)}</div>` : ''}</div>
      <div class="ca-r"><span class="sec-sub">${esc(new Date(String(d.cree_le).replace(' ', 'T') + 'Z').toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' }))}</span>${d.fichier_id ? `<button class="btn btn-outline btn-xs" onclick="ouvrirFichier('${esc(d.fichier_id)}','${esc(d.fichier_nom)}')">${icon('clip')} ${esc(d.fichier_nom)}</button>` : ''}${nouveau ? `${a ? `<button class="btn btn-green btn-xs" onclick="accepterJustificatif('${id}')">Accepter le justificatif</button>` : ''}<button class="btn btn-outline btn-xs" onclick="repondreDemande('${id}')">${a ? 'Refuser / répondre' : 'Répondre'}</button>${d.type === 'rendezvous' && e ? `<button class="btn btn-outline btn-xs" onclick="openConvocation({eleveId:'${esc(e.id)}',cible:'parent'})">Fixer le rendez-vous</button>` : ''}` : ''}</div></div>`;
  }).join('') || '<div class="sec-empty">Aucune demande des familles</div>';
}
async function cloreDemande(id, reponse){ await apiCall('PATCH', '/ecole/demandes/' + encodeURIComponent(id), { reponse }); demandesNouvelles = Math.max(0, demandesNouvelles - 1); updateEcoleBadges(); await chargerDemandes(); }
async function accepterJustificatif(id){
  const d = demandesCom.find(x => x.id === id);
  const ok = await commitEcole(() => { const a = db.absences.find(x => x.id === d.ref_id); a.justifie = true; a.motif = (d.texte || '').slice(0, 200) || 'Justificatif fourni par les parents'; if (d.fichier_id) a.fichier = { id: d.fichier_id, nom: d.fichier_nom, type: d.fichier_type, taille: d.fichier_taille }; }, 'Absence justifiée');
  if (ok) try { await cloreDemande(id, 'Justificatif accepté.'); } catch (e) { toast(e.message, 'red'); }
}
function repondreDemande(id){
  ecModal('Répondre à la famille', '<div class="fg"><label class="fl">Réponse (visible dans l\'espace parents)</label><textarea class="fi" rows="3" id="rd-texte"></textarea></div>', async () => {
    const t = gv('rd-texte').trim(); if (!t){ toast('Écrivez une réponse', 'red'); return; }
    try { await cloreDemande(id, t); closeM('m-ec'); toast('Réponse envoyée', 'green'); } catch (e) { toast(e.message, 'red'); }
  }, 'Répondre');
}

/* ── Accès des élèves ── */
const codeEleve = id => db.codesEleves?.[id]?.code;
const adresseEleves = () => origineReseau() + '/eleves';
const creerCodesEleves = (ids, msg) => commitEcole(() => { const c = { ...db.codesEleves }; ids.forEach(id => c[id] = { code: codeAleatoire(6), creeLe: today() }); db.codesEleves = c; }, msg);
async function openCodeEleve(id){
  const e = eleveById(id);
  if (!codeEleve(id) && !((await assurerCodeEcole()) && (await creerCodesEleves([id])))) return;
  ecModal('Accès à l\'espace élève — ' + nomEleve(e), `<div class="ctd-grid" style="grid-template-columns:1fr 1fr"><div class="ctd-box"><span>Adresse</span><strong>${esc(adresseEleves())}</strong></div><div class="ctd-box"><span>Code école</span><strong>${esc(db.reglagesEcole.codeEcole)}</strong></div><div class="ctd-box"><span>Matricule</span><strong>${esc(e.matricule)}</strong></div><div class="ctd-box"><span>Code élève</span><strong class="ep-code">${esc(codeEleve(id))}</strong></div></div><div style="display:flex;gap:8px;margin-top:12px"><button class="btn btn-outline btn-sm" onclick="imprimerCodesEleves(['${esc(id)}'])">${icon('printer')} Imprimer</button><button class="btn btn-outline btn-sm" onclick="creerCodesEleves(['${esc(id)}'],'Nouveau code créé').then(ok=>ok&&openCodeEleve('${esc(id)}'))">Nouveau code</button></div>`, () => closeM('m-ec'), 'Fermer');
}
function renderCodesEleves(){
  // L'espace élève est ouvert de la 4e à la Terminale.
  remplirSelect(g('ce-classe'), classesTriees().filter(c => EC.niveauEspaceEleve(c.niveau)).map(c => ({ value: c.id, label: c.nom })));
  const l = elevesClasse(gv('ce-classe'));
  sg('ce-etat', l.filter(e => codeEleve(e.id)).length + ' code(s) créé(s) sur ' + l.length + ' élève(s) · adresse : ' + adresseEleves());
}
async function genererCodesClasse(){
  const manquants = elevesClasse(gv('ce-classe')).filter(e => !codeEleve(e.id)).map(e => e.id);
  if (!manquants.length){ toast('Tous les élèves de la classe ont déjà un code', 'amber'); return; }
  if (await assurerCodeEcole()){ await creerCodesEleves(manquants, manquants.length + ' code(s) créé(s)'); }
}
function imprimerCodesEleves(ids){
  const liste = (ids ? ids.map(eleveById) : elevesClasse(gv('ce-classe'))).filter(e => e && codeEleve(e.id) && EC.espaceEleve(db, e));
  if (!liste.length){ toast('Aucun code à imprimer : créez d\'abord les codes', 'amber'); return; }
  imprimer('Codes d\'accès des élèves', `<div class="codes">${liste.map(e => `<div class="code-card"><div class="code-h">${esc(db.settings.nom)} — Espace élève</div><div>Élève : <strong>${esc(nomEleve(e))}</strong> (${esc(nomClasse(e.classeId))})</div><div class="code-grid"><span>Adresse</span><strong>${esc(adresseEleves())}</strong><span>Code école</span><strong>${esc(db.reglagesEcole.codeEcole || '')}</strong><span>Matricule</span><strong>${esc(e.matricule)}</strong><span>Code</span><strong class="code-big">${esc(codeEleve(e.id))}</strong></div><div class="code-f">Garde ce code pour toi. En cas de perte, demande un nouveau code au secrétariat.</div></div>`).join('')}</div>`, { sansEntete: true });
}
const _espaceParents = window.renderParents;
window.renderParents = function(init){ _espaceParents(init); renderCodesEleves(); };

/* ════════════════ ESPACE PROFESSEUR ════════════════ */
let profTab = 'accueil', copiesProf = {};
const chargerCopies = () => apiCall('GET', '/ecole/copies').then(r => { const neuf = JSON.stringify(r.copies) !== JSON.stringify(copiesProf); copiesProf = r.copies; if (neuf && document.querySelector('#page-espace.on')) ({ accueil: renderProfAccueil, ressources: renderRessources })[profTab]?.(); }).catch(() => {});
const mesCours = () => (db.emploiDuTemps || []).filter(c => c.profId === CU?.id);
const mesRessources = () => (db.ressources || []).filter(r => r.profId === CU?.id);
const heuresSemaine = cours => cours.reduce((s, c) => s + SC.minutes(c.fin) - SC.minutes(c.debut), 0) / 60;
const fmtHeures = h => String(Math.round(h * 10) / 10).replace('.', ',') + ' h';
function prochainJourDeClasse(){ let d = today(); for (let i = 0; i < 40; i++){ if (mesCours().some(c => c.jour === jourSemaine(d)) && !EC.jourSansCours(db.calendrier, d)) return d; d = EC.addDays(d, 1); } return today(); }
function switchProfTab(tab){
  profTab = tab; ensureEcole();
  ['accueil', 'ressources', 'cahier', 'suivi', 'classes'].forEach(t => { g('pr-tab-' + t).classList.toggle('on', t === tab); g('pr-pane-' + t).style.display = t === tab ? '' : 'none'; });
  const aff = mesAffectations(), cours = mesCours(), classes = new Set(aff.map(a => a.classeId)), eleves = actifs().filter(e => classes.has(e.classeId));
  g('pr-head').innerHTML = `<div class="pr-av">${esc((CU.label || '?').replace(/^(M\.|Mme|Mlle)\s+/, '')[0])}</div><div><h2>${esc(CU.label)}</h2><div class="sec-sub">${esc([...new Set(aff.map(a => nomMatiere(a.matiereId)))].join(', ') || 'Aucune matière attribuée')}</div></div><button class="btn btn-outline btn-sm" onclick="openM('m-chg-mdp')">${icon('key')} Mot de passe</button>`;
  g('pr-totaux').innerHTML = `<div class="ec-total main"><span>Service par semaine</span><strong>${fmtHeures(heuresSemaine(cours))}</strong><em>${cours.length} séance(s)</em></div><div class="ec-total"><span>Classes</span><strong>${classes.size}</strong><em>${eleves.length} élève(s)</em></div><div class="ec-total"><span>Documents publiés</span><strong>${mesRessources().length}</strong></div><div class="ec-total"><span>Évaluations saisies</span><strong>${(db.evaluations || []).length}</strong><em>cette année</em></div>`;
  ({ accueil: renderProfAccueil, ressources: renderRessources, cahier: renderCahier, suivi: renderProfSuivi, classes: renderProfClasses })[tab]();
  if (['accueil', 'ressources'].includes(tab)) chargerCopies();
}
/* Ce qui reste à faire : notes du trimestre commencé, cahier de textes, travaux à ramasser. */
function tachesProf(){
  const out = [], tri = trimestreSaisie(), ici = today();
  for (const a of mesAffectations()){
    if (EC.refusSaisie(db, { classeId: a.classeId, matiereId: a.matiereId, trimestre: tri }, CU.id, ici)) continue;
    const ev = db.evaluations.filter(e => e.classeId === a.classeId && e.matiereId === a.matiereId && e.trimestre === tri), mat = SC.estMaternelle(classeById(a.classeId)), t = db.calendrier.trimestres.find(x => x.id === tri), lieu = nomMatiere(a.matiereId) + ' · ' + nomClasse(a.classeId);
    const aller = `allerNotes('${esc(a.classeId)}','${esc(a.matiereId)}','${tri}')`;
    if (!ev.length) out.push([`Aucune note au ${TRI_LABEL[tri]}`, lieu, aller]);
    else if (!mat && ici >= (t?.compositions || '9') && !ev.some(e => e.type === 'composition')) out.push(['Composition à saisir', lieu, aller]);
    for (const e of ev){ const n = elevesClasse(a.classeId).filter(x => e.notes?.[x.id] === undefined).length; if (n) out.push([`${n} note(s) manquante(s) : ${e.libelle}`, lieu, aller]); }
  }
  const depuis = EC.addDays(ici, -7);
  for (const c of mesCours()) for (let d = depuis; d < ici; d = EC.addDays(d, 1)) if (jourSemaine(d) === c.jour && d >= annee().debut && !EC.jourSansCours(db.calendrier, d) && !(db.cahierTextes || []).some(x => x.profId === CU.id && x.classeId === c.classeId && x.matiereId === c.matiereId && x.date === d)) out.push(['Cahier de textes du ' + fmtDate(d), nomMatiere(c.matiereId) + ' · ' + nomClasse(c.classeId), `openCahier('','${esc(c.classeId)}|${esc(c.matiereId)}','${d}')`]);
  mesRessources().forEach(r => { const c = copiesProf[r.id], n = c ? c.recues - c.corrigees : 0; if (n > 0) out.unshift([n + ' copie(s) à corriger : ' + r.titre, libelleClasses(r.classeIds), `openRendus('${esc(r.id)}')`]); });
  return [...new Map(out.map(x => [x[0] + x[1], x])).values()];
}
function allerNotes(classeId, matiereId, tri){ nav('notes'); g('nt-classe').value = classeId; g('nt-tri').value = tri; renderNotes(); g('nt-matiere').value = matiereId; renderNotes(); }
function grilleSemaine(cours, sous){
  const jours = [1, 2, 3, 4, 5, 6].filter(j => j < 6 || cours.some(c => c.jour === 6)), slots = creneaux().filter(s => cours.some(c => c.debut === s.split('-')[0]));
  return cours.length ? `<table class="edt"><thead><tr><th>Horaire</th>${jours.map(j => `<th>${SC.JOURS[j]}</th>`).join('')}</tr></thead><tbody>${slots.map(s => { const [d, f] = s.split('-'); return `<tr><td class="edt-h">${d}<br><span>${f}</span></td>${jours.map(j => { const c = cours.find(x => x.jour === j && x.debut === d); return `<td class="edt-c${c ? ' full' : ''}">${c ? `<strong>${esc(sous(c))}</strong><span>${esc(nomMatiere(c.matiereId))}</span>${c.salle ? `<em>${esc(c.salle)}</em>` : ''}` : ''}</td>`; }).join('')}</tr>`; }).join('')}</tbody></table>` : '<div class="sec-empty">Aucun cours dans votre emploi du temps. Le directeur ou le censeur général le remplit dans « Emploi du temps ».</div>';
}
/* Sur téléphone, la grille de la semaine ne tient pas en largeur : on montre un jour à la fois,
   avec un onglet par jour (celui d'aujourd'hui d'abord). La grille reste pour l'ordinateur et l'impression.
   libelle(c) donne [titre, détail] d'un cours. */
function edtParJour(cours, libelle){
  if (!cours.length) return '';
  const jours = [1, 2, 3, 4, 5, 6].filter(j => j < 6 || cours.some(c => c.jour === 6));
  const auj = jourSemaine(today()), choisi = jours.find(j => j >= auj && cours.some(c => c.jour === j)) || jours.find(j => cours.some(c => c.jour === j)) || jours[0];
  return `<div class="edt-jours"><div class="edt-jours-onglets" role="group" aria-label="Jour affiché">${jours.map(j => `<button type="button" class="edt-jour-btn${j === auj ? ' auj' : ''}" data-jour="${j}" aria-pressed="${j === choisi}" onclick="choisirJourEdt(this)" title="${esc(SC.JOURS[j])}${j === auj ? ' (aujourd\'hui)' : ''}">${esc(SC.JOURS[j].slice(0, 3))}</button>`).join('')}</div>${jours.map(j => {
    const l = cours.filter(c => c.jour === j).sort((a, b) => a.debut.localeCompare(b.debut));
    return `<div class="edt-jour" data-jour="${j}"${j === choisi ? '' : ' hidden'}><div class="edt-jour-titre">${esc(SC.JOURS[j])}${j === auj ? ' · aujourd\'hui' : ''}</div>${l.map(c => { const [titre, detail] = libelle(c); return `<div class="edt-ligne"><div class="edt-ligne-h"><strong>${esc(c.debut)}</strong><span>${esc(c.fin)}</span></div><div class="edt-ligne-c"><strong>${esc(titre)}</strong><span>${esc(detail)}</span></div></div>`; }).join('') || '<div class="sec-empty">Pas de cours ce jour-là</div>'}</div>`;
  }).join('')}</div>`;
}
function choisirJourEdt(btn){
  const bloc = btn.closest('.edt-jours'); if (!bloc) return;
  bloc.querySelectorAll('.edt-jour-btn').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
  bloc.querySelectorAll('.edt-jour').forEach(d => { d.hidden = d.dataset.jour !== btn.dataset.jour; });
}
function renderProfAccueil(){
  const d = prochainJourDeClasse(), seances = mesCours().filter(c => c.jour === jourSemaine(d)).sort((a, b) => a.debut.localeCompare(b.debut)), taches = tachesProf();
  const evs = (db.calendrier.evenements || []).filter(ev => ev.date >= today()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  const rempl = (db.remplacements || []).filter(r => r.date >= today() && r.profId === CU.id).sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut));
  const infos = (db.notifications || []).filter(n => (n.publics || []).includes('professeurs')).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  g('pr-pane-accueil').innerHTML = `${rempl.map(r => `<div class="alert-box ab-amber" style="margin-bottom:10px"><span>⚠</span><span><strong>Remplacement le ${esc(fmtDate(r.date))} de ${esc(r.debut)} à ${esc(r.fin)}</strong> : ${esc(nomMatiere(r.matiereId))} en ${esc(nomClasse(r.classeId))}, à la place de ${esc(r.absentNom || '')}.</span></div>`).join('')}${infos.length ? `<div class="card" style="margin-bottom:12px"><div class="card-title" style="margin-bottom:6px">Communications de l'école</div>${infos.map(n => `<div class="ca-row"><div><strong>${esc(n.titre)}</strong><div class="sec-sub" style="white-space:pre-line">${esc(n.texte || '')}</div></div><div class="ca-r"><span class="sec-sub">${esc(fmtDate(n.date))}</span>${n.fichier ? `<button class="btn btn-outline btn-xs" onclick="ouvrirFichier('${esc(n.fichier.id)}','${esc(n.fichier.nom)}')">${icon('clip')} Document</button>` : ''}</div></div>`).join('')}</div>` : ''}<div class="ec-cal-grid" style="margin-bottom:12px">
    <div class="card"><div class="card-title" style="margin-bottom:6px">${d === today() ? 'Aujourd\'hui' : 'Prochains cours : ' + SC.JOURS[jourSemaine(d)].toLowerCase() + ' ' + esc(fmtDate(d))}</div>${seances.map(c => `<div class="ca-row"><div><strong>${esc(c.debut)} – ${esc(c.fin)}</strong> · ${esc(nomMatiere(c.matiereId))} en ${esc(nomClasse(c.classeId))}<div class="sec-sub">${esc(c.salle || '')}</div></div>${d === today() ? `<div style="display:flex;gap:5px"><button class="btn btn-green btn-xs" onclick="allerAppel('${esc(c.classeId)}','${esc(c.debut + '-' + c.fin)}')">Faire l'appel</button><button class="btn btn-outline btn-xs" onclick="openCahier('','${esc(c.classeId)}|${esc(c.matiereId)}')">Cahier</button></div>` : ''}</div>`).join('') || '<div class="sec-empty">Aucun cours prévu</div>'}</div>
    <div class="card"><div class="card-title" style="margin-bottom:6px">À faire${taches.length ? ' (' + taches.length + ')' : ''}</div>${taches.slice(0, 8).map(([t, s, act]) => `<div class="ca-row"><div><strong>${esc(t)}</strong><div class="sec-sub">${esc(s)}</div></div><button class="btn btn-outline btn-xs" onclick="${act}">Ouvrir</button></div>`).join('') || '<div class="sec-empty">Tout est à jour ✓</div>'}</div></div>
    <div class="card"><div class="card-hdr"><div class="card-title">Mon emploi du temps</div><button class="btn btn-outline btn-sm" onclick="imprimerMonEDT()">${icon('printer')} Imprimer</button></div><div class="tbl-wrap edt-avec-jours" id="pr-edt">${grilleSemaine(mesCours(), c => nomClasse(c.classeId))}</div>${edtParJour(mesCours(), c => [nomClasse(c.classeId), [nomMatiere(c.matiereId), c.salle].filter(Boolean).join(' · ')])}</div>
    ${evs.length ? `<div class="card" style="margin-top:12px"><div class="card-title" style="margin-bottom:6px">Activités à venir</div>${evs.map(ev => `<div class="ca-row"><div><strong>${esc(ev.titre)}</strong><div class="sec-sub">${esc([ev.lieu, libelleClasses(ev.classeIds)].filter(Boolean).join(' · '))}</div></div><strong>${esc(fmtDate(ev.date))} ${esc(ev.heure || '')}</strong></div>`).join('')}</div>` : ''}`;
}
const imprimerMonEDT = () => imprimer('Emploi du temps — ' + CU.label, `<h2 class="doc-title">EMPLOI DU TEMPS — ${esc(CU.label.toUpperCase())}</h2>${g('pr-edt').innerHTML}`, { paysage: true });
function allerAppel(classeId, seance){ nav('appel'); switchAppelTab('appel'); g('ap-date').value = today(); g('ap-classe').value = classeId; renderAppel(); g('ap-seance').value = seance; renderAppel(); }

/* ── Cours, livres, devoirs ── */
function renderRessources(){
  const f = gv('re-type');
  remplirSelect(g('re-type'), [{ value: '', label: 'Tous les types' }, ...SC.TYPES_RESSOURCE.map(t => ({ value: t, label: t }))], f);
  g('re-liste').innerHTML = mesRessources().filter(r => !f || r.type === f).sort((a, b) => b.publieLe.localeCompare(a.publieLe)).map(r => `<div class="ca-row"><div style="flex:1"><span class="badge b-purple">${esc(r.type)}</span> <strong>${esc(r.titre)}</strong><div class="sec-sub">${esc(nomMatiere(r.matiereId))} · ${esc(libelleClasses(r.classeIds))} · publié le ${esc(fmtDate(r.publieLe))}${r.dateLimite ? ' · <b>à rendre avant le ' + esc(fmtDate(r.dateLimite)) + '</b>' : ''}</div>${r.description ? `<div class="sec-sub">${esc(r.description)}</div>` : ''}</div>
    <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">${r.fichier ? `<button class="btn btn-outline btn-xs" onclick="ouvrirFichier('${esc(r.fichier.id)}','${esc(r.fichier.nom)}')">${icon('clip')} ${taille(r.fichier.taille)}</button>` : ''}${/^https?:/.test(r.lien || '') ? `<a class="btn btn-outline btn-xs" href="${esc(r.lien)}" target="_blank" rel="noopener">Lien</a>` : ''}${r.rendu ? `<button class="btn btn-green btn-xs" onclick="openRendus('${esc(r.id)}')">Copies${copiesProf[r.id] ? ' (' + copiesProf[r.id].corrigees + '/' + copiesProf[r.id].recues + ' corrigées)' : ''}</button>` : ''}<button class="btn btn-outline btn-xs" onclick="openRessource('${esc(r.id)}')">${icon('edit')}</button><button class="btn btn-danger btn-xs" onclick="confirmDo('Retirer ce document ? Les élèves ne le verront plus.',()=>commitEcole(()=>{db.ressources=db.ressources.filter(r=>r.id!=='${esc(r.id)}')},'Document retiré'))">×</button></div></div>`).join('') || '<div class="sec-empty">Aucun document publié. Cliquez sur « + Publier » pour partager un cours, un livre ou un devoir.</div>';
}
function openRessource(id){
  const r = id ? db.ressources.find(x => x.id === id) : {}, matieres = [...new Set(mesAffectations().map(a => a.matiereId))];
  if (!matieres.length){ toast('Aucune matière ne vous est encore attribuée', 'amber'); return; }
  ecModal(id ? 'Modifier la publication' : 'Publier pour mes élèves', `<div class="fg"><label class="fl">Titre *</label><input class="fi" id="re-titre" value="${esc(r.titre || '')}" placeholder="Chapitre 3 : les fractions"/></div>
    <div class="frow ec-frow"><div class="fg"><label class="fl">Type</label><select class="fs" id="re-t">${SC.TYPES_RESSOURCE.map(t => `<option${r.type === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div><div class="fg"><label class="fl">Matière</label><select class="fs" id="re-mat" onchange="majClassesRessource()">${matieres.map(m => `<option value="${esc(m)}"${r.matiereId === m ? ' selected' : ''}>${esc(nomMatiere(m))}</option>`).join('')}</select></div></div>
    <div class="fg"><label class="fl">Classes *</label><div class="choix" id="re-classes" data-choisies="${esc((r.classeIds || []).join(','))}"></div></div>
    <div class="fg"><label class="fl">Fichier (PDF, image, Word, EPUB… 10 Mo au maximum)</label><input class="fi" type="file" id="re-fichier" accept="${TYPES_FICHIERS}"/>${r.fichier ? `<div class="sec-sub">Actuel : ${esc(r.fichier.nom)}</div>` : ''}</div>
    <div class="frow ec-frow"><div class="fg"><label class="fl">Lien (facultatif)</label><input class="fi" id="re-lien" value="${esc(r.lien || '')}" placeholder="https://…"/></div><div class="fg"><label class="fl">À rendre avant le</label><input class="fi" type="date" id="re-limite" value="${esc(r.dateLimite || '')}"/></div></div>
    <div class="fg"><label class="fl">Consignes</label><textarea class="fi" rows="2" id="re-desc">${esc(r.description || '')}</textarea></div><label class="sec-check"><input type="checkbox" id="re-rendu"${r.rendu ? ' checked' : ''}/> Les élèves rendent leur travail en ligne (photo ou PDF) et vous le corrigez ici</label><div class="sec-sub">Possible de la 4e à la Terminale, où les élèves ont leur application.</div>`, async () => {
    const titre = gv('re-titre').trim(), classeIds = coches('re-classes'), lien = gv('re-lien').trim();
    if (!titre || !classeIds.length){ toast('Titre et au moins une classe requis', 'red'); return; }
    if (lien && !/^https?:\/\//.test(lien)){ toast('Le lien doit commencer par https://', 'red'); return; }
    const btn = g('ec-ok'); btn.disabled = true;
    try {
      const fichier = await envoyerFichier(g('re-fichier'), 'ressource');
      if (!fichier && !r.fichier && !lien && !gv('re-desc').trim()){ toast('Ajoutez un fichier, un lien ou des consignes', 'red'); return; }
      const data = { id: r.id || nid('RS'), titre, type: gv('re-t'), matiereId: gv('re-mat'), classeIds, profId: CU.id, profNom: CU.label, description: gv('re-desc').trim(), publieLe: r.publieLe || today(), dateLimite: gv('re-limite'), lien, rendu: g('re-rendu').checked, fichier: fichier || r.fichier || null };
      if (await commitEcole(() => { const i = db.ressources.findIndex(x => x.id === data.id); if (i >= 0) db.ressources[i] = data; else db.ressources.push(data); }, 'Publié : les élèves le voient dans leur espace')) closeM('m-ec');
    } catch (e) { toast(e.message, 'red'); } finally { btn.disabled = false; }
  }, 'Publier');
  majClassesRessource();
}
function majClassesRessource(){
  const box = g('re-classes'), choisies = box.dataset.choisies.split(','), mat = gv('re-mat');
  box.innerHTML = classesTriees().filter(c => mesAffectations().some(a => a.classeId === c.id && a.matiereId === mat)).map(c => `<label class="sec-check"><input type="checkbox" value="${esc(c.id)}"${choisies.includes(c.id) ? ' checked' : ''}/> ${esc(c.nom)}</label>`).join('');
}
async function openRendus(id){
  const r = db.ressources.find(x => x.id === id);
  try {
    const rendus = (await apiCall('GET', '/ecole/rendus/' + encodeURIComponent(id))).rendus, parEleve = new Map(rendus.map(x => [x.eleve_id, x]));
    const eleves = r.classeIds.flatMap(elevesClasse);
    rendusOuverts = { r, parEleve };
    const notees = rendus.filter(x => x.note !== null && x.note !== undefined && x.note !== '').length, mien = r.profId === CU?.id;
    ecModal('Copies — ' + r.titre, `<div class="ec-totals"><div class="ec-total"><span>Copies reçues</span><strong>${eleves.filter(e => parEleve.has(e.id)).length}/${eleves.length}</strong></div><div class="ec-total"><span>Corrigées</span><strong>${rendus.filter(x => x.statut === 'Corrigé').length}</strong></div></div>${mien && notees ? `<button class="btn btn-outline btn-sm" style="margin-bottom:8px" onclick="reporterNotes('${esc(r.id)}')">Reporter les ${notees} note(s) dans le carnet de notes</button>` : ''}${eleves.slice().sort((a, b) => parEleve.has(b.id) - parEleve.has(a.id)).map(e => { const x = parEleve.get(e.id), corrige = x?.statut === 'Corrigé'; return `<div class="ca-row"><div style="flex:1"><strong>${esc(nomEleve(e))}</strong> <span class="sec-sub">${esc(nomClasse(e.classeId))}</span>${x?.texte ? `<div class="sec-sub">${esc(x.texte)}</div>` : ''}${corrige ? `<div class="sec-sub">${x.note !== null && x.note !== '' ? '<strong>' + esc(fmtNote(Number(x.note))) + '/20</strong> ' : ''}${esc(x.reponse || '')}</div>` : ''}</div>${x ? `<div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">${x.fichier_id ? `<button class="btn btn-outline btn-xs" onclick="ouvrirFichier('${esc(x.fichier_id)}','${esc(x.fichier_nom)}')">${icon('clip')} Copie</button>` : ''}${corrige && x.corrige_id ? `<button class="btn btn-outline btn-xs" onclick="ouvrirFichier('${esc(x.corrige_id)}','${esc(x.corrige_nom)}')">Copie corrigée</button>` : ''}${mien ? `<button class="btn ${corrige ? 'btn-outline' : 'btn-green'} btn-xs" onclick="openCorrection('${esc(e.id)}')">${corrige ? 'Modifier' : 'Corriger'}</button>` : ''}</div>` : '<span class="badge b-gray">Pas rendu</span>'}</div>`; }).join('')}`, () => closeM('m-ec'), 'Fermer');
  } catch (e) { toast(e.message, 'red'); }
}
/* ── Correction d'une copie : note, commentaire, copie annotée ── */
let rendusOuverts = null;
function openCorrection(eleveId){
  const { r, parEleve } = rendusOuverts, x = parEleve.get(eleveId), e = eleveById(eleveId), deja = x.statut === 'Corrigé';
  ecModal('Corriger — ' + nomEleve(e), `<div class="ca-row"><div><strong>${esc(r.titre)}</strong>${x.texte ? `<div class="sec-sub">${esc(x.texte)}</div>` : ''}</div>${x.fichier_id ? `<button class="btn btn-outline btn-sm" onclick="ouvrirFichier('${esc(x.fichier_id)}','${esc(x.fichier_nom)}')">${icon('clip')} Ouvrir la copie</button>` : ''}</div>
    <div class="fg" style="margin-top:12px"><label class="fl" for="rc-note">Note sur 20</label><input class="fi" id="rc-note" inputmode="decimal" value="${esc(x.note ?? '')}" style="max-width:140px"/></div>
    <div class="fg"><label class="fl" for="rc-texte">Commentaire pour l'élève</label><div class="choix" style="margin-bottom:6px">${['Très bon travail.', 'Bon travail, continue.', 'Relis la leçon et refais l\'exercice.', 'Soigne la rédaction.'].map(t => `<button type="button" class="btn btn-outline btn-xs" onclick="g('rc-texte').value=(g('rc-texte').value+' '+this.textContent).trim()">${esc(t)}</button>`).join('')}</div><textarea class="fi" rows="3" id="rc-texte">${esc(deja ? x.reponse || '' : '')}</textarea></div>
    <div class="fg"><label class="fl" for="rc-fichier">Copie corrigée ou corrigé-type (photo ou PDF, facultatif)</label><input class="fi" type="file" id="rc-fichier" accept="${TYPES_FICHIERS}"/>${x.corrige_nom ? `<div class="sec-sub">Actuel : ${esc(x.corrige_nom)}</div>` : ''}</div>`, async () => {
    const btn = g('ec-ok'), f = g('rc-fichier').files[0]; btn.disabled = true;
    try {
      await apiCall('PATCH', '/ecole/rendus/' + encodeURIComponent(x.id), { note: gv('rc-note').trim(), commentaire: gv('rc-texte').trim(), fichier: f ? await lireFichier(f) : undefined });
      toast('Correction envoyée à ' + nomEleve(e), 'green'); chargerCopies(); await openRendus(r.id);
    } catch (err) { toast(err.message, 'red'); } finally { btn.disabled = false; }
  }, deja ? 'Enregistrer' : 'Envoyer la correction');
}
/* Les notes des copies deviennent une évaluation « devoir » du carnet, une par classe. */
async function reporterNotes(id){
  const { r, parEleve } = rendusOuverts, date = r.dateLimite && r.dateLimite <= today() ? r.dateLimite : today(), tri = SC.trimestreDeLaDate(db.calendrier, date) || trimestreSaisie(), evals = [];
  for (const classeId of r.classeIds){
    const notes = {}; elevesClasse(classeId).forEach(e => { const n = parEleve.get(e.id)?.note; if (n !== null && n !== undefined && n !== '') notes[e.id] = Number(n); });
    if (!Object.keys(notes).length) continue;
    const refus = EC.refusSaisie(db, { classeId, matiereId: r.matiereId, trimestre: tri }, CU.id, today()); if (refus){ toast(nomClasse(classeId) + ' : ' + refus, 'red'); return; }
    evals.push({ classeId, matiereId: r.matiereId, trimestre: tri, type: 'devoir', libelle: r.titre, date, sur: 20, notes, ressourceId: r.id, parId: CU.id, parNom: CU.label, majLe: new Date().toISOString() });
  }
  const ok = await commitEcole(() => { for (const ev of evals){ const i = db.evaluations.findIndex(x => x.ressourceId === ev.ressourceId && x.classeId === ev.classeId); if (i >= 0) db.evaluations[i] = { ...db.evaluations[i], ...ev }; else db.evaluations.push({ id: nid('EV'), ...ev }); } }, 'Notes reportées dans le carnet : ' + TRI_LABEL[tri]);
  if (ok) closeM('m-ec');
}

/* ── Élèves à suivre : repérés tout seuls à partir des notes et des absences ── */
function elevesASuivre(){
  const tri = trimestreSaisie(), prec = { T2: 'T1', T3: 'T2' }[tri], depuis = EC.addDays(today(), -30), out = [];
  for (const a of mesAffectations()){
    if (SC.estMaternelle(classeById(a.classeId))) continue;
    const avant = prec ? new Map(resultatsCours(a, prec).lignes.map(l => [l.e.id, l.m])) : new Map(), { evs, lignes } = resultatsCours(a, tri);
    for (const { e, m } of lignes){
      const raisons = [], p = avant.get(e.id), notes = evs.filter(v => Number.isFinite(Number(v.notes?.[e.id])) && v.notes[e.id] !== '').sort((x, y) => x.date.localeCompare(y.date)).map(v => Number(v.notes[e.id]) * 20 / (v.sur || 20)), n = notes.length;
      if (m !== null && m < 8) raisons.push('moyenne ' + fmtNote(m));
      if (m !== null && p != null && p - m >= 2) raisons.push('baisse de ' + fmtNote(p - m) + ' points');
      if (n >= 2 && notes[n - 2] - notes[n - 1] >= 5) raisons.push('dernière note en chute');
      const abs = (db.absences || []).filter(x => x.eleveId === e.id && x.type === 'absence' && !x.justifie && x.date >= depuis).length;
      if (abs >= 3) raisons.push(abs + ' absences en 30 jours');
      if (raisons.length) out.push({ e, a, m, raisons });
    }
  }
  return out.sort((x, y) => y.raisons.length - x.raisons.length || (x.m ?? 20) - (y.m ?? 20));
}
function renderProfSuivi(){
  const l = elevesASuivre(), groupes = [...l.reduce((m, x) => { const k = x.a.classeId + '|' + x.a.matiereId; return m.set(k, [...(m.get(k) || []), x]); }, new Map())];
  g('pr-pane-suivi').innerHTML = `<div class="alert-box ab-blue" style="margin-bottom:12px"><span>ℹ</span><span>Kinta repère les élèves en difficulté à partir de vos notes et des absences : moyenne sous 8, baisse, chute soudaine ou absences répétées.</span></div>` + (groupes.map(([k, xs]) => { const [classeId, matiereId] = k.split('|'); return `<div class="card" style="margin-bottom:12px"><div class="card-hdr"><div class="card-title">${esc(nomClasse(classeId))} — ${esc(nomMatiere(matiereId))} (${xs.length})</div><button class="btn btn-outline btn-xs" onclick="publierSoutien('${esc(classeId)}','${esc(matiereId)}')">Donner un exercice de soutien</button></div>${xs.map(x => `<div class="ca-row"><div><strong>${esc(nomEleve(x.e))}</strong><div class="ev-publics">${x.raisons.map(t => `<span class="badge b-amber">${esc(t)}</span>`).join(' ')}</div></div><button class="btn btn-outline btn-xs" onclick="signalerEleve('${esc(x.e.id)}','${esc(nomMatiere(matiereId))}')">Prévenir le censeur</button></div>`).join('')}</div>`; }).join('') || '<div class="card"><div class="sec-empty">Aucun élève en difficulté repéré ✓</div></div>');
}
function publierSoutien(classeId, matiereId){
  openRessource(); if (!g('re-mat')) return;
  g('re-titre').value = 'Exercices de soutien : ' + nomMatiere(matiereId); g('re-mat').value = matiereId; g('re-classes').dataset.choisies = classeId; majClassesRessource();
  const t = [...g('re-t').options].find(o => /exercice/i.test(o.value)); if (t) g('re-t').value = t.value;
  g('re-desc').value = 'À faire en priorité par : ' + elevesASuivre().filter(x => x.a.classeId === classeId && x.a.matiereId === matiereId).map(x => x.e.prenom).join(', ') + '.'; // modifiable avant la publication
}
function signalerEleve(id, matiere){
  const x = elevesASuivre().find(y => y.e.id === id);
  openIncident(); g('in-classe').value = eleveById(id).classeId; g('in-classe').dispatchEvent(new Event('change')); g('in-eleve').value = id;
  g('in-desc').value = 'Élève à suivre en ' + matiere + ' : ' + (x?.raisons || []).join(', ') + '.';
}

/* ── Cahier de textes ── */
function renderCahier(){
  remplirSelect(g('ct-classe'), [{ value: '', label: 'Toutes mes classes' }, ...classesPedagogie().map(c => ({ value: c.id, label: c.nom }))]);
  const cl = gv('ct-classe');
  g('ct-liste').innerHTML = (db.cahierTextes || []).filter(x => x.profId === CU.id && (!cl || x.classeId === cl)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 80).map(x => `<div class="ca-row"><div style="flex:1"><strong>${esc(fmtDate(x.date))}</strong> · ${esc(nomMatiere(x.matiereId))} · ${esc(nomClasse(x.classeId))}<div style="font-size:13px;margin-top:2px">${esc(x.contenu)}</div>${x.devoirs ? `<div class="sec-sub"><strong>À faire${x.pourLe ? ' pour le ' + esc(fmtDate(x.pourLe)) : ''} :</strong> ${esc(x.devoirs)}</div>` : ''}</div><div style="display:flex;gap:5px"><button class="btn btn-outline btn-xs" onclick="openCahier('${esc(x.id)}')">${icon('edit')}</button><button class="btn btn-danger btn-xs" onclick="confirmDo('Supprimer cette séance du cahier de textes ?',()=>commitEcole(()=>{db.cahierTextes=db.cahierTextes.filter(x=>x.id!=='${esc(x.id)}')},'Séance supprimée'))">×</button></div></div>`).join('') || '<div class="sec-empty">Aucune séance notée</div>';
}
function openCahier(id, cours = '', date = today()){
  const x = id ? db.cahierTextes.find(y => y.id === id) : {}, cle = id ? x.classeId + '|' + x.matiereId : cours;
  ecModal('Cahier de textes', `<div class="frow ec-frow"><div class="fg"><label class="fl">Classe et matière</label><select class="fs" id="ct-cours">${mesAffectations().map(a => `<option value="${esc(a.classeId + '|' + a.matiereId)}"${a.classeId + '|' + a.matiereId === cle ? ' selected' : ''}>${esc(nomClasse(a.classeId))} — ${esc(nomMatiere(a.matiereId))}</option>`).join('')}</select></div><div class="fg"><label class="fl">Date</label><input class="fi" type="date" id="ct-date" value="${esc(x.date || date)}"/></div></div>
    <div class="fg"><label class="fl">Contenu de la séance *</label><textarea class="fi" rows="2" id="ct-contenu">${esc(x.contenu || '')}</textarea></div><div class="frow ec-frow"><div class="fg"><label class="fl">Travail à faire à la maison</label><textarea class="fi" rows="2" id="ct-devoirs">${esc(x.devoirs || '')}</textarea></div><div class="fg"><label class="fl">Pour le</label><input class="fi" type="date" id="ct-pour" value="${esc(x.pourLe || '')}"/></div></div>`, async () => {
    const [classeId, matiereId] = gv('ct-cours').split('|'), contenu = gv('ct-contenu').trim(); if (!classeId || !contenu){ toast('Indiquez le contenu de la séance', 'red'); return; }
    const data = { id: x.id || nid('CT'), classeId, matiereId, profId: CU.id, profNom: CU.label, date: gv('ct-date') || today(), contenu, devoirs: gv('ct-devoirs').trim(), pourLe: gv('ct-pour') };
    if (await commitEcole(() => { const i = db.cahierTextes.findIndex(y => y.id === data.id); if (i >= 0) db.cahierTextes[i] = data; else db.cahierTextes.push(data); }, 'Cahier de textes enregistré')) closeM('m-ec');
  });
}

/* ── Suivi de mes classes ── */
function resultatsCours(a, tri){
  const evs = (db.evaluations || []).filter(e => e.classeId === a.classeId && e.matiereId === a.matiereId && e.trimestre === tri), mode = db.reglagesEcole?.calculMoyenne;
  return { evs, lignes: elevesClasse(a.classeId).map(e => ({ e, m: SC.moyenneMatiere(evs, e.id, mode).moyenne })) };
}
function renderProfClasses(){
  if (!g('pc-tri').dataset.init){ g('pc-tri').value = trimestreSaisie(); g('pc-tri').dataset.init = '1'; }
  const tri = gv('pc-tri'), prec = { T2: 'T1', T3: 'T2' }[tri];
  g('pc-liste').innerHTML = mesAffectations().slice().sort((a, b) => EC.ordreNiveau(classeById(a.classeId)?.niveau) - EC.ordreNiveau(classeById(b.classeId)?.niveau)).map(a => {
    const { evs, lignes } = resultatsCours(a, tri), notes = lignes.filter(l => l.m !== null), mat = SC.estMaternelle(classeById(a.classeId)), moy = notes.length ? notes.reduce((s, l) => s + l.m, 0) / notes.length : null;
    const avant = prec ? new Map(resultatsCours(a, prec).lignes.map(l => [l.e.id, l.m])) : new Map();
    const tranches = [['0 à 5', 0, 5], ['5 à 10', 5, 10], ['10 à 14', 10, 14], ['14 à 20', 14, 21]].map(([t, b, h]) => ({ label: t, v: notes.filter(l => l.m >= b && l.m < h).length }));
    const faibles = notes.filter(l => l.m < 8).sort((x, y) => x.m - y.m), progres = notes.filter(l => avant.get(l.e.id) != null && l.m - avant.get(l.e.id) >= 1.5);
    return `<div class="card"><div class="card-hdr"><div class="card-title">${esc(nomClasse(a.classeId))} — ${esc(nomMatiere(a.matiereId))}</div><div style="display:flex;gap:5px"><button class="btn btn-outline btn-xs" onclick="allerNotes('${esc(a.classeId)}','${esc(a.matiereId)}','${tri}')">Notes</button><button class="btn btn-outline btn-xs" onclick="imprimerFeuilleNotes('${esc(a.classeId)}','${esc(a.matiereId)}')">${icon('printer')} Feuille de notes vierge</button></div></div>
      <div class="sec-sub">${lignes.length} élève(s) · ${evs.length} évaluation(s)${moy !== null ? ` · moyenne <strong>${fmtNote(moy)}</strong> · ${Math.round(notes.filter(l => l.m >= 10).length / notes.length * 100)} % ont la moyenne` : ''}</div>
      ${notes.length ? colonnes(tranches, { hauteur: 90 }) : `<div class="sec-empty">${mat ? 'En maternelle, l\'évaluation se fait par compétences.' : 'Pas encore de notes pour ce trimestre'}</div>`}
      ${faibles.length ? `<div class="sec-sub" style="margin-top:8px"><strong>À soutenir :</strong> ${faibles.map(l => esc(nomEleve(l.e)) + ' (' + fmtNote(l.m) + ')').join(', ')}</div>` : ''}${progres.length ? `<div class="sec-sub"><strong>En progrès :</strong> ${progres.map(l => esc(nomEleve(l.e)) + ' (+' + fmtNote(l.m - avant.get(l.e.id)) + ')').join(', ')}</div>` : ''}</div>`;
  }).join('') || '<div class="sec-empty">Aucune classe attribuée</div>';
}
function imprimerFeuilleNotes(classeId, matiereId){
  imprimer('Feuille de notes — ' + nomClasse(classeId), `<h2 class="doc-title">FEUILLE DE NOTES — ${esc(nomClasse(classeId).toUpperCase())}</h2><p>Matière : <strong>${esc(nomMatiere(matiereId))}</strong> · Professeur : <strong>${esc(CU.label)}</strong> · Trimestre : …… · Notes sur 20</p><table class="grid"><thead><tr><th class="c">N°</th><th>Élève</th><th>Devoir 1</th><th>Devoir 2</th><th>Interro.</th><th>Composition</th><th>Moyenne</th><th>Observation</th></tr></thead><tbody>${elevesClasse(classeId).map((e, i) => `<tr><td class="c">${i + 1}</td><td>${esc(nomEleve(e))}</td><td></td><td></td><td></td><td></td><td></td><td style="width:24%"></td></tr>`).join('')}</tbody></table>`);
}

/* ── Compteurs du menu ── */
const _espaceBadges = window.updateEcoleBadges;
window.updateEcoleBadges = function(){
  _espaceBadges();
  const b = g('badge-demandes'), n = canCom() ? demandesNouvelles : 0; if (b){ b.hidden = !n; b.textContent = String(n); }
  if (g('cm-nb')) g('cm-nb').textContent = n ? ' (' + n + ')' : '';
  // École de démonstration d'origine : propose les trois années complètes.
  const ancienne = isDir() && db.reglagesEcole?.codeEcole === 'LAU482' && !(db.reglagesEcole.donneesFictives >= 2);
  if (g('ed-fictif')) g('ed-fictif').innerHTML = ancienne ? `<div class="alert-box ab-blue" style="margin-bottom:12px"><span>ℹ</span><span style="flex:1">Des données fictives complètes sont disponibles : emplois du temps, notes, cours et devoirs pour 2024, 2025 et 2026. Elles remplacent les données actuelles (une copie est gardée).</span><button class="btn btn-green btn-sm" onclick="confirmDo('Remplacer toutes les données actuelles par les données fictives 2024–2026 ?',chargerDonneesFictives)">Charger</button></div>` : '';
};
const _espaceInit = window.initApp;
window.initApp = async function(){ await _espaceInit(); prendrePouls(); };
