export interface TourStep {
  id: string;
  selector?: string;
  title: string;
  description: string;
  tip?: string;
  adminOnly?: boolean;
}

export interface PageTourConfig {
  pageKey: string;
  routeMatch: string;
  pageTitle: string;
  introText: string;
  steps: TourStep[];
}

export interface HelpGuide {
  id: string;
  title: string;
  summary: string;
  pageKeys: string[];
  category: 'Demarrage' | 'Operations' | 'Pilotage' | 'Administration';
  adminOnly?: boolean;
  workflowSettingsOnly?: boolean;
  steps: string[];
  keywords: string[];
}

export const KEYBOARD_SHORTCUTS = [
  { keys: 'Ctrl + B', label: 'Replier ou déplier la barre latérale (Mode Focus)' },
  { keys: 'Ctrl + K', label: 'Ouvrir la recherche rapide (pages, opérations, membres)' },
  { keys: 'T', label: 'Revenir instantanément à Aujourd’hui dans le Calendrier' },
  { keys: 'Shift + ?', label: 'Ouvrir le menu Aide & didacticiels' },
  { keys: 'Échap', label: 'Fermer une fenêtre modale ou quitter la visite guidée' },
  { keys: '← / →', label: 'Naviguer entre les étapes pendant une visite guidée' }
];

