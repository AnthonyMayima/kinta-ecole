# Kinta École

Version de Kinta pour la **gestion quotidienne des écoles** de la République du Congo, de la
maternelle au lycée. L'application est en français, les montants en francs CFA (FCFA). Elle
reprend le socle de Kinta (serveur, connexion, comptes, trésorerie, comptabilité, personnel,
sauvegardes) et ajoute ce qui fait la vie d'une école.

## Étape 1 — le socle

- **Plusieurs écoles séparées** : chaque école a son compte et ses données (comme les boutiques
  dans Kinta). Le bouton « Créer une nouvelle école » apparaît sur le serveur de test (port 3201).
- **Comptes par rôle** :

  | Rôle | Accès |
  |---|---|
  | Direction | Tout : élèves, classes, frais, trésorerie, comptabilité, personnel, réglages. Annule un reçu, accorde réductions et dérogations, fixe les tarifs. |
  | Secrétariat / comptabilité | Inscrit les élèves, encaisse, imprime reçus et documents, relance les impayés. Ne peut ni annuler un paiement, ni modifier des frais déjà créés, ni accorder de réduction. |
  | Censeur / surveillant | Classes, fiches des élèves (sans les montants), calendrier. N'inscrit pas d'élève. |
  | Professeur | Ses classes et matières seulement : saisie des notes, appel, signalement d'incidents, emploi du temps. |

  Ces règles sont vérifiées par le **serveur** (`fusionnerPourRole` dans `assets/js/ecole-core.js`),
  pas seulement cachées dans l'interface.
- **Année scolaire et calendrier** : rentrée, nombre de mois d'écolage, date limite de paiement,
  trois trimestres avec les dates de composition, vacances, jours fériés du Congo (Pâques,
  Ascension et Pentecôte calculées chaque année), événements (conseils de classe, réunions).
- **Classes** : niveaux PS à Terminale avec les séries du lycée, divisions (6e A, 6e B…),
  effectif maximum avec alerte, titulaire, salle, classes d'examen (BEPC, BAC ; CEPE jusqu'en 2025-2026).
  « Créer plusieurs classes » prépare toute l'école en une fois.
- **Élèves et inscriptions** : fiche complète avec photo, deux parents ou tuteurs, matricule
  automatique, nouvel élève ou réinscription, mois de début de l'écolage, statut (inscrit,
  transféré, abandon, exclu), changement de classe.
- **Frais de scolarité** :
  - barème par niveau : inscription, réinscription, écolage mensuel ;
  - autres frais : cantine et transport (abonnements mensuels), assurance, examens, activités,
    tenues ; « Facturer une classe » ajoute un frais à toute une classe ;
  - réductions (fratrie, enfant du personnel, bourse, en % ou en FCFA) ;
  - chaque élève a la liste de ses frais avec leur date limite.
- **Encaissements** : paiement partiel, plusieurs mois d'avance, choix des frais réglés ou
  répartition automatique (l'inscription d'abord, puis du plus ancien au plus récent). Espèces,
  Mobile Money MTN et Airtel, versement bancaire, chèque. Reçu numéroté avec le montant en
  lettres et le reste à payer. Chaque encaissement entre dans la Trésorerie.
- **Impayés** : élèves en retard par nombre de mois, total par classe, liste imprimable, et un
  message de rappel prêt à envoyer par **WhatsApp** ou SMS depuis le téléphone de l'école.
  La direction peut choisir de bloquer les bulletins des élèves en retard (utilisé à l'étape 2)
  et accorder une dérogation élève par élève.
- **Recouvrement** : taux par classe et par cycle, encaissements par mois.
- **Documents** : reçu, certificat de scolarité, carte scolaire avec photo (format carte
  bancaire, plusieurs par page), liste de classe, fiche d'appel du mois (sans dimanches,
  vacances ni jours fériés), fiche d'inscription. Tout s'imprime ou s'enregistre en PDF.
- **Tableau de bord** : effectifs, recouvrement, impayés, encaissements du mois, effectifs par
  classe, prochains événements.

Organisation du code :

