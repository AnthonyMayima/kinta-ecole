'use strict';

/* Fichiers joints (cours, devoirs, justificatifs, copies rendues). Le contenu est gardé sur
   le disque, à côté de la base : la base est réécrite en entier à chaque sauvegarde et doit
   rester légère. Seul le descriptif est dans la table « fichiers ». */
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { run, get } = require('../database/schema');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../database/kinta.db');
const DOSSIER = path.join(path.dirname(DB_PATH), 'fichiers-' + path.basename(DB_PATH, '.db'));
const TAILLE_MAX = 10 * 1024 * 1024;
const TYPES = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain; charset=utf-8', epub: 'application/epub+zip',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};
const chemin = (boutiqueId, id) => path.join(DOSSIER, String(boutiqueId).replace(/[^\w-]/g, ''), String(id).replace(/[^\w-]/g, ''));
const erreur = (status, message) => Object.assign(new Error(message), { status });

const nomPropre = nom => path.basename(String(nom || '').replace(/\\/g, '/')).replace(/[\x00-\x1f"<>|:*?]/g, '_').slice(0, 120);
// « data » : fichier lu par le navigateur (data:…;base64,…). Le type est déduit de l'extension.
function enregistrer(boutiqueId, { nom, data }, contexte, auteur){
  const propre = nomPropre(nom), ext = (propre.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  if (!TYPES[ext]) throw erreur(400, 'Format non accepté. Utilisez PDF, image, Word, PowerPoint, Excel, EPUB ou texte.');
  const m = /^data:[^,]*;base64,([A-Za-z0-9+/=]+)$/.exec(String(data || ''));
  if (!m) throw erreur(400, 'Fichier vide ou illisible');
  const contenu = Buffer.from(m[1], 'base64');
  if (!contenu.length) throw erreur(400, 'Fichier vide');
  if (contenu.length > TAILLE_MAX) throw erreur(413, 'Fichier trop lourd (10 Mo maximum)');
  return recevoir(boutiqueId, { id: uuidv4(), nom: propre, contenu, contexte, auteur });
}
// Fichier déjà lu (échange entre l'ordinateur de l'école et le serveur en ligne) : il garde son identifiant.
function recevoir(boutiqueId, { id, nom, contenu, contexte, auteur }){
  const propre = nomPropre(nom), type = TYPES[(propre.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase()];
  if (!type) throw erreur(400, 'Format non accepté');
  if (!contenu?.length) throw erreur(400, 'Fichier vide');
  if (contenu.length > TAILLE_MAX) throw erreur(413, 'Fichier trop lourd (10 Mo maximum)');
  const cible = chemin(boutiqueId, id);
  fs.mkdirSync(path.dirname(cible), { recursive: true });
  fs.writeFileSync(cible, contenu);
  run('INSERT INTO fichiers (id,boutique_id,nom,type,taille,contexte,auteur) VALUES (?,?,?,?,?,?,?)', [id, boutiqueId, propre, type, contenu.length, contexte, auteur]);
  return { id, nom: propre, type, taille: contenu.length };
}
const contenu = f => { try { return fs.readFileSync(chemin(f.boutique_id, f.id)); } catch (_) { return null; } };
const infos = (boutiqueId, id) => get('SELECT * FROM fichiers WHERE id=? AND boutique_id=?', [String(id), boutiqueId]);
function envoyer(res, fichier){
  const p = chemin(fichier.boutique_id, fichier.id);
  if (!fs.existsSync(p)) return res.status(404).json({ error: 'Fichier introuvable sur le serveur' });
  res.setHeader('Content-Type', fichier.type);
  res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(fichier.nom));
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(fs.readFileSync(p));
}
function supprimer(boutiqueId, id){
  run('DELETE FROM fichiers WHERE id=? AND boutique_id=?', [id, boutiqueId]);
  try { fs.unlinkSync(chemin(boutiqueId, id)); } catch (_) {}
}

module.exports = { enregistrer, recevoir, contenu, infos, envoyer, supprimer };
