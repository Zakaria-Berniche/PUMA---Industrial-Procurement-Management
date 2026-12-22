/**
 * Bibliothèque de référence — 12 Modèles de Workflows (Achats Locaux, COMEX & Transversal)
 * Contient 57 unités opérationnelles pré-configurées avec SLA et checklists micro-étapes.
 */

export type RawWorkflowScope = 'ACHATS LOCAUX' | 'COMEX' | 'TRANSVERSAL';

export type RawUnitCategory =
  | 'Demande'
  | 'Approbation'
  | 'Sourcing'
  | 'Décision'
  | 'Contractualisation'
  | 'Conformité'
  | 'Logistique'
  | 'Finance'
  | 'Clôture';

export interface RawTemplateUnit {
  ordre: number;
  titre: string;
  categorie: RawUnitCategory;
  type_metier: string;
  sla_heures: number;
  domaine_personnalise: string | null;
  micro_etapes: string;
}

export interface RawWorkflowTemplateSeed {
  code: string;
  nom: string;
  perimetre: RawWorkflowScope;
  description: string;
  sla_total_estime_heures: number;
  unites: RawTemplateUnit[];
}

export const LEGACY_GENERIC_TEMPLATE_IDS = [
  'wt_standard',
  'wt_urgent',
  'wt_maintenance',
  'wt_it',
  'wt_capex',
  'wt_import'
] as const;

