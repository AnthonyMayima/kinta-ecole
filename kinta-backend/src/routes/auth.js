'use strict';

const ECOLE = require('../../../assets/js/ecole-core');
const SCOLAIRE = require('../../../assets/js/ecole-scolaire');

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { run, get, all, transaction } = require('../../database/schema');
const { generateToken, authMiddleware, MDP_CONNUS, mdpFacultatif, sansChangementMdp } = require('../middleware/auth');

const demonstration = require('../demonstration');

const today = () => new Date().toISOString().split('T')[0];

/* Kinta installé sur un ordinateur (KINTA_INSTALLE=true) : on y crée une école seulement depuis cet
   ordinateur, pas depuis un téléphone du Wi-Fi. */
const installe = () => process.env.KINTA_INSTALLE === 'true';
const surCetOrdinateur = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
const creationOuverte = req => process.env.ALLOW_BOUTIQUE_REGISTRATION === 'true' && (!installe() || surCetOrdinateur(req));
const nombre = (cle, defaut) => Number(process.env[cle]) > 0 ? Number(process.env[cle]) : defaut;

router.get('/config', (req,res) => res.json({
  registration_enabled: creationOuverte(req),
  premiere_ecole: installe() && !get('SELECT id FROM boutiques LIMIT 1'),
  demonstration: demonstration.active(),
  retour: Number(process.env.KINTA_RETOUR) || null,
  comptes_essai: process.env.NODE_ENV !== 'production',
  test_clock_enabled: process.env.ALLOW_TEST_CLOCK === 'true'
}));

