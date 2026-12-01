# Mettre AutoCare OS en ligne — guide pas à pas

Ce guide part de zéro. Comptez environ 1 h 30. Vous aurez besoin d'une carte bancaire pour Stripe (encaissements) et éventuellement pour les offres payantes des services. Les étapes 1 à 4 suffisent pour une première version en ligne ; les étapes 5 à 7 activent les fonctions avancées.

> Gardez un fichier texte ouvert pour noter les valeurs à copier (clés, URL). Ne les envoyez jamais par e-mail ou par messagerie : elles se collent uniquement dans les réglages des services.

---

## Étape 1 — Base de données (Supabase)

1. Créez un compte sur **supabase.com**, puis **New project**.
   - Région : choisissez une région européenne (par exemple *Frankfurt* ou *Paris*), pour garder les données dans l'UE.
   - Notez le mot de passe de la base.
2. Sur votre ordinateur, dans le dossier `autocare-os` :
   ```bash
   npm install
   npx supabase login
   npx supabase link --project-ref VOTRE_REF   # la "ref" est dans l'URL du projet
   npx supabase db push                        # crée toutes les tables et règles de sécurité
   ```
3. Dans Supabase, **Project Settings → API**, notez :
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` → `SUPABASE_SERVICE_ROLE_KEY` (**secrète**)
4. **Database → Extensions** : vérifiez que `pg_cron` est activé (sinon activez-le, puis relancez `npx supabase db push`).

## Étape 2 — Hébergement de l'application (Vercel)

1. Créez un compte sur **vercel.com** et importez le dépôt GitHub `auto-moto-3`.
2. **Root Directory** : `autocare-os`.
3. **Environment Variables** : ajoutez les variables de l'étape 1, plus :
   - `NEXT_PUBLIC_APP_URL` = l'adresse du site (par exemple `https://app.autocare-os.fr`)
   - `CRON_SECRET` = une longue phrase aléatoire (générez-la avec `openssl rand -hex 32`)
4. Déployez. Ajoutez votre nom de domaine dans **Settings → Domains**.
5. Retour dans Supabase, **Authentication → URL Configuration** :
   - *Site URL* : l'adresse du site
   - *Redirect URLs* : `https://votre-domaine/**`

## Étape 3 — E-mails

Deux sortes d'e-mails partent : ceux de connexion (Supabase) et ceux de l'application (invitations, notifications).

1. Choisissez un service d'envoi : **Resend**, **Brevo**, ou le SMTP de votre hébergeur de messagerie (OVH, Google Workspace…). Configurez votre nom de domaine chez ce service (enregistrements DNS SPF/DKIM qu'il vous indique).
2. Dans Supabase, **Authentication → SMTP Settings** : renseignez ce service. Sans ça, Supabase n'envoie que quelques e-mails par heure.
3. Dans Vercel, ajoutez :
   - avec Resend : `EMAIL_PROVIDER=resend`, `RESEND_API_KEY=…`
   - avec un SMTP : `EMAIL_PROVIDER=smtp`, `SMTP_URL=smtps://utilisateur:motdepasse@smtp.exemple.com:465`
   - dans les deux cas : `EMAIL_FROM=AutoCare OS <no-reply@votre-domaine>`

## Étape 4 — Pages légales

1. Dans Vercel, renseignez les variables `LEGAL_…` listées dans `.env.example` : raison sociale, adresse, SIREN/RCS, TVA, contact, directeur de la publication, e-mail pour les données personnelles, médiateur de la consommation (obligatoire si vous vendez à des particuliers), adresses des hébergeurs (Vercel et Supabase : leurs coordonnées figurent dans leurs propres mentions légales).
2. Ouvrez `/legal/notice`, `/legal/privacy` et `/legal/terms` : tant qu'une information manque, un bandeau l'indique.
3. **Faites relire ces trois textes par un professionnel du droit.** Ce sont des modèles sérieux, pas un avis juridique.
4. Si des organisations clientes enregistrent les données de leurs conducteurs, prévoyez un accord de sous-traitance (DPA) à leur fournir.

## Étape 5 — Paiements (Stripe)

1. Créez un compte sur **stripe.com** et activez-le (informations sur l'entreprise, IBAN).
2. **Developers → API keys** : copiez la *Secret key*.
3. Sur votre ordinateur :
   ```bash
   STRIPE_SECRET_KEY=sk_live_… APP_URL=https://votre-domaine npm run setup:stripe
   ```
   Le script crée les 3 offres (19 €, 39 €, 79 € par mois, TVA incluse), le webhook et le portail client, puis affiche les variables à copier dans Vercel (`STRIPE_PRICE_…`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PORTAL_CONFIGURATION`). Ajoutez aussi `STRIPE_SECRET_KEY`.
   - Pour des prix hors taxes (clientèle professionnelle), lancez-le avec `STRIPE_TAX_BEHAVIOR=exclusive`.
4. **TVA** : dans Stripe, ouvrez **Tax** et configurez votre enregistrement à la TVA. Ajoutez ensuite `STRIPE_AUTOMATIC_TAX=true` dans Vercel : Stripe calculera la TVA selon le pays du client et collectera son adresse et son numéro de TVA. Demandez à votre expert-comptable le régime à appliquer.
5. Faites un premier essai en **mode test** (clé `sk_test_…`, carte `4242 4242 4242 4242`) avant de passer en mode live.

## Étape 6 — Intelligence artificielle et AutoScan

- **IA (lecture des factures, rapports)** : créez un compte sur **console.anthropic.com**, générez une clé API et ajoutez `ANTHROPIC_API_KEY` dans Vercel. Fixez un plafond de dépense mensuel dans la console.
- **Lecture des plaques** : créez un compte sur **platerecognizer.com** (offre adaptée à votre volume), puis ajoutez `AUTOSCAN_PROVIDER=platerecognizer` et `PLATE_RECOGNIZER_TOKEN`. Vous pouvez aussi utiliser Claude (`AUTOSCAN_PROVIDER=claude`), sans compte supplémentaire.
- **Caractéristiques des véhicules** : en France, seuls des organismes **habilités** peuvent fournir les données du système d'immatriculation des véhicules (SIV). Choisissez un fournisseur habilité et vérifiez son contrat et ses conditions d'utilisation. Si son API ne parle pas exactement le format attendu (voir `README.md`), un petit adaptateur suffit. En attendant, AutoScan fonctionne : l'utilisateur complète la fiche lui-même, rien n'est inventé.

## Étape 7 — Vérifications avant l'ouverture

- [ ] Créez un compte de test : l'e-mail de confirmation arrive, la case de consentement est obligatoire.
- [ ] Ajoutez un véhicule avec photo, un entretien avec facture, un document avec date d'expiration.
- [ ] Invitez un collaborateur : l'e-mail d'invitation arrive.
- [ ] Générez un QR code, scannez-le avec un téléphone, envoyez un signalement.
- [ ] Abonnez-vous en mode test : l'offre et le statut se mettent à jour sur la page Abonnement.
- [ ] Ouvrez « Gérer l'abonnement » : factures et annulation sont disponibles.
- [ ] Paramètres → Mes données : l'export se télécharge.
- [ ] Le lendemain, vérifiez dans Vercel → Cron Jobs que la tâche `/api/cron/notifications` s'est exécutée.
- [ ] Supabase → Database → Backups : vérifiez que les sauvegardes quotidiennes sont actives (incluses dans les offres payantes de Supabase).

En cas de problème, les journaux sont dans Vercel (**Logs**) et Supabase (**Logs**). Aucune clé secrète n'apparaît jamais dans le navigateur.