export const RAW_PROCUREMENT_TEMPLATES: RawWorkflowTemplateSeed[] = [
  {
    code: 'LOC-STD-01',
    nom: 'Achat Local — Standard (Biens & Consommables)',
    perimetre: 'ACHATS LOCAUX',
    description:
      'Cycle Procure-to-Pay complet pour matières premières locales, emballages, fournitures et pièces courantes.',
    sla_total_estime_heures: 172,
    unites: [
      {
        ordre: 1,
        titre: 'Expression & Qualification du besoin',
        categorie: 'Demande',
        type_metier: 'Achats Locaux',
        sla_heures: 8,
        domaine_personnalise: 'Consommables / Stock',
        micro_etapes:
          "Vérifier le stock disponible dans l'ERP\nValider les spécifications techniques (quantité, unité, délai souhaité)\nContrôler l'existence du budget alloué au centre de coût\nSoumettre la Demande d'Achat (DA) pour validation"
      },
      {
        ordre: 2,
        titre: 'Validation Hiérarchique & Budgétaire',
        categorie: 'Approbation',
        type_metier: 'Direction / Finance',
        sla_heures: 24,
        domaine_personnalise: 'Délégation de signature',
        micro_etapes:
          "Vérifier la cohérence avec le planning d'activité ou de production\nContrôler le solde budgétaire disponible\nApprouver la DA ou la renvoyer avec un motif précis"
      },
      {
        ordre: 3,
        titre: "Consultation & Appel d'Offres (3 devis)",
        categorie: 'Sourcing',
        type_metier: 'Achats Locaux',
        sla_heures: 48,
        domaine_personnalise: 'Consultation restreinte',
        micro_etapes:
          "Identifier au minimum 3 fournisseurs qualifiés\nEnvoyer la demande de cotation (RFQ) avec spécifications\nRelancer les fournisseurs à J-1 de la clôture\nRéceptionner et enregistrer les factures proformas"
      },
      {
        ordre: 4,
        titre: 'Analyse Comparative & Négociation',
        categorie: 'Décision',
        type_metier: 'Achats Locaux',
        sla_heures: 24,
        domaine_personnalise: 'Tableau comparatif (TCO)',
        micro_etapes:
          "Compléter le tableau comparatif (Prix HT, délai, mode de paiement, garantie)\nNégocier les remises et conditions de livraison\nSélectionner le mieux-disant (ou justifier l'unicité fournisseur)\nFaire valider l'attribution par le responsable achat"
      },
      {
        ordre: 5,
        titre: 'Émission du Bon de Commande (BC)',
        categorie: 'Contractualisation',
        type_metier: 'Achats Locaux',
        sla_heures: 8,
        domaine_personnalise: 'ERP / Odoo',
        micro_etapes:
          "Générer et numéroter le Bon de Commande dans l'ERP\nVérifier les mentions fiscales obligatoires (NIF, NIS, RC, AI)\nTransmettre le BC signé au fournisseur\nObtenir l'accusé de réception confirmant la date de livraison"
      },
      {
        ordre: 6,
        titre: 'Réception & Contrôle Qualité / Quantité',
        categorie: 'Logistique',
        type_metier: 'Magasin / Usine',
        sla_heures: 12,
        domaine_personnalise: 'Réception physique',
        micro_etapes:
          "Réceptionner la marchandise sur le site concerné\nComparer le Bon de Livraison (BL) au BC\nContrôler la conformité physique et la qualité (noter toute réserve)\nÉtablir le Bon de Réception (BR) dans l'ERP"
      },
      {
        ordre: 7,
        titre: 'Contrôle Facture (3-Way Match) & Paiement',
        categorie: 'Finance',
        type_metier: 'Comptabilité',
        sla_heures: 48,
        domaine_personnalise: 'Règlement fournisseur',
        micro_etapes:
          "Réceptionner la facture définitive originale\nEffectuer le rapprochement 3 voies (BC / BR / Facture)\nVérifier la TVA, le timbre fiscal et les retenues éventuelles\nEnregistrer la facture et planifier l'ordre de paiement"
      }
    ]
  },
  {
    code: 'LOC-SRV-02',
    nom: 'Achat Local — Prestation de Services & Travaux',
    perimetre: 'ACHATS LOCAUX',
    description:
      'Pour la maintenance industrielle, sous-traitance, transport, génie civil et prestations intellectuelles ou IT.',
    sla_total_estime_heures: 288,
    unites: [
      {
        ordre: 1,
        titre: 'Rédaction du Cahier des Charges (CDC)',
        categorie: 'Demande',
        type_metier: 'Technique / Métier',
        sla_heures: 48,
        domaine_personnalise: 'Prestation / Travaux',
        micro_etapes:
          'Définir le périmètre exact des travaux et livrables attendus\nIntégrer les exigences HSE (sécurité sur site) et assurances\nFixer le planning, les jalons et les pénalités de retard'
      },
      {
        ordre: 2,
        titre: 'Visite de Site & Qualification Prestataires',
        categorie: 'Sourcing',
        type_metier: 'Achats / Technique',
        sla_heures: 72,
        domaine_personnalise: 'Pré-qualification',
        micro_etapes:
          'Organiser la visite technique sur site si nécessaire\nRédiger et faire signer le PV de visite\nVérifier les agréments, références et attestations fiscales/CNAS'
      },
      {
        ordre: 3,
        titre: 'Dépouillement Technique & Financier',
        categorie: 'Décision',
        type_metier: "Comité d'évaluation",
        sla_heures: 48,
        domaine_personnalise: 'Double enveloppe',
        micro_etapes:
          'Évaluer les offres techniques (méthodologie, moyens humains/matériels)\nÉcarter les soumissionnaires non conformes techniquement\nOuvrir et comparer les offres financières des prestataires retenus'
      },
      {
        ordre: 4,
        titre: 'Contractualisation & Ordre de Service (ODS)',
        categorie: 'Contractualisation',
        type_metier: 'Juridique / Achats',
        sla_heures: 48,
        domaine_personnalise: 'Contrat / Marché',
        micro_etapes:
          "Rédiger le contrat avec clauses de garantie et retenue de garantie\nObtenir la signature de la Direction Générale\nÉmettre l'Ordre de Service (ODS) de démarrage"
      },
      {
        ordre: 5,
        titre: "Suivi d'Exécution & PV de Réception",
        categorie: 'Logistique',
        type_metier: 'Technique / Métier',
        sla_heures: 24,
        domaine_personnalise: 'Réception provisoire',
        micro_etapes:
          "Contrôler le respect des consignes HSE durant l'intervention\nVérifier les livrables et attachements contradictoires\nÉtablir le PV de réception provisoire (avec ou sans réserves)"
      },
      {
        ordre: 6,
        titre: 'Validation Facture & Retenue de Garantie',
        categorie: 'Finance',
        type_metier: 'Comptabilité',
        sla_heures: 48,
        domaine_personnalise: 'Situation de travaux',
        micro_etapes:
          'Rapprocher la facture des attachements et du PV signé\nAppliquer la retenue de garantie contractuelle\nPlanifier le paiement et le rappel de levée de garantie à échéance'
      }
    ]
  },
  {
    code: 'LOC-URG-03',
    nom: "Achat d'Urgence / Dépannage Critique (Fast-Track)",
    perimetre: 'ACHATS LOCAUX',
    description: 'Circuit accéléré pour arrêt de ligne de production, panne réseau/IT critique ou incident HSE.',
    sla_total_estime_heures: 31,
    unites: [
      {
        ordre: 1,
        titre: "Alerte Critique & Justification d'Urgence",
        categorie: 'Demande',
        type_metier: 'Production / IT',
        sla_heures: 1,
        domaine_personnalise: 'Arrêt ligne / HSE',
        micro_etapes:
          "Documenter l'impact opérationnel (arrêt machine, sécurité, perte)\nDécrire précisément la pièce ou l'intervention (référence, photo)\nObtenir la pré-validation rapide du Directeur concerné"
      },
      {
        ordre: 2,
        titre: 'Sourcing Express & Dérogation 3 devis',
        categorie: 'Approbation',
        type_metier: 'Achats / Direction',
        sla_heures: 2,
        domaine_personnalise: 'Fast-Track',
        micro_etapes:
          "Identifier un fournisseur disponible immédiatement\nObtenir le prix ferme et le délai exact d'intervention\nValider la dérogation de procédure auprès de la DG / DAF"
      },
      {
        ordre: 3,
        titre: 'Commande Express & Intervention sur Site',
        categorie: 'Logistique',
        type_metier: 'Achats / Magasin',
        sla_heures: 4,
        domaine_personnalise: 'Livraison directe',
        micro_etapes:
          "Émettre un accord écrit ou BC simplifié immédiat\nOrganiser l'enlèvement express ou l'accès site du technicien\nFaire signer le BL ou bon d'intervention par le responsable"
      },
      {
        ordre: 4,
        titre: 'Régularisation Administrative & Clôture',
        categorie: 'Finance',
        type_metier: 'Achats / Compta',
        sla_heures: 24,
        domaine_personnalise: 'Régularisation P2P',
        micro_etapes:
          "Créer la DA et le BC définitif de régularisation dans l'ERP\nJoindre la fiche de dérogation signée\nEffectuer le rapprochement facture et transmettre en comptabilité"
      }
    ]
  },
  {
    code: 'LOC-CAP-04',
    nom: "Achat d'Investissement (CAPEX & Équipements)",
    perimetre: 'ACHATS LOCAUX',
    description:
      "Acquisition de machines industrielles, véhicules, serveurs/matériel IT lourd ou mobilier d'investissement.",
    sla_total_estime_heures: 360,
    unites: [
      {
        ordre: 1,
        titre: 'Étude de Besoin & ROI (Business Case)',
        categorie: 'Demande',
        type_metier: 'Direction Métier',
        sla_heures: 48,
        domaine_personnalise: 'CAPEX',
        micro_etapes:
          "Définir les spécifications techniques et capacité cible\nChiffrer l'investissement et estimer le retour sur investissement (ROI)\nValider l'inscription au budget d'investissement annuel"
      },
      {
        ordre: 2,
        titre: "Validation Comité d'Investissement (DG)",
        categorie: 'Approbation',
        type_metier: 'Direction Générale',
        sla_heures: 72,
        domaine_personnalise: 'Validation CAPEX',
        micro_etapes:
          "Présenter le dossier à la Direction Générale et Financière\nValider l'enveloppe budgétaire maximale\nSigner l'autorisation d'engagement CAPEX"
      },
      {
        ordre: 3,
        titre: "Appel d'Offres Ouvert / Restreint",
        categorie: 'Sourcing',
        type_metier: 'Achats',
        sla_heures: 96,
        domaine_personnalise: 'Équipement lourd',
        micro_etapes:
          'Diffuser le cahier des charges aux fabricants et distributeurs agréés\nOrganiser les démonstrations ou réponses aux questions techniques\nCollecter les offres incluant garantie, SAV et pièces de rechange'
      },
      {
        ordre: 4,
        titre: "Contrat d'Acquisition & Clauses SAV",
        categorie: 'Contractualisation',
        type_metier: 'Juridique / Achats',
        sla_heures: 48,
        domaine_personnalise: 'Garantie / SAV',
        micro_etapes:
          "Négocier l'échéancier de paiement (acompte, livraison, mise en service)\nSécuriser la durée de garantie, formation et disponibilité des pièces\nSigner le contrat et émettre le BC d'investissement"
      },
      {
        ordre: 5,
        titre: 'Installation, Recette & Mise en Service',
        categorie: 'Logistique',
        type_metier: 'Technique / IT',
        sla_heures: 48,
        domaine_personnalise: 'Recette / PV',
        micro_etapes:
          "Contrôler le matériel à la livraison\nSuperviser l'installation et les tests de performance (FAT/SAT)\nFormer les équipes utilisatrices et signer le PV de mise en service"
      },
      {
        ordre: 6,
        titre: 'Immobilisation Comptable & Étiquetage QR',
        categorie: 'Clôture',
        type_metier: 'Comptabilité / IT',
        sla_heures: 48,
        domaine_personnalise: 'Gestion des actifs',
        micro_etapes:
          "Créer la fiche d'immobilisation dans l'ERP (Odoo)\nGénérer et apposer l'étiquette code-barres / QR d'inventaire\nArchiver les garanties, manuels et factures originales"
      }
    ]
  },
  {
    code: 'LOC-CAD-05',
    nom: 'Contrat-Cadre & Commande Ouverte (Annuel)',
    perimetre: 'ACHATS LOCAUX',
    description:
      "Pour les achats récurrents (emballages, transport, consommables IT, carburant) avec tarifs négociés à l'année.",
    sla_total_estime_heures: 240,
    unites: [
      {
        ordre: 1,
        titre: 'Consolidation des Volumes Annuels',
        categorie: 'Demande',
        type_metier: 'Achats Locaux',
        sla_heures: 48,
        domaine_personnalise: 'Accord-cadre',
        micro_etapes:
          "Extraire l'historique de consommation des 12 derniers mois par site\nConsolider les prévisions annuelles avec les responsables métiers\nDéfinir les lots homogènes à négocier"
      },
      {
        ordre: 2,
        titre: 'Consultation Annuelle & Négociation Tarifs',
        categorie: 'Sourcing',
        type_metier: 'Achats Locaux',
        sla_heures: 96,
        domaine_personnalise: 'Prix fermes / Remises',
        micro_etapes:
          "Lancer la consultation annuelle auprès des fournisseurs référencés\nNégocier des grilles tarifaires fixes et remises de fin d'année (RFA)\nValider les délais de livraison maximum (SLA fournisseur)"
      },
      {
        ordre: 3,
        titre: 'Signature du Contrat-Cadre & Catalogues',
        categorie: 'Contractualisation',
        type_metier: 'Juridique / Direction',
        sla_heures: 72,
        domaine_personnalise: 'Contrat annuel',
        micro_etapes:
          'Rédiger le contrat-cadre (durée, révision de prix, pénalités, résiliation)\nFaire signer par la Direction Générale et le fournisseur\nCharger les prix négociés dans le catalogue ERP'
      },
      {
        ordre: 4,
        titre: 'Appel sur Commande (Exécution récurrente)',
        categorie: 'Logistique',
        type_metier: 'Approvisionnement',
        sla_heures: 24,
        domaine_personnalise: "Bon d'appel",
        micro_etapes:
          "Émettre le bon de livraison / commande d'appel rattaché au contrat\nContrôler le respect strict de la grille tarifaire\nSuivre la consommation cumulée par rapport au plafond annuel"
      }
    ]
  },
  {
    code: 'LOC-REG-06',
    nom: 'Régie / Petite Caisse (Micro-achats)',
    perimetre: 'ACHATS LOCAUX',
    description: 'Achats de faible montant réglés immédiatement sur fonds de caisse site ou carte professionnelle.',
    sla_total_estime_heures: 24,
    unites: [
      {
        ordre: 1,
        titre: 'Demande de Petite Dépense',
        categorie: 'Demande',
        type_metier: 'Site / Demandeur',
        sla_heures: 4,
        domaine_personnalise: 'Plafond petite caisse',
        micro_etapes:
          'Vérifier que le montant est inférieur au plafond régie autorisé\nExpliquer le motif immédiat de la dépense\nFaire viser par le responsable du site'
      },
      {
        ordre: 2,
        titre: 'Décaissement & Achat Direct',
        categorie: 'Logistique',
        type_metier: 'Caissier / Site',
        sla_heures: 8,
        domaine_personnalise: 'Achat comptant',
        micro_etapes:
          "Remettre le montant estimé contre bon provisoire de caisse\nEffectuer l'achat chez le commerçant\nExiger un ticket fiscal ou une facture acquittée nominative"
      },
      {
        ordre: 3,
        titre: 'Justification & Clôture Caisse',
        categorie: 'Finance',
        type_metier: 'Comptabilité',
        sla_heures: 12,
        domaine_personnalise: 'Pièce comptable',
        micro_etapes:
          'Rendre la monnaie exacte et remettre le justificatif original\nEnregistrer la pièce dans le journal de caisse\nArchiver pour réapprovisionnement mensuel'
      }
    ]
  },
  {
    code: 'CMX-IMP-07',
    nom: 'COMEX — Importation Standard (Domiciliation / LC / RemDoc)',
    perimetre: 'COMEX',
    description: "Cycle complet d'importation de matières premières, adjuvants ou équipements depuis l'étranger.",
    sla_total_estime_heures: 480,
    unites: [
      {
        ordre: 1,
        titre: 'Qualification Technique & Demande de Proforma',
        categorie: 'Demande',
        type_metier: 'Achats / COMEX',
        sla_heures: 24,
        domaine_personnalise: 'Import / Sourcing',
        micro_etapes:
          "Valider la fiche technique, MSDS et code HS (tarif douanier)\nDéfinir l'Incoterm cible (FOB, CFR, CIF, EXW)\nObtenir la facture proforma conforme (devise, origine, port, validité)"
      },
      {
        ordre: 2,
        titre: 'Conformité Réglementaire & Pré-autorisation',
        categorie: 'Conformité',
        type_metier: 'COMEX',
        sla_heures: 72,
        domaine_personnalise: 'Réglementation Import',
        micro_etapes:
          "Vérifier la soumission du produit aux autorisations préalables / licences\nVérifier les exigences de certificat de conformité à l'origine\nEstimer les droits de douane et taxes applicables"
      },
      {
        ordre: 3,
        titre: 'Ouverture de Domiciliation Bancaire',
        categorie: 'Finance',
        type_metier: 'COMEX / Banque',
        sla_heures: 72,
        domaine_personnalise: 'Domiciliation',
        micro_etapes:
          "Constituer le dossier (Proforma, engagement, RC, NIF, attestations)\nDéposer le dossier auprès de la banque domiciliataire\nRécupérer l'attestation de domiciliation et l'archiver"
      },
      {
        ordre: 4,
        titre: 'Mise en Place Moyen de Paiement (LC / RemDoc)',
        categorie: 'Finance',
        type_metier: 'COMEX / Banque',
        sla_heures: 96,
        domaine_personnalise: 'SWIFT / RemDoc / LC',
        micro_etapes:
          "Déposer la demande d'ouverture de Lettre de Crédit (LC) ou RemDoc\nContrôler le projet de SWIFT MT700 avant émission\nTransmettre la confirmation d'ouverture au fournisseur étranger"
      },
      {
        ordre: 5,
        titre: 'Suivi Production, Embarquement & Assurance',
        categorie: 'Logistique',
        type_metier: 'COMEX',
        sla_heures: 48,
        domaine_personnalise: 'Fret Maritime / Aérien',
        micro_etapes:
          "Confirmer la date Ready for Shipment avec l'usine étrangère\nSouscrire l'assurance transport selon l'Incoterm\nValider le Draft B/L (connaissement) ou LTA avant émission définitive\nSuivre le navire et l'ETA (Estimated Time of Arrival)"
      },
      {
        ordre: 6,
        titre: 'Contrôle de la Liasse Documentaire',
        categorie: 'Conformité',
        type_metier: 'COMEX',
        sla_heures: 24,
        domaine_personnalise: 'Documents import',
        micro_etapes:
          "Vérifier Facture commerciale, Packing List et Certificat d'Origine\nContrôler B/L original (ou Telex Release) et certificat d'analyse\nRécupérer les originaux endossés par la banque"
      },
      {
        ordre: 7,
        titre: 'Dédouanement & Enlèvement Portuaire (D10)',
        categorie: 'Logistique',
        type_metier: 'Transit / COMEX',
        sla_heures: 96,
        domaine_personnalise: 'Douane / D10',
        micro_etapes:
          "Remettre la liasse complète au transitaire agréé\nSuivre la validation de la déclaration en douane (D10)\nRégler les droits, taxes douanières et frais portuaires\nObtenir le Bon à Enlever (BAE) et affréter le transport vers l'usine"
      },
      {
        ordre: 8,
        titre: 'Réception Usine, Coût de Revient & Apurement',
        categorie: 'Clôture',
        type_metier: 'Magasin / COMEX',
        sla_heures: 48,
        domaine_personnalise: 'Coût de revient / D10',
        micro_etapes:
          "Dépoter et établir le PV de réception (signaler tout manquant/avarie)\nCalculer le coût de revient final (FOB + Fret + Assurance + Douane + Transit)\nDéposer le D10 et le dossier d'apurement auprès de la banque"
      }
    ]
  },
  {
    code: 'CMX-AIR-08',
    nom: 'COMEX — Importation Express / Aérien (Pièces Critiques)',
    perimetre: 'COMEX',
    description:
      'Importation urgente de pièces détachées ou échantillons industriels par fret aérien ou courrier express (DHL/FedEx).',
    sla_total_estime_heures: 144,
    unites: [
      {
        ordre: 1,
        titre: 'Qualification Urgente & Cotation Aérienne',
        categorie: 'Demande',
        type_metier: 'Technique / COMEX',
        sla_heures: 8,
        domaine_personnalise: 'Fret Aérien / Express',
        micro_etapes:
          "Confirmer la référence exacte, poids et dimensions du colis\nValider le code HS et la facture proforma\nObtenir la cotation fret aérien ou express et valider l'urgence"
      },
      {
        ordre: 2,
        titre: 'Domiciliation / Transfert & Enlèvement Express',
        categorie: 'Finance',
        type_metier: 'COMEX / Banque',
        sla_heures: 24,
        domaine_personnalise: 'Transfert libre / Express',
        micro_etapes:
          "Procéder à la domiciliation ou validation bancaire requise\nDéclencher l'enlèvement (Pick-up) chez le fournisseur étranger\nSuivre le numéro de LTA (AWB) en temps réel"
      },
      {
        ordre: 3,
        titre: 'Dédouanement Aéroportuaire & Livraison Usine',
        categorie: 'Logistique',
        type_metier: 'Transit / COMEX',
        sla_heures: 72,
        domaine_personnalise: 'Douane Aéroport',
        micro_etapes:
          "Transmettre la LTA et facture définitive au transitaire aéroport\nAcquitter les droits et taxes douanières (D10)\nRécupérer le colis et acheminer vers l'usine concernée"
      },
      {
        ordre: 4,
        titre: 'Réception, Clôture & Apurement Bancaire',
        categorie: 'Clôture',
        type_metier: 'Magasin / COMEX',
        sla_heures: 40,
        domaine_personnalise: 'Apurement',
        micro_etapes:
          "Vérifier l'état et la conformité de la pièce reçue\nClôturer le dossier de coût de revient aérien dans l'ERP\nTransmettre le D10 à la banque pour apurement"
      }
    ]
  },
  {
    code: 'CMX-EXP-09',
    nom: 'COMEX — Exportation de Produits Finis',
    perimetre: 'COMEX',
    description:
      "Processus complet de vente et d'expédition à l'international (documentation export, douane, rapatriement de devises).",
    sla_total_estime_heures: 336,
    unites: [
      {
        ordre: 1,
        titre: 'Validation Commande Export & Conditions Paiement',
        categorie: 'Demande',
        type_metier: 'Commercial / COMEX',
        sla_heures: 24,
        domaine_personnalise: 'Export',
        micro_etapes:
          "Valider l'Incoterm, la devise et la modalité de paiement (LC export, virement)\nVérifier la solvabilité du client étranger\nÉmettre la facture proforma export"
      },
      {
        ordre: 2,
        titre: 'Domiciliation Export & Préparation Liasse',
        categorie: 'Conformité',
        type_metier: 'COMEX / Banque',
        sla_heures: 48,
        domaine_personnalise: 'Domiciliation Export',
        micro_etapes:
          "Domicilier le contrat ou la facture export auprès de la banque\nPréparer Facture Commerciale, Packing List et Certificat d'Origine\nObtenir les certificats sanitaires / qualité / conformité requis par le pays cible"
      },
      {
        ordre: 3,
        titre: 'Préparation Expédition & Dédouanement Export',
        categorie: 'Logistique',
        type_metier: 'Logistique / Transit',
        sla_heures: 96,
        domaine_personnalise: 'Fret Export',
        micro_etapes:
          "Réserver le conteneur ou camion auprès de l'armateur/transporteur\nSuperviser le chargement, le pesage (VGM) et la pose du plomb\nÉtablir la déclaration en douane export et obtenir le BAE export"
      },
      {
        ordre: 4,
        titre: 'Transmission Documents & Suivi Encaissement',
        categorie: 'Finance',
        type_metier: 'COMEX / Finance',
        sla_heures: 168,
        domaine_personnalise: 'Rapatriement devises',
        micro_etapes:
          'Récupérer le B/L original et envoyer la liasse au client ou à sa banque\nSuivre la réception des fonds / rapatriement des devises\nApurer le dossier export auprès de la banque et archiver'
      }
    ]
  },
  {
    code: 'CMX-ADM-10',
    nom: 'COMEX — Admission Temporaire (Matériel / Échantillons)',
    perimetre: 'COMEX',
    description:
      "Importation temporaire d'équipements de mesure, moules, matériel de démonstration ou salons avec réexportation prévue.",
    sla_total_estime_heures: 240,
    unites: [
      {
        ordre: 1,
        titre: "Dossier Technique & Demande d'Admission Temporaire",
        categorie: 'Conformité',
        type_metier: 'COMEX / Transit',
        sla_heures: 72,
        domaine_personnalise: 'Régime suspensif',
        micro_etapes:
          "Recenser les numéros de série, fiches techniques et valeur du matériel\nJustifier la durée et le motif de présence temporaire\nDéposer la demande d'admission temporaire auprès des Douanes"
      },
      {
        ordre: 2,
        titre: 'Caution Douanière & Entrée du Matériel',
        categorie: 'Logistique',
        type_metier: 'COMEX / Finance',
        sla_heures: 72,
        domaine_personnalise: 'Cautionnement',
        micro_etapes:
          "Mettre en place la caution bancaire couvrant les droits suspendus\nEffectuer le dédouanement en régime d'admission temporaire\nEnregistrer la date limite légale de réexportation avec alerte"
      },
      {
        ordre: 3,
        titre: "Suivi d'Utilisation & Alerte d'Échéance",
        categorie: 'Conformité',
        type_metier: 'COMEX',
        sla_heures: 24,
        domaine_personnalise: 'Suivi échéance',
        micro_etapes:
          "Contrôler l'intégrité du matériel sur site\nDéclencher le dossier de prorogation ou de réexportation 30 jours avant échéance"
      },
      {
        ordre: 4,
        titre: 'Réexportation & Mainlevée de Caution',
        categorie: 'Clôture',
        type_metier: 'Transit / COMEX',
        sla_heures: 72,
        domaine_personnalise: 'Mainlevée',
        micro_etapes:
          "Organiser la réexportation et faire constater les numéros de série en douane\nObtenir la quittance d'apurement du régime temporaire\nDemander la mainlevée de la caution bancaire"
      }
    ]
  },
  {
    code: 'TRV-REF-11',
    nom: 'Référencement & Homologation Nouveau Fournisseur',
    perimetre: 'TRANSVERSAL',
    description:
      "Processus d'évaluation administrative, fiscale et technique avant d'intégrer un nouveau fournisseur (local ou étranger) dans l'ERP.",
    sla_total_estime_heures: 120,
    unites: [
      {
        ordre: 1,
        titre: 'Collecte du Dossier Administratif & Légal',
        categorie: 'Conformité',
        type_metier: 'Achats',
        sla_heures: 48,
        domaine_personnalise: 'KYC Fournisseur',
        micro_etapes:
          "Récupérer RC, NIF, NIS, AI, RIB bancaire (ou documents équivalents étranger)\nVérifier les statuts / agréments spécifiques à l'activité\nFaire signer la charte éthique ou confidentialité (NDA) si applicable"
      },
      {
        ordre: 2,
        titre: 'Évaluation Technique & Qualité',
        categorie: 'Décision',
        type_metier: 'Qualité / Métier',
        sla_heures: 48,
        domaine_personnalise: 'Homologation',
        micro_etapes:
          'Vérifier les certifications (ISO, normes produit) et références clients\nTester les échantillons produits si matière première\nÉmettre un avis favorable, sous réserve ou défavorable'
      },
      {
        ordre: 3,
        titre: 'Création de la Fiche Fournisseur ERP',
        categorie: 'Clôture',
        type_metier: 'Comptabilité / IT',
        sla_heures: 24,
        domaine_personnalise: 'Master Data ERP',
        micro_etapes:
          "Vérifier l'absence de doublon dans la base ERP\nSaisir les coordonnées, comptes comptables et conditions de paiement\nActiver le fournisseur pour les prochains BC"
      }
    ]
  },
  {
    code: 'TRV-LIT-12',
    nom: 'Gestion de Litige / Non-Conformité & Avoir',
    perimetre: 'TRANSVERSAL',
    description: 'Traitement des écarts de livraison, produits défectueux, retards contractuels ou erreurs de facturation.',
    sla_total_estime_heures: 144,
    unites: [
      {
        ordre: 1,
        titre: "Constat d'Écart & Blocage Paiement",
        categorie: 'Demande',
        type_metier: 'Magasin / Qualité',
        sla_heures: 8,
        domaine_personnalise: 'Non-conformité',
        micro_etapes:
          'Documenter la non-conformité (photos, quantités, numéro de lot)\nMettre la marchandise en zone de quarantaine\nDemander le blocage immédiat de la facture en comptabilité'
      },
      {
        ordre: 2,
        titre: 'Réclamation Officielle Fournisseur',
        categorie: 'Conformité',
        type_metier: 'Achats / COMEX',
        sla_heures: 24,
        domaine_personnalise: 'Réclamation',
        micro_etapes:
          'Envoyer la notification formelle avec preuves et référence BC/BL\nExiger une solution sous 48h (remplacement, retour, avoir financier)\nOuvrir un dossier sinistre assurance si transporteur/COMEX impliqué'
      },
      {
        ordre: 3,
        titre: 'Suivi de Résolution (Retour / Échange / Avoir)',
        categorie: 'Logistique',
        type_metier: 'Achats / Magasin',
        sla_heures: 72,
        domaine_personnalise: 'Action corrective',
        micro_etapes:
          "Organiser la reprise marchandise ou la réception de remplacement\nVérifier la qualité du lot de remplacement\nRécupérer la facture d'avoir originale conforme"
      },
      {
        ordre: 4,
        titre: 'Déblocage Comptable & Évaluation Fournisseur',
        categorie: 'Clôture',
        type_metier: 'Comptabilité / Achats',
        sla_heures: 40,
        domaine_personnalise: 'Scoring fournisseur',
        micro_etapes:
          "Enregistrer l'avoir et lever le blocage de paiement\nImpacter le score qualité/délai du fournisseur dans l'évaluation annuelle\nClôturer le dossier litige"
      }
    ]
  }
];

