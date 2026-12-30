'use strict';

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const path = require('path');
const rateLimit = require('express-rate-limit');
const { getDB } = require('../database/schema');

const app = express();
const PORT = process.env.PORT || 3200;
const FRONTEND_ROOT = path.resolve(__dirname, '../..');
const isProduction = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
// Derrière le proxy de Render : utiliser la vraie IP du visiteur pour que la limite de connexion s'applique par personne.
if (isProduction) app.set('trust proxy', 1);
/* Politique de sécurité du contenu : seuls les fichiers de ce serveur peuvent être chargés et
   exécutés (aucun script, style, police ou connexion vers un autre site, pas d'eval, pas de
   plugin, pas d'affichage de l'application dans un cadre d'un autre site).
   'unsafe-inline' reste nécessaire pour les scripts : les pages utilisent encore des attributs
   onclick. Pas d'upgrade-insecure-requests : l'école peut fonctionner en http sur son Wi-Fi. */
const CSP = {
  useDefaults: false,
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "'unsafe-inline'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'blob:'],
    fontSrc: ["'self'", 'data:'],
    connectSrc: ["'self'"],
    mediaSrc: ["'self'", 'data:', 'blob:'],
    frameSrc: ["'self'", 'blob:', 'data:'],
    workerSrc: ["'self'"],
    manifestSrc: ["'self'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'self'"]
  }
};
app.use(helmet({ contentSecurityPolicy: CSP, crossOriginEmbedderPolicy: false }));
app.use(cors({ origin: isProduction ? false : true, methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'], allowedHeaders: ['Content-Type','Authorization'] }));
app.use(compression());
// L'état d'une école de plus de 1 000 élèves dépasse 10 Mo en fin d'année (envoyé compressé).
app.use(['/api/state', '/api/ecole/archives', '/api/ecole/demo', '/api/parents-sync'], express.json({ limit: '40mb' }));
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

const loginLimiter = rateLimit({ windowMs: 15*60*1000, max: 30, skipSuccessfulRequests: true, message: { error: 'Trop de tentatives, réessayez dans 15 min.' } });
const apiLimiter  = rateLimit({ windowMs: 60*1000, max: 500, message: { error: 'Trop de requêtes.' } });

// Une seule source frontend : les fichiers à la racine du projet.
// Le navigateur vérifie toujours s'il a la dernière version (réponse vide si rien n'a changé) : sinon, après une
// mise à jour, il mélangerait la nouvelle page et l'ancien programme.
app.use('/assets', express.static(path.join(FRONTEND_ROOT, 'assets'), { setHeaders: res => res.setHeader('Cache-Control', 'no-cache') }));
app.get('/manifest.webmanifest', (req, res) => res.sendFile(path.join(FRONTEND_ROOT, 'manifest.webmanifest')));
app.get('/service-worker.js', (req, res) => res.sendFile(path.join(FRONTEND_ROOT, 'service-worker.js')));
// Kinta Famille : une seule application installable, deux espaces.
app.get(['/app','/app/','/parents','/parents/','/eleves','/eleves/'],(req,res)=>res.sendFile(path.join(FRONTEND_ROOT,'app.html')));
app.get('/app.webmanifest',(req,res)=>res.sendFile(path.join(FRONTEND_ROOT,'app.webmanifest')));
app.get(['/kinta-admin','/kinta-admin/'],(req,res)=>res.sendFile(path.join(FRONTEND_ROOT,'kinta-admin','index.html')));
app.use('/kinta-admin/assets',express.static(path.join(FRONTEND_ROOT,'kinta-admin')));

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', version: '1.0.0', name: 'Kinta École API' }));

app.get('/api', (req, res) => res.json({ message: 'Kinta ERP API', endpoints: ['/api/auth', '/api/clients', '/api/produits', '/api/ventes', '/api/dashboard'] }));

// Routes
const authRoutes = require('./routes/auth');
const apiRoutes  = require('./routes/api');
const kintaAdminRoutes=require('./routes/kinta-admin');
const parents = require('./routes/parents');
const publication = require('./publication');
// Vérification publique d'une attestation signée (code imprimé sur le document).
app.get('/verifier', rateLimit({ windowMs: 60*1000, max: 30 }), require('./routes/registres').pageVerification);
app.use('/api/auth', loginLimiter, authRoutes);
app.use('/api/parents', parents.createRouter());
app.use('/api/eleves', parents.createElevesRouter());
app.use('/api/parents-sync', rateLimit({ windowMs: 60*1000, max: 400 }), publication.createSyncRouter());
app.use('/api/kinta-admin',loginLimiter,kintaAdminRoutes);
app.use('/api', apiLimiter, apiRoutes);

// Adresse inconnue : une API répond « introuvable » en JSON, un fichier manquant par une 404.
// Sans cela, la page de l'application répondait à leur place avec un code 200 trompeur.
app.use('/api', (req, res) => res.status(404).json({ error: 'Adresse inconnue : ' + req.method + ' ' + req.originalUrl.split('?')[0] }));
app.use(['/assets', '/kinta-admin/assets'], (req, res) => res.status(404).type('text/plain').send('Fichier introuvable'));

// SPA fallback
app.get('*', (req, res) => {
  const p = path.join(FRONTEND_ROOT, 'index.html');
  require('fs').existsSync(p) ? res.sendFile(p) : res.json({ message: 'Kinta ERP API en ligne', url: '/health' });
});

// Error handler
app.use((err, req, res, next) => { console.error(err.stack || err.message); res.status(500).json({ error: isProduction ? 'Erreur serveur' : err.message }); });

// Start — init DB first (async)
async function start() {
  await getDB(); // Initialise sql.js et le schéma
  try { if (require('./donnees-fictives').preparerSiteDEssai()) console.log('✅ Site d\'essai : données fictives chargées'); }
  catch (e) { console.error('Données fictives non chargées :', e.message); }
  // Échange avec l'espace en ligne toutes les 3 minutes ; les données ne repartent que si elles ont changé.
  const regulier = (minutes, fn) => setInterval(() => Promise.resolve().then(fn).catch(e => console.error(e.message)), minutes * 60 * 1000).unref();
  const { automatique } = require('./sauvegardes');
  regulier(3, publication.synchroniserToutes);
  regulier(1, require('./alertes').envoyerEnAttente);
  regulier(1, require('./paiements-en-ligne').verifierTous);
  regulier(30, automatique);
  setTimeout(automatique, 60 * 1000).unref();
  const serveur = app.listen(PORT, '0.0.0.0', () => {
    console.log('');
    console.log('╔══════════════════════════════════════╗');
    console.log('║      KINTA ÉCOLE — Serveur API       ║');
    console.log('╠══════════════════════════════════════╣');
    console.log(`║  Port  : ${PORT}                          ║`);
    console.log(`║  URL   : http://localhost:${PORT}          ║`);
    console.log('╚══════════════════════════════════════╝');
    console.log('');
    console.log('Endpoints disponibles:');
    console.log('  POST /api/auth/register  — Créer une boutique');
    console.log('  POST /api/auth/login     — Se connecter');
    console.log('  GET  /api/dashboard      — Stats (auth requise)');
    console.log('  GET  /api/produits       — Produits');
    console.log('  GET  /api/ventes         — Ventes');
    console.log('  ... et tous les autres endpoints');
  });
  // Plus long que les 5 s de Node : sinon une connexion gardée ouverte par un téléphone ou l'hébergeur est coupée pendant une demande.
  serveur.keepAliveTimeout = 65000; serveur.headersTimeout = 66000;
}

start().catch(e => { console.error('❌ Erreur:', e.message); process.exit(1); });
