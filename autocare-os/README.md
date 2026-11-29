# AutoCare OS

> « Votre flotte automobile, sous contrôle. »

SaaS de gestion de véhicules pour les particuliers, les garages et les entreprises.
Next.js 15 (App Router, TypeScript, Tailwind CSS 4), Supabase (PostgreSQL, Auth, Storage), interface en français et en anglais.

## État d'avancement

| Phase | Contenu | État |
|---|---|---|
| **1** | Design system, authentification, base de données, organisations, rôles, invitations, tableau de bord, véhicules | **Livrée** |
| 2 | AutoScan (lecture de plaques), fiches automatiques, gestion des entretiens | Prévue |
| 3 | Dépenses, documents, QR codes, notifications | Prévue (tables déjà créées) |
| 4 | IA : lecture des factures, analyse des dépenses, rapports | Prévue |
| 5 | Stripe, paiement des abonnements, tests de sécurité étendus, optimisation mobile | Prévue (quotas déjà appliqués) |

Les modules des phases suivantes apparaissent dans la navigation avec le badge « Bientôt ». Ils mènent à une page qui l'indique clairement et n'affichent aucune donnée fictive.

### Ce qui fonctionne en phase 1

- **Comptes** : inscription (particulier, garage, entreprise), connexion, mot de passe oublié et réinitialisation, confirmation par e-mail, profil, changement de mot de passe, déconnexion.
- **Organisations** : espace privé par organisation, plusieurs organisations par utilisateur avec sélecteur, paramètres (nom, devise, pays, langue), suppression par le propriétaire.
- **Rôles** : propriétaire, administrateur, gestionnaire, lecteur. Les droits sont appliqués par la base de données (RLS), pas seulement par l'interface.
- **Collaborateurs** : invitation par lien à usage unique (valable 7 jours, lié à l'adresse e-mail, seul le hachage du jeton est stocké), changement de rôle, retrait, départ, révocation.
- **Véhicules** : création, modification, archivage, restauration, suppression, photo (stockage privé, URL signées), recherche, filtre par statut, fiche à 6 onglets, historique des modifications (journal d'audit).
- **Tableau de bord** : indicateurs, alertes (échéances d'entretien et de contrôle technique saisies, documents qui expirent, véhicules immobilisés), dernières interventions, 4 graphiques. Tout est calculé à partir des vraies données ; sans données, des états vides s'affichent.
- **Abonnement** : essai gratuit configurable, plans Starter, Pro et Business, quotas de véhicules, de membres et de responsables **appliqués côté serveur** par des triggers PostgreSQL.
- **Langues** : français et anglais (détection du navigateur, choix mémorisé).

## Démarrage rapide (local)

Prérequis : Node.js 20+, Docker (pour Supabase en local).

```bash
cd autocare-os
npm install
npx supabase start          # démarre PostgreSQL, Auth, Storage et Mailpit, et applique les migrations
cp .env.example .env.local  # puis collez l'URL et la clé anon affichées par la commande précédente
npm run dev                 # http://localhost:3000
```

En local, les e-mails (confirmation d'inscription, réinitialisation du mot de passe) arrivent dans Mailpit : http://localhost:54324.

## Mise en production

1. **Supabase** : créez un projet sur https://supabase.com, puis appliquez les migrations :
   ```bash
   npx supabase link --project-ref <votre-ref>
   npx supabase db push
   ```
2. **Auth** (Dashboard → Authentication → URL Configuration) : indiquez l'URL de l'application dans *Site URL*, et ajoutez `https://votre-domaine/**` aux *Redirect URLs*.
3. **SMTP** (Authentication → SMTP) : configurez un fournisseur d'e-mails. Le SMTP intégré à Supabase est limité à quelques messages par heure.
4. **Hébergement** (Vercel ou équivalent) : définissez les variables suivantes.

| Variable | Où la trouver | Exposée au navigateur ? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | Oui (publique) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API | Oui (publique, protégée par RLS) |
| `NEXT_PUBLIC_APP_URL` | URL publique de l'application | Oui |
| `RESEND_API_KEY`, `EMAIL_FROM` | https://resend.com (facultatif) | **Non** |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → API (phase 5, webhook Stripe) | **Non, jamais** |

Sans `RESEND_API_KEY`, les invitations fonctionnent quand même : l'application affiche le lien à copier et à transmettre.

## Architecture

```
autocare-os/
├── supabase/
│   ├── migrations/              # schéma, RLS, quotas, triggers, RPC, stockage
│   └── tests/                   # tests de sécurité SQL (57 vérifications)
├── scripts/test-db.sh           # lance les tests SQL sur un PostgreSQL jetable
└── src/
    ├── app/
    │   ├── page.tsx             # landing page
    │   ├── (auth)/              # connexion, inscription, mot de passe
    │   ├── auth/                # callback e-mail, déconnexion
    │   ├── onboarding/          # création d'organisation
    │   ├── invite/[token]/      # acceptation d'invitation
    │   └── (app)/               # espace connecté : dashboard, vehicles, team, settings, billing…
    ├── components/              # UI (design system) et composants applicatifs
    ├── i18n/                    # config, dictionnaires fr/en typés, helpers
    └── lib/                     # clients Supabase, contexte, validation (zod), e-mail, stockage
```

### Sécurité

- **Isolation** : chaque table métier porte un `organization_id`. Les politiques RLS limitent la lecture aux membres et l'écriture aux propriétaires, administrateurs et gestionnaires. Les clés étrangères composites `(organization_id, id)` empêchent de rattacher une donnée au véhicule d'une autre organisation, et un trigger interdit de changer l'`organization_id` d'une ligne.
- **Quotas** : des triggers vérifient le nombre de véhicules (y compris à la restauration d'un véhicule archivé), de membres et de responsables. Ils bloquent aussi la création quand l'essai ou l'abonnement est expiré. Un verrou consultatif empêche de contourner les quotas par des requêtes concurrentes.
- **Abonnements et plans** : lecture seule pour les clients. Seul le service (webhook Stripe en phase 5) pourra les modifier.
- **Fichiers** : buckets privés, chemin `<organization_id>/…` vérifié par politique, URL signées valables une heure, contrôle du type et de la taille.
- **Validation** : schémas zod côté serveur pour chaque action. Les messages d'erreur de la base sont traduits et jamais affichés bruts.
- **Audit** : journal des créations, modifications et suppressions avec l'auteur, alimenté par des triggers.
- **Clés** : aucune clé secrète côté client. La clé anon est publique par conception.

### Ajouter une langue

1. Créez `src/i18n/dictionaries/es.ts` typé `Dictionary` (le compilateur signale chaque clé manquante).
2. Ajoutez `"es"` dans `src/i18n/config.ts` et dans `src/i18n/dictionaries/index.ts`.
3. Autorisez la valeur dans les schémas `locale` de `src/lib/validation.ts`.

### Fournisseurs externes interchangeables

Chaque service externe passe par une interface. L'e-mail est déjà en place (`src/lib/email`). Les phases suivantes utiliseront le même principe : OCR et ANPR pour AutoScan (plusieurs fournisseurs), recherche des caractéristiques d'un véhicule (uniquement des sources autorisées), modèle de langage, Stripe. Pour changer de fournisseur, il suffit d'écrire une nouvelle implémentation de l'interface.

## Tests

```bash
npm run typecheck && npm run lint
npm run test:db        # tests de sécurité SQL : PGHOST / PGPORT / PGUSER vers un PostgreSQL 15+
npm run test:e2e       # parcours navigateur (Playwright) sur Supabase local + npm run dev
```
