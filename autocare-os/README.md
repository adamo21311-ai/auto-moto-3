# AutoCare OS

> « Votre flotte automobile, sous contrôle. »

SaaS de gestion de véhicules pour les particuliers, les garages et les entreprises.
Next.js 15 (App Router, TypeScript, Tailwind CSS 4), Supabase (PostgreSQL, Auth, Storage), Stripe, Claude (Anthropic). Interface en français et en anglais.

## Fonctionnalités

| Module | Contenu |
|---|---|
| **Comptes et organisations** | Inscription (particulier, garage, entreprise), confirmation e-mail, mot de passe oublié, profil, plusieurs organisations par utilisateur, invitations à usage unique, 4 rôles (propriétaire, administrateur, gestionnaire, lecteur) |
| **Tableau de bord** | 8 indicateurs, alertes prioritaires, dernières interventions, 4 graphiques |
| **Véhicules** | Fiche complète avec photo, conducteur associé, 7 onglets (général, entretien, réparations, dépenses, documents, signalements, historique), archivage, journal d'audit |
| **AutoScan** | Caméra en direct ou image importée → lecture de la plaque (OCR / ANPR) → correction → recherche dans une source **autorisée** → fiche pré-remplie. Fournisseurs interchangeables ; saisie manuelle sans fournisseur |
| **Entretiens** | Vidange, filtres, pneus, freins, batterie, distribution, liquides, contrôle technique, révision, réparation… avec facture jointe. Échéance par date et/ou kilométrage, **saisie ou validée par l'utilisateur** (aucune échéance mécanique calculée automatiquement) |
| **Dépenses** | Réparations, entretien, carburant, pneus, assurance, contrôle technique, autres. Filtres, totaux, moyennes, graphiques, export CSV |
| **Documents** | PDF et images, classement par véhicule, recherche, dates d'expiration, alertes, téléchargement par lien signé |
| **Conducteurs** | Fiches conducteurs, affectation aux véhicules, validité du permis |
| **QR codes** | Un QR code par véhicule. Le conducteur, sans compte, signale un problème, un kilométrage ou un incident (avec photos). Aucune information privée n'est affichée. Limité à 20 envois par heure et par véhicule |
| **Notifications** | Dans l'application (cloche + page) et par e-mail : entretiens et contrôles à venir, documents qui expirent, nouvelles réparations, signalements des conducteurs, hausse des dépenses |
| **AutoCare Intelligence** | Lecture des factures (montant, date, type, kilométrage, véhicule proposé) **avec confirmation obligatoire**, analyse des dépenses par règles explicables, rapports rédigés par l'IA à partir de ces seuls faits |
| **Abonnements** | Starter 19 €, Pro 39 €, Business 79 €. Essai gratuit configurable, Stripe Checkout, changement d'offre, portail client (factures, moyen de paiement, annulation). Quotas et fonctions **appliqués par la base de données** |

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
| `RESEND_API_KEY`, `EMAIL_FROM` | E-mails d'invitation et de notification | **Jamais** |
| `AUTOSCAN_PROVIDER`, `PLATE_RECOGNIZER_TOKEN` | Lecture de plaques (`platerecognizer` ou `claude`) | **Jamais** |
| `VEHICLE_LOOKUP_PROVIDER`, `VEHICLE_LOOKUP_URL`, `VEHICLE_LOOKUP_TOKEN` | Source de données véhicule **autorisée** | **Jamais** |
| `ANTHROPIC_API_KEY` (`ANTHROPIC_MODEL` facultatif) | Lecture des factures, rapports, lecture de plaques via Claude | **Jamais** |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_BUSINESS` | Abonnements | **Jamais** |

Le détail de chaque variable figure dans `.env.example`. Sans une variable, la fonction concernée passe en saisie manuelle ou affiche clairement qu'elle n'est pas configurée.

### 3. Stripe
1. Créez 3 produits avec un prix mensuel récurrent (19 €, 39 €, 79 €) et reportez leurs identifiants `price_…` dans `STRIPE_PRICE_*`.
2. Developers → Webhooks : endpoint `https://votre-domaine/api/stripe/webhook`, événements `checkout.session.completed` et `customer.subscription.*`. Copiez le secret dans `STRIPE_WEBHOOK_SECRET`.
3. Settings → Billing → Customer portal : activez les factures, la mise à jour du moyen de paiement, le changement d'offre (avec vos 3 prix) et l'annulation.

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
│   └── tests/           # tests de sécurité SQL (85 vérifications)
├── scripts/             # test-db.sh, e2e.mjs (phase 1), e2e-modules.mjs (phases 2 à 5)
├── vercel.json          # cron quotidien
└── src/
    ├── app/(auth)/      # connexion, inscription, mot de passe
    ├── app/(app)/       # dashboard, vehicles, autoscan, maintenance, expenses, documents,
    │                    # drivers, assistant, notifications, team, settings, billing
    ├── app/q/[token]/   # interface publique conducteur (QR code)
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

## Tests

```bash
npm run typecheck && npm run lint
npm run test:db                     # 85 vérifications SQL (PGHOST/PGPORT/PGUSER vers PostgreSQL 15+)
npm run test:e2e                    # 30 vérifications navigateur, phase 1
node scripts/e2e-modules.mjs        # 64 vérifications navigateur, phases 2 à 5 (fournisseurs démo)
```

Les tests de bout en bout tournent contre Supabase local et l'application démarrée. Ils créent de vrais comptes (confirmés via Mailpit) et simulent les webhooks Stripe avec une signature valide.