export const PAGE_TOURS: Record<string, PageTourConfig> = {
  dashboard: {
    pageKey: 'dashboard',
    routeMatch: '/',
    pageTitle: 'Tableau de bord',
    introText: 'Découvrez en 30 secondes comment piloter vos KPI, vos alertes SLA et vos opérations.',
    steps: [
      {
        id: 'dash-nav',
        selector: '[data-tour="sidebar-nav"]',
        title: 'Barre latérale rétractable',
        description: 'Accédez à tous vos modules autorisés et repliez la barre en mode icônes (Ctrl + B) pour profiter de 100 % de la largeur.',
        tip: 'Les modules affichés s’adaptent automatiquement à votre rôle et à votre périmètre de sites.'
      },
      {
        id: 'dash-search',
        selector: '[data-tour="header-search"]',
        title: 'Filtrage & Recherche rapide',
        description: 'Filtrez instantanément la vue en cours ou appuyez sur Ctrl + K pour sauter vers n’importe quelle opération ou page.',
        tip: 'Vous pouvez rechercher par titre, nom de site, porteur ou identifiant.'
      },
      {
        id: 'dash-toolbar',
        selector: '[data-tour="dashboard-toolbar"]',
        title: 'Barre de pilotage compacte (Zone A)',
        description: 'Choisissez la période (Semaine, Mois, Trimestre, Année), filtrez par type de dossier ou statut et créez un nouveau dossier depuis un point unique.',
        tip: 'Le filtre de recherche de la barre supérieure synchronise instantanément tout le cockpit.'
      },
      {
        id: 'dash-kpis',
        selector: '[data-tour="dashboard-kpis"]',
        title: '5 indicateurs clés interactifs (Zone B)',
        description: 'Cliquez sur « En retard » pour filtrer les urgences, sur « Échéances < 48h » pour ouvrir la fenêtre XL de traitement rapide, ou sur « Délai de cycle » pour le benchmarking.',
        tip: 'Activez l’icône Œil dans la barre du haut si vous présentez votre écran et souhaitez flouter les chiffres sensibles.'
      },
      {
        id: 'dash-action-queue',
        selector: '[data-tour="dashboard-action-queue"]',
        title: 'File « À traiter maintenant » & Fiche XL Modal',
        description: 'Cliquez sur n’importe quel dossier pour ouvrir sa fiche détaillée en XL Modal (étapes, micro-étapes, pièces jointes, historique) sans quitter le tableau de bord.',
        tip: 'Les dossiers engagés affichent un cadenas : le workflow reste strictement en sens unique.'
      },
      {
        id: 'dash-sla',
        selector: '[data-tour="dashboard-sla-health"]',
        title: 'Santé SLA & Répartition par flux',
        description: 'Visualisez en un coup d’œil l’équilibre Dans les temps / À risque / En retard et filtrez la file d’un clic sur un flux (Local Biens, Services, COMEX, Urgent).',
        tip: 'Le bouton PDF discret en haut de cette carte exporte directement le rapport COMEX.'
      },
      {
        id: 'dash-help',
        selector: '[data-tour="header-help"]',
        title: 'Besoin d’aide à tout moment ?',
        description: 'Cliquez sur ce bouton ? Aide pour relancer une visite guidée, activer le mode « Cliquez pour comprendre » ou ouvrir le guide complet.',
        tip: 'Raccourci rapide depuis n’importe quelle page : Shift + ?'
      }
    ]
  },
  tasks: {
    pageKey: 'tasks',
    routeMatch: '/tasks',
    pageTitle: 'Opérations',
    introText: 'Apprenez à créer, filtrer et suivre chaque étape de vos opérations industrielles.',
    steps: [
      {
        id: 'tasks-new',
        selector: '[data-tour="tasks-new"]',
        title: 'Créer une opération (Workflow Builder)',
        description: 'Ouvre le studio plein écran « Nouvelle opération industrielle » pour renseigner la fiche et ajuster chaque bloc et délai SLA en temps réel.',
        tip: 'Vous pouvez choisir un modèle de workflow ou ajouter/réordonner des blocs avant de lancer.'
      },
      {
        id: 'tasks-filters',
        selector: '[data-tour="tasks-filters"]',
        title: 'Filtres rapides en ligne (Type & SLA)',
        description: 'Filtrez en un clic par flux métier (Local Biens, Services, COMEX Import, Fast-Track) et par statut SLA (Dans les temps, À risque < 48h, En retard, Bloqué tiers).',
        tip: 'Appuyez sur / pour cibler la recherche instantanée (titre, référence, fournisseur ou code interne).'
      },
      {
        id: 'tasks-list',
        selector: '[data-tour="tasks-list"]',
        title: 'Cockpit opérationnel & Fiche XL Modal',
        description: 'Cliquez sur n’importe quelle ligne pour ouvrir la fiche détaillée en XL Modal (micro-étapes à gauche, métadonnées & journal à droite) tout en conservant votre position de défilement.',
        tip: 'Une opération lancée suit un flux strict à sens unique : les étapes validées restent verrouillées.'
      }
    ]
  },
  kanban: {
    pageKey: 'kanban',
    routeMatch: '/kanban',
    pageTitle: 'Flux Kanban',
    introText: 'Pilotez l’avancement de vos dossiers en 5 colonnes plein écran avec règles anti-retour et suivi SLA temps réel.',
    steps: [
      {
        id: 'kanban-header',
        selector: '[data-tour="kanban-header"]',
        title: 'Barre de commande & filtres rapides',
        description: 'Recherchez instantanément (touche /) par titre, référence ou porteur, filtrez en un clic par type de flux ou urgence SLA et créez un nouveau dossier.',
        tip: 'Vos filtres actifs et la position de défilement de chaque colonne restent intacts à la fermeture des fiches.'
      },
      {
        id: 'kanban-board',
        selector: '[data-tour="kanban-board"]',
        title: 'Glisser-déposer à sens unique & XL Modal',
        description: 'Faites progresser les dossiers de gauche à droite : les colonnes antérieures se verrouillent automatiquement dès qu’un dossier est lancé.',
        tip: 'Cliquez sur n’importe quelle carte pour ouvrir sa fiche détaillée en XL Modal (micro-étapes, pause tiers SLA et historique).'
      }
    ]
  },
  calendar: {
    pageKey: 'calendar',
    routeMatch: '/calendar',
    pageTitle: 'Calendrier',
    introText: 'Pilotez vos échéances SLA, jalons COMEX et opérations planifiées en vue Mois, Semaine ou Agenda.',
    steps: [
      {
        id: 'cal-toolbar',
        selector: '[data-tour="calendar-toolbar"]',
        title: 'Barre de commande & filtres SLA en ligne',
        description: 'Naviguez par période (touche T pour revenir à Aujourd’hui), basculez entre Mois, Semaine et Agenda, et filtrez en un clic par flux (Local Biens, Services, COMEX, Fast-Track) ou urgence SLA.',
        tip: 'Le bouton « + Nouvelle échéance » ouvre le Workflow Builder plein écran.'
      },
      {
        id: 'cal-grid',
        selector: '[data-tour="calendar-grid"]',
        title: 'Grille pleine hauteur, replanification tracée & XL Modal',
        description: 'Cliquez sur une pilule SLA pour ouvrir sa fiche complète en XL Modal, sur « +N autres » pour explorer tous les dossiers du jour, ou glissez un dossier pour replanifier son échéance.',
        tip: 'Les replanifications respectent la cohérence SLA et ne peuvent jamais faire reculer un flux déjà engagé.'
      }
    ]
  },
  analysis: {
    pageKey: 'analysis',
    routeMatch: '/analysis',
    pageTitle: 'Analyses & KPI SLA',
    introText: 'Pilotez vos indicateurs SLA, comparez les flux et explorez chaque goulot d’étranglement en un clic.',
    steps: [
      {
        id: 'ana-toolbar',
        selector: '[data-tour="analysis-toolbar"]',
        title: 'Barre de pilotage analytique (Zone A)',
        description: 'Sélectionnez la période (7j, 30j, Trimestre, Année ou Personnalisé), filtrez en ligne par flux métier ou domaine et exportez en CSV, Excel ou PDF depuis un seul bouton.',
        tip: 'Basculez sur « Matrices » pour comparer plusieurs offres fournisseurs sur critères pondérés.'
      },
      {
        id: 'ana-kpis',
        selector: '[data-tour="analysis-kpis"]',
        title: '5 indicateurs de synthèse interactifs (Zone B)',
        description: 'Consultez en un coup d’œil le volume, le respect SLA, le temps moyen de cycle, les attentes tiers cumulées et le taux de retard avec leur variation N vs N-1.',
        tip: 'Cliquez sur n’importe quelle carte KPI pour ouvrir le drill-down en XL Modal.'
      },
      {
        id: 'ana-panels',
        selector: '[data-tour="analysis-grid-panels"]',
        title: 'Grille analytique 2×2 & Drill-down XL Modal',
        description: 'Explorez l’évolution SLA, les délais par flux, les causes de pause tiers et les micro-étapes les plus lentes sans défilement global.',
        tip: 'Cliquez sur une barre, un flux ou une ligne pour inspecter les dossiers exacts et leurs micro-étapes.'
      }
    ]
  },
  settings: {
    pageKey: 'settings',
    routeMatch: '/settings',
    pageTitle: 'Réglages de l’Application',
    introText: 'Administrez le socle technique : SLA globaux, exports PDF, utilisateurs, sites, AD/LDAP, SMTP et RBAC.',
    steps: [
      {
        id: 'set-nav',
        selector: '[data-tour="settings-nav"]',
        title: 'Administration système & recherche',
        description: 'Retrouvez les 8 domaines techniques (Général & SLA, PDF, Utilisateurs, Sites, Notifications, AD/LDAP, SMTP, Sécurité RBAC & Audit) avec recherche instantanée.',
        tip: 'Les actions critiques (RBAC, LDAP, SMTP, changements de rôle) exigent une confirmation explicite et sont journalisées.',
        adminOnly: true
      },
      {
        id: 'set-content',
        selector: '[data-tour="settings-content"]',
        title: 'Édition sécurisée en XL Modal & matrice RBAC',
        description: 'Modifiez les comptes, sites et rôles dans une XL Modal plein écran. La matrice RBAC gouverne indépendamment le module « Réglages des Fonctionnalités & Workflows » (Lecture, Création, Modification, Suppression).',
        tip: 'Exportez le journal d’audit sécurité en CSV ou JSON pour vos revues de conformité.',
        adminOnly: true
      }
    ]
  },
  workflowSettings: {
    pageKey: 'workflowSettings',
    routeMatch: '/workflow-settings',
    pageTitle: 'Réglages des Fonctionnalités & Workflows',
    introText: 'Pilotez la configuration métier de manière autonome : unités opérationnelles, modèles de workflows et critères d’analyses.',
    steps: [
      {
        id: 'wfset-nav',
        selector: '[data-tour="workflow-settings-nav"]',
        title: 'Navigation métier dédiée (3 piliers)',
        description: 'Basculez entre les Unités opérationnelles, les Modèles de workflows (Achats Locaux & COMEX) et les Critères d’analyses sans accéder à l’administration système.',
        tip: 'Vos droits (Lecture, Création, Modification, Suppression) s’affichent en direct dans l’en-tête du cockpit.'
      },
      {
        id: 'wfset-content',
        selector: '[data-tour="workflow-settings-content"]',
        title: 'Édition en XL Modal & protection des modèles actifs',
        description: 'Chaque ajout ou édition s’ouvre en XL Modal plein écran avec alerte si des modifications ne sont pas enregistrées. La modification d’un modèle déjà utilisé par des dossiers exige une confirmation explicite.',
        tip: 'Toutes les opérations métier sont automatiquement journalisées dans l’audit sécurité.'
      }
    ]
  },
  profile: {
    pageKey: 'profile',
    routeMatch: '/profile',
    pageTitle: 'Mon profil',
    introText: 'Personnalisez vos informations, vos notifications et sécurisez votre mot de passe.',
    steps: [
      {
        id: 'prof-card',
        selector: '[data-tour="profile-card"]',
        title: 'Informations & notifications',
        description: 'Mettez à jour votre poste, téléphone, avatar et vos canaux de notifications.',
        tip: 'Vos préférences sont synchronisées avec votre compte.'
      },
      {
        id: 'prof-sec',
        selector: '[data-tour="profile-security"]',
        title: 'Sécurité du compte',
        description: 'Modifiez votre mot de passe local (12 caractères minimum avec majuscule, chiffre et symbole).',
        tip: 'Si l’authentification Active Directory est active, le mot de passe reste géré par votre domaine Windows.'
      }
    ]
  }
};

