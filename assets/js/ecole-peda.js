'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — ÉTAPE 2 : PÉDAGOGIE
   Programme et coefficients, professeurs, saisie des notes, conseils de classe,
   bulletins, procès-verbaux, examens, passage à l'année suivante.
════════════════════════════════════════════ */
const SC = window.SCOLAIRE;
const TRI_LABEL = { T1: '1er trimestre', T2: '2e trimestre', T3: '3e trimestre', AN: 'Année' };
const canPeda = () => roleIs('admin', 'censeur');
let PROFS = [];

// Valeurs par défaut des nouvelles données (écoles créées avant les étapes 2 à 4).
const _ensureEcole1 = ensureEcole;
window.ensureEcole = function(){
  _ensureEcole1();
  if (!Array.isArray(db.matieres) || !db.matieres.length) db.matieres = SC.MATIERES_DEFAUT.map(m => ({ ...m }));
  if (!db.programme || typeof db.programme !== 'object' || Array.isArray(db.programme) || !Object.keys(db.programme).length) db.programme = SC.programmeParDefaut();
  ['affectations', 'evaluations', 'emploiDuTemps', 'absences', 'incidents', 'presencesPersonnel', 'avances', 'paies', 'convocations', 'notifications', 'ressources', 'cahierTextes', 'demandesReouverture', 'remplacements', 'appels'].forEach(k => { if (!Array.isArray(db[k])) db[k] = []; });
  ['validations', 'conseils', 'decisionsAnnuelles', 'examens', 'codesParents', 'codesEleves', 'bulletinsMensuels'].forEach(k => { if (!db[k] || typeof db[k] !== 'object' || Array.isArray(db[k])) db[k] = {}; });
  db.reglagesPaie = { ...SC.reglagesPaieParDefaut(), ...(db.reglagesPaie || {}) };
};
Object.assign(PAGE_TITLES, { notes: 'Notes', bulletins: 'Bulletins & examens', programme: 'Programme & professeurs' });
Object.assign(PAGE_RENDERERS, { notes: () => renderNotes(true), bulletins: () => switchBullTab(bullTab), programme: () => switchProgTab(progTab) });

async function chargerProfs(){
  if (roleIs('professeur')){ PROFS = [{ id: CU.id, nom: CU.label, login: CU.username, role: 'professeur' }]; return; }
  if (!roleIs('admin', 'censeur', 'secretaire')) return;
  try { PROFS = (await apiCall('GET', '/ecole/professeurs')).professeurs || []; } catch (_) { PROFS = []; }
}
const nomMatiere = id => (db.matieres || []).find(m => m.id === id)?.nom || id;
const trimestreCourant = () => SC.trimestreDeLaDate(db.calendrier, today());
// Pour la saisie : le dernier trimestre commencé (jamais un trimestre à venir).
function trimestreSaisie(){
  const t = today(), commences = (db.calendrier?.trimestres || []).filter(x => x.debut <= t);
  return commences.length ? commences[commences.length - 1].id : 'T1';
}
// Toutes les notes s'affichent sur 20, même celles saisies autrefois sur une autre base.
const note20 = (ev, v) => { const n = Number(String(v).replace(',', '.')); return v === '' || v === null || v === undefined || !Number.isFinite(n) || Number(ev.sur || 20) === 20 ? v : Math.round(n * 2000 / ev.sur) / 100; };
const mesAffectations = () => (db.affectations || []).filter(a => a.profId === CU?.id);
// Classes visibles : toutes pour la direction et le censeur, les siennes pour un professeur.
function classesPedagogie(){
  if (!roleIs('professeur')) return classesTriees();
  const ids = new Set([...mesAffectations().map(a => a.classeId), ...(db.emploiDuTemps || []).filter(c => c.profId === CU.id).map(c => c.classeId)]);
  return classesTriees().filter(c => ids.has(c.id));
}
function remplirSelect(sel, options, valeur){
  if (!sel) return;
  const current = valeur ?? sel.value;
  sel.innerHTML = options.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
  if (options.some(o => o.value === current)) sel.value = current;
}
const elevesClasse = classeId => actifs().filter(e => e.classeId === classeId).sort((a, b) => nomEleve(a).localeCompare(nomEleve(b), 'fr'));
const fmtNote = v => v === null || v === undefined ? '—' : String(Math.round(v * 100) / 100).replace('.', ',');

/* ════════════════ NOTES ════════════════ */
function renderNotes(resetFiltres){
  ensureEcole();
  const classes = classesPedagogie();
  remplirSelect(g('nt-classe'), classes.map(c => ({ value: c.id, label: c.nom })));
  if (resetFiltres && !g('nt-tri').dataset.init){ g('nt-tri').value = trimestreSaisie(); g('nt-tri').dataset.init = '1'; }
  const classe = classeById(gv('nt-classe'));
  if (!classe){ g('t-evals').innerHTML = emptyR(6, roleIs('professeur') ? 'Aucune classe ne vous est encore attribuée. La direction ou le censeur vous attribue vos classes dans « Programme & professeurs ».' : 'Créez d\'abord les classes'); g('nt-recap').innerHTML = ''; g('nt-etat').innerHTML = ''; return; }
  let matieres = SC.matieresClasse(db, classe);
  if (roleIs('professeur')) matieres = matieres.filter(m => mesAffectations().some(a => a.classeId === classe.id && a.matiereId === m.matiereId));
  remplirSelect(g('nt-matiere'), matieres.map(m => ({ value: m.matiereId, label: m.matiere.nom + ' (coef. ' + m.coef + ')' })));
  // Un trimestre qui n'a pas commencé ne peut pas être choisi.
  [...g('nt-tri').options].forEach(op => { const ok = EC.trimestreCommence(db.calendrier, op.value, today()), t = (db.calendrier.trimestres || []).find(x => x.id === op.value); op.disabled = !ok; op.textContent = TRI_LABEL[op.value] + (ok ? '' : ' — commence le ' + fmtDate(t?.debut || '')); });
  if (g('nt-tri').selectedOptions[0]?.disabled) g('nt-tri').value = trimestreSaisie();
  const matiereId = gv('nt-matiere'), tri = gv('nt-tri');
  const refus = matiereId ? raisonRefus({ classeId: classe.id, matiereId, trimestre: tri }) : 'matière';
  const verrou = !!refus;
  const prof = SC.profDe(db, classe.id, matiereId);
  g('nt-demandes').innerHTML = blocDemandes();
  g('nt-etat').innerHTML = etatSaisie(classe, matiereId, tri, prof);
  g('nt-new').disabled = verrou; g('nt-new').style.display = isDir() ? 'none' : '';
  const evals = (db.evaluations || []).filter(e => e.classeId === classe.id && e.matiereId === matiereId && e.trimestre === tri).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const eleves = elevesClasse(classe.id), mat = SC.estMaternelle(classe);
  g('t-evals').innerHTML = evals.map(ev => {
    const vals = eleves.map(e => ev.notes?.[e.id]).filter(v => v !== undefined && v !== '' && v !== null);
    const nums = vals.filter(v => v !== 'abs' && !SC.COMPETENCES[v]).map(v => Number(String(v).replace(',', '.')) * 20 / (ev.sur || 20));
    return `<tr><td>${esc(fmtDate(ev.date))}</td><td class="bold">${esc(ev.libelle)}</td><td>${ev.type === 'composition' ? '<span class="badge b-purple">Composition</span>' : ev.type === 'mensuelle' ? '<span class="badge b-green">Composition du mois</span>' : '<span class="badge b-blue">Devoir</span>'}</td><td>${vals.length} / ${eleves.length}</td><td>${nums.length ? fmtNote(nums.reduce((s, v) => s + v, 0) / nums.length) + ' /20' : '—'}</td>
      <td><div style="display:flex;gap:5px"><button class="btn btn-outline btn-xs" onclick="openEvaluation('${esc(ev.id)}')">${verrou ? 'Voir' : icon('edit') + ' Saisir'}</button><button class="btn btn-outline btn-xs" onclick="openHistoriqueEvaluation('${esc(ev.id)}')" title="Historique des changements" aria-label="Historique des changements">${icon('clock')}</button>${!verrou ? `<button class="btn btn-danger btn-xs" onclick="supprimerEvaluation('${esc(ev.id)}')">×</button>` : ''}</div></td></tr>`;
  }).join('') || emptyR(6, matiereId ? 'Aucune évaluation pour ce trimestre.' + (verrou ? '' : ' Cliquez sur « + Nouvelle évaluation ».') : 'Choisissez une matière');
  // Récapitulatif : toutes les notes de la matière et la moyenne de chaque élève.
  sg('nt-recap-title', 'Récapitulatif — ' + (matiereId ? nomMatiere(matiereId) : '') + ' — ' + TRI_LABEL[tri]);
  if (!evals.length){ g('nt-recap').innerHTML = '<div class="sec-empty">Les moyennes apparaîtront ici après la première saisie.</div>'; return; }
  const mode = db.reglagesEcole?.calculMoyenne || '50-50';
  const lignes = eleves.map(e => ({ e, r: mat ? null : SC.moyenneMatiere(evals, e.id, mode), comp: mat ? SC.competenceMatiere(evals, e.id) : null }));
  const rg = SC.rangs(lignes.map(l => ({ id: l.e.id, moyenne: l.r?.moyenne ?? null })));
  g('nt-recap').innerHTML = `<table><thead><tr><th>Élève</th>${evals.map(ev => `<th class="c">${esc(ev.libelle)}<div class="sec-sub">${ev.type === 'composition' ? 'compo' : ev.type === 'mensuelle' ? 'compo du mois' : 'devoir'}${mat ? '' : ' /20'}</div></th>`).join('')}${mat ? '<th>Appréciation</th>' : '<th>Moy. devoirs</th><th>Compo</th><th>Moyenne /20</th><th>Rang</th>'}</tr></thead><tbody>${lignes.map(({ e, r, comp }) => `<tr><td class="bold">${esc(nomEleve(e))}</td>${evals.map(ev => { const v = note20(ev, ev.notes?.[e.id]); return `<td class="c">${v === undefined || v === '' ? '—' : v === 'abs' ? '<span class="badge b-gray">abs</span>' : esc(String(v))}</td>`; }).join('')}${mat ? `<td>${comp ? esc(SC.COMPETENCES[comp]) : '—'}</td>` : `<td>${fmtNote(r.devoirs)}</td><td>${fmtNote(r.composition)}</td><td class="bold ${r.moyenne !== null && r.moyenne < 10 ? 'txt-red' : ''}">${fmtNote(r.moyenne)}</td><td>${rg.get(e.id)?.rang || '—'}</td>`}</tr>`).join('')}</tbody></table>`;
}
/* ── Qui peut saisir ──
   Seul le professeur de la matière change une note. La direction rouvre la saisie, il corrige. */
