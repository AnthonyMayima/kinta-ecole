'use strict';

/* Copie automatique hors de l'ordinateur : clé USB, disque externe ou dossier OneDrive / Google Drive.
   Dans le dossier choisi : Kinta-Sauvegardes/AAAA-MM-JJ_HHhMM.db (la base entière) et
   Kinta-Sauvegardes/fichiers (cours, justificatifs, copies ; seuls les nouveaux sont copiés).
   Pour revenir en arrière : kinta-backend/outils/restaurer.js (voir README). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { get, saveDB, lireReglage, ecrireReglage, DB_PATH } = require('../database/schema');

const REGLAGE = 'sauvegarde', SERVEUR = '*', NOM = 'Kinta-Sauvegardes', REPERE = 'kinta-sauvegarde.id';
const FICHIERS = path.join(path.dirname(DB_PATH), 'fichiers-' + path.basename(DB_PATH, '.db'));
const INTERVALLE = 12 * 3600 * 1000, ALERTE = 3 * 24 * 3600 * 1000;
const erreur = m => Object.assign(new Error(m), { status: 400 });
const lire = () => ({ ...(process.env.SAUVEGARDE_DOSSIER ? { dossier: process.env.SAUVEGARDE_DOSSIER } : {}), ...lireReglage(SERVEUR, REGLAGE) });
// La base contient toutes les écoles du serveur : une direction ne la copie que si elle y est seule,
// ou si Kinta est installé sur l'ordinateur même (la base y est déjà à portée de main).
const autorise = () => process.env.KINTA_INSTALLE === 'true' || Number(get('SELECT COUNT(*) AS n FROM boutiques')?.n) <= 1;

function emplacements(){
  const out = [];
  for (const v of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']){
    const d = process.env[v];
    if (d && fs.existsSync(d) && !out.some(x => x.dossier === d)) out.push({ dossier: d, nom: 'OneDrive (copie aussi en ligne)' });
  }
  if (process.platform === 'win32') for (const l of 'DEFGHIJKLMNOPQRSTUVWXYZ'){
    const d = l + ':\\';
    try { if (!fs.existsSync(d)) continue; const s = fs.statfsSync ? fs.statfsSync(d) : null; out.push({ dossier: d, nom: 'Clé ou disque ' + l + ':', libre: s ? s.bavail * s.bsize : null }); } catch (_) {}
  }
  return out;
}
// Windows donne parfois une autre lettre à la clé : on la retrouve grâce au repère écrit dessus.
function retrouver(r){
  const ok = d => { try { return fs.readFileSync(path.join(d, NOM, REPERE), 'utf8').trim() === r.repere; } catch (_) { return false; } };
  return ok(r.dossier) ? r.dossier : emplacements().map(e => e.dossier).find(ok) || null;
}
function configurer(dossier){
  const d = String(dossier || '').trim();
  if (!d){ ecrireReglage(SERVEUR, REGLAGE, {}); return lire(); }
  if (!path.isAbsolute(d)) throw erreur('Indiquez le chemin complet, par exemple E:\\');
  let s; try { s = fs.statSync(d); } catch (_) { throw erreur('Dossier introuvable. La clé est-elle branchée ?'); }
  if (!s.isDirectory()) throw erreur('Ce chemin n\'est pas un dossier');
  const base = path.resolve(path.dirname(DB_PATH)).toLowerCase(), choisi = path.resolve(d).toLowerCase();
  if (choisi === base || choisi.startsWith(base + path.sep)) throw erreur('Choisissez un endroit différent du dossier de Kinta');
  const cible = path.join(d, NOM), repere = path.join(cible, REPERE);
  try {
    fs.mkdirSync(cible, { recursive: true });
    if (!fs.existsSync(repere)) fs.writeFileSync(repere, crypto.randomUUID());
  } catch (_) { throw erreur('Impossible d\'écrire dans ce dossier (clé protégée ?)'); }
  ecrireReglage(SERVEUR, REGLAGE, { dossier: d, repere: fs.readFileSync(repere, 'utf8').trim() });
  return lire();
}
const empreinte = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
function copierFichiers(source, cible){
  let n = 0; if (!fs.existsSync(source)) return 0;
  for (const x of fs.readdirSync(source, { withFileTypes: true })){
    const a = path.join(source, x.name), b = path.join(cible, x.name);
    if (x.isDirectory()) n += copierFichiers(a, b);
    else if (!fs.existsSync(b) || fs.statSync(b).size !== fs.statSync(a).size){ fs.mkdirSync(cible, { recursive: true }); fs.copyFileSync(a, b + '.tmp'); fs.renameSync(b + '.tmp', b); n++; }
  }
  return n;
}
// On garde les 14 dernières copies et la dernière de chaque mois (12 mois).
function trier(cible){
  const l = fs.readdirSync(cible).filter(f => /^\d{4}-\d{2}-\d{2}_\d{2}h\d{2}(-\d+)?\.db$/.test(f)).sort().reverse(), mois = new Map();
  for (const f of l) if (!mois.has(f.slice(0, 7))) mois.set(f.slice(0, 7), f);
  const garder = new Set([...l.slice(0, 14), ...[...mois.values()].slice(0, 12)]);
  for (const f of l) if (!garder.has(f)) fs.unlinkSync(path.join(cible, f));
  return garder.size;
}
function sauvegarder(){
  let config = lireReglage(SERVEUR, REGLAGE);
  if (!config.repere && process.env.SAUVEGARDE_DOSSIER) config = configurer(process.env.SAUVEGARDE_DOSSIER);
  if (!config.dossier) throw erreur('Aucun dossier de sauvegarde choisi');
  const noter = derniere => { config = { ...config, derniere, ...(derniere.ok ? { reussie: derniere.date } : {}) }; ecrireReglage(SERVEUR, REGLAGE, config); return derniere; };
  const rate = message => { noter({ ok: false, date: new Date().toISOString(), message }); throw erreur(message); };
  const dossier = retrouver(config);
  if (!dossier) rate('Clé ou dossier absent : ' + config.dossier + '. Branchez la clé puis réessayez.');
  let temporaire = null;
  try {
    const cible = path.join(dossier, NOM), d = new Date(), deux = n => String(n).padStart(2, '0');
    const base = d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate()) + '_' + deux(d.getHours()) + 'h' + deux(d.getMinutes());
    let p = path.join(cible, base + '.db');
    for (let i = 2; fs.existsSync(p); i++) p = path.join(cible, base + '-' + i + '.db');
    saveDB(); temporaire = p + '.tmp';
    fs.copyFileSync(DB_PATH, temporaire);
    const fd = fs.openSync(temporaire, 'r+'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (empreinte(temporaire) !== empreinte(DB_PATH)) throw new Error('la copie relue est différente de l\'original (clé défectueuse ?)');
    fs.renameSync(temporaire, p);
    const fichiers = copierFichiers(FICHIERS, path.join(cible, 'fichiers'));
    config = { ...config, dossier };
    return noter({ ok: true, date: d.toISOString(), taille: fs.statSync(p).size, fichiers, copies: trier(cible), nom: path.basename(p) });
  } catch (e) {
    try { if (temporaire) fs.unlinkSync(temporaire); } catch (_) {}
    rate('Sauvegarde impossible : ' + (e.code === 'ENOSPC' ? 'la clé est pleine' : e.message));
  }
}
// Lancée régulièrement : copie seulement si la dernière date de plus de 12 heures.
function automatique(){
  const r = lire(); if (!r.dossier) return;
  if (r.reussie && Date.now() - new Date(r.reussie) < INTERVALLE) return;
  try { sauvegarder(); } catch (e) { console.error(e.message); }
}
function resume(){
  if (!autorise()) return null;
  const r = lire();
  return { configuree: !!r.dossier, alerte: !r.dossier || !r.reussie || Date.now() - new Date(r.reussie) > ALERTE, reussie: r.reussie || null };
}
module.exports = { autorise, lire, configurer, emplacements, sauvegarder, automatique, resume };