export const HELP_GUIDES: HelpGuide[] = [
  {
    id: 'guide-navigation',
    title: 'Prendre en main l’interface PUMA',
    summary: 'Comprendre la barre latérale rétractable, la recherche rapide et le confort visuel.',
    pageKeys: ['dashboard', 'tasks', 'kanban', 'calendar', 'analysis', 'profile', 'settings', 'workflowSettings'],
    category: 'Demarrage',
    steps: [
      'Utilisez le menu de gauche (repliable avec Ctrl + B) pour basculer entre Tableau de bord, Opérations, Kanban, Calendrier et Analyses.',
      'Appuyez sur Ctrl + K à tout moment pour trouver une opération, un collaborateur ou une page sans quitter le clavier.',
      'Cliquez sur le bouton « Aide » toujours accessible en haut à droite pour ouvrir le centre de guides ou relancer une visite guidée.',
      'Activez l’icône Œil (Confidentialité) pour flouter instantanément les chiffres sensibles lors d’un partage d’écran.'
    ],
    keywords: ['navigation', 'menu', 'recherche', 'ctrl+k', 'aide', 'oeil', 'confidentialite']
  },
  {
    id: 'guide-create-task',
    title: 'Créer et suivre une opération',
    summary: 'Lancer une procédure métier avec workflow automatique et délais SLA.',
    pageKeys: ['dashboard', 'tasks'],
    category: 'Operations',
    steps: [
      'Cliquez sur « Nouvelle opération » depuis le Tableau de bord ou la page Opérations.',
      'Choisissez la procédure métier (ex. Achat Standard, Urgent, Maintenance) : les étapes et SLA sont pré-remplis.',
      'Renseignez le site d’exécution, le porteur, la priorité et la date d’échéance.',
      'Ouvrez ensuite l’opération d’un clic pour valider chaque étape, joindre des documents ou exporter le rapport PDF.'
    ],
    keywords: ['creer', 'tache', 'operation', 'workflow', 'procedure', 'pdf', 'nouvelle']
  },
  {
    id: 'guide-workflow-steps',
    title: 'Valider des étapes ou signaler un blocage',
    summary: 'Avancer pas à pas dans un dossier et alerter le responsable en cas d’obstacle.',
    pageKeys: ['tasks', 'kanban', 'dashboard'],
    category: 'Operations',
    steps: [
      'Ouvrez la fiche XL Modal d’une opération puis dépliez le bloc d’étapes actif dans la colonne de gauche.',
      'Cliquez sur « Fait » une fois l’action réalisée, ou sur « Bloqué » si un obstacle empêche d’avancer.',
      'Ajoutez une note ou une photo justificative si l’étape le demande.',
      'Un responsable ou administrateur clique ensuite sur « Valider » pour déverrouiller automatiquement l’étape suivante.'
    ],
    keywords: ['etape', 'valider', 'fait', 'bloque', 'blocage', 'justificatif', 'note', 'photo', 'focus']
  },
  {
    id: 'guide-kanban',
    title: 'Piloter l’avancement sur le tableau Kanban',
    summary: 'Organiser visuellement le flux à sens unique en 5 colonnes (En attente, En cours, Attente tiers / Bloqué, Validation, Clôturé).',
    pageKeys: ['kanban'],
    category: 'Pilotage',
    steps: [
      'Utilisez la barre de commande supérieure pour rechercher (touche /) ou filtrer en ligne par type de flux et urgence SLA.',
      'Glissez-déposez une carte vers la droite pour faire avancer son statut : les colonnes précédentes se grisent et se verrouillent automatiquement sur un dossier déjà lancé.',
      'Déplacez un dossier vers « Clôturé » pour déclencher la confirmation de verrouillage définitif.',
      'Cliquez sur une carte pour ouvrir sa fiche complète en XL Modal sans perdre votre position de défilement.'
    ],
    keywords: ['kanban', 'colonne', 'glisser', 'deposer', 'statut', 'drag', 'verrouillage', 'sens unique', 'tiers', 'sla']
  },
  {
    id: 'guide-sla-calendar',
    title: 'Comprendre les délais SLA, alertes et calendrier',
    summary: 'Anticiper les retards et surveiller la santé opérationnelle.',
    pageKeys: ['dashboard', 'calendar', 'tasks'],
    category: 'Pilotage',
    steps: [
      'Chaque étape dispose d’un délai cible (SLA) en heures défini dans les règles métier.',
      'Les pastilles du Calendrier reflètent en direct l’état SLA : rouge (en retard), ambre (critique < 48h), bleu (pause attente tiers) et vert (dans les temps), avec un repère COMEX.',
      'Cliquez sur « +N autres » dans une case pour ouvrir la XL Modal de la journée, ou appuyez sur la touche T pour revenir instantanément à Aujourd’hui.'
    ],
    keywords: ['sla', 'retard', 'alerte', 'calendrier', 'echeance', 'critique', 'sante']
  },
  {
    id: 'guide-analysis',
    title: 'Utiliser la matrice d’analyse & comparaison',
    summary: 'Comparer plusieurs fournisseurs ou scénarios avec pondération automatique.',
    pageKeys: ['analysis'],
    category: 'Pilotage',
    steps: [
      'Cliquez sur « Nouvelle analyse » dans le module Analyses & Comparaisons.',
      'Ajoutez des colonnes (options/fournisseurs) via le bouton « + » et saisissez les valeurs chiffrées par critère.',
      'Le score pondéré sur 100 % et le classement se mettent à jour automatiquement.',
      'Cliquez sur « PDF » pour télécharger un rapport prêt pour validation direction.'
    ],
    keywords: ['analyse', 'comparaison', 'matrice', 'score', 'fournisseur', 'pdf', 'devis']
  },
  {
    id: 'guide-workflow-settings',
    title: 'Gérer les Unités opérationnelles, Modèles de workflows et Critères d’analyses',
    summary: 'Configuration métier autonome (Module « Réglages des Fonctionnalités & Workflows ») pilotée par RBAC.',
    pageKeys: ['workflowSettings'],
    category: 'Administration',
    workflowSettingsOnly: true,
    steps: [
      'Ouvrez « Fonctionnalités & Workflows » dans le menu Configuration pour gérer le référentiel métier sans accès à l’administration technique.',
      'Dans Unités opérationnelles, ajoutez ou éditez les étapes standardisées, leurs SLA en heures, justificatifs requis et micro-étapes en XL Modal.',
      'Dans Modèles de workflows, concevez, dupliquez ou clonez vos gabarits Achats Locaux & COMEX ; toute modification d’un modèle déjà utilisé demande une confirmation tracée.',
      'Dans Critères d’analyses, personnalisez la pondération, le sens de performance et le seuil de recommandation automatique.'
    ],
    keywords: ['workflow', 'modele', 'unite', 'operationnelle', 'critere', 'analyse', 'sla', 'metier', 'fonctionnalites']
  },
  {
    id: 'guide-admin-security',
    title: 'Administrer l’Application : AD/LDAP, SMTP et Matrice RBAC',
    summary: 'Administration système centralisée des comptes, connecteurs et droits granulaires.',
    pageKeys: ['settings'],
    category: 'Administration',
    adminOnly: true,
    steps: [
      'Ouvrez « Réglages de l’Application » → Annuaire AD / LDAP pour renseigner l’URL LDAPS/StartTLS, le compte de service et le mapping de vos groupes AD.',
      'Testez toujours la connexion avec le bouton « Tester la connexion » avant d’activer le mode LDAP.',
      'Dans Relais SMTP central, configurez votre serveur d’entreprise puis envoyez un e-mail de test vers votre compte Admin.',
      'Dans Sécurité RBAC & Audit, attribuez indépendamment les permissions Lecture, Création, Modification et Suppression du module « Réglages des Fonctionnalités & Workflows » et exportez l’audit en CSV ou JSON.'
    ],
    keywords: ['admin', 'application', 'ldap', 'active directory', 'smtp', 'email', 'rbac', 'audit', 'csv', 'json', 'securite']
  }
];

export function resolvePageKey(pathname: string): string {
  if (pathname === '/' || pathname === '') return 'dashboard';
  if (pathname.startsWith('/tasks')) return 'tasks';
  if (pathname.startsWith('/kanban')) return 'kanban';
  if (pathname.startsWith('/calendar')) return 'calendar';
  if (pathname.startsWith('/analysis')) return 'analysis';
  if (pathname.startsWith('/workflow-settings')) return 'workflowSettings';
  if (pathname.startsWith('/settings')) return 'settings';
  if (pathname.startsWith('/profile')) return 'profile';
  return 'dashboard';
}