| Fichier | Contenu |
|---|---|
| `assets/js/ecole-core.js` | Frais, échéances, paiements, impayés, droits de chaque rôle (navigateur + serveur) |
| `assets/js/ecole-scolaire.js` | Programme, moyennes, rangs, absences, emploi du temps, paie, vue des parents (navigateur + serveur) |
| `assets/js/ecole.js` | Étape 1 : élèves, classes, frais, calendrier, tableau de bord, documents |
| `assets/js/ecole-peda.js` | Étape 2 : notes, programme, bulletins, examens, passage |
| `assets/js/ecole-vie.js` | Étape 3 : appel, absences, discipline, emploi du temps |
| `assets/js/ecole-admin.js` | Étape 4 : paie, statistiques, codes parents |
| `assets/js/ecole-stats.js` | Statistiques et années archivées |
| `assets/js/ecole-espace.js` | Convocations, notifications, pièces jointes, espace du professeur |
| `assets/js/ecole-import.js` | Import des élèves depuis Excel (navigateur + tests) |
| `assets/js/ecole-services.js` | Sécurité & services : sauvegardes, historique, alertes, paiements en ligne |
| `kinta-backend/src/` `sauvegardes.js`, `alertes.js`, `paiements-en-ligne.js`, `publication.js`, `historique-notes.js` | Les mêmes services côté serveur |
| `assets/js/portail.js`, `assets/js/mini-pdf.js` | Espaces parents et élèves, documents PDF |
| `assets/js/ecole-bureau.js` | « Mon bureau » : direction, secrétariat, censeur général |
| `app.html`, `app.webmanifest`, `assets/css/portail.css` | Application mobile « Kinta Famille » (parents et élèves) |
| `kinta-backend/src/routes/parents.js` | Serveur de l'application des familles |
| `assets/js/ecole-demo.js` | Données de démonstration |

## Installer dans une école (Windows)

`Installer-Kinta-Ecole-<version>.exe` contient tout, Node.js compris : internet n'est pas nécessaire.
Il faut Windows 10 ou 11 en 64 bits.

1. Double-cliquez sur le fichier, acceptez la demande de Windows, puis « Installer ».
2. Kinta s'ouvre. **Créer une école** ouvre une vraie école, vide (possible seulement sur cet
   ordinateur). **Connexion** avec un compte de démonstration (`admin` / `kinta2026`,
   `secretaire` / `ecole2026`…) ouvre Les Lauréats et ses données fictives.
3. Ensuite, l'icône **Kinta École** du bureau suffit. Kinta démarre aussi avec Windows.

Les téléphones du Wi-Fi ouvrent `http://adresse-de-l-ordinateur:3210`. L'école a 365 jours d'essai et
60 utilisateurs (réglés dans `installateur/lanceur.js`).

- **Démonstration** : elle a sa propre base et ne touche jamais les vraies écoles. Elle est remise à
  neuf à chaque démarrage de Kinta.
- **Données** : `C:\ProgramData\Kinta Ecole`. Une mise à jour ou une désinstallation ne les efface pas.
- **Mise à jour** : lancez le nouveau fichier par-dessus ; la base est copiée avant.
- **Restaurer** : menu Démarrer → Kinta École → « Remettre une sauvegarde ».
- **Problème au démarrage** : envoyez `C:\ProgramData\Kinta Ecole\journal.txt`.

Pour fabriquer le fichier : `bash installateur/construire.sh` (Linux ou WSL). Il n'est pas signé :
Windows affiche « éditeur inconnu ».

## Démarrage pour le développement

