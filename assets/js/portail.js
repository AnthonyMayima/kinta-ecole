'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — ESPACE PARENTS ET ESPACE ÉLÈVE
   La page indique le public dans <body data-portail="parents|eleves">.
   Parents : un appareil garde plusieurs comptes (enfants de plusieurs écoles).
════════════════════════════════════════════ */
const PARENT = document.body.dataset.portail === 'parents';
const CLE_COMPTES = PARENT ? 'kinta_parent_comptes' : 'kinta_eleve_comptes', API = PARENT ? '/api/parents' : '/api/eleves';
let comptes = lireLocal(CLE_COMPTES, []), enfants = [], actif = 0, onglet = 'accueil', erreurs = [], filtreCours = '';

const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+$)/g, ' ') + ' FCFA';
const date = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
const note = v => v === null || v === undefined ? '—' : String(Math.round(v * 100) / 100).replace('.', ',');
const jourIci = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const TRI = { T1: '1er trimestre', T2: '2e trimestre', T3: '3e trimestre' }, COMP = { A: 'Acquis', EC: 'En cours', NA: 'Non acquis' };
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const TYPES = { incident: ['r', 'Incident'], convocation: ['p', 'Convocation'], information: ['b', 'Information'], bulletin: ['g', 'Bulletin'], ressource: ['a', 'Cours'] };
function lireLocal(cle, defaut){ try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch (_) { return defaut; } }
const garder = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch (_) {} };
const vide = t => `<div class="empty">${esc(t)}</div>`;
const carte = (titre, corps, action = '') => `<div class="card"><div class="hd"><h2>${esc(titre)}</h2>${action}</div>${corps}</div>`;
const ligne = (g, d = '') => `<div class="row"><div>${g}</div><div class="dr">${d}</div></div>`;
const badge = (t, c) => `<span class="badge ${c}">${esc(t)}</span>`;
function avis(t, mal){ const a = $('avis'); a.textContent = t; a.className = mal ? 'mal' : ''; a.hidden = false; clearTimeout(avis.t); avis.t = setTimeout(() => { a.hidden = true; }, 4500); }

/* ── Serveur ── */
async function api(jeton, chemin, corps){
  const r = await fetch(API + chemin, { method: corps ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: 'Bearer ' + jeton } : {}) }, body: corps && JSON.stringify(corps) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Erreur ' + r.status), { status: r.status });
  return d;
}
const lireFichier = f => new Promise((ok, non) => { if (f.size > 10 * 1024 * 1024) return non(new Error('Fichier trop lourd : 10 Mo au maximum')); const r = new FileReader(); r.onload = () => ok({ nom: f.name, data: r.result }); r.onerror = () => non(new Error('Fichier illisible')); r.readAsDataURL(f); });
async function telecharger(id, nom){
  try {
    const r = await fetch(API + '/fichiers/' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + enfants[actif].compte.token } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Document indisponible');
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = nom; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  } catch (e) { avis(e.message, true); }
}

/* ── Connexion ── */
async function connexion(){
  const btn = $('c-btn'), err = $('c-err'); err.hidden = true; btn.disabled = true; btn.textContent = 'Connexion…';
  const codeEcole = $('c-ecole').value.trim().toUpperCase(), ident = $('c-ident').value.trim();
  try {
    const r = await api('', '/connexion', { codeEcole, code: $('c-code').value, [PARENT ? 'tel' : 'matricule']: ident });
    const cle = codeEcole + '|' + (PARENT ? ident.replace(/\D/g, '').slice(-9) : ident.toUpperCase()), c = { cle, token: r.token, ecole: codeEcole, ident };
    comptes = PARENT ? [...comptes.filter(x => x.cle !== cle), c] : [c]; garder(CLE_COMPTES, comptes);
    $('c-code').value = ''; const avant = enfants.length; await charger();
    if (PARENT && avant && enfants.length > avant) avis('Ajouté : ' + (enfants.length - avant) + ' enfant(s)');
  } catch (e) { err.textContent = e.message; err.hidden = false; }
  finally { btn.disabled = false; btn.textContent = 'Se connecter'; }
}
function ajouter(){ $('connexion').hidden = false; $('espace').hidden = true; $('c-retour').hidden = !enfants.length; $('c-titre').textContent = enfants.length ? 'Ajouter un enfant' : 'Connexion'; $('c-code').value = ''; if (enfants.length) $('c-ecole').value = ''; $('c-ecole').focus(); scrollTo(0, 0); }
function retour(){ $('connexion').hidden = true; $('espace').hidden = false; }
function deconnexion(cle){
  if (!confirm(cle ? 'Retirer cet accès de cet appareil ?' : 'Se déconnecter de cet appareil ?')) return;
  comptes = cle ? comptes.filter(c => c.cle !== cle) : []; garder(CLE_COMPTES, comptes); enfants = []; actif = 0; onglet = 'accueil'; charger();
}
async function charger(){
  erreurs = []; const garde = enfants[actif] && enfants[actif].compte.cle + enfants[actif].e.id, liste = [];
  const vues = await Promise.all(comptes.map(c => api(c.token, '/espace').then(v => ({ c, v }), e => ({ c, e }))));
  for (const { c, v, e } of vues){
    if (e){ if (e.status === 401){ comptes = comptes.filter(x => x !== c); garder(CLE_COMPTES, comptes); } erreurs.push(c.ecole + ' : ' + e.message); continue; }
    for (const x of PARENT ? v.famille.enfants || [] : [v.eleve]) if (!liste.some(y => y.e.id === x.id && y.compte.ecole === c.ecole)) liste.push({ compte: c, vue: v, e: x, actions: PARENT ? v.actions : true, lues: new Set(v.lues || []) });
  }
  enfants = liste; actif = Math.max(0, enfants.findIndex(x => x.compte.cle + x.e.id === garde));
  const connecte = enfants.length > 0;
  $('connexion').hidden = connecte; $('espace').hidden = !connecte; $('deco').hidden = !connecte; $('cloche').hidden = !connecte; $('c-retour').hidden = true; $('c-titre').textContent = 'Connexion';
  if (!connecte){
    $('titre').textContent = PARENT ? 'Espace parents' : 'Espace élève'; $('sous-titre').textContent = 'Kinta École';
    const err = erreurs[0] || (comptes.length ? 'Aucun enfant inscrit n\'est associé à ce numéro.' : ''); $('c-err').textContent = err; $('c-err').hidden = !err; return;
  }
  if (erreurs.length) avis(erreurs.join(' · '), true);
  afficher();
}