type PumaUnitType =
  | 'Analyse'
  | 'Consultation'
  | 'Validation'
  | 'Négociation'
  | 'Finance'
  | 'Administratif'
  | 'Logistique'
  | 'Contrôle'
  | 'Autre';

type PumaObjectiveType =
  | 'Achat Standard'
  | 'Achat Urgent'
  | 'Achat Stratégique'
  | 'Achat Maintenance'
  | 'Achat Projet'
  | 'Consultation Fournisseur'
  | 'Audit Sécurité'
  | 'Maintenance Préventive';

export const CANONICAL_UNIT_CATEGORIES: readonly RawUnitCategory[] = [
  'Demande',
  'Approbation',
  'Sourcing',
  'Décision',
  'Contractualisation',
  'Conformité',
  'Logistique',
  'Finance',
  'Clôture'
] as const;

export const LEGACY_CATEGORY_MIGRATION_MAP: Record<string, RawUnitCategory> = {
  'ANALYSE BESOIN': 'Demande',
  'CONSULTATION FOURNISSEURS': 'Sourcing',
  'ANALYSE & COMPARAISON': 'Décision',
  'NÉGOCIATION': 'Décision',
  'NEGOCIATION': 'Décision',
  'VALIDATION': 'Approbation',
  'COMMANDE': 'Contractualisation',
  'SUIVI LIVRAISON': 'Logistique',
  'RÉCEPTION': 'Logistique',
  'RECEPTION': 'Logistique',
  'CLÔTURE': 'Clôture',
  'CLOTURE': 'Clôture',
  'GESTION BLOQUAGE': 'Conformité',
  'ADMINISTRATIVES': 'Contractualisation'
};