Il faut [Node.js](https://nodejs.org) 18 ou plus récent.

Sous Windows : double-cliquez sur **`demarrer-ecole.bat`**. Au premier lancement il installe les
dépendances, puis ouvre `http://localhost:3200`. Connexion : `admin` / `kinta2026`.
Connectez-vous une première fois en direction avant que l'équipe ne se connecte : c'est ce qui
enregistre les données de l'école sur le serveur.

Kinta École utilise les ports **3200** et **3201** : il peut tourner en même temps que Kinta
(3000) et Kinta Secrétariat (3100).

### Sans internet, avec les téléphones des professeurs

Le programme tourne sur un ordinateur de l'école. Les autres appareils du même Wi-Fi s'y
connectent avec l'adresse de cet ordinateur, par exemple `http://192.168.1.20:3200`
(commande `ipconfig` sous Windows pour la trouver). Autorisez Node.js dans le pare-feu Windows
quand il le demande.

## Les deux serveurs

| | Serveur 1 — école de démonstration | Serveur 2 — nouvelle école |
|---|---|---|
| Adresse | `http://localhost:3200` | `http://localhost:3201` |
| Lancement | `demarrer-ecole.bat` | `demarrer-nouvelle-ecole.bat` |
| Base de données | `kinta-backend/database/kinta.db` | `kinta-backend/database/kinta-new.db` |
| Contenu | Le **Groupe scolaire Les Lauréats** (Pointe-Noire), avec dix classes, une quarantaine d'élèves, des frais et des paiements à jour, en retard et payés d'avance. | Démarre vide, avec l'année, le calendrier et les tarifs par défaut. |

Pour repartir de zéro, arrêtez le serveur et supprimez le fichier `.db` correspondant.

## Premiers pas avec une vraie école

1. **Paramètres** : nom, adresse, téléphone, logo de l'école (ils apparaissent sur tous les documents).
2. **Année & calendrier → Année scolaire & réglages** : vérifiez la rentrée, le nombre de mois
   d'écolage, la date limite de paiement, les trimestres, le préfixe des matricules et les
   messages envoyés aux parents.
3. **Classes → Créer plusieurs classes**, puis ajoutez titulaires et salles.
4. **Frais & paiements → Tarifs & frais** : corrigez le barème (les montants par défaut sont des
   exemples) et les autres frais, puis « Enregistrer le barème ».
5. **Paramètres → Utilisateurs** : créez les comptes du secrétariat, du censeur et des professeurs.
6. **Élèves & inscriptions → Inscrire un élève**. Pour un élève déjà présent depuis la rentrée,
   laissez « Écolage dû à partir de » sur le premier mois ; pour un élève arrivé en cours
   d'année, choisissez son mois d'arrivée.

## Étape 2 — pédagogie

- **Programme & professeurs** : matières et coefficients par niveau et par série, avec le
  programme congolais proposé (à vérifier et adapter), liste des matières modifiable, et
  attribution d'un professeur à chaque matière de chaque classe.
- **Notes** : chaque professeur saisit les notes de ses classes et matières, sur ordinateur ou
  sur téléphone (devoirs, interrogations, compositions, notes sur 10, 20…, « abs » pour un
  absent). En maternelle : Acquis / En cours / Non acquis. Récapitulatif avec moyennes et rangs.
- **Moyennes** selon le réglage de l'école (50/50, 1/3–2/3, ou toutes les notes), moyenne
  générale pondérée par les coefficients, rangs avec ex æquo, moyenne, plus forte et plus faible
  moyenne de la classe, appréciations automatiques.
- **Conseils de classe** : avancement de la saisie, validation des notes par le censeur
  (les professeurs ne peuvent plus les modifier), décisions proposées (félicitations,
  encouragements, tableau d'honneur, avertissement, blâme), observations, publication dans
  l'espace parents.
- **Documents** : bulletins trimestriels (avec les absences et, au 3e trimestre, la moyenne
  annuelle et la décision de passage), relevés de notes, procès-verbaux du conseil de classe et
  du conseil de fin d'année. Le blocage des bulletins pour impayés est respecté.
- **Examens** : candidats au BEPC et au BAC (et au CEPE jusqu'en 2025-2026), saisie des résultats et des mentions, taux de réussite.
- **Fin d'année & passage** (direction) : décisions Admis / Redouble / Exclu, classe d'accueil de
  chaque classe, puis « Préparer l'année suivante » : l'année est archivée (téléchargeable),
  les restes à payer deviennent des arriérés, les élèves passent de classe et les frais de
  réinscription de la nouvelle année sont créés.

## Étape 3 — vie scolaire

- **Appel** sur téléphone : Présent / Absent / Retard pour chaque élève, par journée ou par
  séance de l'emploi du temps, puis message WhatsApp ou SMS aux parents des absents.
- **Absences & retards** : liste par période et par classe, justification par le censeur,
  statistiques d'assiduité par classe et élèves les plus absents. Les absences apparaissent
  sur les bulletins.
- **Discipline** : un professeur signale un incident, le censeur décide de la sanction
  (rappel à l'ordre, avertissement, blâme, retenue, exclusion…), convoque les parents
  (message WhatsApp ou SMS, lettre de convocation imprimée).
- **Emploi du temps** par classe ou par professeur, horaires des séances réglables, alerte
  quand un professeur, une salle ou une classe est déjà occupé, impression.

## Étape 4 — personnel, boutique, statistiques, parents

- **Paie & présences** : présences du personnel, avances sur salaire (retenues
  automatiquement), paie du mois avec CNSS et impôt sur les salaires (ITS), paiement qui sort
  de la trésorerie, bulletins de paie et état de paie imprimables. **Les taux proposés sont
  indicatifs : faites-les vérifier par un comptable** dans l'onglet « Taux CNSS et impôt ».
- **Boutique de l'école** : la caisse de Kinta pour vendre tenues, fournitures et manuels
  (secrétariat et direction), avec le stock et la liste des ventes.
- **Statistiques** : effectifs, recouvrement, trésorerie, résultats par classe et par
  matière, examens, assiduité des élèves et du personnel, rapport imprimable.
- **Espace parents** : chaque famille reçoit un code (imprimé ou envoyé par WhatsApp). Le
  parent se connecte sur `/parents` avec le code de l'école, son numéro de téléphone et son
  code, et voit pour chacun de ses enfants : frais et reçus, bulletins publiés, dernières
  notes, absences, sanctions et calendrier.

### Espace parents depuis la maison

Sur le Wi-Fi de l'école, les parents utilisent `http://adresse-de-l-ordinateur:3200/parents`
et les élèves `/eleves`. Pour qu'ils aient le même espace depuis chez eux :

1. Mettez une copie de Kinta École en ligne (par exemple sur Render avec `render.yaml`) avec un
   **disque persistant** et la variable `ALLOW_PARENTS_SYNC=true`. Sans disque persistant, les
   messages envoyés par les familles peuvent être perdus à chaque redémarrage.
2. Dans **Espace parents** (sur l'ordinateur de l'école) : renseignez l'adresse du serveur en
   ligne, générez une clé de synchronisation, enregistrez, puis « Échanger maintenant ».
3. Ensuite, quand il a internet, l'ordinateur de l'école échange toutes les 3 minutes : il publie
   les nouvelles informations et les documents, et reçoit messages, justificatifs, copies et
   paiements. S'il est éteint, les familles consultent la dernière version et leurs envois
   l'attendent. Les codes ne sont jamais envoyés en clair (seule une empreinte l'est).

## Étape 5 — communication, espaces et années passées

- **Activités** : chaque activité a ses classes et son public (parents, élèves, professeurs).
- **Convocations & messages** : convoquer un parent ou un élève, envoyer une notification à une
  classe ou à un seul élève, suivre ce qui est lu, traiter les demandes des familles.
- **Notes sur 20** : la direction consulte les notes sans pouvoir les modifier ; elle rouvre une
  matière et le professeur corrige. Aucune saisie avant le début du trimestre.
- **Incidents** : le professeur signale à l'administration, qui prévient les parents.
- **Justificatif d'absence** avec document facultatif (PDF, photo, Word, 10 Mo au maximum).
- **Espace du professeur** : emploi du temps, tâches, documents et devoirs publiés, copies
  reçues, cahier de textes, suivi des classes, feuille de notes vierge.
- **Espace parents** (`/app` ou `/parents`) : plusieurs enfants et plusieurs écoles d'un même serveur,
  reçus et bulletins en PDF, justificatifs, rendez-vous, messages.
- **Espace élève** (`/app` ou `/eleves`, de la 4e à la Terminale) : notes, cours à télécharger, devoirs, copies à rendre.
- **Statistiques** en six rubriques, avec les années archivées et leur comparaison.

## Étape 6 — sécurité et services

Tout se règle dans **Sécurité & services**.

### Mots de passe

Un mot de passe de départ (`kinta2026`, `ecole2026`) ou donné par la direction est *provisoire* :
Kinta demande d'en choisir un autre à la première connexion. « Plus tard » n'existe que pour les
données fictives. `MDP_FACULTATIF=true` supprime cette demande : pour des essais seulement, jamais
avec de vraies données. Mot de passe oublié : Paramètres → Utilisateurs → bouton clé.

### Clé de sécurité

La clé qui signe les connexions est tirée au hasard au premier démarrage et gardée dans
`kinta-backend/database/cle-kinta.txt` : chaque école a la sienne. Ne la partagez pas. Après une
restauration sur un autre ordinateur, une nouvelle clé est créée et chacun se reconnecte. En ligne,
c'est `JWT_SECRET` qui est utilisée.

### Sauvegarde hors de l'ordinateur

Branchez une clé USB, choisissez-la dans l'onglet **Sauvegardes** : la base et les documents sont
copiés deux fois par jour dans `Kinta-Sauvegardes`, et chaque copie est relue pour vérifier
qu'elle est bonne. Un dossier OneDrive ou Google Drive convient aussi. Le tableau de bord prévient
s'il n'y a pas de copie depuis trois jours. **La clé n'est pas chiffrée** : rangez-la sous clé.

**Restaurer une sauvegarde** (nouvel ordinateur, panne) : installez Kinta, fermez sa fenêtre,
branchez la clé et double-cliquez sur `restaurer-sauvegarde.bat`. La base présente est
renommée, pas effacée.

### Historique des notes

Chaque note ajoutée, modifiée ou supprimée est gardée avec le nom, la date, l'ancienne et la
nouvelle valeur. L'onglet le montre à la direction et au censeur ; l'horloge à côté d'une
évaluation le montre aussi au professeur pour ses notes. Personne ne peut l'effacer dans l'application.

### Alertes SMS / WhatsApp

Trois services possibles : un opérateur ou revendeur de SMS avec une adresse web (passerelle
HTTP), Twilio, ou WhatsApp Business (modèle de message à faire accepter par Meta). Il faut un
contrat et des clés. Le premier parent de la fiche est prévenu pour une absence (10 minutes après
l'appel, le temps de corriger), une convocation, un incident transmis, ou une notification
marquée urgente. Avec les données fictives rien ne part jamais : les envois sont simulés.

### Paiement Mobile Money par les parents

Il faut un contrat marchand MTN et/ou Airtel. Renseignez les clés dans **Paiements en ligne**,
faites un paiement de 100 FCFA vous-même, puis activez. Le parent paie depuis son espace, valide
sur son téléphone, et le reçu se crée avec l'entrée en trésorerie. Si les frais avaient été payés
entre-temps au guichet, la différence est signalée comme *trop-perçu*. Pour le serveur en ligne,
mettez les mêmes clés dans la variable `KINTA_PAIEMENT_EN_LIGNE` :

```json
{"CODE-ECOLE":{"mtn":{"url":"https://…","apiUser":"…","apiKey":"…","subscriptionKey":"…","targetEnvironment":"mtncongo"}}}
```

### Importer les élèves d'Excel

Élèves & inscriptions → **Importer d'Excel** : téléchargez le modèle, remplissez une ligne par
élève, choisissez le fichier (.xlsx ou .csv). Kinta montre les lignes refusées (classe inconnue,
élève déjà inscrit, doublon) et celles à compléter avant d'inscrire quoi que ce soit, puis donne
les matricules et crée les frais à partir du mois choisi.

**Données fictives 2024–2026** : Paramètres → « Charger les données fictives ». Elles remplacent
toutes les données ; une copie est gardée dans `kinta-backend/database/backups`.

## Comptes de démonstration (serveur local)

| Rôle | Identifiant | Mot de passe |
|---|---|---|
| Direction | `admin` | `kinta2026` |
| Secrétariat | `secretaire` | `ecole2026` |
| Censeur | `censeur` | `ecole2026` |
| Professeurs | `prof.maths`, `prof.lettres`, `prof.sciences`, `prof.primaire` | `ecole2026` |

Ce sont des mots de passe provisoires. Ces comptes ne sont créés que sur le serveur local de démonstration.
En ligne, `COMPTES_DEMO=true` les crée au premier démarrage et charge les données fictives si l'école est vide :
pour un site d'essai seulement, jamais avec de vraies données.
Les codes parents de démonstration sont visibles dans **Espace parents** (code école `LAU482`).

## Vérification automatique

```powershell
cd kinta-backend
npm.cmd test
```

- `test/ecole.test.js` : calendrier congolais, échéances, réductions, répartition des
  paiements, et les droits de chaque rôle (le secrétariat ne peut pas annuler un paiement,
  sortir de l'argent ou s'accorder une réduction ; le censeur ne voit aucun montant ; le
  professeur ne note que ses matières).
- `test/services.test.js`, `test/import.test.js` : mots de passe provisoires, sauvegarde et restauration,
  historique des notes, alertes, paiements en ligne, échange avec le serveur en ligne, import Excel.
- `test/espaces.test.js` : données fictives, règles des notes, publics, documents, espaces
  parents et élèves.
- `test/ecole-scolaire.test.js` : moyennes selon les trois calculs, rangs ex æquo, paie,
  conflits d'emploi du temps, verrouillage des notes après validation, appel, bulletins
  publiés, espace parent sur le serveur de l'école puis sur un serveur en ligne synchronisé.

## Données

Les données sont sauvegardées dans la base du backend et un cache local permet de résister
à une coupure momentanée. En production, définir obligatoirement `JWT_SECRET` et
`INITIAL_ADMIN_PASSWORD`, puis changer le mot de passe initial après la première connexion.

Les nouvelles boutiques et les nouveaux utilisateurs exigent un mot de passe d'au moins
8 caractères. Les comptes déjà créés continuent de fonctionner. Si deux appareils modifient
simultanément les mêmes données, Kinta bloque la sauvegarde la plus ancienne et demande
d'actualiser au lieu d'écraser silencieusement les changements récents.

Le backend conserve une copie quotidienne de chaque fichier SQLite dans
`kinta-backend/database/backups/` avant son remplacement. Ces copies incluent les
sessions de caisse et les comptes utilisateurs. L'export JSON depuis l'interface
reste un export partiel des données métier.

Le déploiement Render gratuit (`render.yaml`) est dédié à la démonstration : Render demande le mot de passe du compte `admin` à la création du service. Sa
configuration actuelle ne fournit pas de stockage persistant. Pour une boutique réelle,
prévoir un volume persistant et des sauvegardes indépendantes du serveur.

## Étape 7 — application des familles et espaces par métier

- **Inscriptions tardives** : la date de fin se règle dans Paramètres (par défaut, la fin du
  1er trimestre). Ensuite, une inscription du secrétariat attend l'accord du directeur dans
  **Mon bureau**. Aucun frais n'est créé avant l'accord.
- **Exclusion** : réservée au directeur et au censeur général. Le serveur refuse les autres rôles.
- **Bulletins du mois** : une évaluation de type « composition mensuelle » par matière, puis
  Bulletins & examens → Bulletins du mois : observations, impression, publication aux familles.
- **Examens** : filtres par année, examen, classe, sexe, résultat, moyenne et nom.
- **Emploi du temps** : le directeur et le censeur général le modifient en touchant une case ou
  avec « + Ajouter un cours ». « Horaires des séances » change les heures.
- **Mon bureau** : inscriptions à approuver (direction) ; documents en un clic, rappels de paiement
  groupés, dossiers incomplets (secrétariat) ; remplacement d'un professeur absent, appels non
  faits, absences répétées (censeur général).
- **Professeur** : copies à corriger, note, commentaire et copie corrigée ; notes reportées dans le
  carnet ; élèves à suivre repérés automatiquement.
- **Communications** : texte ou document (PDF, image, Word) aux parents, élèves et professeurs.
- **Application mobile « Kinta Famille »** (`/app`) : une application, deux espaces. Sur Android :
  menu du navigateur → « Installer l'application ». Sur iPhone : Partager → « Sur l'écran
  d'accueil ». L'installation demande une adresse en **HTTPS** (ou `localhost`).
- **Paiement simulé** : avec les données fictives, le paiement Mobile Money est une simulation.
  Un numéro qui finit par `00` montre un refus. Les vrais paiements demandent les clés MTN / Airtel (étape 6).