function raisonRefus(ev){ return isDir() ? 'direction' : EC.refusSaisie(db, ev, CU?.id, today()); }
const demandeEnCours = (classeId, matiereId, tri) => (db.demandesReouverture || []).find(d => d.classeId === classeId && d.matiereId === matiereId && d.trimestre === tri && d.statut === 'En attente');
function etatSaisie(classe, matiereId, tri, prof){
  if (!matiereId) return '';
  const v = db.validations?.[classe.id + '|' + tri], rouverte = (v?.rouvertes || []).includes(matiereId), ferme = v && !rouverte;
  const args = `'${esc(classe.id)}','${esc(matiereId)}','${tri}'`, attente = demandeEnCours(classe.id, matiereId, tri);
  const calcul = `<div class="sec-sub" style="margin-bottom:10px">Professeur : <strong>${esc(prof?.profNom || 'non attribué')}</strong> · Notes de 0 à 20 · Calcul de la moyenne : ${esc({ '50-50': '50 % devoirs, 50 % composition', '1-2': '1/3 devoirs, 2/3 composition', toutes: 'moyenne de toutes les notes' }[db.reglagesEcole?.calculMoyenne || '50-50'])}</div>`;
  const boite = (cls, texte, action = '') => `<div class="alert-box ${cls}" style="margin-bottom:12px;align-items:center"><span>${ferme ? '🔒' : 'ℹ'}</span><span style="flex:1">${texte}</span>${action}</div>`;
  const valide = ferme ? `Notes validées le ${esc(fmtDate(v.date))} par ${esc(v.par)}. ` : '';
  if (isDir()) return boite(ferme ? 'ab-green' : 'ab-blue', valide + (ferme ? 'Pour une correction, rouvrez la saisie : le professeur modifiera lui-même ses notes.' : 'Consultation seule : les notes sont saisies et corrigées par le professeur de la matière.'), ferme ? `<button class="btn btn-outline btn-sm" onclick="rouvrirMatiere(${args})">Rouvrir pour ${esc(prof?.profNom || 'le professeur')}</button>` : rouverte ? `<button class="btn btn-outline btn-sm" onclick="refermerMatiere(${args})">Refermer la saisie</button>` : '') + calcul;
  if (ferme && SC.profDe(db, classe.id, matiereId)?.profId === CU?.id) return boite('ab-green', valide + (attente ? 'Votre demande de réouverture a été envoyée à la direction le ' + esc(fmtDate(attente.date)) + '.' : 'Une erreur à corriger ? Demandez la réouverture à la direction.'), attente ? '' : `<button class="btn btn-outline btn-sm" onclick="demanderReouverture(${args})">Demander la réouverture</button>`) + calcul;
  if (ferme) return boite('ab-green', valide, canPeda() ? `<button class="btn btn-outline btn-sm" onclick="rouvrirMatiere(${args})">Rouvrir la saisie</button>` : '') + calcul;
  return (roleIs('censeur') && raisonRefus({ classeId: classe.id, matiereId, trimestre: tri }) ? boite('ab-blue', 'Consultation seule : les notes sont saisies par le professeur de la matière.') : rouverte ? boite('ab-amber', 'La direction a rouvert la saisie de cette matière : vous pouvez corriger.') : '') + calcul;
}
function demanderReouverture(classeId, matiereId, trimestre){
  ecModal('Demander la réouverture de la saisie', `<div class="sec-sub" style="margin-bottom:8px">${esc(nomMatiere(matiereId))} · ${esc(nomClasse(classeId))} · ${esc(TRI_LABEL[trimestre])}</div><div class="fg"><label class="fl">Motif *</label><textarea class="fi" rows="3" id="dr-motif" placeholder="Ex. erreur de saisie sur la composition de…"></textarea></div>`, async () => {
    const motif = gv('dr-motif').trim(); if (!motif){ toast('Expliquez la correction à faire', 'red'); return; }
    const ok = await commitEcole(() => db.demandesReouverture.push({ id: nid('DR'), classeId, trimestre, matiereId, profId: CU.id, profNom: CU.label, motif, statut: 'En attente', date: today() }), 'Demande envoyée à la direction');
    if (ok) closeM('m-ec');
  }, 'Envoyer la demande');
}
const changerValidation = (classeId, tri, fn) => { const cle = classeId + '|' + tri, v = db.validations[cle]; if (v) db.validations = { ...db.validations, [cle]: fn(v) }; };
const rouvrirMatiere = (classeId, matiereId, tri) => commitEcole(() => {
  changerValidation(classeId, tri, v => ({ ...v, rouvertes: [...new Set([...(v.rouvertes || []), matiereId])] }));
  db.demandesReouverture.forEach(d => { if (d.classeId === classeId && d.matiereId === matiereId && d.trimestre === tri && d.statut === 'En attente') Object.assign(d, { statut: 'Acceptée', traitePar: CU?.label, traiteLe: today() }); });
}, 'Saisie rouverte : le professeur peut corriger ses notes');
const refermerMatiere = (classeId, matiereId, tri) => commitEcole(() => changerValidation(classeId, tri, v => ({ ...v, rouvertes: (v.rouvertes || []).filter(x => x !== matiereId) })), 'Saisie refermée');
const refuserReouverture = id => commitEcole(() => { Object.assign(db.demandesReouverture.find(d => d.id === id), { statut: 'Refusée', traitePar: CU?.label, traiteLe: today() }); }, 'Demande refusée');
function blocDemandes(){
  const liste = canPeda() ? (db.demandesReouverture || []).filter(d => d.statut === 'En attente') : [];
  return liste.length ? `<div class="card" style="margin-bottom:12px"><div class="card-title" style="margin-bottom:6px">Réouvertures demandées par les professeurs</div>${liste.map(d => `<div class="ca-row"><div><strong>${esc(d.profNom)}</strong> — ${esc(nomMatiere(d.matiereId))}, ${esc(nomClasse(d.classeId))}, ${esc(TRI_LABEL[d.trimestre])}<div class="sec-sub">${esc(fmtDate(d.date))} · ${esc(d.motif)}</div></div><div style="display:flex;gap:5px"><button class="btn btn-green btn-xs" onclick="rouvrirMatiere('${esc(d.classeId)}','${esc(d.matiereId)}','${esc(d.trimestre)}')">Rouvrir</button><button class="btn btn-outline btn-xs" onclick="refuserReouverture('${esc(d.id)}')">Refuser</button></div></div>`).join('')}</div>` : '';
}
let evalEdit = null;
function openEvaluation(id){
  const classe = classeById(gv('nt-classe')), matiereId = gv('nt-matiere'), tri = gv('nt-tri');
  const ev = id ? db.evaluations.find(x => x.id === id) : null;
  if (!classe || (!matiereId && !ev)) return;
  evalEdit = ev ? ev.id : null;
  const cl = ev ? classeById(ev.classeId) : classe, mat = SC.estMaternelle(cl);
  const verrou = !!raisonRefus({ classeId: cl.id, matiereId: ev?.matiereId || matiereId, trimestre: ev?.trimestre || tri });
  if (!ev && verrou) return;
  const nb = (db.evaluations || []).filter(x => x.classeId === cl.id && x.matiereId === (ev?.matiereId || matiereId) && x.trimestre === (ev?.trimestre || tri)).length;
  sg('mn-title', (ev ? 'Notes' : 'Nouvelle évaluation') + ' — ' + nomMatiere(ev?.matiereId || matiereId) + ' — ' + cl.nom + ' — ' + TRI_LABEL[ev?.trimestre || tri]);
  g('mn-libelle').value = ev?.libelle || (mat ? 'Observation ' + (nb + 1) : 'Devoir n°' + (nb + 1));
  g('mn-type').value = ev?.type || 'devoir'; g('mn-date').value = ev?.date || today(); g('mn-date').max = today();
  g('mn-type').parentElement.style.display = mat ? 'none' : '';
  g('mn-aide').textContent = mat ? 'Choisissez pour chaque enfant : Acquis, En cours d\'acquisition ou Non acquis.' : 'Notes de 0 à 20. Tapez la note puis Entrée pour passer à l\'élève suivant. « abs » = absent (la note ne compte pas).';
  const eleves = elevesClasse(cl.id);
  g('mn-list').innerHTML = eleves.map((e, i) => { const v = (ev ? note20(ev, ev.notes?.[e.id]) : '') ?? ''; return `<div class="mn-row"><span class="mn-n">${i + 1}</span><span class="mn-name">${esc(nomEleve(e))}</span>${mat
    ? `<select class="fs mn-in" data-eleve="${esc(e.id)}"${verrou ? ' disabled' : ''}><option value="">—</option>${Object.entries(SC.COMPETENCES).map(([k, l]) => `<option value="${k}"${v === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`
    : `<span class="mn-saisie"><input class="fi mn-in" inputmode="decimal" enterkeyhint="${i === eleves.length - 1 ? 'done' : 'next'}" data-eleve="${esc(e.id)}" value="${esc(String(v))}" placeholder="—" aria-label="Note de ${esc(nomEleve(e))}"${verrou ? ' disabled' : ''} onkeydown="noteSuivante(event,${i})" oninput="statsSaisie()"/><button type="button" class="mn-abs" aria-pressed="${v === 'abs'}" aria-label="${esc(nomEleve(e))} absent"${verrou ? ' disabled' : ''} onclick="basculerAbs(this)">Abs</button></span>`}</div>`; }).join('') || '<div class="sec-empty">Aucun élève dans cette classe</div>';
  document.querySelectorAll('#m-notes .modal-ftr .btn-green').forEach(b => b.disabled = verrou);
  statsSaisie(); openM('m-notes');
  setTimeout(() => g('mn-list').querySelector('.mn-in')?.focus(), 80);
}
/* Le clavier numérique des téléphones n'a pas de lettres : le bouton « Abs » remplace la saisie de « abs ». */
function basculerAbs(btn){
  const input = btn.parentElement.querySelector('.mn-in'); if (!input || input.disabled) return;
  input.value = input.value.trim().toLowerCase() === 'abs' ? '' : 'abs'; statsSaisie();
}
function noteSuivante(e, i){ if (e.key === 'Enter'){ e.preventDefault(); const ins = [...document.querySelectorAll('#mn-list .mn-in')]; (ins[i + 1] || g('mn-libelle')).focus(); ins[i + 1]?.select?.(); } }
function lireNote(input, sur){
  const raw = String(input.value || '').trim().toLowerCase().replace(',', '.');
  if (!raw) return { ok: true, v: undefined };
  if (raw === 'abs' || raw === 'a') return { ok: true, v: 'abs' };
  if (SC.COMPETENCES[input.value]) return { ok: true, v: input.value };
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > sur) return { ok: false };
  return { ok: true, v: Math.round(n * 100) / 100 };
}
function statsSaisie(){
  const sur = 20, ins = [...document.querySelectorAll('#mn-list .mn-in')];
  let saisies = 0, total = 0, nb = 0, erreurs = 0;
  ins.forEach(i => { const r = lireNote(i, sur); i.classList.toggle('err', !r.ok); i.parentElement.querySelector('.mn-abs')?.setAttribute('aria-pressed', String(r.v === 'abs')); if (!r.ok){ erreurs++; return; } if (r.v !== undefined) saisies++; if (typeof r.v === 'number'){ total += r.v; nb++; } });
  sg('mn-stats', saisies + ' / ' + ins.length + ' saisies' + (nb ? ' · moyenne ' + fmtNote(total / nb * 20 / sur) + ' /20' : '') + (erreurs ? ' · ' + erreurs + ' note(s) invalide(s)' : ''));
}
async function saveEvaluation(){
  const libelle = gv('mn-libelle').trim(), sur = 20;
  if (!libelle){ toast('Donnez un nom à l\'évaluation', 'red'); return; }
  if (gv('mn-date') > today()){ toast('La date de l\'évaluation ne peut pas être dans le futur', 'red'); return; }
  const notes = {}; let erreur = false;
  document.querySelectorAll('#mn-list .mn-in').forEach(i => { const r = lireNote(i, sur); if (!r.ok) erreur = true; else if (r.v !== undefined) notes[i.dataset.eleve] = r.v; });
  if (erreur){ toast('Corrigez les notes en rouge (entre 0 et ' + sur + ', ou « abs »)', 'red'); return; }
  const old = evalEdit ? db.evaluations.find(x => x.id === evalEdit) : null;
  const data = { ...(old || {}), id: old?.id || nid('EV'), classeId: old?.classeId || gv('nt-classe'), matiereId: old?.matiereId || gv('nt-matiere'), trimestre: old?.trimestre || gv('nt-tri'), type: gv('mn-type'), libelle, date: gv('mn-date') || today(), sur, notes, parId: old?.parId || CU?.id, parNom: old?.parNom || CU?.label, majLe: new Date().toISOString() };
  const ok = await commitEcole(() => { const i = db.evaluations.findIndex(x => x.id === data.id); if (i >= 0) db.evaluations[i] = data; else db.evaluations.push(data); }, 'Notes enregistrées');
  if (ok) closeM('m-notes');
}
function supprimerEvaluation(id){
  const ev = db.evaluations.find(x => x.id === id);
  confirmDo(`Supprimer l'évaluation « ${ev.libelle} » et toutes ses notes ?`, () => commitEcole(() => { db.evaluations = db.evaluations.filter(x => x.id !== id); }, 'Évaluation supprimée'));
}

/* ════════════════ PROGRAMME & PROFESSEURS ════════════════ */
let progTab = 'coef';
function switchProgTab(tab){
  progTab = tab; ensureEcole();
  ['coef', 'profs', 'matieres'].forEach(t => { g('pg-tab-' + t)?.classList.toggle('on', t === tab); const p = g('pg-pane-' + t); if (p) p.style.display = t === tab ? '' : 'none'; });
  if (tab === 'coef') renderProgramme(); else if (tab === 'profs') chargerProfs().then(renderAffectations); else renderMatieres();
}
function clesProgramme(){
  const cles = [];
  EC.NIVEAUX.forEach(n => { if (n.series) n.series.forEach(s => { if (!(n.code === '2nde' && s === 'D')) cles.push({ value: n.code + '|' + s, label: n.nom + ' série ' + s }); }); else cles.push({ value: n.code, label: n.nom + ' (' + n.cycle + ')' }); });
  return cles;
}
function renderProgramme(){
  remplirSelect(g('pg-cle'), clesProgramme(), g('pg-cle').value || '6e');
  const liste = db.programme[gv('pg-cle')] || [];
  g('t-programme').innerHTML = liste.map(x => programmeRow(x)).join('');
  totalProgramme();
}
function programmeRow(x = {}){
  return `<tr><td><select class="fs" data-f="matiereId" onchange="totalProgramme()">${(db.matieres || []).map(m => `<option value="${esc(m.id)}"${m.id === x.matiereId ? ' selected' : ''}>${esc(m.nom)}</option>`).join('')}</select></td><td><input class="fi" type="number" min="0" step="0.5" data-f="coef" value="${esc(x.coef ?? 1)}" oninput="totalProgramme()" style="max-width:110px"/></td><td><button class="btn btn-danger btn-xs" onclick="this.closest('tr').remove();totalProgramme()">×</button></td></tr>`;
}
function addProgrammeRow(){ g('t-programme').insertAdjacentHTML('beforeend', programmeRow({ coef: 1 })); totalProgramme(); }
function lireProgramme(){ return [...g('t-programme').querySelectorAll('tr')].map(tr => ({ matiereId: tr.querySelector('[data-f=matiereId]').value, coef: Math.max(0, Number(tr.querySelector('[data-f=coef]').value) || 0) })); }
function totalProgramme(){ const l = lireProgramme(); sg('pg-total', l.length + ' matière(s) · total des coefficients : ' + l.reduce((s, x) => s + x.coef, 0)); }
async function saveProgramme(){
  const l = lireProgramme(), ids = l.map(x => x.matiereId);
  if (new Set(ids).size !== ids.length){ toast('Une matière apparaît deux fois', 'red'); return; }
  const cle = gv('pg-cle');
  await commitEcole(() => { db.programme = { ...db.programme, [cle]: l }; }, 'Programme enregistré');
}
function reinitProgramme(){ const cle = gv('pg-cle'), def = SC.programmeParDefaut()[cle] || []; g('t-programme').innerHTML = def.map(x => programmeRow(x)).join(''); totalProgramme(); toast('Programme proposé rechargé : cliquez sur Enregistrer pour le garder', 'amber'); }
function renderAffectations(){
  remplirSelect(g('af-classe'), classesTriees().map(c => ({ value: c.id, label: c.nom })));
  const classe = classeById(gv('af-classe'));
  const profs = PROFS.filter(p => p.role === 'professeur' || p.role === 'censeur');
  g('t-affectations').innerHTML = !classe ? emptyR(3, 'Aucune classe') : SC.matieresClasse(db, classe).map(m => { const a = SC.profDe(db, classe.id, m.matiereId); return `<tr data-matiere="${esc(m.matiereId)}"><td class="bold">${esc(m.matiere.nom)}</td><td>${esc(m.coef)}</td><td><select class="fs"><option value="">— Non attribuée —</option>${profs.map(p => `<option value="${esc(p.id)}"${a?.profId === p.id ? ' selected' : ''}>${esc(p.nom || p.login)}${p.role !== 'professeur' ? ' (' + esc(ROLE_LABELS[p.role] || p.role) + ')' : ''}</option>`).join('')}${a && !profs.some(p => p.id === a.profId) ? `<option value="${esc(a.profId)}" selected>${esc(a.profNom)} (compte inconnu)</option>` : ''}</select></td></tr>`; }).join('') || emptyR(3, 'Aucune matière au programme de ce niveau');
  if (!profs.some(p => p.role === 'professeur')) g('t-affectations').insertAdjacentHTML('afterbegin', `<tr><td colspan="3"><div class="alert-box ab-amber" style="margin:0"><span>⚠</span><span>Aucun compte professeur. Créez-les dans Paramètres → Utilisateurs (rôle « Professeur »).</span></div></td></tr>`);
  const parProf = new Map();
  (db.affectations || []).forEach(a => { const k = a.profNom || a.profId; if (!parProf.has(k)) parProf.set(k, []); parProf.get(k).push(a); });
  g('af-resume').innerHTML = [...parProf.entries()].sort().map(([nom, list]) => { const coefs = list.reduce((s, a) => { const c = classeById(a.classeId); return s + (SC.matieresClasse(db, c || {}).find(m => m.matiereId === a.matiereId)?.coef || 0); }, 0); void coefs; return `<div class="ca-row"><div><strong>${esc(nom)}</strong><div class="sec-sub">${list.map(a => esc(nomMatiere(a.matiereId)) + ' en ' + esc(nomClasse(a.classeId))).join(' · ')}</div></div><div class="ca-r"><strong>${list.length}</strong><span class="sec-sub">cours</span></div></div>`; }).join('') || '<div class="sec-empty">Aucune attribution</div>';
}
async function saveAffectations(){
  const classe = classeById(gv('af-classe')); if (!classe) return;
  const nouvelles = [...g('t-affectations').querySelectorAll('tr[data-matiere]')].map(tr => { const profId = tr.querySelector('select').value; if (!profId) return null; const p = PROFS.find(x => x.id === profId); const old = SC.profDe(db, classe.id, tr.dataset.matiere); return { id: old?.id || nid('AF'), classeId: classe.id, matiereId: tr.dataset.matiere, profId, profNom: p?.nom || p?.login || old?.profNom || '' }; }).filter(Boolean);
  await commitEcole(() => { db.affectations = [...db.affectations.filter(a => a.classeId !== classe.id), ...nouvelles]; }, 'Professeurs de la ' + classe.nom + ' enregistrés');
}
function renderMatieres(){
  g('t-matieres').innerHTML = (db.matieres || []).map(m => { const usages = Object.entries(db.programme || {}).filter(([, l]) => l.some(x => x.matiereId === m.id)).map(([k]) => k.replace('|', ' ')); return `<tr><td class="bold">${esc(m.nom)}</td><td>${usages.length ? `<span class="sec-sub">${esc(usages.join(', '))}</span>` : '<span class="sec-sub">Non utilisée</span>'}</td><td><div style="display:flex;gap:5px"><button class="btn btn-outline btn-xs" onclick="openMatiere('${esc(m.id)}')">${icon('edit')}</button>${!usages.length && !(db.evaluations || []).some(e => e.matiereId === m.id) ? `<button class="btn btn-danger btn-xs" onclick="commitEcole(()=>{db.matieres=db.matieres.filter(x=>x.id!=='${esc(m.id)}')},'Matière supprimée')">×</button>` : ''}</div></td></tr>`; }).join('');
}
function openMatiere(id){
  const m = id ? db.matieres.find(x => x.id === id) : null;
  ecModal(m ? 'Renommer la matière' : 'Nouvelle matière', `<div class="fg"><label class="fl">Nom *</label><input class="fi" id="ma-nom" value="${esc(m?.nom || '')}" placeholder="Lingala, Économie, Comptabilité…"/></div>`, async () => {
    const nom = gv('ma-nom').trim(); if (!nom){ toast('Nom requis', 'red'); return; }
    const ok = await commitEcole(() => { if (m) m.nom = nom; else db.matieres.push({ id: nid('MAT'), nom }); }, 'Matière enregistrée');
    if (ok) closeM('m-ec');
  });
}

/* ════════════════ CONSEILS & BULLETINS ════════════════ */
let bullTab = 'conseil';
function switchBullTab(tab){
  if (tab === 'passage' && !isDir()) tab = 'conseil';
  bullTab = tab; ensureEcole();
  ['conseil', 'mois', 'examens', 'passage'].forEach(t => { g('bu-tab-' + t)?.classList.toggle('on', t === tab); const p = g('bu-pane-' + t); if (p) p.style.display = t === tab ? '' : 'none'; });
  if (tab === 'conseil') renderConseil(); else if (tab === 'mois') renderMensuel(); else if (tab === 'examens') renderExamens(); else renderPassage();
}
const cleConseil = (classeId, tri) => classeId + '|' + tri;
const seuilPassage = () => Number(db.reglagesEcole?.seuilPassage) || 10;
// En maternelle, le passage est automatique ; ailleurs, d'après la moyenne annuelle.
const decisionAnnuelleProposee = (classe, moyenne) => SC.estMaternelle(classe) ? 'Admis' : moyenne === null || moyenne === undefined ? '' : moyenne >= seuilPassage() ? 'Admis' : 'Redouble';
function renderConseil(){
  remplirSelect(g('bu-classe'), classesTriees().map(c => ({ value: c.id, label: c.nom })));
  if (!g('bu-tri').dataset.init){ g('bu-tri').value = trimestreCourant(); g('bu-tri').dataset.init = '1'; }
  const classe = classeById(gv('bu-classe')), tri = gv('bu-tri'), edit = canPeda();
  g('bu-demandes').innerHTML = blocDemandes();
  if (!classe){ g('t-conseil').innerHTML = emptyR(6, 'Aucune classe'); return; }
  if (tri === 'AN') return renderConseilAnnuel(classe, edit);
  const res = SC.resultatsClasse(db, classe, tri), cons = db.conseils?.[cleConseil(classe.id, tri)] || {}, verrou = db.validations?.[cleConseil(classe.id, tri)];
  const av = SC.avancementSaisie(db, classe, tri);
  const t = (db.calendrier.trimestres || []).find(x => x.id === tri);
  const manquantes = SC.matieresClasse(db, classe).filter(m => !(db.evaluations || []).some(e => e.classeId === classe.id && e.trimestre === tri && e.matiereId === m.matiereId)).map(m => m.matiere.nom);
  const complet = av.pct === 100, etape = (n, fait, titre, texte) => `<div class="bu-etape${fait ? ' fait' : ''}"><span>${fait ? '✓' : n}</span><div><strong>${titre}</strong><em>${texte}</em></div></div>`;
  g('bu-etat').innerHTML = `<div class="bu-circuit" aria-label="Étapes avant la publication des bulletins">
      ${etape(1, complet, 'Notes complètes', complet ? 'Toutes les matières ont leur composition' : 'Les professeurs saisissent : ' + av.avecCompo + '/' + av.total + ' matières')}
      ${etape(2, !!verrou, 'Notes validées', verrou ? 'par ' + esc(verrou.par || '') : 'Le censeur ou le directeur verrouille la saisie')}
      ${etape(3, !!cons.publie, 'Accord du directeur', cons.publie ? 'Publié le ' + esc(fmtDate(cons.publieLe || cons.date || '')) : 'Il publie : parents et élèves le voient dans l\'application')}
    </div><div class="ec-totals">
    <div class="ec-total ${complet ? 'main' : ''}"><span>Saisie des notes</span><strong>${av.avecNote}/${av.total}</strong><em>${manquantes.length ? 'Manque : ' + esc(manquantes.slice(0, 4).join(', ')) + (manquantes.length > 4 ? '…' : '') : 'Toutes les matières ont des notes'}</em></div>
    ${res.maternelle ? '' : `<div class="ec-total"><span>Moyenne de la classe</span><strong>${fmtNote(res.stats.moyenneClasse)}</strong><em>Plus forte ${fmtNote(res.stats.plusForte)} · plus faible ${fmtNote(res.stats.plusFaible)}</em></div><div class="ec-total"><span>Moyenne ≥ 10</span><strong>${res.stats.reussite ?? '—'} %</strong><em>${res.stats.classes} élève(s) classé(s) sur ${res.stats.effectif}</em></div>`}
    <div class="ec-total ${verrou ? 'main' : ''}"><span>Notes</span><strong>${verrou ? 'Validées' : 'Ouvertes'}</strong><em>${verrou ? 'le ' + esc(fmtDate(verrou.date)) + ' par ' + esc(verrou.par) : 'les professeurs peuvent encore saisir'}${verrou?.rouvertes?.length ? '<br>rouvertes : ' + esc(verrou.rouvertes.map(nomMatiere).join(', ')) : ''}</em></div>
    <div class="ec-total ${cons.publie ? 'main' : ''}"><span>Espace parents</span><strong>${cons.publie ? 'Publié' : 'Non publié'}</strong></div></div>`;
  g('bu-head').innerHTML = `<tr><th>Rang</th><th>Élève</th>${res.maternelle ? '<th>Domaines acquis</th>' : '<th>Moyenne</th>'}<th>Absences</th><th>Décision du conseil</th><th>Observation</th><th></th></tr>`;
  const lignes = res.eleves.slice().sort((a, b) => (a.rang || 999) - (b.rang || 999) || nomEleve(a.eleve).localeCompare(nomEleve(b.eleve), 'fr'));
  g('t-conseil').innerHTML = lignes.map(x => {
    const abs = SC.absencesEleve(db, x.id, t?.debut, t?.fin), dec = cons.decisions?.[x.id] ?? SC.decisionProposee(x.moyenne);
    const acquis = res.maternelle ? x.lignes.filter(l => l.competence === 'A').length + '/' + x.lignes.length : '';
    return `<tr data-eleve="${esc(x.id)}"><td>${x.rang ? x.rang + (x.exaequo ? ' ex æquo' : '') : '—'}</td><td class="bold">${esc(nomEleve(x.eleve))}</td><td class="${x.moyenne !== null && x.moyenne < 10 ? 'txt-red' : ''}"><strong>${res.maternelle ? acquis : fmtNote(x.moyenne)}</strong></td><td>${abs.absences ? abs.absences + ' abs.' + (abs.absencesJustifiees ? ' (' + abs.absencesJustifiees + ' just.)' : '') : '—'}${abs.retards ? ' · ' + abs.retards + ' ret.' : ''}</td>
      <td><select class="fs" data-f="decision"${edit ? '' : ' disabled'}><option value="">—</option>${SC.DECISIONS_CONSEIL.map(d => `<option${d === dec ? ' selected' : ''}>${esc(d)}</option>`).join('')}</select></td>
      <td><input class="fi" data-f="obs" value="${esc(cons.observations?.[x.id] || '')}" placeholder="Bon trimestre, peut mieux faire…"${edit ? '' : ' disabled'}/></td>
      <td><div style="display:flex;gap:4px"><button class="btn btn-outline btn-xs" onclick="imprimerBulletins(['${esc(x.id)}'])">Bulletin</button><button class="btn btn-outline btn-xs" onclick="imprimerReleve('${esc(x.id)}')">Relevé</button></div></td></tr>`;
  }).join('') || emptyR(7, 'Aucun élève');
  const peutPublier = cons.publie || (complet && verrou);
  const publication = !isDir() ? '<span class="sec-sub" style="align-self:center">La publication aux familles revient au directeur.</span>'
    : `<button class="btn btn-outline" onclick="togglePublication()"${peutPublier ? '' : ` disabled title="${complet ? 'Validez d\'abord les notes' : 'Il manque des compositions'}"`}>${cons.publie ? 'Retirer de l\'espace parents' : 'Publier aux parents et aux élèves'}</button>`;
  g('bu-actions').innerHTML = edit ? `<button class="btn btn-outline" onclick="toggleValidation()">${verrou ? 'Rouvrir la saisie de toutes les matières' : '🔒 Valider les notes du trimestre'}</button>${publication}<button class="btn btn-green" onclick="saveConseil()">Enregistrer le conseil</button>` : '';
}
function renderConseilAnnuel(classe, edit){
  const an = SC.resultatsAnnuels(db, classe);
  g('bu-etat').innerHTML = `<div class="alert-box ab-blue" style="margin-bottom:12px"><span>ℹ</span><span>Décision de fin d'année proposée : <strong>Admis</strong> à partir de ${seuilPassage()}/20 de moyenne annuelle, sinon <strong>Redouble</strong>. Ces décisions servent au passage à l'année suivante.</span></div>`;
  g('bu-head').innerHTML = '<tr><th>Rang</th><th>Élève</th><th>1er trim.</th><th>2e trim.</th><th>3e trim.</th><th>Moyenne annuelle</th><th>Décision de fin d\'année</th></tr>';
  g('t-conseil').innerHTML = an.eleves.slice().sort((a, b) => (a.rang || 999) - (b.rang || 999)).map(x => { const dec = db.decisionsAnnuelles?.[x.id] ?? decisionAnnuelleProposee(classe, x.moyenne); return `<tr data-eleve="${esc(x.id)}"><td>${x.rang || '—'}</td><td class="bold">${esc(nomEleve(x.eleve))}</td>${x.trimestres.map(m => `<td>${fmtNote(m)}</td>`).join('')}<td class="bold ${x.moyenne !== null && x.moyenne < seuilPassage() ? 'txt-red' : ''}">${fmtNote(x.moyenne)}</td><td><select class="fs" data-f="annuel"${edit ? '' : ' disabled'}><option value="">—</option>${['Admis', 'Redouble', 'Exclu'].map(d => `<option${d === dec ? ' selected' : ''}>${d}</option>`).join('')}</select></td></tr>`; }).join('') || emptyR(7, 'Aucun élève');
  g('bu-actions').innerHTML = edit ? '<button class="btn btn-green" onclick="saveDecisionsAnnuelles()">Enregistrer les décisions</button>' : '';
}
async function saveConseil(){
  const classe = classeById(gv('bu-classe')), tri = gv('bu-tri'), cle = cleConseil(classe.id, tri);
  const decisions = {}, observations = {};
  g('t-conseil').querySelectorAll('tr[data-eleve]').forEach(tr => { decisions[tr.dataset.eleve] = tr.querySelector('[data-f=decision]').value; const o = tr.querySelector('[data-f=obs]').value.trim(); if (o) observations[tr.dataset.eleve] = o; });
  await commitEcole(() => { db.conseils = { ...db.conseils, [cle]: { ...(db.conseils[cle] || {}), decisions, observations, date: today(), par: CU?.label } }; }, 'Conseil de classe enregistré');
}
async function saveDecisionsAnnuelles(){
  const d = { ...db.decisionsAnnuelles };
  g('t-conseil').querySelectorAll('tr[data-eleve]').forEach(tr => { const v = tr.querySelector('[data-f=annuel]').value; if (v) d[tr.dataset.eleve] = v; else delete d[tr.dataset.eleve]; });
  await commitEcole(() => { db.decisionsAnnuelles = d; }, 'Décisions de fin d\'année enregistrées');
}
const compositionsManquantes = (classe, tri) => SC.matieresClasse(db, classe).filter(m => !(db.evaluations || []).some(e => e.classeId === classe.id && e.trimestre === tri && e.matiereId === m.matiereId && (e.type === 'composition' || SC.estMaternelle(classe)))).map(m => m.matiere.nom);
async function toggleValidation(){
  const classe = classeById(gv('bu-classe')), tri = gv('bu-tri'), cle = cleConseil(classe.id, tri);
  const manque = compositionsManquantes(classe, tri);
  if (!db.validations?.[cle] && manque.length){ toast('Impossible de valider : composition manquante en ' + manque.slice(0, 4).join(', ') + (manque.length > 4 ? '…' : ''), 'red'); return; }
  const v = { ...db.validations };
  if (v[cle]) delete v[cle]; else v[cle] = { par: CU?.label || '', date: today() };
  await commitEcole(() => { db.validations = v; }, v[cle] ? 'Notes validées : les professeurs ne peuvent plus les modifier' : 'Saisie des notes rouverte');
}
async function togglePublication(){
  const classe = classeById(gv('bu-classe')), cle = cleConseil(classe.id, gv('bu-tri'));
  if (!isDir()){ toast('Seul le directeur publie les bulletins aux familles', 'amber'); return; }
  const c = { ...(db.conseils[cle] || {}) }; c.publie = !c.publie; if (c.publie) c.publieLe = today();
  if (c.publie){
    const manque = compositionsManquantes(classe, gv('bu-tri'));
    if (manque.length){ toast('Toutes les notes ne sont pas remplies : ' + manque.slice(0, 4).join(', ') + (manque.length > 4 ? '…' : ''), 'red'); return; }
    if (!db.validations?.[cle]){ toast('Validez d\'abord les notes du trimestre : la saisie sera verrouillée avant la publication', 'red'); return; }
    if (!confirm('Publier les bulletins de ' + classe.nom + ' ? Les parents et les élèves les verront aussitôt dans l\'application.')) return;
  }
  await commitEcole(() => { db.conseils = { ...db.conseils, [cle]: c }; }, c.publie ? 'Bulletins publiés : parents et élèves les voient dans l\'application' : 'Bulletins retirés de l\'application');
}

/* Bulletins imprimés */
function bulletinBloque(e){
  if (!db.reglagesEcole?.bloquerBulletinImpaye || e.derogation) return false;
  if (!canFin()) return null; // le censeur ne voit pas les impayés
  return situation(e).echu > 0;
}
function imprimerBulletinsClasse(){ const classe = classeById(gv('bu-classe')); if (!classe) return; imprimerBulletins(elevesClasse(classe.id).map(e => e.id)); }
function imprimerBulletins(ids){
  const classe = classeById(gv('bu-classe')); let tri = gv('bu-tri'); if (tri === 'AN') tri = 'T3';
  const res = SC.resultatsClasse(db, classe, tri), t = (db.calendrier.trimestres || []).find(x => x.id === tri), cons = db.conseils?.[cleConseil(classe.id, tri)] || {};
  const an = tri === 'T3' ? SC.resultatsAnnuels(db, classe) : null;
  const bloques = [], pages = [];
  for (const id of ids){
    const x = res.eleves.find(y => y.id === id); if (!x) continue;
    const blocage = bulletinBloque(x.eleve);
    if (blocage === null){ toast('Le blocage des bulletins pour impayés est activé : seuls la direction et le secrétariat peuvent les imprimer', 'amber'); return; }
    if (blocage){ bloques.push(nomEleve(x.eleve)); continue; }
    const abs = SC.absencesEleve(db, id, t?.debut, t?.fin), e = x.eleve;
    const lignes = res.maternelle
      ? x.lignes.map(l => `<tr><td>${esc(l.nom)}</td><td class="c">${l.competence === 'A' ? '✔' : ''}</td><td class="c">${l.competence === 'EC' ? '✔' : ''}</td><td class="c">${l.competence === 'NA' ? '✔' : ''}</td></tr>`).join('')
      : x.lignes.map(l => `<tr><td>${esc(l.nom)}</td><td class="c">${l.coef}</td><td class="c">${fmtNote(l.devoirs)}</td><td class="c">${fmtNote(l.composition)}</td><td class="c"><strong>${fmtNote(l.moyenne)}</strong></td><td class="c">${fmtNote(l.points)}</td><td class="c">${l.rang || '—'}</td><td>${esc(l.appreciation)}</td><td>${esc(SC.profDe(db, classe.id, l.matiereId)?.profNom || '')}</td></tr>`).join('');
    const annuel = an?.eleves.find(y => y.id === id);
    const decisionAn = db.decisionsAnnuelles?.[id] ?? decisionAnnuelleProposee(classe, annuel?.moyenne);
    pages.push(`<div class="bulletin">${enteteEcole()}
      <h2 class="doc-title">BULLETIN DE NOTES — ${esc(TRI_LABEL[tri].toUpperCase())}</h2>
      <table class="bl-id"><tr><td>Nom et prénom(s) : <strong>${esc(e.nom)} ${esc(e.prenom)}</strong></td><td>Matricule : <strong>${esc(e.matricule || '')}</strong></td><td>Classe : <strong>${esc(classe.nom)}</strong></td></tr><tr><td>${e.sexe === 'F' ? 'Née' : 'Né'} le ${esc(fmtDate(e.dateNaissance || '') || '—')}${e.lieuNaissance ? ' à ' + esc(e.lieuNaissance) : ''}</td><td>Effectif : ${res.stats.effectif}</td><td>${e.redoublant ? 'Redoublant(e)' : ''}</td></tr></table>
      ${res.maternelle
        ? `<table><thead><tr><th>Domaines d'apprentissage</th><th class="c">Acquis</th><th class="c">En cours</th><th class="c">Non acquis</th></tr></thead><tbody>${lignes}</tbody></table>`
        : `<table class="bl-notes"><thead><tr><th>Matière</th><th class="c">Coef.</th><th class="c">Devoirs</th><th class="c">Compo.</th><th class="c">Moy. /20</th><th class="c">Points</th><th class="c">Rang</th><th>Appréciation</th><th>Professeur</th></tr></thead><tbody>${lignes}<tr class="tot"><td>TOTAUX</td><td class="c">${x.totalCoef}</td><td colspan="2"></td><td></td><td class="c">${fmtNote(x.totalPoints)}</td><td colspan="3"></td></tr></tbody></table>
      <div class="bl-res"><div><span>Moyenne générale</span><strong>${fmtNote(x.moyenne)} / 20</strong></div><div><span>Rang</span><strong>${x.rang ? x.rang + (x.rang === 1 ? 'er' : 'e') + (x.exaequo ? ' ex æquo' : '') + ' sur ' + res.stats.classes : '—'}</strong></div><div><span>Moyenne de la classe</span><strong>${fmtNote(res.stats.moyenneClasse)}</strong></div><div><span>Plus forte / plus faible</span><strong>${fmtNote(res.stats.plusForte)} / ${fmtNote(res.stats.plusFaible)}</strong></div></div>`}
      <table class="bl-bas"><tr><td>Absences : <strong>${abs.absences}</strong>${abs.absences ? ' (dont ' + abs.absencesJustifiees + ' justifiée' + (abs.absencesJustifiees > 1 ? 's' : '') + ')' : ''} · Retards : <strong>${abs.retards}</strong></td><td>Décision du conseil : <strong>${esc(cons.decisions?.[id] ?? SC.decisionProposee(x.moyenne)) || '—'}</strong></td></tr>
      <tr><td colspan="2">Observation : ${esc(cons.observations?.[id] || (res.maternelle ? '' : SC.appreciation(x.moyenne)))}</td></tr>
      ${annuel ? `<tr><td>Moyennes : 1er trim. ${fmtNote(annuel.trimestres[0])} · 2e trim. ${fmtNote(annuel.trimestres[1])} · 3e trim. ${fmtNote(annuel.trimestres[2])}</td><td>Moyenne annuelle : <strong>${fmtNote(annuel.moyenne)}</strong> · Rang ${annuel.rang || '—'} · <strong>${esc(decisionAn === 'Admis' ? 'Admis(e) en classe supérieure' : decisionAn === 'Redouble' ? 'Redouble' : decisionAn || '')}</strong></td></tr>` : ''}</table>
      <div class="sign"><div>Le professeur principal<br>${esc(classe.titulaire || '')}</div><div>Le Directeur / La Directrice</div><div>Le parent</div></div></div>`);
  }
  if (bloques.length) toast(bloques.length + ' bulletin(s) non imprimé(s) pour impayés : ' + bloques.slice(0, 3).join(', ') + (bloques.length > 3 ? '…' : ''), 'amber');
  if (!pages.length) return;
  imprimer('Bulletins — ' + classe.nom + ' — ' + TRI_LABEL[tri], pages.join(''), { sansEntete: true });
}
function imprimerReleve(id){
  const e = eleveById(id), classe = classeById(e.classeId); let tri = gv('bu-tri'); if (tri === 'AN') tri = 'T3';
  const blocs = SC.matieresClasse(db, classe).map(m => { const evs = (db.evaluations || []).filter(ev => ev.classeId === classe.id && ev.trimestre === tri && ev.matiereId === m.matiereId && ev.notes?.[id] !== undefined); return `<tr><td><strong>${esc(m.matiere.nom)}</strong></td><td>${evs.map(ev => `${esc(ev.libelle)} : <strong>${esc(String(note20(ev, ev.notes[id])))}</strong>${SC.estMaternelle(classe) || ev.notes[id] === 'abs' ? '' : '/20'}`).join(' · ') || '—'}</td></tr>`; }).join('');
  imprimer('Relevé de notes — ' + nomEleve(e), `<h2 class="doc-title">RELEVÉ DE NOTES — ${esc(TRI_LABEL[tri].toUpperCase())}</h2><p>Élève : <strong>${esc(nomEleve(e))}</strong> · Matricule ${esc(e.matricule || '')} · Classe <strong>${esc(classe.nom)}</strong></p><table><thead><tr><th>Matière</th><th>Notes</th></tr></thead><tbody>${blocs}</tbody></table><div class="sign"><div style="border:0"></div><div>Le Directeur / La Directrice</div></div>`);
}
function imprimerPV(){
  const classe = classeById(gv('bu-classe')); let tri = gv('bu-tri'); if (!classe) return;
  if (tri === 'AN'){
    const an = SC.resultatsAnnuels(db, classe);
    const rows = an.eleves.slice().sort((a, b) => (a.rang || 999) - (b.rang || 999)).map(x => { const d = db.decisionsAnnuelles?.[x.id] ?? decisionAnnuelleProposee(classe, x.moyenne); return `<tr><td class="c">${x.rang || '—'}</td><td>${esc(nomEleve(x.eleve))}</td>${x.trimestres.map(m => `<td class="c">${fmtNote(m)}</td>`).join('')}<td class="c"><strong>${fmtNote(x.moyenne)}</strong></td><td>${esc(d)}</td></tr>`; }).join('');
    const cpt = d => an.eleves.filter(x => (db.decisionsAnnuelles?.[x.id] ?? decisionAnnuelleProposee(classe, x.moyenne)) === d).length;
    imprimer('PV de fin d\'année — ' + classe.nom, `<h2 class="doc-title">PROCÈS-VERBAL DU CONSEIL DE FIN D'ANNÉE — ${esc(classe.nom.toUpperCase())}</h2><p>Effectif : <strong>${an.eleves.length}</strong> · Admis : <strong>${cpt('Admis')}</strong> · Redoublants : <strong>${cpt('Redouble')}</strong> · Exclus : <strong>${cpt('Exclu')}</strong></p><table><thead><tr><th class="c">Rang</th><th>Élève</th><th class="c">1er trim.</th><th class="c">2e trim.</th><th class="c">3e trim.</th><th class="c">Moy. annuelle</th><th>Décision</th></tr></thead><tbody>${rows}</tbody></table><div class="sign"><div>Le professeur principal</div><div>Le censeur</div><div>Le Directeur / La Directrice</div></div>`);
    return;
  }
  const res = SC.resultatsClasse(db, classe, tri), cons = db.conseils?.[cleConseil(classe.id, tri)] || {};
  const rows = res.eleves.slice().sort((a, b) => (a.rang || 999) - (b.rang || 999)).map(x => `<tr><td class="c">${x.rang || '—'}</td><td>${esc(nomEleve(x.eleve))}</td><td class="c"><strong>${res.maternelle ? '—' : fmtNote(x.moyenne)}</strong></td><td>${esc(cons.decisions?.[x.id] ?? SC.decisionProposee(x.moyenne))}</td><td>${esc(cons.observations?.[x.id] || '')}</td></tr>`).join('');
  const parDecision = SC.DECISIONS_CONSEIL.map(d => [d, res.eleves.filter(x => (cons.decisions?.[x.id] ?? SC.decisionProposee(x.moyenne)) === d).length]).filter(([, n]) => n);
  imprimer('PV du conseil de classe — ' + classe.nom, `<h2 class="doc-title">PROCÈS-VERBAL DU CONSEIL DE CLASSE — ${esc(classe.nom.toUpperCase())} — ${esc(TRI_LABEL[tri].toUpperCase())}</h2>
    <p>Date du conseil : ${esc(fmtDate(cons.date || today()))} · Professeur principal : ${esc(classe.titulaire || '—')} · Effectif : <strong>${res.stats.effectif}</strong></p>
    ${res.maternelle ? '' : `<p>Moyenne de la classe : <strong>${fmtNote(res.stats.moyenneClasse)}</strong> · Plus forte : ${fmtNote(res.stats.plusForte)} · Plus faible : ${fmtNote(res.stats.plusFaible)} · Moyenne ≥ 10 : <strong>${res.stats.reussite ?? '—'} %</strong></p>
    <h3>Moyennes par matière</h3><table><thead><tr><th>Matière</th><th class="c">Coef.</th><th class="c">Moyenne de la classe</th><th>Professeur</th></tr></thead><tbody>${res.parMatiere.map(m => `<tr><td>${esc(m.nom)}</td><td class="c">${m.coef}</td><td class="c">${fmtNote(m.moyenne)}</td><td>${esc(m.prof)}</td></tr>`).join('')}</tbody></table>`}
    <h3>Résultats et décisions</h3><table><thead><tr><th class="c">Rang</th><th>Élève</th><th class="c">Moyenne</th><th>Décision</th><th>Observation</th></tr></thead><tbody>${rows}</tbody></table>
    <p>${parDecision.map(([d, n]) => esc(d) + ' : <strong>' + n + '</strong>').join(' · ') || 'Aucune distinction ni sanction.'}</p>
    <div class="sign"><div>Le professeur principal</div><div>Le censeur</div><div>Le Directeur / La Directrice</div></div>`);
}

/* ════════════════ EXAMENS ════════════════ */
// Le BAC a une liste par série (A, C, D) : chaque série compose des épreuves différentes.
const examenDe = c => { const ex = EC.examenNiveau(c.niveau, annee().id); return ex === 'BAC' && c.serie ? 'BAC série ' + c.serie : ex; };
const ORDRE_EXAMENS = ['CEPE', 'BEPC', 'BAC série A', 'BAC série C', 'BAC série D'];
function candidats(){
  return classesTriees().filter(c => examenDe(c)).flatMap(c => { const an = SC.resultatsAnnuels(db, c); return elevesClasse(c.id).map(e => ({ e, c, examen: examenDe(c), moyenne: an.eleves.find(x => x.id === e.id)?.moyenne ?? null })); });
}
/* Boutons « Liste du CEPE / du BEPC / du BAC série … » au-dessus des filtres. */
function choisirListeExamen(ex){ g('ex-examen').value = ex; g('ex-classe').value = ''; renderExamens(); }
function listesExamens(tous){
  const presents = [...new Set(tous.map(x => x.examen))].sort((a, b) => (ORDRE_EXAMENS.indexOf(a) + 1 || 99) - (ORDRE_EXAMENS.indexOf(b) + 1 || 99) || a.localeCompare(b, 'fr'));
  const choisi = gv('ex-examen'), n = ex => tous.filter(x => x.examen === ex).length;
  return presents.length ? `<span class="ex-listes-l">Liste :</span><button type="button" class="ex-liste${!choisi ? ' on' : ''}" onclick="choisirListeExamen('')">Tous les candidats <em>${tous.length}</em></button>` + presents.map(ex => `<button type="button" class="ex-liste${choisi === ex ? ' on' : ''}" onclick="choisirListeExamen('${esc(ex)}')">${esc(ex)} <em>${n(ex)}</em></button>`).join('') : '';
}
/* Filtres de la liste, y compris les années archivées (consultation seule). */
let exArchive = null;
function candidatsFiltres(tous = candidats()){
  const f = Object.fromEntries(['examen', 'classe', 'sexe', 'resultat', 'moyenne'].map(k => [k, gv('ex-' + k)])), q = (gv('ex-q') || '').trim().toLocaleLowerCase('fr');
  return tous.filter(x => {
    const r = db.examens?.[x.e.id]?.resultat || '';
    return (!f.examen || x.examen === f.examen) && (!f.classe || x.c.id === f.classe) && (!f.sexe || x.e.sexe === f.sexe)
      && (!f.resultat || (f.resultat === 'sans' ? !r : r === f.resultat)) && (!f.moyenne || (x.moyenne !== null && (f.moyenne === 'oui' ? x.moyenne >= 10 : x.moyenne < 10)))
      && (!q || (nomEleve(x.e) + ' ' + (x.e.matricule || '')).toLocaleLowerCase('fr').includes(q));
  });
}
async function renderExamens(){
  const sel = g('ex-annee'); if (!sel.options.length) await remplirAnnees(sel);
  const voulue = gv('ex-annee');
  try { const a = voulue ? await chargerArchive(voulue) : null; if (gv('ex-annee') !== voulue) return; exArchive = a; } catch (e) { toast(e.message, 'red'); sel.value = ''; exArchive = null; }
  avecAnnee(exArchive, afficherExamens);
}
function effacerFiltresExamens(){ ['annee', 'examen', 'classe', 'sexe', 'resultat', 'moyenne', 'q'].forEach(k => { g('ex-' + k).value = ''; }); renderExamens(); }
function afficherExamens(){
  const tous = candidats(), unique = l => [...new Map(l).entries()].map(([value, label]) => ({ value, label }));
  remplirSelect(g('ex-examen'), [{ value: '', label: 'Tous les examens' }, ...unique(tous.map(x => [x.examen, x.examen]).sort((a, b) => (ORDRE_EXAMENS.indexOf(a[0]) + 1 || 99) - (ORDRE_EXAMENS.indexOf(b[0]) + 1 || 99)))]);
  if (g('ex-listes')) g('ex-listes').innerHTML = listesExamens(tous);
  remplirSelect(g('ex-classe'), [{ value: '', label: 'Toutes les classes' }, ...unique(tous.filter(x => !gv('ex-examen') || x.examen === gv('ex-examen')).map(x => [x.c.id, x.c.nom]))]);
  const liste = candidatsFiltres(tous), edit = canPeda() && !exArchive;
  sg('ex-nb', liste.length + ' candidat(s) affiché(s) sur ' + tous.length + (exArchive ? ' · année archivée, consultation seule' : ''));
  g('ex-save').style.display = exArchive ? 'none' : ''; g('ex-officiel').style.display = exArchive || !edit ? 'none' : '';
  // Date et source de la publication officielle : reprises du dernier résultat enregistré dans la liste affichée.
  const dejaPublie = liste.map(x => db.examens?.[x.e.id]).find(r => r?.publieLe);
  if (!g('ex-publie').dataset.touche){ g('ex-publie').value = dejaPublie?.publieLe || ''; g('ex-source').value = dejaPublie?.source || ''; }
  const parExamen = {}; liste.forEach(x => { const r = db.examens?.[x.e.id]?.resultat; const p = parExamen[x.examen] = parExamen[x.examen] || { n: 0, admis: 0, presents: 0 }; p.n++; if (r && r !== 'Absent') p.presents++; if (r === 'Admis') p.admis++; const le = db.examens?.[x.e.id]?.publieLe; if (le && (!p.publieLe || le > p.publieLe)) p.publieLe = le; });
  g('ex-totaux').innerHTML = Object.entries(parExamen).map(([ex, p]) => `<div class="ec-total ${p.presents ? 'main' : ''}"><span>${esc(ex)}</span><strong>${p.presents ? Math.round(p.admis / p.presents * 100) + ' %' : '—'}</strong><em>${p.n} candidat(s) · ${p.admis} admis sur ${p.presents} résultat(s)${p.publieLe ? '<br>résultats officiels du ' + esc(fmtDate(p.publieLe)) : p.presents ? '' : '<br>en attente des résultats de l\'État'}</em></div>`).join('') || '<div class="sec-sub">Aucune classe d\'examen (CM2, 3e, Terminale) dans l\'école.</div>';
  g('t-examens').innerHTML = liste.map(({ e, c, examen, moyenne }) => { const r = db.examens?.[e.id] || {}; return `<tr data-eleve="${esc(e.id)}"><td><span class="badge b-purple">${esc(examen)}</span></td><td>${esc(c.nom)}</td><td class="bold">${esc(nomEleve(e))}</td><td>${esc(fmtDate(e.dateNaissance || ''))}</td><td>${fmtNote(moyenne)}</td><td><select class="fs" data-f="resultat"${edit ? '' : ' disabled'}><option value="">—</option>${['Admis', 'Ajourné', 'Absent'].map(v => `<option${r.resultat === v ? ' selected' : ''}>${v}</option>`).join('')}</select></td><td><select class="fs" data-f="mention"${edit ? '' : ' disabled'}><option value="">—</option>${['Passable', 'Assez bien', 'Bien', 'Très bien'].map(v => `<option${r.mention === v ? ' selected' : ''}>${v}</option>`).join('')}</select></td></tr>`; }).join('') || emptyR(7, tous.length ? 'Aucun candidat ne correspond à ces filtres' : 'Aucun candidat');
}
async function saveExamens(){
  if (exArchive) return;
  const ex = { ...db.examens }, publieLe = gv('ex-publie'), source = gv('ex-source').trim(), lignes = [...g('t-examens').querySelectorAll('tr[data-eleve]')];
  const avecResultat = lignes.filter(tr => tr.querySelector('[data-f=resultat]').value);
  // Les résultats viennent de l'État : on note quand et où ils ont été publiés.
  if (avecResultat.length && !publieLe){ toast('Indiquez la date à laquelle l\'État a publié ces résultats', 'red'); g('ex-publie').focus(); return; }
  if (publieLe && publieLe > today()){ toast('La date de publication ne peut pas être dans le futur', 'red'); return; }
  lignes.forEach(tr => { const id = tr.dataset.eleve, resultat = tr.querySelector('[data-f=resultat]').value, mention = tr.querySelector('[data-f=mention]').value, avant = db.examens?.[id];
    if (!resultat){ delete ex[id]; return; }
    const change = !avant || avant.resultat !== resultat || (avant.mention || '') !== (resultat === 'Admis' ? mention : '');
    ex[id] = { resultat, mention: resultat === 'Admis' ? mention : '', publieLe: change || !avant.publieLe ? publieLe : avant.publieLe, source: change || !avant.publieLe ? source : (avant.source || '') }; });
  if (await commitEcole(() => { db.examens = ex; }, 'Résultats officiels enregistrés')) delete g('ex-publie').dataset.touche;
}
function imprimerCandidats(){ avecAnnee(exArchive, imprimerListeCandidats); }
function imprimerListeCandidats(){
  const parEx = {}, liste = candidatsFiltres(); if (!liste.length){ toast('Aucun candidat à imprimer avec ces filtres', 'amber'); return; }
  liste.forEach(x => { (parEx[x.examen] = parEx[x.examen] || []).push(x); });
  const titre = Object.keys(parEx).length === 1 ? 'LISTE DES CANDIDATS AU ' + Object.keys(parEx)[0].toUpperCase() : 'CANDIDATS AUX EXAMENS';
  imprimer('Candidats aux examens', `<h2 class="doc-title">${esc(titre)} — ${esc(annee().id)}</h2>` + Object.entries(parEx).map(([ex, l]) => `<h3>${esc(ex)} (${l.length})</h3><table><thead><tr><th class="c">N°</th><th>Nom et prénom(s)</th><th>Classe</th><th>Date et lieu de naissance</th><th>Matricule</th><th>Résultat</th></tr></thead><tbody>${l.map((x, i) => `<tr><td class="c">${i + 1}</td><td>${esc(nomEleve(x.e))}</td><td>${esc(x.c.nom)}</td><td>${esc(fmtDate(x.e.dateNaissance || ''))} ${x.e.lieuNaissance ? 'à ' + esc(x.e.lieuNaissance) : ''}</td><td>${esc(x.e.matricule || '')}</td><td>${esc(db.examens?.[x.e.id]?.resultat || '')}</td></tr>`).join('')}</tbody></table>`).join(''));
}

/* ════════════════ BULLETINS DU MOIS ════════════════
   Une composition par mois : moyenne, rang et bulletin calculés sur les seules compositions du mois. */
const cleMois = (classeId, mois) => classeId + '|' + mois;
const bulletinDuMois = () => db.bulletinsMensuels?.[cleMois(gv('bm-classe'), gv('bm-mois'))] || {};
function renderMensuel(){
  remplirSelect(g('bm-classe'), classesTriees().map(c => ({ value: c.id, label: c.nom })));
  const classe = classeById(gv('bm-classe')); if (!classe){ g('t-mensuel').innerHTML = emptyR(5, 'Aucune classe'); return; }
  remplirSelect(g('bm-mois'), SC.moisComposes(db, classe).slice().sort().reverse().map(m => ({ value: m, label: EC.labelMois(m) })));
  const m = gv('bm-mois'), edit = canPeda(); g('bm-actions').style.display = m ? '' : 'none';
  if (!m){ g('bm-etat').innerHTML = '<div class="alert-box ab-blue" style="margin-bottom:12px"><span>ℹ</span><span>Aucune composition dans cette classe. Le professeur l\'ajoute dans « Notes », avec le type <strong>Composition du mois</strong> : le bulletin se calcule alors tout seul.</span></div>'; g('t-mensuel').innerHTML = emptyR(5, 'Aucune composition'); return; }
  const r = SC.resultatsMois(db, classe, m), b = bulletinDuMois(), faites = new Set(SC.evalsDuMois(db, classe, m).map(e => e.matiereId));
  const mats = SC.matieresClasse(db, classe), manque = mats.filter(x => !faites.has(x.matiereId)).map(x => x.matiere.nom), s = r.stats;
  g('bm-etat').innerHTML = `<div class="ec-totals"><div class="ec-total"><span>Matières composées</span><strong>${mats.length - manque.length}/${mats.length}</strong><em>${manque.length ? 'Sans note : ' + esc(manque.slice(0, 4).join(', ')) + (manque.length > 4 ? '…' : '') : 'Toutes les matières'}</em></div>${r.maternelle ? '' : `<div class="ec-total"><span>Moyenne de la classe</span><strong>${fmtNote(s.moyenneClasse)}</strong><em>Plus forte ${fmtNote(s.plusForte)} · plus faible ${fmtNote(s.plusFaible)}</em></div>`}<div class="ec-total ${b.publie ? 'main' : ''}"><span>Espace des familles</span><strong>${b.publie ? 'Publié' : 'Non publié'}</strong>${b.publie ? `<em>le ${esc(fmtDate(b.publieLe))}</em>` : ''}</div></div>`;
  g('t-mensuel').innerHTML = r.eleves.slice().sort((a, c) => (a.rang || 999) - (c.rang || 999)).map(x => `<tr data-eleve="${esc(x.id)}"><td>${x.rang ? x.rang + (x.exaequo ? ' ex æquo' : '') : '—'}</td><td class="bold">${esc(nomEleve(eleveById(x.id)))}</td><td class="${x.moyenne !== null && x.moyenne < 10 ? 'txt-red' : ''}"><strong>${r.maternelle ? x.lignes.filter(l => l.competence === 'A').length + ' acquis' : fmtNote(x.moyenne)}</strong></td><td><input class="fi" data-f="obs" aria-label="Observation" value="${esc(b.observations?.[x.id] || '')}" placeholder="${esc(SC.appreciation(x.moyenne) || 'Observation')}"${edit ? '' : ' disabled'}/></td><td><button class="btn btn-outline btn-xs" onclick="imprimerBulletinsMois(['${esc(x.id)}'])">${icon('printer')} Bulletin</button></td></tr>`).join('') || emptyR(5, 'Aucun élève');
  const bp = g('bm-publier'); bp.style.display = isDir() ? '' : 'none';
  bp.textContent = b.publie ? 'Retirer de l\'espace des familles' : 'Publier aux familles'; bp.className = 'btn ' + (b.publie ? 'btn-outline' : 'btn-green');
  bp.disabled = !b.publie && manque.length > 0; bp.title = bp.disabled ? 'Il manque la composition de : ' + manque.join(', ') : '';
  g('bm-accord').textContent = isDir() ? (manque.length && !b.publie ? 'Publication possible quand toutes les matières sont composées.' : '') : 'La publication aux familles revient au directeur.';
}
function enregistrerMois(publier){
  const observations = Object.fromEntries([...g('t-mensuel').querySelectorAll('tr[data-eleve]')].map(tr => [tr.dataset.eleve, tr.querySelector('[data-f=obs]').value.trim()]).filter(([, v]) => v));
  const cle = cleMois(gv('bm-classe'), gv('bm-mois')), b = { ...bulletinDuMois(), observations, par: CU?.label || '' };
  if (publier){
    if (!isDir()){ toast('Seul le directeur publie les bulletins aux familles', 'amber'); return; }
    const classe = classeById(gv('bm-classe')), faites = new Set(SC.evalsDuMois(db, classe, gv('bm-mois')).map(e => e.matiereId));
    const manque = SC.matieresClasse(db, classe).filter(x => !faites.has(x.matiereId)).map(x => x.matiere.nom);
    if (!b.publie && manque.length){ toast('Toutes les matières n\'ont pas encore leur composition : ' + manque.slice(0, 4).join(', ') + (manque.length > 4 ? '…' : ''), 'red'); return; }
    b.publie = !b.publie; if (b.publie) b.publieLe = today();
  }
  return commitEcole(() => { db.bulletinsMensuels = { ...db.bulletinsMensuels, [cle]: b }; }, !publier ? 'Observations enregistrées' : b.publie ? 'Bulletins du mois publiés : les familles sont prévenues dans leur application' : 'Bulletins du mois retirés');
}
function imprimerBulletinsMois(ids){
  const classe = classeById(gv('bm-classe')), m = gv('bm-mois'); if (!classe || !m) return;
  const r = SC.resultatsMois(db, classe, m), b = bulletinDuMois(), pages = []; let bloques = 0;
  for (const x of r.eleves.filter(y => !ids || ids.includes(y.id))){
    const e = eleveById(x.id), bloc = bulletinBloque(e);
    if (bloc === null){ toast('Le blocage des bulletins pour impayés est activé : seuls la direction et le secrétariat peuvent les imprimer', 'amber'); return; }
    if (bloc){ bloques++; continue; }
    pages.push(`<div class="bulletin">${enteteEcole()}<h2 class="doc-title">BULLETIN DE NOTES — ${esc(EC.labelMois(m).toLocaleUpperCase('fr'))}</h2>
      <table class="bl-id"><tr><td>Nom et prénom(s) : <strong>${esc(e.nom)} ${esc(e.prenom)}</strong></td><td>Matricule : <strong>${esc(e.matricule || '')}</strong></td><td>Classe : <strong>${esc(classe.nom)}</strong></td><td>Effectif : ${r.stats.effectif}</td></tr></table>
      <table class="bl-notes"><thead><tr><th>Matière</th>${r.maternelle ? '' : '<th class="c">Coef.</th><th class="c">Note /20</th><th class="c">Points</th><th class="c">Rang</th>'}<th>Appréciation</th><th>Professeur</th></tr></thead><tbody>${x.lignes.map(l => `<tr><td>${esc(l.nom)}</td>${r.maternelle ? `<td>${esc(SC.COMPETENCES[l.competence] || '—')}</td>` : `<td class="c">${l.coef}</td><td class="c"><strong>${fmtNote(l.moyenne)}</strong></td><td class="c">${fmtNote(l.points)}</td><td class="c">${l.rang || '—'}</td><td>${esc(l.appreciation || '')}</td>`}<td>${esc(SC.profDe(db, classe.id, l.matiereId)?.profNom || '')}</td></tr>`).join('')}</tbody></table>
      ${r.maternelle ? '' : `<table class="bl-id" style="margin-top:10px"><tr><td>Moyenne du mois : <strong>${fmtNote(x.moyenne)} / 20</strong></td><td>Rang : <strong>${x.rang ? x.rang + (x.rang === 1 ? 'er' : 'e') + (x.exaequo ? ' ex æquo' : '') : '—'}</strong></td><td>Moyenne de la classe : ${fmtNote(r.stats.moyenneClasse)}</td><td>Plus forte : ${fmtNote(r.stats.plusForte)} · plus faible : ${fmtNote(r.stats.plusFaible)}</td></tr></table>`}
      <p style="margin-top:10px">Observation : <strong>${esc(b.observations?.[x.id] || SC.appreciation(x.moyenne) || '')}</strong></p><div class="sign"><div>Le professeur principal</div><div>Le Directeur / La Directrice</div><div>Le parent</div></div></div>`);
  }
  if (bloques) toast(bloques + ' bulletin(s) non imprimé(s) pour impayés', 'amber');
  if (pages.length) imprimer('Bulletins ' + EC.deMois(m) + ' — ' + classe.nom, pages.join(''), { sansEntete: true });
}

/* ════════════════ PASSAGE À L'ANNÉE SUIVANTE ════════════════ */
function anneeSuivante(a){ const y = Number(a.id.slice(0, 4)) + 1; const base = EC.anneeParDefaut(y + '-09-01'); return { ...base, moisEcolage: a.moisEcolage || base.moisEcolage, jourEcheance: a.jourEcheance || base.jourEcheance, debut: (y) + a.debut.slice(4), fin: (y + 1) + a.fin.slice(4) }; }
function decisionsClasse(c){ const an = SC.resultatsAnnuels(db, c); return elevesClasse(c.id).map(e => ({ e, d: db.decisionsAnnuelles?.[e.id] ?? decisionAnnuelleProposee(c, an.eleves.find(x => x.id === e.id)?.moyenne) })); }
function renderPassage(){
  const suiv = anneeSuivante(annee());
  sg('pa-title', 'Passage de ' + annee().id + ' à ' + suiv.id);
  g('t-passage').innerHTML = classesTriees().map(c => {
    const ds = decisionsClasse(c), i = EC.ordreNiveau(c.niveau), suivant = EC.NIVEAUX[i + 1];
    const cibles = classesTriees().filter(x => suivant && x.niveau === suivant.code);
    const defaut = cibles.find(x => (x.lettre || '') === (c.lettre || '') && (x.serie || '') === (c.serie || '')) || cibles.find(x => !c.serie || x.serie === c.serie) || cibles[0];
    // Sans classe du niveau suivant : fin d'études en Terminale, sinon on garde les élèves et on prévient.
    const choix = defaut ? defaut.id : !suivant ? 'SORTIE' : 'MEME';
    const alerte = !defaut && suivant ? `<div class="sec-sub txt-red">Aucune classe de ${esc(suivant.nom)} : créez-la avant le passage, ou choisissez.</div>` : '';
    return `<tr data-classe="${esc(c.id)}"><td class="bold">${esc(c.nom)}</td><td>${ds.length}</td><td>${ds.filter(x => x.d === 'Admis').length}</td><td>${ds.filter(x => x.d === 'Redouble').length}</td><td>${ds.filter(x => x.d === 'Exclu').length}</td><td><select class="fs">${cibles.map(x => `<option value="${esc(x.id)}"${x.id === choix ? ' selected' : ''}>${esc(x.nom)}</option>`).join('')}<option value="MEME"${choix === 'MEME' ? ' selected' : ''}>Garder dans la ${esc(c.nom)} (classe suivante à créer)</option><option value="SORTIE"${choix === 'SORTIE' ? ' selected' : ''}>Quittent l'école (fin d'études ou de cycle)</option></select>${alerte}</td></tr>`;
  }).join('') || emptyR(6, 'Aucune classe');
  apiCall('GET', '/ecole/archives').then(r => { g('pa-archives').innerHTML = (r.archives || []).map(a => `<div class="ca-row"><div><strong>Année ${esc(a.annee_id)}</strong><div class="sec-sub">Archivée le ${esc(fmtDate(String(a.cree_le).slice(0, 10)))}</div></div><button class="btn btn-outline btn-xs" onclick="telechargerArchive('${esc(a.annee_id)}')">${icon('download')} Télécharger</button></div>`).join('') || '<div class="sec-empty">Aucune année archivée</div>'; }).catch(() => {});
}
async function telechargerArchive(id){
  try { const r = await apiCall('GET', '/ecole/archives/' + encodeURIComponent(id)); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r.archive, null, 1)], { type: 'application/json' })); a.download = 'kinta-ecole-archive-' + id + '.json'; a.click(); } catch (e) { toast(e.message, 'red'); }
}
async function preparerAnneeSuivante(){
  ensureEcole();
  const ancienne = annee(), suiv = anneeSuivante(ancienne);
  const cibles = Object.fromEntries([...g('t-passage').querySelectorAll('tr[data-classe]')].map(tr => [tr.dataset.classe, tr.querySelector('select').value]));
  const creerFrais = g('pa-frais').checked;
  const sansDecision = actifs().filter(e => !db.decisionsAnnuelles?.[e.id] && decisionAnnuelleProposee(classeById(e.classeId), SC.resultatsAnnuels(db, classeById(e.classeId)).eleves.find(x => x.id === e.id)?.moyenne) === '').length;
  if (!confirm(`Préparer l'année ${suiv.id} ?\n\n• L'année ${ancienne.id} sera archivée (notes, frais, paiements, absences, discipline).\n• Les restes à payer deviendront des arriérés.\n• Les élèves admis passeront dans leur classe d'accueil, les redoublants resteront.${sansDecision ? `\n\n⚠ ${sansDecision} élève(s) n'ont ni notes ni décision : ils resteront dans leur classe.` : ''}\n\nCette opération ne peut pas être annulée.`)) return;
  const archive = { anneeId: ancienne.id, archiveLe: new Date().toISOString(), annee: ancienne, calendrier: db.calendrier, classes: db.classes, eleves: db.eleves, charges: db.charges, paiements: db.paiements, evaluations: db.evaluations, validations: db.validations, conseils: db.conseils, decisionsAnnuelles: db.decisionsAnnuelles, examens: db.examens, absences: db.absences, incidents: db.incidents, emploiDuTemps: db.emploiDuTemps, affectations: db.affectations, matieres: db.matieres, programme: db.programme, mouvements: (db.mouvements || []).filter(m => m.date >= ancienne.debut && m.date < suiv.debut), convocations: db.convocations, notifications: db.notifications, ressources: db.ressources, cahierTextes: db.cahierTextes, bulletinsMensuels: db.bulletinsMensuels, remplacements: db.remplacements };
  if (!await persistServer()) return;
  try { await apiCall('POST', '/ecole/archives', { anneeId: ancienne.id, data: archive }); } catch (e) { toast('Archivage impossible : ' + e.message, 'red'); return; }
  const situer = situations(ancienne.fin), restes = new Map((db.eleves || []).map(e => [e.id, situer(e).reste]));
  const decisions = new Map(actifs().map(e => { const c = classeById(e.classeId); return [e.id, decisionsClasse(c).find(x => x.e.id === e.id)?.d || '']; }));
  let passes = 0, redoublants = 0, sortis = 0;
  const ok = await commitEcole(() => {
    const date = suiv.debut, charges = [];
    for (const e of db.eleves){
      const reste = restes.get(e.id) || 0;
      if (reste > 0) charges.push(EC.nouvelleCharge({ id: nid('CH'), eleveId: e.id, anneeId: suiv.id, categorie: 'autre', libelle: 'Arriéré ' + ancienne.id, montant: reste, echeance: date, creeLe: today(), sansReduction: true }));
      if ((e.statut || 'Inscrit') !== 'Inscrit') continue;
      const d = decisions.get(e.id);
      if (d === 'Exclu'){ e.statut = 'Exclu'; e.motifStatut = 'Décision de fin d\'année ' + ancienne.id; e.dateStatut = today(); sortis++; continue; }
      if (d === 'Admis' && cibles[e.classeId] === 'MEME'){ e.redoublant = false; passes++; }
      else if (d === 'Admis'){ const cible = cibles[e.classeId]; if (!cible || cible === 'SORTIE'){ e.statut = 'Sorti'; e.motifStatut = 'Fin de cycle ' + ancienne.id; e.dateStatut = today(); sortis++; continue; } e.classeId = cible; e.redoublant = false; passes++; }
      else if (d === 'Redouble'){ e.redoublant = true; redoublants++; }
      e.nouveau = false; e.anneeId = suiv.id;
      if (creerFrais){
        const classe = classeById(e.classeId);
        charges.push(...EC.chargesInscription({ eleve: e, classe, annee: suiv, bareme: db.bareme, nouveau: false, date, idGen: () => nid('CH') }));
        (e.abonnements || []).filter(a => !a.jusqua).forEach(a => { const f = db.fraisAnnexes.find(x => x.id === a.fraisId && x.actif !== false); if (f) charges.push(...EC.chargesFrais({ eleve: e, frais: f, annee: suiv, date, idGen: () => nid('CH') })); });
      }
      e.abonnements = (e.abonnements || []).filter(a => !a.jusqua).map(a => ({ ...a, depuis: EC.moisDeLAnnee(suiv)[0].cle }));
    }
    db.annee = suiv; db.calendrier = EC.calendrierParDefaut(suiv);
    db.charges = charges; db.paiements = []; db.evaluations = []; db.validations = {}; db.conseils = {}; db.decisionsAnnuelles = {}; db.examens = {}; db.absences = []; db.incidents = [];
    db.convocations = []; db.notifications = []; db.cahierTextes = []; db.demandesReouverture = [];
    db.bulletinsMensuels = {}; db.remplacements = []; db.appels = [];
    db.reglagesEcole = { ...db.reglagesEcole, finInscriptions: '' }; // la date de l'an passé ne vaut plus : fin du 1er trimestre par défaut
    db.ressources = db.ressources.filter(r => !r.dateLimite); // livres, cours et fascicules restent disponibles
  });
  if (ok){ toast(`Année ${suiv.id} prête : ${passes} passage(s), ${redoublants} redoublant(s), ${sortis} sortie(s)`, 'green'); renderPassage(); }
}

/* Saisie des notes au clavier sur téléphone : le premier champ reçoit le focus. */
const _pedaInit = window.initApp;
window.initApp = async function(){ await _pedaInit(); ensureEcole(); await chargerProfs(); };