export function normalizeLegacyCategory(category?: string | null): RawUnitCategory {
  if (!category) return 'Demande';
  const trimmed = category.trim();
  if ((CANONICAL_UNIT_CATEGORIES as readonly string[]).includes(trimmed)) {
    return trimmed as RawUnitCategory;
  }
  const upper = trimmed.toUpperCase();
  return LEGACY_CATEGORY_MIGRATION_MAP[upper] || 'Demande';
}

const CATEGORY_TO_UNIT_TYPE: Record<RawUnitCategory, PumaUnitType> = {
  Demande: 'Analyse',
  Approbation: 'Validation',
  Sourcing: 'Consultation',
  Décision: 'Négociation',
  Contractualisation: 'Administratif',
  Conformité: 'Contrôle',
  Logistique: 'Logistique',
  Finance: 'Finance',
  Clôture: 'Administratif'
};

/**
 * Resolves the exact business type (`type_metier`) for each operational unit,
 * fixing inconsistent legacy mappings (Section 1.B).
 */
export function resolveUnitType(unit: Pick<RawTemplateUnit, 'titre' | 'categorie'>): PumaUnitType {
  const titleLower = unit.titre.toLowerCase();
  if (titleLower.includes('dépouillement technique & financier')) return 'Analyse';
  if (titleLower.includes('évaluation technique & qualité')) return 'Contrôle';
  if (unit.categorie === 'Finance') return 'Finance';
  return CATEGORY_TO_UNIT_TYPE[unit.categorie];
}

