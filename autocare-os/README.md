# AutoCare OS

> « Votre flotte automobile, sous contrôle. »

SaaS de gestion de véhicules pour les particuliers, les garages et les entreprises.
Next.js 15 (App Router, TypeScript, Tailwind CSS 4), Supabase (PostgreSQL, Auth, Storage), Stripe, Claude (Anthropic). Interface en français et en anglais.

## Fonctionnalités

| Module | Contenu |
|---|---|
| **Comptes et organisations** | Inscription (particulier, garage, entreprise), confirmation e-mail, mot de passe oublié, profil, plusieurs organisations par utilisateur, invitations à usage unique, 5 rôles (propriétaire, administrateur, gestionnaire, lecteur, **conducteur**), journal des modifications importantes (`/team/history`) |
| **Tableau de bord** | 8 indicateurs, alertes prioritaires, dernières interventions, 4 graphiques |
| **Véhicules** | Fiche complète avec photo, conducteur associé, 7 onglets (général, entretien, réparations, dépenses, documents, signalements, historique), archivage, journal d'audit |
| **AutoScan** | Caméra en direct ou image importée → lecture de la plaque (OCR / ANPR) → correction → recherche dans une source **autorisée** → fiche pré-remplie. Fournisseurs interchangeables ; saisie manuelle sans fournisseur |
| **Entretiens** | Vidange, filtres, pneus, freins, batterie, distribution, liquides, contrôle technique, révision, réparation… avec facture jointe. Échéance par date et/ou kilométrage, **saisie ou validée par l'utilisateur** (aucune échéance mécanique calculée automatiquement) |
| **Dépenses** | Réparations, entretien, carburant, pneus, assurance, contrôle technique, autres. Filtres, totaux, moyennes, graphiques mensuels et annuels, **comparaison des véhicules et coût au kilomètre** (seulement si deux relevés existent), exports CSV, **Excel et PDF** (y compris l'historique complet d'un véhicule) |
| **Documents** | PDF et images, classement par véhicule, recherche, dates d'expiration, alertes, téléchargement par lien signé |
| **Conducteurs** | Fiches conducteurs, affectation aux véhicules (un conducteur peut en avoir plusieurs), validité du permis. **Accès à l'appli sur invitation** : le conducteur ne voit que ses véhicules, ses échéances et ses papiers (assurance, carte grise, contrôle technique), et envoie des signalements avec photos ; le gestionnaire est notifié |
| **QR codes** | Un QR code par véhicule. Le conducteur, sans compte, signale un problème, un kilométrage ou un incident (avec photos). Aucune information privée n'est affichée. Limité à 20 envois par heure et par véhicule |
| **Notifications** | Dans l'application (cloche + page) et par e-mail : entretiens et contrôles à venir, documents et assurance qui expirent, entretiens en retard, nouvelles réparations, dépenses et factures ajoutées, signalements des conducteurs, hausse des dépenses, échec de paiement. **Préférences par type et par canal** |
| **AutoCare Intelligence** | Lecture des factures (montant, date, type, kilométrage, véhicule proposé) **avec confirmation obligatoire**, analyse des dépenses par règles explicables, rapports sur 12 mois et **rapport mensuel** rédigés par l'IA à partir de ces seuls faits, **questions sur la flotte** répondues uniquement avec les données que l'utilisateur a le droit de voir (l'IA dit quand une information manque) |
| **Conformité** | Mentions légales, politique de confidentialité et CGU/CGV (modèles à compléter), consentement obligatoire et horodaté à l'inscription, export des données personnelles (JSON), suppression du compte |
| **Support** | Page publique `/contact` et page « Aide » dans l'application ; demandes enregistrées, limitées contre le spam, réponses par e-mail |
| **Administration** | Espace `/admin` réservé à l'équipe (table `platform_admins`) : entreprises, abonnements, revenu mensuel estimé, demandes de support, erreurs techniques, utilisation de l'IA et d'AutoScan, suspension d'un compte |
| **Abonnements** | Starter 19 €, Pro 39 €, Business 79 €. Essai gratuit configurable, Stripe Checkout, changement d'offre, **facturation mensuelle ou annuelle**, portail client (factures, moyen de paiement, annulation), **échecs de paiement** signalés. Prix, limites et fonctions dans la table `plans`, **appliqués par la base de données** |

### Ce qui est inclus dans chaque offre

| | Starter | Pro | Business |
|---|:-:|:-:|:-:|
| Véhicules | 5 | 20 | 60 |
| Responsables (propriétaire, admin, gestionnaire) | 1 | 2 | 20 |
| Fiches, entretiens, alertes, documents, dépenses | ✓ | ✓ | ✓ |
| AutoScan, lecture des factures par IA, QR codes, conducteurs, statistiques | | ✓ | ✓ |
| Analyse des dépenses et rapports IA, exports CSV | | | ✓ |

L'essai gratuit (14 jours par défaut) donne accès à l'offre Pro. À la fin de l'essai ou après une annulation, les données restent consultables, mais les ajouts sont bloqués.

## Démarrage rapide (local)

Prérequis : Node.js 20+, Docker.

```bash
cd autocare-os
npm install
npm run db:start            # PostgreSQL + Auth + Storage + Mailpit, migrations appliquées
cp .env.example .env.local  # collez l'URL et la clé anon affichées par la commande précédente
npm run dev                 # http://localhost:3000
```

E-mails locaux (confirmation, réinitialisation) : http://localhost:54324.

Pour essayer AutoScan et l'IA sans compte chez un fournisseur, ajoutez dans `.env.local` :
`AUTOSCAN_PROVIDER=demo`, `VEHICLE_LOOKUP_PROVIDER=demo`, `AI_PROVIDER=demo`. Les écrans affichent alors un bandeau « Mode démonstration » et les résultats sont des exemples fixes.

## Mise en production

👉 **Guide pas à pas en français : [DEPLOIEMENT.md](DEPLOIEMENT.md)** (Supabase, Vercel, e-mails, pages légales, Stripe, IA, vérifications).

### 1. Supabase
```bash
npx supabase link --project-ref <votre-ref>
npx supabase db push
```
- Authentication → URL Configuration : *Site URL* = l'URL de l'application, *Redirect URLs* : `https://votre-domaine/**`.
- Authentication → SMTP : configurez un fournisseur (le SMTP intégré est limité).
- La migration programme la génération quotidienne des notifications avec `pg_cron` (à activer dans Database → Extensions si besoin).

### 2. Variables d'environnement (hébergeur, ex. Vercel)

| Variable | Rôle | Navigateur ? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Accès Supabase (protégé par RLS) | Oui (publiques) |
| `NEXT_PUBLIC_APP_URL` | URL publique (liens des e-mails et des QR codes) | Oui |
| `SUPABASE_SERVICE_ROLE_KEY` | Webhook Stripe et tâche quotidienne | **Jamais** |
| `CRON_SECRET` | Protège `/api/cron/notifications` | **Jamais** |
| `EMAIL_PROVIDER`, `RESEND_API_KEY` ou `SMTP_URL`, `EMAIL_FROM` | E-mails d'invitation et de notification (Resend ou tout SMTP) | **Jamais** |
| `LEGAL_*` | Informations de l'éditeur dans les pages légales | Non (affichées) |
| `AUTOSCAN_PROVIDER`, `PLATE_RECOGNIZER_TOKEN` | Lecture de plaques (`platerecognizer` ou `claude`) | **Jamais** |
| `VEHICLE_LOOKUP_PROVIDER`, `VEHICLE_LOOKUP_URL`, `VEHICLE_LOOKUP_TOKEN` | Source de données véhicule **autorisée** | **Jamais** |
| `ANTHROPIC_API_KEY` (`ANTHROPIC_MODEL` facultatif) | Lecture des factures, rapports, lecture de plaques via Claude | **Jamais** |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*`, `STRIPE_PORTAL_CONFIGURATION`, `STRIPE_AUTOMATIC_TAX` | Abonnements et TVA | **Jamais** |

Le détail de chaque variable figure dans `.env.example`. Sans une variable, la fonction concernée passe en saisie manuelle ou affiche clairement qu'elle n'est pas configurée.

### 3. Stripe
```bash
STRIPE_SECRET_KEY=sk_live_… APP_URL=https://votre-domaine npm run setup:stripe
```
Le script crée les 3 offres mensuelles (TVA incluse par défaut, `STRIPE_TAX_BEHAVIOR=exclusive` pour des prix HT), le webhook (`checkout.session.completed`, `customer.subscription.*`) et la configuration du portail client (factures, moyen de paiement, changement d'offre, annulation en fin de période), puis affiche les variables à reporter. Avec Stripe Tax activé, `STRIPE_AUTOMATIC_TAX=true` fait calculer la TVA et collecter l'adresse et le numéro de TVA du client.

### 4. Tâche quotidienne
`vercel.json` déclare un cron quotidien sur `/api/cron/notifications`. Vercel envoie `Authorization: Bearer $CRON_SECRET`. Avec un autre hébergeur, appelez cette URL une fois par jour avec cet en-tête.

### 5. Lecture de plaques et données véhicule
- **Plate Recognizer** (recommandé pour la lecture) : créez un compte, puis `AUTOSCAN_PROVIDER=platerecognizer` et `PLATE_RECOGNIZER_TOKEN`.
- **Claude** : `AUTOSCAN_PROVIDER=claude` (utilise `ANTHROPIC_API_KEY`).
- **Caractéristiques du véhicule** : AutoCare OS ne prétend jamais accéder aux fichiers administratifs nationaux. Branchez une API à laquelle vous êtes autorisé (revendeur agréé de données d'immatriculation, API flotte…) avec `VEHICLE_LOOKUP_PROVIDER=http`. L'URL reçoit `{plate}` et `{country}`, et doit répondre en JSON avec les champs `brand`, `model`, `version`, `engine`, `fuel`, `power_hp`, `year`, `first_registration_date`, `vin`. Un champ absent ou mal formé reste vide : rien n'est deviné.

## Architecture

```
autocare-os/
├── supabase/
│   ├── migrations/      # schéma, RLS, quotas, fonctions par offre, QR publics, notifications, analyses
│   └── tests/           # tests de sécurité SQL (87 vérifications)
├── scripts/             # test-db.sh, setup-stripe.mjs, e2e.mjs, e2e-modules.mjs, e2e-compliance.mjs
├── vercel.json          # cron quotidien
└── src/
    ├── app/(auth)/      # connexion, inscription, mot de passe
    ├── app/(app)/       # dashboard, vehicles, autoscan, maintenance, expenses, documents,
    │                    # drivers, assistant, notifications, team, settings, billing
    ├── app/q/[token]/   # interface publique conducteur (QR code)
    ├── app/legal/       # mentions légales, confidentialité, CGU/CGV
    ├── content/         # textes légaux fr/en
    ├── app/api/         # export CSV, QR SVG, webhook Stripe, cron notifications
    ├── components/      # design system et composants applicatifs
    ├── i18n/            # dictionnaires fr/en typés
    └── lib/providers/   # fournisseurs interchangeables : plate.ts, vehicle-lookup.ts, ai.ts, claude.ts
```

### Sécurité
- **Isolation** : `organization_id` sur chaque ligne, RLS sur toutes les tables, clés étrangères composites (impossible de rattacher une donnée au véhicule d'une autre organisation), `organization_id` non modifiable.
- **Offres** : quotas (véhicules, membres, responsables) et fonctions (AutoScan, QR, conducteurs, IA) contrôlés par des triggers ; abonnement modifiable uniquement par le webhook Stripe signé et idempotent.
- **Interface publique QR** : jeton aléatoire de 192 bits, fonctions `SECURITY DEFINER` qui n'exposent que la plaque, la marque et le modèle, limitation à 20 signalements par heure, photos acceptées uniquement dans le dossier du QR code, kilométrage déclaré jamais revu à la baisse.
- **Fichiers** : buckets privés, URL signées de courte durée, contrôle du type réel (signature binaire) et de la taille.
- **Fonctions internes** : droit d'exécution retiré à `PUBLIC` et `anon` (la génération des notifications n'est appelable que par le service).
- **En-têtes HTTP** : Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`, HSTS, caméra limitée au site.
- **IA** : sorties structurées et validées, valeurs absentes renvoyées comme `null` (jamais inventées), confirmation humaine obligatoire, aucune présentation d'une hypothèse comme un diagnostic.
- **Exports CSV** : protection contre l'injection de formules (Excel).
- **Conducteurs** : RLS dédiée (ne voient que les véhicules qui leur sont affectés, jamais les dépenses, QR codes, journaux ou rapports IA), signalements via une fonction contrôlée et limitée.
- **Suspension** : un compte suspendu par l'équipe garde ses données (export RGPD possible) mais toute écriture est refusée par la base.
- **Journal technique** : erreurs serveur et client enregistrées (`error_logs`, 90 jours), utilisation des services payants (`usage_events`), lisibles uniquement avec la clé de service.
- **Fournisseurs de démonstration** refusés en production (sauf `ALLOW_DEMO_PROVIDERS=true`) : aucune caractéristique inventée ne peut être montrée à un client.

## Tests

```bash
npm run typecheck && npm run lint
npm run test:db                # 124 vérifications SQL (PGHOST/PGPORT/PGUSER vers PostgreSQL 15+)
npm run test:e2e               # 34 vérifications navigateur : comptes, véhicules, invitations, isolation
npm run test:e2e:modules       # 67 vérifications : AutoScan, entretiens, dépenses, documents, QR, IA, webhook Stripe
npm run test:e2e:compliance    # 26 vérifications : pages légales, consentement, e-mails SMTP, Stripe Checkout/portail, RGPD
npm run test:e2e:final         # 85 vérifications : conducteurs, support, administration, exports Excel/PDF, coût/km, IA, facturation annuelle, échecs de paiement, suspension — sur ordinateur, iPhone et Android
```

Les tests de bout en bout tournent contre Supabase local et l'application démarrée. Ils créent de vrais comptes (confirmés via Mailpit), envoient de vrais e-mails à Mailpit (`EMAIL_PROVIDER=smtp`, `SMTP_URL=smtp://127.0.0.1:54325`) et valident les appels Stripe contre **stripe-mock** (`docker run -p 12111:12111 stripe/stripe-mock`, `STRIPE_API_BASE=http://localhost:12111`, `STRIPE_SECRET_KEY=sk_test_123`). Les webhooks sont simulés avec une signature valide.
