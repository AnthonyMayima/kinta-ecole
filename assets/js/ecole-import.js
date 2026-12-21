'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — IMPORT DES ÉLÈVES DEPUIS EXCEL
   Lecture d'un fichier .xlsx ou .csv sans bibliothèque ni internet, contrôle de chaque
   ligne (classe, dates, téléphones, doublons) et modèle Excel à remplir.
════════════════════════════════════════════ */
(function(root, factory){
  const noeud = typeof module === 'object' && module.exports, api = factory(noeud ? require('./ecole-core') : root.ECOLE);
  if (noeud) module.exports = api; else root.IMPORT = api;
})(typeof self !== 'undefined' ? self : this, function(EC){
  const utf8 = new TextDecoder('utf-8');

  /* ── Lecture d'un .xlsx : une archive zip de fichiers XML ── */
  async function dezipper(octets){
    const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength); let fin = octets.length - 22;
    while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--;
    if (fin < 0) throw new Error('Ce fichier n\'est pas un classeur Excel (.xlsx)');
    const out = new Map(); let p = v.getUint32(fin + 16, true);
    for (let i = 0, n = v.getUint16(fin + 10, true); i < n; i++){
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Classeur Excel abîmé');
      const methode = v.getUint16(p + 10, true), taille = v.getUint32(p + 20, true), clair = v.getUint32(p + 24, true), ln = v.getUint16(p + 28, true), lx = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), debut = v.getUint32(p + 42, true);
      out.set(utf8.decode(octets.subarray(p + 46, p + 46 + ln)), async () => {
        if (clair > 80e6) throw new Error('Classeur trop gros');
        const d = debut + 30 + v.getUint16(debut + 26, true) + v.getUint16(debut + 28, true), brut = octets.subarray(d, d + taille);
        if (methode === 0) return utf8.decode(brut);
        return utf8.decode(await new Response(new Blob([brut]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      });
      p += 46 + ln + lx + lc;
    }
    return out;
  }
  const decoder = t => t.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()]);
  const textes = xml => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => decoder(m[1])).join('');
  const colonne = ref => [...ref.replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  async function lireXlsx(octets){
    const z = await dezipper(octets), partages = z.has('xl/sharedStrings.xml') ? [...(await z.get('xl/sharedStrings.xml')()).matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(m => textes(m[1] || '')) : [];
    const feuille = [...z.keys()].filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0])[0];
    if (!feuille) throw new Error('Aucune feuille dans ce classeur');
    const lignes = [];
    for (const l of (await z.get(feuille)()).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){
      const cellules = []; let k = 0;
      for (const c of l[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
        const ref = /\br="([A-Z]+\d+)"/.exec(c[1])?.[1], type = /\bt="(\w+)"/.exec(c[1])?.[1], v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || '')?.[1]; if (ref) k = colonne(ref);
        cellules[k++] = type === 's' ? partages[Number(v)] ?? '' : type === 'inlineStr' ? textes(c[2] || '') : v === undefined ? '' : type === 'str' ? decoder(v) : type === 'b' ? (v === '1' ? 'oui' : 'non') : type === 'e' ? '' : Number(v);
      }
      lignes.push(Array.from(cellules, x => x ?? ''));
    }
    return lignes;
  }
  function lireCsv(octets){
    let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(octets); } catch (_) { t = new TextDecoder('windows-1252').decode(octets); }
    const tete = t.slice(0, 2000).split(/\r?\n/).find(l => l.trim()) || '', sep = [';', '\t', ','].map(s => [s, tete.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
    const lignes = []; let l = [], c = '', cite = false;
    for (let i = 0; i < t.length; i++){
      const x = t[i];
      if (cite){ if (x !== '"') c += x; else if (t[i + 1] === '"'){ c += '"'; i++; } else cite = false; }
      else if (x === '"' && !c) cite = true; else if (x === sep){ l.push(c); c = ''; }
      else if (x === '\n'){ l.push(c.replace(/\r$/, '')); lignes.push(l); l = []; c = ''; } else c += x;
    }
    if (c || l.length){ l.push(c); lignes.push(l); }
    return lignes;
  }
  async function lire(nom, donnees){
    const octets = new Uint8Array(donnees);
    if (octets[0] === 0xd0 && octets[1] === 0xcf) throw new Error('Ancien format Excel (.xls) : dans Excel, « Enregistrer sous » puis choisissez « Classeur Excel (.xlsx) »');
    return octets[0] === 0x50 && octets[1] === 0x4b ? lireXlsx(octets) : lireCsv(octets);
  }

  /* ── Écriture du modèle .xlsx (archive sans compression) ── */
  const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
  const crc = o => { let c = 0xffffffff; for (const x of o) c = TABLE[(c ^ x) & 255] ^ c >>> 8; return (c ^ 0xffffffff) >>> 0; };
  const xml = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lettre = i => i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + i % 26);
  function ecrire(feuilles){
    const T = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', O = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', K = 'http://schemas.openxmlformats.org/package/2006/';
    const parties = [
      ['[Content_Types].xml', `${T}<Types xmlns="${K}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${feuilles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${T}<Relationships xmlns="${K}relationships"><Relationship Id="r1" Type="${O}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${T}<workbook xmlns="${M}" xmlns:r="${O}"><sheets>${feuilles.map((f, i) => `<sheet name="${xml(f.nom)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${T}<Relationships xmlns="${K}relationships">${feuilles.map((_, i) => `<Relationship Id="r${i + 1}" Type="${O}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="r99" Type="${O}/styles" Target="styles.xml"/></Relationships>`],
      // Style 1 : en-tête en gras sur fond vert. Style 2 : texte, pour garder le 0 des téléphones et les dates telles quelles.
      ['xl/styles.xml', `${T}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="49" applyNumberFormat="1"/></cellXfs></styleSheet>`],
      ...feuilles.map((f, i) => [`xl/worksheets/sheet${i + 1}.xml`, `${T}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${f.lignes[0].length}" width="20" style="2" customWidth="1"/></cols><sheetData>${f.lignes.map((l, y) => `<row r="${y + 1}">${l.map((c, x) => `<c r="${lettre(x)}${y + 1}" s="${y ? 2 : 1}" t="inlineStr"><is><t>${xml(c)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`])
    ];
    const enc = new TextEncoder(), blocs = [], repertoire = []; let pos = 0;
    const entier = (...v) => { const o = []; for (const [n, x] of v) for (let i = 0; i < n; i++) o.push(Math.floor(x / 2 ** (8 * i)) & 255); return new Uint8Array(o); };
    for (const [nom, contenu] of parties){
      const n = enc.encode(nom), d = enc.encode(contenu), commun = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc(d)], [4, d.length], [4, d.length], [2, n.length], [2, 0]];
      blocs.push(entier([4, 0x04034b50], ...commun), n, d); repertoire.push(entier([4, 0x02014b50], [2, 20], ...commun, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]), n); pos += 30 + n.length + d.length;
    }
    const taille = repertoire.reduce((s, b) => s + b.length, 0), tout = [...blocs, ...repertoire, entier([4, 0x06054b50], [2, 0], [2, 0], [2, parties.length], [2, parties.length], [4, taille], [4, pos], [2, 0])];
    const out = new Uint8Array(tout.reduce((s, b) => s + b.length, 0)); let p = 0; for (const b of tout){ out.set(b, p); p += b.length; } return out;
  }

  /* ── Colonnes reconnues ── */
  const net = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const COLONNES = [
    ['nom', 'Nom *', ['nom', 'noms', 'nom de l eleve', 'nom de famille']], ['prenom', 'Prénom *', ['prenom', 'prenoms', 'prenom s']], ['classe', 'Classe *', ['classe', 'niveau']],
    ['sexe', 'Sexe (F ou M)', ['sexe', 'genre', 'sexe f ou m']], ['naissance', 'Date de naissance', ['date de naissance', 'naissance', 'ne e le', 'ne le', 'date naissance']], ['lieu', 'Lieu de naissance', ['lieu de naissance', 'lieu', 'lieu naissance']],
    ['quartier', 'Quartier', ['quartier', 'adresse']], ['ancienne', 'École précédente', ['ecole precedente', 'ancienne ecole', 'provenance']], ['nouveau', 'Nouvel élève (oui ou non)', ['nouvel eleve oui ou non', 'nouveau', 'nouvel eleve']], ['matricule', 'Matricule (facultatif)', ['matricule facultatif', 'matricule']],
    ['p1nom', 'Parent 1 : nom', ['parent 1 nom', 'parent', 'nom du parent', 'tuteur', 'nom du tuteur', 'responsable']], ['p1lien', 'Parent 1 : lien', ['parent 1 lien', 'lien']], ['p1tel', 'Parent 1 : téléphone', ['parent 1 telephone', 'telephone', 'tel', 'telephone du parent', 'contact', 'tel parent', 'telephone parent', 'numero']],
    ['p2nom', 'Parent 2 : nom', ['parent 2 nom']], ['p2lien', 'Parent 2 : lien', ['parent 2 lien']], ['p2tel', 'Parent 2 : téléphone', ['parent 2 telephone', 'telephone 2', 'tel 2', 'deuxieme telephone']]
  ];
  function modele(classes){
    const ex = { nom: 'EXEMPLE', prenom: 'Grâce', classe: classes[0]?.nom || 'CP1', sexe: 'F', naissance: '14/03/2018', lieu: 'Pointe-Noire', quartier: 'Tié-Tié', nouveau: 'non', p1nom: 'Mme EXEMPLE', p1lien: 'Mère', p1tel: '06 123 45 67' };
    return ecrire([{ nom: 'Élèves', lignes: [COLONNES.map(c => c[1]), COLONNES.map(c => ex[c[0]] || '')] }, { nom: 'Classes', lignes: [['Classes à écrire exactement ainsi'], ...classes.map(c => [c.nom])] }]);
  }
  // « 6ème A », « 6e A » et « 6 eme a » désignent la même classe.
  const cleClasse = t => net(t).replace(/\bterminale\b|\bterm\b/g, 'tle').replace(/\bpremiere\b|\b1 ?ere\b/g, '1re').replace(/\bseconde\b|\b2 ?nd\b/g, '2nde').replace(/(\d) ?e?(?:i?eme)\b/g, '$1e').replace(/\s/g, '');
  function dateIso(v, aujourdhui){
    if (v === '' || v === null || v === undefined) return '';
    let a, m, j;
    const t = String(v).trim();
    if (/^\d{4,5}(\.\d+)?$/.test(t) && Number(t) > 10000) return verifier(new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 864e5).toISOString().slice(0, 10));
    let x = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t); if (x) [, a, m, j] = x.map(Number);
    else if ((x = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})$/.exec(t))){ [, j, m, a] = x.map(Number); if (a < 100) a += a > Number(aujourdhui.slice(2, 4)) ? 1900 : 2000; }
    else return null;
    const iso = [a, String(m).padStart(2, '0'), String(j).padStart(2, '0')].join('-'), d = new Date(iso + 'T00:00:00Z');
    return isNaN(d) || d.toISOString().slice(0, 10) !== iso ? null : verifier(iso);
    function verifier(d){ return d < aujourdhui && d > '1950-01-01' ? d : null; }
  }
  /* Chaque ligne devient un élève prêt à inscrire, avec ses erreurs (bloquantes) et remarques. */
  function analyser(lignes, state, aujourdhui){
    const iTete = lignes.slice(0, 15).findIndex(l => { const n = l.map(net); return COLONNES.slice(0, 3).every(c => n.some(x => c[2].includes(x))); });
    if (iTete < 0) throw new Error('En-têtes introuvables : il faut au moins les colonnes « Nom », « Prénom » et « Classe ». Partez du modèle.');
    const tete = lignes[iTete].map(net), place = {}; for (const [k, , noms] of COLONNES){ const i = tete.findIndex(x => noms.includes(x)); if (i >= 0) place[k] = i; }
    const ignorees = lignes[iTete].filter((t, i) => String(t).trim() && !Object.values(place).includes(i)).map(String);
    const classes = new Map((state.classes || []).map(c => [cleClasse(c.nom), c])), cle = (n, p) => net(n) + '|' + net(p);
    const actifs = new Map(EC.elevesActifs(state).map(e => [cle(e.nom, e.prenom), e])), matricules = new Set((state.eleves || []).map(e => String(e.matricule || '').toUpperCase())), vus = new Map(), out = [];
    lignes.slice(iTete + 1).forEach((l, i) => {
      const v = k => place[k] === undefined ? '' : String(l[place[k]] ?? '').trim(); if (!l.some(x => String(x ?? '').trim()) || v('nom') === 'EXEMPLE') return;
      const erreurs = [], remarques = [], nom = v('nom').toLocaleUpperCase('fr'), prenom = v('prenom'), classe = classes.get(cleClasse(v('classe'))), ligne = iTete + i + 2;
      if (!nom) erreurs.push('nom manquant'); if (!prenom) erreurs.push('prénom manquant');
      if (!classe) erreurs.push(v('classe') ? 'classe inconnue : ' + v('classe') : 'classe manquante');
      const k = cle(nom, prenom), deja = actifs.get(k), naissance = dateIso(place.naissance === undefined ? '' : l[place.naissance], aujourdhui), s = net(v('sexe'));
      if (nom && prenom && deja) erreurs.push('déjà inscrit(e)' + (deja.matricule ? ' (' + deja.matricule + ')' : ''));
      else if (nom && prenom && vus.has(k)) erreurs.push('en double dans le fichier (ligne ' + vus.get(k) + ')');
      if (!vus.has(k)) vus.set(k, ligne);
      if (naissance === null) remarques.push('date de naissance illisible : ' + v('naissance'));
      let matricule = v('matricule').toUpperCase(); if (matricule && matricules.has(matricule)){ remarques.push('matricule ' + matricule + ' déjà pris : un nouveau sera donné'); matricule = ''; } if (matricule) matricules.add(matricule);
      const sexe = /^(f|fille|feminin|female)$/.test(s) ? 'F' : /^(m|g|garcon|masculin|h|homme)$/.test(s) ? 'M' : ''; if (!sexe) remarques.push('sexe non précisé');
      const parents = [1, 2].map(n => ({ nom: v('p' + n + 'nom'), lien: v('p' + n + 'lien') || (n === 1 ? 'Tuteur' : ''), tel: v('p' + n + 'tel'), tel2: '', profession: '' })).filter(p => p.nom || p.tel);
      for (const p of parents){ const n = EC.numeroInternational(p.tel); if (p.tel && !n) remarques.push('téléphone à vérifier : ' + p.tel); else if (/^242\d{9}$/.test(n)) p.tel = n.slice(3).replace(/^(\d\d)(\d{3})(\d\d)(\d\d)$/, '$1 $2 $3 $4'); }
      if (!parents.some(p => EC.numeroInternational(p.tel))) remarques.push('aucun téléphone de parent');
      out.push({ ligne, erreurs, remarques, eleve: { nom, prenom, sexe, dateNaissance: naissance || '', lieuNaissance: v('lieu'), quartier: v('quartier'), ancienneEcole: v('ancienne'), parents, matricule, classeId: classe?.id || '', nouveau: /^(oui|o|1|x|yes)$/.test(net(v('nouveau'))) } });
    });
    if (!out.length) throw new Error('Aucun élève dans ce fichier');
    return { lignes: out, ignorees };
  }
  /* Ajoute les élèves retenus à l'état : matricule, frais du barème à partir du mois choisi. */
  function inscrire(state, retenus, { depuisMois, frais = true, aujourdhui, idGen, demandePar }){
    const faits = [];
    for (const { eleve: e } of retenus){
      const classe = state.classes.find(c => c.id === e.classeId), eleve = { id: idGen('EL'), ...e, matricule: e.matricule || EC.prochainMatricule(state), anneeId: state.annee.id, statut: 'Inscrit', dateInscription: aujourdhui, reductions: [], abonnements: [] };
      // Après la période d'inscription, le secrétariat envoie des demandes au directeur.
      if (demandePar) Object.assign(eleve, { statut: 'En attente', demande: { nouveau: eleve.nouveau, depuisMois: frais ? depuisMois : '', sansFrais: !frais, fraisIds: [], le: aujourdhui, par: demandePar.label || '', parId: demandePar.id } });
      state.eleves.push(eleve); faits.push(eleve); if (demandePar) continue;
      if (frais) state.charges.push(...EC.chargesInscription({ eleve, classe, annee: state.annee, bareme: state.bareme, nouveau: e.nouveau, depuisMois, date: aujourdhui, idGen: () => idGen('CH') }));
    }
    return faits;
  }
  return { lire, ecrire, modele, analyser, inscrire, cleClasse, dateIso };
});