/**
 * Resolves mandatory proof badges (`Note` / `Photo`) for each operational unit (Section 1.C).
 */
export function resolveUnitProofBadges(unit: Pick<RawTemplateUnit, 'titre' | 'categorie'>): {
  requireNote: boolean;
  requirePhoto: boolean;
} {
  const titleLower = unit.titre.toLowerCase();
  const requireNote =
    unit.categorie === 'Approbation' ||
    unit.categorie === 'Conformité' ||
    titleLower.includes('dédouanement & enlèvement portuaire') ||
    titleLower.includes('dédouanement aéroportuaire & livraison usine') ||
    titleLower.includes('contrôle facture (3-way match)') ||
    titleLower.includes('mise en place moyen de paiement') ||
    titleLower.includes('ouverture de domiciliation bancaire');

  const requirePhoto =
    titleLower.includes('constat') ||
    titleLower.includes('réception') ||
    titleLower.includes('installation, recette & mise en service');

  return { requireNote, requirePhoto };
}

const VALIDATION_CATEGORIES = new Set<RawUnitCategory>([
  'Approbation',
  'Décision',
  'Contractualisation',
  'Conformité',
  'Finance'
]);

const CODE_TO_OBJECTIVE_TYPE: Record<string, PumaObjectiveType> = {
  'LOC-STD-01': 'Achat Standard',
  'LOC-SRV-02': 'Achat Maintenance',
  'LOC-URG-03': 'Achat Urgent',
  'LOC-CAP-04': 'Achat Projet',
  'LOC-CAD-05': 'Achat Stratégique',
  'LOC-REG-06': 'Achat Standard',
  'CMX-IMP-07': 'Achat Stratégique',
  'CMX-AIR-08': 'Achat Urgent',
  'CMX-EXP-09': 'Achat Stratégique',
  'CMX-ADM-10': 'Achat Projet',
  'TRV-REF-11': 'Achat Standard',
  'TRV-LIT-12': 'Audit Sécurité'
};

