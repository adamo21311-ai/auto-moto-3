import type { LegalInfo } from "@/lib/legal";

export interface LegalSection {
  title: string;
  body: string[];
}
export interface LegalDoc {
  title: string;
  sections: LegalSection[];
}

// Modèles rédigés pour un SaaS B2B/B2C français. À faire relire par un professionnel du droit avant la mise en ligne.
export function legalFr(i: LegalInfo): Record<"notice" | "privacy" | "terms", LegalDoc> {
  return {
    notice: {
      title: "Mentions légales",
      sections: [
        { title: "Éditeur", body: [`${i.company}, ${i.legalForm} au capital de ${i.capital}`, `Siège social : ${i.address}`, `Immatriculation : ${i.registration} — TVA intracommunautaire : ${i.vat}`, `Contact : ${i.email} — ${i.phone}`] },
        { title: "Directeur de la publication", body: [i.publisher] },
        { title: "Hébergement", body: [`Application : ${i.hosting}`, `Base de données et fichiers : ${i.dataHosting}. Les données sont hébergées dans la région : ${i.dataRegion}.`] },
        { title: "Propriété intellectuelle", body: ["La marque AutoCare OS, l'interface et le code de l'application sont protégés. Toute reproduction sans autorisation est interdite."] },
      ],
    },
    privacy: {
      title: "Politique de confidentialité",
      sections: [
        { title: "Qui est responsable de vos données ?", body: [
          `${i.company} (${i.address}) est responsable du traitement des données de compte des utilisateurs d'AutoCare OS (nom, e-mail, mot de passe chiffré, préférences, facturation).`,
          "Pour les données que vous enregistrez sur votre flotte (véhicules, conducteurs, documents, photos, signalements), votre organisation est responsable du traitement et AutoCare OS agit comme sous-traitant au sens de l'article 28 du RGPD : nous ne les utilisons que pour fournir le service. Un accord de sous-traitance (DPA) est disponible sur demande.",
          `Contact données personnelles : ${i.dpo}`,
        ] },
        { title: "Données collectées", body: [
          "Compte : nom, adresse e-mail, mot de passe (stocké chiffré, jamais lisible), langue, préférences de notification.",
          "Organisation et flotte : véhicules (immatriculation, caractéristiques, kilométrage, photos), entretiens, dépenses, documents, conducteurs (nom, contact, permis), historique des modifications.",
          "Signalements par QR code : contenu du signalement, photos, et le nom ou le contact que le conducteur choisit de laisser.",
          "AutoScan : la photo de plaque prise, la plaque lue et le résultat de la recherche.",
          "Abonnement : les paiements sont traités par Stripe. AutoCare OS ne voit jamais votre numéro de carte.",
          "Journaux techniques de sécurité (adresse IP, date) conservés par nos hébergeurs.",
        ] },
        { title: "Finalités et bases légales", body: [
          "Fournir le service et gérer votre compte : exécution du contrat.",
          "Facturation et comptabilité : obligation légale.",
          "Sécurité, prévention des abus et amélioration du service : intérêt légitime.",
          "E-mails de notification : exécution du contrat ; vous pouvez les désactiver à tout moment dans Paramètres.",
          "Aucune donnée n'est vendue ni utilisée à des fins publicitaires.",
        ] },
        { title: "Intelligence artificielle", body: [
          "La lecture des factures, la lecture de plaques et la rédaction des rapports peuvent utiliser des services d'IA (Anthropic, Plate Recognizer). Les fichiers sont transmis uniquement pour produire le résultat demandé.",
          "Aucune décision produisant des effets juridiques n'est prise automatiquement : chaque résultat est soumis à votre validation.",
        ] },
        { title: "Destinataires et sous-traitants", body: [
          "Supabase (base de données, authentification, fichiers), Vercel (hébergement de l'application), Stripe (paiement), Resend (e-mails), Anthropic (IA), Plate Recognizer (lecture de plaques), ainsi que la source de données véhicule que votre organisation a choisie, le cas échéant.",
          "Certains de ces prestataires sont situés hors de l'Union européenne. Les transferts sont encadrés par les clauses contractuelles types de la Commission européenne ou par le cadre de protection des données UE–États-Unis.",
        ] },
        { title: "Durées de conservation", body: [
          "Données de compte et de flotte : pendant toute la durée de l'abonnement, puis supprimées dans les 30 jours suivant la suppression du compte ou de l'organisation (hors sauvegardes, effacées sous 90 jours).",
          "Factures : 10 ans (obligation comptable).",
          "Signalements par QR code et photos : tant que l'organisation les conserve ; elle peut les supprimer en supprimant le véhicule.",
        ] },
        { title: "Vos droits", body: [
          "Vous disposez d'un droit d'accès, de rectification, d'effacement, de limitation, d'opposition et de portabilité de vos données.",
          "Dans Paramètres > Mes données, vous pouvez télécharger vos données et supprimer votre compte. Pour toute autre demande, écrivez à " + i.dpo + ".",
          "Vous pouvez introduire une réclamation auprès de la CNIL (cnil.fr).",
        ] },
        { title: "Cookies", body: [
          "AutoCare OS n'utilise que des cookies strictement nécessaires : la session de connexion, la langue choisie et l'organisation active. Aucun cookie publicitaire ou de mesure d'audience n'est déposé ; ils ne nécessitent donc pas de consentement.",
        ] },
        { title: "Sécurité", body: [
          "Chiffrement des échanges (HTTPS), isolement strict des données de chaque organisation au niveau de la base de données, fichiers privés accessibles uniquement par liens temporaires, journal des opérations importantes.",
        ] },
        { title: "Mise à jour", body: [`Dernière mise à jour : ${i.updated}.`] },
      ],
    },
    terms: {
      title: "Conditions générales d'utilisation et de vente",
      sections: [
        { title: "1. Objet", body: [`Les présentes conditions régissent l'utilisation d'AutoCare OS, service en ligne de gestion de véhicules édité par ${i.company}, et la souscription aux abonnements payants.`] },
        { title: "2. Compte", body: [
          "L'inscription est ouverte aux personnes majeures et aux professionnels. Vous êtes responsable de la confidentialité de votre mot de passe et des actions réalisées depuis votre compte.",
          "Chaque organisation dispose d'un espace privé. Ses propriétaires et administrateurs gèrent les accès de leurs collaborateurs.",
        ] },
        { title: "3. Offres, prix et essai", body: [
          "Les offres Starter, Pro et Business sont décrites sur la page Tarifs, avec leurs limites (nombre de véhicules, de responsables) et fonctions. Les prix sont indiqués en euros, toutes taxes comprises pour les consommateurs.",
          "Un essai gratuit, sans carte bancaire, est proposé à la création de l'organisation. À son terme, vos données restent consultables mais l'ajout de nouvelles données nécessite un abonnement.",
        ] },
        { title: "4. Paiement, renouvellement et résiliation", body: [
          "L'abonnement est mensuel, payable d'avance par carte via Stripe, et renouvelé automatiquement.",
          "Vous pouvez changer d'offre ou résilier à tout moment depuis la page Abonnement. La résiliation prend effet à la fin de la période en cours ; aucune période entamée n'est remboursée, sauf disposition légale contraire.",
          "En cas d'échec de paiement, l'accès aux fonctions d'ajout peut être suspendu après un délai de 7 jours.",
        ] },
        { title: "5. Droit de rétractation (consommateurs)", body: [
          "Si vous êtes un consommateur, vous disposez d'un délai de 14 jours à compter de la souscription pour vous rétracter, en écrivant à " + i.email + ". En demandant l'accès immédiat au service, vous acceptez de payer le montant correspondant au service déjà fourni jusqu'à votre rétractation.",
        ] },
        { title: "6. Utilisation du service", body: [
          "Vous vous engagez à n'enregistrer que des données que vous êtes en droit de traiter, notamment les données de vos conducteurs, que vous devez informer de l'usage des QR codes.",
          "AutoScan ne donne pas accès aux fichiers administratifs nationaux. Les caractéristiques d'un véhicule ne sont recherchées que dans des sources autorisées ; à défaut, vous complétez la fiche.",
        ] },
        { title: "7. Intelligence artificielle et alertes", body: [
          "Les résultats produits par l'IA (lecture de factures, rapports) et les alertes sont des aides à la gestion. Ils peuvent comporter des erreurs, doivent être vérifiés et ne constituent jamais un diagnostic mécanique ni un avis professionnel.",
          "Les échéances d'entretien affichées sont celles que vous saisissez. Le respect du carnet d'entretien constructeur et des obligations réglementaires (contrôle technique, assurance) reste sous votre responsabilité.",
        ] },
        { title: "8. Disponibilité et responsabilité", body: [
          `${i.company} met en œuvre les moyens raisonnables pour assurer la disponibilité et la sécurité du service, sans garantie d'absence d'interruption. Sa responsabilité est limitée, pour les professionnels, au montant payé au cours des 12 derniers mois, sauf faute lourde ou dolosive.`,
        ] },
        { title: "9. Données", body: [
          "Vous restez propriétaire de vos données. Vous pouvez les exporter à tout moment selon votre offre, et supprimer votre compte depuis les paramètres. Le traitement des données personnelles est décrit dans la politique de confidentialité.",
        ] },
        { title: "10. Médiation et droit applicable", body: [
          `Les présentes conditions sont soumises au droit français. Pour les consommateurs, en cas de litige non résolu avec notre service client, vous pouvez recourir gratuitement au médiateur de la consommation : ${i.mediator}, ou à la plateforme européenne de règlement en ligne des litiges.`,
          `Pour les professionnels, compétence exclusive est attribuée aux tribunaux de ${i.city}.`,
          `Dernière mise à jour : ${i.updated}.`,
        ] },
      ],
    },
  };
}
