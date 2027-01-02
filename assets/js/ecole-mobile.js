/* Kinta École — présentation téléphone.
   Sur un écran étroit (téléphone, petite tablette), le professeur retrouve en bas de l'écran ses
   pages de tous les jours, à portée de pouce : Accueil, Appel, Notes, Horaires, et le reste du menu.
   Sur ordinateur, rien ne change : la barre n'apparaît qu'en dessous de 900 px de large (styles.css).
   La présentation suit la largeur de l'écran, pas le modèle d'appareil : un téléphone a toujours
   un écran étroit, et une fenêtre d'ordinateur rétrécie garde une mise en page lisible. */
(function(){
'use strict';

const ICONES = {
  espace: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  appel: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  notes: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  edt: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="10" x2="9" y2="22"/><line x1="15" y1="10" x2="15" y2="22"/>',
  menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
};
// Onglets par rôle : seul le professeur en a pour l'instant (les autres rôles gardent le menu).
const ONGLETS = {
  professeur: [['espace', 'Accueil'], ['appel', 'Appel'], ['notes', 'Notes'], ['edt', 'Horaires']],
};
const svg = nom => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[nom]}</svg>`;
const pageCourante = () => (document.querySelector('.page-wrap > .page.on')?.id || '').replace(/^page-/, '');

function barre(){ return document.getElementById('barre-onglets'); }

function construire(){
  const ancienne = barre(), onglets = (CU && ONGLETS[CU.role] || []).filter(([p]) => canAccessPage(p));
  document.body.classList.toggle('avec-onglets', onglets.length > 0);
  if (!onglets.length){ ancienne?.remove(); return; }
  if (ancienne && ancienne.dataset.role === CU.role) return majOnglets();
  ancienne?.remove();
  const nav = document.createElement('nav');
  nav.id = 'barre-onglets'; nav.className = 'barre-onglets'; nav.dataset.role = CU.role;
  nav.setAttribute('aria-label', 'Pages principales');
  nav.innerHTML = onglets.map(([p, libelle]) => `<button type="button" class="onglet" data-p="${p}" onclick="nav('${p}')">${svg(p)}<span>${libelle}</span></button>`).join('')
    + `<button type="button" class="onglet onglet-menu" onclick="ouvrirMenuOnglets()" aria-expanded="false" aria-controls="sidebar">${svg('menu')}<span>Menu</span></button>`;
  document.querySelector('.main')?.appendChild(nav);
  majOnglets();
}

function majOnglets(){
  const b = barre(); if (!b) return;
  const ici = pageCourante();
  b.querySelectorAll('.onglet[data-p]').forEach(o => {
    const actif = o.dataset.p === ici;
    o.classList.toggle('on', actif);
    if (actif) o.setAttribute('aria-current', 'page'); else o.removeAttribute('aria-current');
  });
  b.querySelector('.onglet-menu')?.setAttribute('aria-expanded', String(document.body.classList.contains('sidebar-open')));
}

window.ouvrirMenuOnglets = function(){
  toggleMobileMenu();
  majOnglets();
};

/* ════════ Raccordement ════════ */
const _permissionsAvantMobile = window.applyRolePermissions;
window.applyRolePermissions = function(){
  _permissionsAvantMobile.apply(this, arguments);
  construire();
};

const _navAvantMobile = window.nav;
window.nav = function(){
  const ok = _navAvantMobile.apply(this, arguments);
  majOnglets();
  return ok;
};

// Le menu se ferme aussi par le fond grisé ou par un choix de page : l'onglet « Menu » suit.
new MutationObserver(majOnglets).observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();