// POST /api/auth/register — Créer nouvelle boutique
router.post('/register', async (req, res) => {
  if(!creationOuverte(req))
    return res.status(403).json({error:'La création d\'école est désactivée sur ce serveur'});
  const { boutique_nom, boutique_adresse, boutique_ville, admin_login, admin_password, admin_nom } = req.body;
  if (!boutique_nom || !admin_login || !admin_password)
    return res.status(400).json({ error: 'Nom de l\'école, identifiant et mot de passe requis' });
  if (admin_password.length < 8 || MDP_CONNUS.includes(String(admin_password).toLowerCase()))
    return res.status(400).json({ error: 'Choisissez un mot de passe personnel d\'au moins 8 caractères' });
  // Sur un même ordinateur, l'identifiant suffit à savoir quelle école ouvrir.
  if (installe() && get('SELECT id FROM utilisateurs WHERE login=?', [admin_login]))
    return res.status(409).json({ error: 'Cet identifiant est déjà utilisé sur cet ordinateur. Choisissez-en un autre.' });
  try {
    const boutiqueId = uuidv4(), adminId = uuidv4();
    const hash = await bcrypt.hash(admin_password, 12);
    const start=new Date(),end=new Date(start);end.setDate(end.getDate()+nombre('KINTA_ESSAI_JOURS',90));
    const emptyState={
      settings:{nom:boutique_nom,adresse:boutique_adresse||'',ville:boutique_ville||'',tel:'',email:'',rccm:'',niu:'',devise:'XAF',tva:18,mentions:''},
      clients:[],produits:[],fournisseurs:[],factures:[],mouvements:[],depenses:[],employes:[],
      pos_day:{count:0,ca:0,cash:0,mm:0},inventaires:[],reglements_clients:[],admin_notifications:[],
      conges:[],journal:[],commandes:[],achats:[],retours:[],
      ...ECOLE.etatEcoleVide(new Date().toISOString().slice(0,10)),
      matieres:SCOLAIRE.MATIERES_DEFAUT,programme:SCOLAIRE.programmeParDefaut(),reglagesPaie:SCOLAIRE.reglagesPaieParDefaut()
    };
    transaction(()=>{
      run('INSERT INTO boutiques (id,nom,adresse,ville,tva,devise,couleur) VALUES (?,?,?,?,18,"XAF","#16a34a")',
          [boutiqueId, boutique_nom, boutique_adresse||'', boutique_ville||'Pointe-Noire']);
      run('INSERT INTO utilisateurs (id,boutique_id,login,password_hash,role,nom) VALUES (?,?,?,?,"admin",?)',
          [adminId, boutiqueId, admin_login, hash, admin_nom||admin_login]);
      run('INSERT INTO abonnements (boutique_id,formule,statut,debut,fin,prix_mensuel,limite_utilisateurs) VALUES (?,?,?,?,?,?,?)',
          [boutiqueId,'test','actif',start.toISOString(),end.toISOString(),0,nombre('KINTA_LIMITE_UTILISATEURS',15)]);
      run('INSERT INTO app_state (boutique_id,data) VALUES (?,?)',[boutiqueId,JSON.stringify(emptyState)]);
    });
    const token = generateToken({ userId: adminId, boutiqueId, role: 'admin' });
    res.json({ success: true, token, user: { id: adminId, login: admin_login, role: 'admin', nom: admin_nom||admin_login, boutiqueId, boutiqueNom: boutique_nom } });
  } catch(e) {
    if (e.message?.includes('UNIQUE')) return res.status(409).json({ error: 'Identifiant déjà utilisé dans cette école' });
    console.error(e); res.status(500).json({ error: 'Erreur serveur: ' + e.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { login, password, boutique_id } = req.body;
  if (!login || !password) return res.status(400).json({ error: 'Identifiant et mot de passe requis' });
  try {
    let candidats;
    if (boutique_id) {
      candidats = all('SELECT u.*, b.nom as boutique_nom FROM utilisateurs u JOIN boutiques b ON u.boutique_id=b.id WHERE u.login=? AND u.boutique_id=? AND u.actif=1', [login, boutique_id]);
    } else {
      candidats = all('SELECT u.*, b.nom as boutique_nom FROM utilisateurs u JOIN boutiques b ON u.boutique_id=b.id WHERE u.login=? AND u.actif=1', [login]);
    }
    // Plusieurs écoles peuvent avoir un compte « secretaire » : le mot de passe les départage.
    const trouves = [];
    for (const c of candidats) if (await bcrypt.compare(password, c.password_hash)) trouves.push(c);
    if (!trouves.length) {
      const demo = await demonstration.connecter(login, password);
      if (demo) return res.json({ success: true, demonstration: demo });
      return res.status(401).json({ error: 'Identifiant ou mot de passe incorrect' });
    }
    if (trouves.length > 1) return res.status(409).json({ error: 'Deux écoles ont ce même identifiant et ce même mot de passe. La direction doit changer l\'un des deux.' });
    const user = trouves[0];
    const subscription=get('SELECT * FROM abonnements WHERE boutique_id=?',[user.boutique_id]);
    if(subscription?.statut==='suspendu')return res.status(403).json({error:'École suspendue. Contactez Kinta.'});
    if(subscription&&new Date(subscription.fin)<new Date())return res.status(402).json({error:'Abonnement expiré. Renouvelez votre formule Kinta.'});
    if (!user.mdp_provisoire && MDP_CONNUS.includes(password)) { run('UPDATE utilisateurs SET mdp_provisoire=1 WHERE id=?', [user.id]); user.mdp_provisoire = 1; }
    const token = generateToken({ userId: user.id, boutiqueId: user.boutique_id, role: user.role });
    res.json({ success: true, token, user: { id: user.id, login: user.login, role: user.role, nom: user.nom||user.login, boutiqueId: user.boutique_id, boutiqueNom: user.boutique_nom, mdpProvisoire: !!user.mdp_provisoire && !sansChangementMdp(), mdpFacultatif: !!user.mdp_provisoire && mdpFacultatif(user.boutique_id) }, abonnement:subscription });
  } catch(e) { console.error(e); res.status(500).json({ error: 'Erreur serveur' }); }
});

// GET /api/auth/me
router.get('/me', authMiddleware, (req, res) => {
  const boutique = get('SELECT * FROM boutiques WHERE id = ?', [req.user.boutiqueId]);
  res.json({ user: { ...req.user, mdpFacultatif: req.user.mdpProvisoire && mdpFacultatif(req.user.boutiqueId) }, boutique });
});

// POST /api/auth/change-password
router.post('/change-password', authMiddleware, async (req, res) => {
  const { old_password, new_password } = req.body;
  if (!old_password || !new_password || new_password.length < 8)
    return res.status(400).json({ error: 'Ancien et nouveau MDP requis (min 8 car.)' });
  if (new_password === old_password || MDP_CONNUS.includes(String(new_password).toLowerCase()))
    return res.status(400).json({ error: 'Choisissez un mot de passe différent, que personne ne connaît' });
  const user = get('SELECT * FROM utilisateurs WHERE id = ?', [req.user.id]);
  const ok = await bcrypt.compare(old_password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Ancien mot de passe incorrect' });
  const hash = await bcrypt.hash(new_password, 12);
  run('UPDATE utilisateurs SET password_hash = ?, mdp_provisoire = 0 WHERE id = ?', [hash, req.user.id]);
  res.json({ success: true, message: 'Mot de passe changé avec succès' });
});

// La liste des écoles clientes n'est pas publique : aucune route ne la donne sans connexion.

module.exports = router;