/* ── Affichage ── */
const ONGLETS = [...(PARENT ? [['famille', 'Ma famille']] : []), ['accueil', 'Accueil'], ['notes', 'Notes & bulletins'], ['cours', 'Cours & devoirs'], ['edt', 'Emploi du temps'], ['vie', 'Présence'], ...(PARENT ? [['paiements', 'Paiements'], ['messages', 'Écrire à l\'école']] : [])];
const nonLues = x => (x.e.notifications || []).filter(n => !x.lues.has(n.id));
function aller(o){ onglet = o; afficher(); scrollTo(0, 0); }
function choisir(i){ actif = i; if (onglet === 'famille') onglet = 'accueil'; filtreCours = ''; afficher(); }
function afficher(){
  const x = enfants[actif], { vue, e } = x, n = enfants.reduce((s, y) => s + nonLues(y).length, 0);
  $('titre').textContent = vue.ecole.nom || 'Kinta École'; $('sous-titre').textContent = 'Année ' + (vue.ecole.annee || '') + (PARENT ? (vue.famille.nom ? ' · ' + vue.famille.nom : '') : ' · ' + e.classe);
  $('non-lues').hidden = !n; $('non-lues').textContent = n;
  $('enfants').innerHTML = PARENT ? enfants.map((y, i) => `<button class="${i === actif && onglet !== 'famille' ? 'on' : ''}" onclick="choisir(${i})">${esc(y.e.prenom)}${nonLues(y).length ? ' <i class="pt"></i>' : ''}</button>`).join('') + '<button class="plus" onclick="ajouter()">+ Ajouter un enfant</button>' : '';
  $('onglets').innerHTML = ONGLETS.filter(([k]) => k !== 'famille' || enfants.length > 1).map(([k, t]) => `<button class="${k === onglet ? 'on' : ''}" onclick="aller('${k}')">${esc(t)}</button>`).join('');
  document.querySelectorAll('.tabs .on').forEach(b => { b.parentElement.scrollLeft = b.offsetLeft - b.parentElement.offsetLeft - 40; });
  $('contenu').innerHTML = (onglet === 'famille' || onglet === 'notifs' ? '' : `<div class="card kid"><div class="av">${esc((e.prenom || '?')[0])}</div><div><strong>${esc(e.prenom)} ${esc(e.nom)}</strong><span>${esc(e.classe)} · ${esc(vue.ecole.nom)} · matricule ${esc(e.matricule || '')}${e.titulaire ? ' · titulaire ' + esc(e.titulaire) : ''}</span></div></div>`) + PAGES[onglet](x);
  $('pied').innerHTML = esc(vue.ecole.nom) + (vue.ecole.tel ? ' · <a href="tel:' + esc(String(vue.ecole.tel).replace(/[^\d+]/g, '')) + '">' + esc(vue.ecole.tel) + '</a>' : '') + '<br>Informations du ' + esc(new Date(vue.publieLe || Date.now()).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }));
}
/* Colonnes : une ou deux séries sur le même axe (0 à 20). */
function colonnes(donnees, series){
  return `${series.length > 1 ? `<div class="leg">${series.map(s => `<span><i style="background:${s[1]}"></i>${esc(s[0])}</span>`).join('')}</div>` : ''}<div class="cols">${donnees.map(d => `<div class="col">${d.v.map((v, i) => v === null ? '' : `<i style="height:${Math.max(1, v / 20 * 100)}%;background:${series[i][1]}" title="${esc(d.l + ' — ' + series[i][0] + ' : ' + note(v))}"><b>${note(v)}</b></i>`).join('')}</div>`).join('')}</div><div class="cx">${donnees.map(d => `<span>${esc(d.l)}</span>`).join('')}</div>`;
}
const blocNotif = (n, x, i) => { const [c, t] = TYPES[n.type] || TYPES.information, neuf = !x.lues.has(n.id); return `<div class="notif${neuf ? ' neuf' : ''}"><div>${badge(t, c)} <strong>${esc(n.titre)}</strong>${n.rdv ? `<div class="rdv">Rendez-vous le <strong>${date(n.rdv)}${n.heure ? ' à ' + esc(n.heure) : ''}</strong>${n.lieu ? ' — ' + esc(n.lieu) : ''}${n.statut !== 'Envoyée' ? ' · ' + esc(n.statut) : ''}</div>` : ''}<p>${esc(n.texte)}</p>${PARENT && x.actions && n.type === 'convocation' && n.statut === 'Envoyée' && n.rdv >= jourIci() ? reponseConvocation(n, x, i) : ''}</div><time>${date(n.date)}</time></div>`; };
function reponseConvocation(n, x, i){
  const r = (x.vue.envois || []).find(v => v.type === 'reponse' && v.ref_id === n.convocationId);
  return r ? `<div class="mini">Votre réponse : ${esc(r.texte)}${r.reponse ? '<br>École : ' + esc(r.reponse) : ''}</div>` : `<div class="act"><button class="b2" onclick="envoyer({type:'reponse',refId:'${esc(n.convocationId)}',texte:'Je serai présent(e).'},${i})">Je serai présent(e)</button><button class="b3" onclick="formulaire('reponse','${esc(n.convocationId)}',${i})">Proposer une autre date</button></div>`;
}
const devoirs = e => { const ici = jourIci(); return [...(e.cahier || []).filter(c => c.devoirs && (!c.pourLe || c.pourLe >= ici)).map(c => ({ id: c.id, t: c.devoirs, m: c.matiere, p: c.pourLe })), ...(e.ressources || []).filter(r => r.dateLimite && r.dateLimite >= ici).map(r => ({ id: r.id, t: r.titre, m: r.matiere, p: r.dateLimite }))].sort((a, b) => (a.p || '9').localeCompare(b.p || '9')); };
const faits = () => lireLocal('kinta_devoirs_faits', []);
function cocher(id, oui){ garder('kinta_devoirs_faits', [...faits().filter(x => x !== id), ...(oui ? [id] : [])].slice(-300)); afficher(); }
const listeDevoirs = e => devoirs(e).map(d => `<label class="dev"><input type="checkbox" ${faits().includes(d.id) ? 'checked' : ''} onchange="cocher('${esc(d.id)}',this.checked)"/><span><strong>${esc(d.m)}</strong> ${esc(d.t)}</span><time>${d.p ? 'pour le ' + date(d.p) : ''}</time></label>`).join('') || vide('Aucun devoir en attente');
function agenda(vue, e){
  const ici = jourIci(), cal = vue.calendrier || {};
  return [...(e.evenements || cal.evenements || []).map(x => ({ d: x.date, t: x.titre, b: 'b', l: x.type || 'Activité', s: [x.heure, x.lieu, x.description].filter(Boolean).join(' · ') })), ...(cal.trimestres || []).filter(x => x.compositions).map(x => ({ d: x.compositions, t: 'Compositions du ' + (TRI[x.id] || x.nom), b: 'p', l: 'Compositions' })), ...(cal.trimestres || []).map(x => ({ d: x.debut, t: 'Début du ' + (TRI[x.id] || x.nom), b: 'g', l: 'Rentrée' })), ...(cal.conges || []).map(x => ({ d: x.debut > ici ? x.debut : x.fin, t: x.nom + ' (du ' + date(x.debut) + ' au ' + date(x.fin) + ')', b: 'g', l: 'Vacances' })), ...(cal.feries || []).map(x => ({ d: x.date, t: x.nom, b: 'a', l: 'Férié' }))].filter(x => x.d >= ici).sort((a, b) => a.d.localeCompare(b.d));
}
// Prochain jour de cours : ni vacances, ni jour férié, dans un trimestre.
function prochainsCours(vue, e){
  const cal = vue.calendrier || {}, tris = cal.trimestres || [];
  for (let i = 0; i < 60; i++){
    const d = ECOLE.addDays(jourIci(), i), j = new Date(d + 'T12:00:00').getDay(), l = (e.emploiDuTemps || []).filter(c => c.jour === j);
    if (l.length && (!tris.length || tris.some(t => d >= t.debut && d <= t.fin)) && !(cal.conges || []).some(c => d >= c.debut && d <= c.fin) && !(cal.feries || []).some(f => f.date === d)) return { d, j, l: l.sort((a, b) => a.debut.localeCompare(b.debut)) };
  }
  return null;
}
const PAGES = {
  famille: () => {
    const f = enfants.filter(x => x.e.finances), echu = f.reduce((s, x) => s + x.e.finances.echu, 0);
    return `${carte('Mes enfants', enfants.map((x, i) => { const b = (x.e.bulletins || []).filter(y => !y.maternelle).slice(-1)[0], a = x.e.absences; return `<button class="enf" onclick="choisir(${i})"><span class="av">${esc((x.e.prenom || '?')[0])}</span><span class="nm"><strong>${esc(x.e.prenom)} ${esc(x.e.nom)}</strong><em>${esc(x.e.classe)} · ${esc(x.vue.ecole.nom)}</em><em>${b ? 'Moyenne ' + note(b.moyenne) + '/20 · ' : ''}${a.total} absence(s)${x.e.finances?.echu > 0 ? ' · <b>' + money(x.e.finances.echu) + ' en retard</b>' : ''}</em></span>${nonLues(x).length ? badge(nonLues(x).length + ' non lu', 'r') : ''}</button>`; }).join(''))}
      ${carte('Paiements de la famille', `<div class="grid"><div class="box ${echu > 0 ? 'bad' : 'good'}"><span>En retard</span><strong>${money(echu)}</strong></div><div class="box"><span>Reste sur l'année</span><strong>${money(f.reduce((s, x) => s + x.e.finances.reste, 0))}</strong></div></div>`)}
      ${carte('Accès enregistrés sur cet appareil', comptes.map(c => ligne(`<strong>${esc(c.ecole)}</strong><em>${esc(c.ident)}</em>`, `<button class="b3" onclick="deconnexion('${esc(c.cle)}')">Retirer</button>`)).join(''))}`;
  },
  accueil: ({ vue, e, lues }, i = actif) => {
    const x = enfants[i], p = prochainsCours(vue, e), b = (e.bulletins || []).filter(y => !y.maternelle).slice(-1)[0], neuves = nonLues(x), evs = agenda(vue, e).slice(0, 6); void lues;
    return `<div class="grid quatre"><button class="box" onclick="aller('notes')"><span>Dernière moyenne</span><strong>${b ? note(b.moyenne) + '/20' : '—'}</strong></button><button class="box" onclick="aller('vie')"><span>Absences</span><strong>${e.absences.total}</strong></button><button class="box" onclick="aller('cours')"><span>Devoirs à faire</span><strong>${devoirs(e).filter(d => !faits().includes(d.id)).length}</strong></button>${PARENT && e.finances ? `<button class="box ${e.finances.echu > 0 ? 'bad' : 'good'}" onclick="aller('paiements')"><span>En retard</span><strong>${money(e.finances.echu)}</strong></button>` : `<button class="box" onclick="aller('cours')"><span>Documents</span><strong>${(e.ressources || []).length}</strong></button>`}</div>
      ${carte(neuves.length ? 'Nouveautés' : 'Dernières informations', (neuves.length ? neuves : e.notifications || []).slice(0, 4).map(n => blocNotif(n, x, i)).join('') || vide('Rien de nouveau'), '<button class="lien" onclick="notifications()">Tout voir</button>')}
      ${p ? carte(p.d === jourIci() ? 'Cours d\'aujourd\'hui' : 'Prochains cours : ' + JOURS[p.j].toLowerCase() + ' ' + date(p.d), p.l.map(c => ligne(`<strong>${esc(c.matiere)}</strong><em>${esc([c.prof, c.salle].filter(Boolean).join(' · '))}</em>`, esc(c.debut) + ' – ' + esc(c.fin))).join('')) : ''}
      ${carte('Devoirs à faire', listeDevoirs(e))}
      ${carte('À venir', evs.map(v => ligne(`${esc(v.t)}<em>${badge(v.l, v.b)} ${esc(v.s || '')}</em>`, date(v.d))).join('') || vide('Rien de prévu'))}`;
  },
  notes: ({ e }) => {
    const b = e.bulletins || [], chiffres = b.filter(x => !x.maternelle), parMat = new Map();
    (e.notesRecentes || []).forEach(n => { if (Number.isFinite(Number(n.note)) && n.note !== '') (parMat.get(n.matiere) || parMat.set(n.matiere, []).get(n.matiere)).push(Number(n.note)); });
    return `${e.bulletinBloque ? '<div class="info">Le bulletin sera visible après régularisation des frais en retard. Contactez le secrétariat.</div>' : ''}
      ${chiffres.length ? carte('Évolution de la moyenne', colonnes(chiffres.map(x => ({ l: TRI[x.trimestre], v: [x.moyenne, x.moyenneClasse] })), [[PARENT ? e.prenom : 'Ma moyenne', '#3d50c3'], ['Moyenne de la classe', '#d97706']])) : ''}
      ${carte('Bulletins', b.map((x, i) => `<div class="bul">${ligne(`<strong>${esc(TRI[x.trimestre])}</strong> ${x.decision ? badge(x.decision, 'g') : ''}${x.maternelle ? '' : `<em>Rang ${esc(x.rang || '—')} sur ${x.effectif} · classe ${note(x.moyenneClasse)} · plus forte ${note(x.plusForte)}</em>`}`, x.maternelle ? '' : `<strong class="gros">${note(x.moyenne)}/20</strong>`)}${x.observation ? `<p class="mini">${esc(x.observation)}</p>` : ''}<details><summary>Voir les matières</summary><table><thead><tr><th>Matière</th>${x.maternelle ? '<th>Appréciation</th>' : '<th>Coef.</th><th class="n">Moyenne</th>'}</tr></thead><tbody>${x.lignes.map(l => `<tr><td>${esc(l.nom)}${!x.maternelle && l.appreciation ? `<em>${esc(l.appreciation)}</em>` : ''}</td>${x.maternelle ? `<td>${esc(COMP[l.competence] || '—')}</td>` : `<td>${esc(l.coef)}</td><td class="n${l.moyenne !== null && l.moyenne < 10 ? ' bas' : ''}">${note(l.moyenne)}</td>`}</tr>`).join('')}</tbody></table></details><button class="b2" onclick="bulletinPDF(${i})">Télécharger le bulletin (PDF)</button></div>`).join('') || vide('Les résultats apparaîtront ici après le conseil de classe.'))}
      ${parMat.size ? carte('Par matière (toutes les notes récentes)', [...parMat].map(([m, l]) => { const v = l.reduce((s, y) => s + y, 0) / l.length; return `<div class="bar" title="${esc(m)} : ${note(v)}/20"><span>${esc(m)}</span><div><i style="width:${v * 5}%"></i></div><strong>${note(v)}</strong></div>`; }).join('')) : ''}
      ${carte('Dernières notes (sur 20)', (e.notesRecentes || []).map(n => ligne(`<strong>${esc(n.matiere)}</strong><em>${esc(n.libelle)} · ${date(n.date)}</em>`, n.note === 'abs' ? badge('Absent', 'a') : COMP[n.note] ? esc(COMP[n.note]) : `<strong class="${Number(n.note) < 10 ? 'bas' : ''}">${esc(String(n.note).replace('.', ','))}/20</strong>`)).join('') || vide('Aucune note pour le moment'))}`;
  },
  cours: ({ vue, e }) => {
    const l = e.ressources || [], types = [...new Set(l.map(r => r.type))], rendus = new Map((vue.envois || []).filter(v => v.type === 'rendu').map(v => [v.ref_id, v]));
    return `${carte('Devoirs à faire', listeDevoirs(e))}
      ${carte('Cours, livres et exercices', (types.length > 1 ? `<div class="tabs petit"><button class="${filtreCours ? '' : 'on'}" onclick="filtreCours='';afficher()">Tout</button>${types.map(t => `<button class="${filtreCours === t ? 'on' : ''}" onclick="filtreCours=this.textContent;afficher()">${esc(t)}</button>`).join('')}</div>` : '') + (l.filter(r => !filtreCours || r.type === filtreCours).map(r => { const copie = rendus.get(r.id), ouvert = r.rendu && (!r.dateLimite || jourIci() <= r.dateLimite); return `<div class="res"><div>${badge(r.type, 'p')} <strong>${esc(r.titre)}</strong><em>${esc(r.matiere)} · ${esc(r.prof)} · ${date(r.publieLe)}</em>${r.description ? `<p>${esc(r.description)}</p>` : ''}${r.dateLimite ? `<em>À rendre avant le <b>${date(r.dateLimite)}</b></em>` : ''}${copie ? `<em>${badge('Travail rendu', 'g')} ${esc(copie.fichier_nom || '')}</em>` : ''}</div><div class="act">${r.fichier ? `<button class="b2" onclick="telecharger('${esc(r.fichier.id)}','${esc(String(r.fichier.nom).replace(/'/g, ' '))}')">Télécharger</button>` : ''}${/^https?:\/\//.test(r.lien) ? `<a class="b3" href="${esc(r.lien)}" target="_blank" rel="noopener">Ouvrir le lien</a>` : ''}${!PARENT && ouvert ? `<label class="b3">${copie ? 'Remplacer ma copie' : 'Rendre mon travail'}<input type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.odt,.txt" onchange="rendre('${esc(r.id)}',this)"/></label>` : ''}</div></div>`; }).join('') || vide('Aucun document publié')))}
      ${carte('Cahier de textes', (e.cahier || []).slice(0, 30).map(c => ligne(`<strong>${esc(c.matiere)}</strong><em>${esc(c.prof)}</em><p>${esc(c.contenu)}</p>${c.devoirs ? `<em>À faire${c.pourLe ? ' pour le ' + date(c.pourLe) : ''} : ${esc(c.devoirs)}</em>` : ''}`, date(c.date))).join('') || vide('Aucune séance récente'))}`;
  },
  edt: ({ vue, e }) => {
    const l = e.emploiDuTemps || [], j = [1, 2, 3, 4, 5, 6].filter(k => l.some(c => c.jour === k));
    return carte('Emploi du temps', j.map(k => `<h3>${JOURS[k]}</h3>${l.filter(c => c.jour === k).sort((a, b) => a.debut.localeCompare(b.debut)).map(c => ligne(`<strong>${esc(c.matiere)}</strong><em>${esc([c.prof, c.salle].filter(Boolean).join(' · '))}</em>`, esc(c.debut) + ' – ' + esc(c.fin))).join('')}`).join('') || vide('L\'emploi du temps n\'est pas encore publié'), l.length ? '<button class="lien" onclick="edtPDF()">Télécharger (PDF)</button>' : '') + carte('Calendrier', agenda(vue, e).slice(0, 25).map(v => ligne(`${esc(v.t)}<em>${badge(v.l, v.b)} ${esc(v.s || '')}</em>`, date(v.d))).join('') || vide('Rien de prévu'));
  },
  vie: (x, i = actif) => {
    const { vue, e, actions } = x, a = e.absences, dem = new Map((vue.envois || []).filter(v => v.type === 'justificatif').map(v => [v.ref_id, v]).reverse());
    return `${carte('Absences et retards', `<div class="grid"><div class="box"><span>Absences</span><strong>${a.total}</strong></div><div class="box ${a.total - a.justifiees > 0 ? 'bad' : ''}"><span>Non justifiées</span><strong>${a.total - a.justifiees}</strong></div><div class="box"><span>Retards</span><strong>${a.retards}</strong></div></div>${a.dernieres.map(y => { const d = dem.get(y.id); return ligne(`<strong>${date(y.date)}</strong> ${esc(y.seance)}<em>${y.type === 'absence' ? 'Absence' : 'Retard'}${y.motif ? ' · ' + esc(y.motif) : ''}</em>${d && !y.justifie ? `<em>${d.statut === 'Traité' ? 'Réponse de l\'école : ' + esc(d.reponse || '') : 'Justificatif envoyé, en attente de l\'école'}</em>` : ''}`, y.justifie ? badge('Justifiée', 'g') : PARENT && actions && y.type === 'absence' && (!d || d.statut === 'Traité') ? `<button class="b2" onclick="formulaire('justificatif','${esc(y.id)}',${i})">Justifier</button>` : badge(y.type === 'absence' ? 'Non justifiée' : 'Retard', y.type === 'absence' ? 'r' : 'a')); }).join('')}`)}
      ${(e.discipline || []).length ? carte('Discipline', e.discipline.map(d => ligne(`${esc(d.type)}<em>${date(d.date)}</em>`, badge(d.sanction, 'r'))).join('')) : ''}
      ${carte('Convocations et incidents', (e.notifications || []).filter(n => ['convocation', 'incident'].includes(n.type)).map(n => blocNotif(n, x, i)).join('') || vide('Aucune convocation'))}`;
  },
  paiements: ({ vue, e }, i = actif) => {
    const f = e.finances, enLigne = (vue.paiementsEnLigne || []).filter(p => p.eleveId === e.id), type = { 'Réussi': 'g', 'Échoué': 'r' };
    return `${carte('Frais de scolarité', `<div class="grid"><div class="box ${f.echu > 0 ? 'bad' : 'good'}"><span>En retard</span><strong>${money(f.echu)}</strong></div><div class="box"><span>Reste sur l'année</span><strong>${money(f.reste)}</strong></div><div class="box good"><span>Déjà payé</span><strong>${money(f.paye)}</strong></div><div class="box"><span>Prochaine échéance</span><strong class="pt2">${f.prochaine ? money(f.prochaine.reste) + ' · ' + date(f.prochaine.echeance) : 'Tout est réglé'}</strong></div></div><div class="jauge" title="Payé : ${money(f.paye)} sur ${money(f.paye + f.reste)}"><i style="width:${f.paye + f.reste ? Math.round(f.paye / (f.paye + f.reste) * 100) : 100}%"></i></div>${(vue.paiement || []).length && f.reste > 0 ? `<button class="btn" type="button" onclick="ouvrirPaiement(${i})">Payer par Mobile Money</button>` : ''}`)}
      ${enLigne.length ? carte('Paiements en ligne', enLigne.slice(0, 5).map(p => ligne(`<strong>${money(p.montant)}</strong><em>${date(p.date)} · ${p.operateur === 'mtn' ? 'MTN Mobile Money' : 'Airtel Money'}${p.simulation ? ' · simulation' : ''}${p.recu ? ' · reçu ' + esc(p.recu) : ''}</em>${p.message ? `<em>${esc(p.message)}</em>` : ''}`, badge(p.statut, type[p.statut] || 'a'))).join('')) : ''}
      ${carte('Reçus de paiement', f.paiements.map((p, i) => [p, i]).reverse().map(([p, i]) => ligne(`<strong>Reçu ${esc(p.num)}</strong><em>${date(p.date)} · ${esc(p.mode)}</em><em>${(p.lignes || []).map(l => esc(l.libelle)).join(', ')}</em>`, `<strong>${money(p.montant)}</strong><button class="b2" onclick="recuPDF(${i})">Télécharger</button>`)).join('') || vide('Aucun paiement enregistré'), f.paiements.length ? '<button class="lien" onclick="relevePDF()">Relevé de l\'année (PDF)</button>' : '')}
      ${carte('Échéances à venir', (f.echeances || []).map(c => ligne(`${esc(c.libelle)}<em>échéance ${date(c.echeance)}${c.retard ? ' · <b>en retard</b>' : ''}</em>`, money(c.reste))).join('') || vide('Tout est réglé, merci !'))}`;
  },
  messages: ({ vue, e, actions }, i = actif) => `${actions ? carte('Écrire à l\'administration', `<p class="mini">Votre message arrive au secrétariat et à la direction, au sujet de ${esc(e.prenom)}.</p><div class="act"><button class="b2" onclick="formulaire('message','',${i})">Envoyer un message</button><button class="b3" onclick="formulaire('rendezvous','',${i})">Demander un rendez-vous</button></div>`) : ''}
      ${carte('Mes envois', (vue.envois || []).filter(v => v.eleve_id === e.id).map(v => `<div class="notif"><div>${badge({ message: 'Message', rendezvous: 'Rendez-vous', justificatif: 'Justificatif', reponse: 'Réponse à une convocation' }[v.type] || v.type, 'b')} ${badge(v.statut === 'Traité' ? 'Traité' : 'Envoyé', v.statut === 'Traité' ? 'g' : 'a')}<p>${esc(v.texte)}</p>${v.fichier_nom ? `<em>Pièce jointe : ${esc(v.fichier_nom)}</em>` : ''}${v.reponse ? `<div class="rdv"><strong>Réponse de l'école :</strong> ${esc(v.reponse)}</div>` : ''}</div><time>${date(v.cree_le)}</time></div>`).join('') || vide('Aucun envoi'))}`,
  notifs: () => carte('Notifications', enfants.flatMap((x, i) => (x.e.notifications || []).map(n => ({ n, x, i }))).sort((a, b) => String(b.n.date).localeCompare(String(a.n.date))).map(({ n, x, i }) => (enfants.length > 1 ? `<div class="qui">${esc(x.e.prenom)}</div>` : '') + blocNotif(n, x, i)).join('') || vide('Aucune notification'))
};
// Ouvrir la liste marque tout comme lu : l'école voit que le message est arrivé.
async function notifications(){
  onglet = 'notifs'; afficher(); scrollTo(0, 0);
  for (const c of comptes){
    const l = enfants.filter(x => x.compte === c), ids = [...new Set(l.flatMap(x => nonLues(x).map(n => n.id)))]; if (!ids.length) continue;
    l.forEach(x => ids.forEach(id => x.lues.add(id)));
    if (l[0].actions) api(c.token, '/lu', { ids }).catch(() => {});
  }
  $('non-lues').hidden = true;
}

/* ── Envois ── */
const TITRES = { message: 'Message à l\'école', rendezvous: 'Demande de rendez-vous', justificatif: 'Justifier l\'absence', reponse: 'Proposer une autre date' };
const AIDES = { message: 'Votre message', rendezvous: 'Motif et dates possibles', justificatif: 'Motif de l\'absence (maladie, deuil, voyage…)', reponse: 'Dates et heures où vous êtes disponible' };
function formulaire(type, refId, i){
  $('f-titre').textContent = TITRES[type] + ' — ' + enfants[i].e.prenom; $('f-label').textContent = AIDES[type]; $('f-texte').value = ''; $('f-fichier').value = ''; $('f-piece').hidden = !['justificatif', 'message'].includes(type); $('f-err').hidden = true;
  $('f-form').onsubmit = async ev => {
    ev.preventDefault(); const b = $('f-ok'); b.disabled = true; $('f-err').hidden = true;
    try { const f = $('f-fichier').files[0], texte = $('f-texte').value.trim(); if (!texte && !f) throw new Error('Écrivez un message ou joignez un document'); await envoyer({ type, refId, texte, ...(f ? { fichier: await lireFichier(f) } : {}) }, i, true); $('fenetre').close(); }
    catch (e) { $('f-err').textContent = e.message; $('f-err').hidden = false; } finally { b.disabled = false; }
  };
  $('fenetre').showModal();
}
async function envoyer(corps, i, propager){
  const x = enfants[i];
  try { await api(x.compte.token, '/messages', { ...corps, eleveId: x.e.id }); await charger(); avis('Envoyé à l\'école'); }
  catch (e) { if (propager) throw e; avis(e.message, true); }
}
/* ── Paiement Mobile Money : la demande part sur le téléphone du parent, le reçu arrive tout seul. ── */
function ouvrirPaiement(i){
  const x = enfants[i], f = x.e.finances, ops = x.vue.paiement; let suivi = 0;
  $('p-titre').textContent = 'Payer les frais de ' + x.e.prenom; $('p-montant').value = f.echu > 0 ? f.echu : f.prochaine?.reste || f.reste; $('p-montant').max = f.reste;
  $('p-operateur').innerHTML = ops.map(p => `<option value="${esc(p.id)}">${esc(p.nom)}</option>`).join(''); $('p-tel').value = x.compte.ident;
  $('p-simulation').hidden = !ops.some(p => p.simulation); $('p-saisie').hidden = false; $('p-suivi').hidden = true; $('p-err').hidden = true; $('p-ok').hidden = false; $('p-ok').disabled = false;
  const dire = (t, c = 'info') => { $('p-suivi').className = c; $('p-suivi').textContent = t; $('p-suivi').hidden = false; };
  $('p-form').onsubmit = async ev => {
    ev.preventDefault(); $('p-err').hidden = true; $('p-ok').disabled = true;
    try {
      let p = (await api(x.compte.token, '/paiements', { eleveId: x.e.id, montant: Number($('p-montant').value), operateur: $('p-operateur').value, tel: $('p-tel').value })).paiement;
      $('p-saisie').hidden = true; $('p-ok').hidden = true; const mien = suivi = Date.now();
      dire('Demande envoyée. Regardez votre téléphone et validez avec votre code secret…');
      while (p.statut === 'En attente' && suivi === mien && $('payer').open && Date.now() - mien < 180000){
        await new Promise(r => setTimeout(r, 3000));
        try { p = (await api(x.compte.token, '/paiements/' + encodeURIComponent(p.id))).paiement; } catch (_) { /* coupure : on redemande */ }
      }
      if (p.statut === 'Réussi') dire('Paiement de ' + money(p.montant) + ' reçu. Merci !' + (p.recu ? ' Votre reçu ' + p.recu + ' est dans la liste.' : ' Le reçu arrivera dans quelques minutes.'), 'info ok');
      else if (p.statut === 'Échoué'){ $('p-suivi').hidden = true; $('p-saisie').hidden = false; $('p-ok').hidden = false; $('p-err').textContent = p.message || 'Paiement refusé ou annulé'; $('p-err').hidden = false; }
      else dire('L\'opérateur n\'a pas encore confirmé. Ne payez pas une deuxième fois : le résultat s\'affichera dans « Paiements en ligne ».');
      await charger();
    } catch (e) { $('p-err').textContent = e.message; $('p-err').hidden = false; } finally { $('p-ok').disabled = false; }
  };
  $('payer').showModal();
}
async function rendre(ressourceId, input){
  const f = input.files[0]; if (!f) return;
  try { avis('Envoi en cours…'); await api(enfants[actif].compte.token, '/rendus', { ressourceId, fichier: await lireFichier(f) }); await charger(); avis('Travail rendu à ton professeur'); }
  catch (e) { avis(e.message, true); }
}

/* ── PDF (fabriqués sur l'appareil) ── */
const nomPDF = t => { const { e } = enfants[actif]; return t + ' - ' + e.prenom + ' ' + e.nom + '.pdf'; };
function recuPDF(i){ const { vue, e } = enfants[actif], p = e.finances.paiements[i]; KPDF.recu(vue.ecole, e, p, e.finances, vue.famille.nom).telecharger(nomPDF('Recu ' + p.num)); }
function relevePDF(){ const { vue, e } = enfants[actif]; KPDF.releve(vue.ecole, e, e.finances).telecharger(nomPDF('Releve des paiements')); }
function bulletinPDF(i){ const { vue, e } = enfants[actif], b = e.bulletins[i]; KPDF.bulletin(vue.ecole, e, b).telecharger(nomPDF('Bulletin ' + TRI[b.trimestre])); }
function edtPDF(){ const { vue, e } = enfants[actif]; KPDF.emploiDuTemps(vue.ecole, 'EMPLOI DU TEMPS — ' + e.classe, e.emploiDuTemps).telecharger(nomPDF('Emploi du temps')); }

(function(){
  // Connexion enregistrée par l'ancienne version de l'espace parents.
  const ancien = PARENT && localStorage.getItem('kinta_parent_token'), memo = lireLocal('kinta_parent_memo', {});
  if (ancien){ if (!comptes.length) comptes = [{ cle: (memo.ecole || '') + '|' + String(memo.tel || '').replace(/\D/g, '').slice(-9), token: ancien, ecole: memo.ecole || '', ident: memo.tel || '' }]; garder(CLE_COMPTES, comptes); localStorage.removeItem('kinta_parent_token'); }
  if (comptes[0]){ $('c-ecole').value = comptes[0].ecole; $('c-ident').value = comptes[0].ident; }
  if (comptes.length) charger();
  setInterval(() => { if (comptes.length && !document.hidden && !$('fenetre').open && !$('payer')?.open && $('connexion').hidden) charger().catch(() => {}); }, 120000);
})();