function slugFromCode(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

function resolveComplexity(tpl: RawWorkflowTemplateSeed): 'Simple' | 'Moyen' | 'Complexe' {
  if (tpl.unites.length >= 6 || tpl.sla_total_estime_heures >= 280) return 'Complexe';
  if (tpl.unites.length >= 4 || tpl.sla_total_estime_heures >= 120) return 'Moyen';
  return 'Simple';
}

export function splitMicroSteps(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function buildSeedWorkflowTemplates() {
  return RAW_PROCUREMENT_TEMPLATES.map((tpl) => {
    const slug = slugFromCode(tpl.code);
    return {
      id: `wt_${slug}`,
      code: tpl.code,
      scope: tpl.perimetre,
      name: tpl.nom,
      description: tpl.description,
      type: CODE_TO_OBJECTIVE_TYPE[tpl.code] || 'Achat Standard',
      complexity: resolveComplexity(tpl),
      estimatedTotalSlaHours: tpl.sla_total_estime_heures,
      version: 1,
      steps: tpl.unites.map((u) => {
        const badges = resolveUnitProofBadges(u);
        return {
          id: `wts_${slug}_${u.ordre}`,
          title: u.titre,
          category: u.categorie,
          serviceRole: u.type_metier,
          type: resolveUnitType(u),
          customType: u.domaine_personnalise || undefined,
          isValidationRequired: VALIDATION_CATEGORIES.has(u.categorie),
          isMandatory: true,
          requireNote: badges.requireNote,
          requirePhoto: badges.requirePhoto,
          slaHours: u.sla_heures,
          order: u.ordre - 1,
          microSteps: splitMicroSteps(u.micro_etapes)
        };
      })
    };
  });
}

export function buildSeedTaskConfigurations() {
  return RAW_PROCUREMENT_TEMPLATES.flatMap((tpl) => {
    const slug = slugFromCode(tpl.code);
    return tpl.unites.map((u) => {
      const badges = resolveUnitProofBadges(u);
      return {
        id: `tc_tpl_${slug}_${u.ordre}`,
        title: u.titre,
        category: u.categorie,
        type: resolveUnitType(u),
        customType: u.domaine_personnalise ? `${u.domaine_personnalise} · ${u.type_metier}` : u.type_metier,
        defaultSlaHours: u.sla_heures,
        requireNote: badges.requireNote,
        requirePhoto: badges.requirePhoto,
        defaultMicroSteps: splitMicroSteps(u.micro_etapes),
        isArchived: false,
        legacy: false
      };
    });
  });
}
