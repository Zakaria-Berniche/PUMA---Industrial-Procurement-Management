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
  steps: string[];
  keywords: string[];
}

export const KEYBOARD_SHORTCUTS = [
  { keys: 'Ctrl + B', label: 'Replier ou déplier la barre latérale (Mode Focus)' },
  { keys: 'Ctrl + K', label: 'Ouvrir la recherche rapide (pages, opérations, membres)' },
  { keys: 'Shift + ?', label: 'Ouvrir le menu Aide & didacticiels' },
  { keys: 'Échap', label: 'Fermer un tiroir, une modale ou quitter la visite guidée' },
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
        id: 'dash-kpis',
        selector: '[data-tour="dashboard-kpis"]',
        title: 'Indicateurs clés en temps réel',
        description: 'Suivez le volume actif, le taux de santé SLA et les alertes critiques de votre périmètre industriel.',
        tip: 'Activez l’icône Œil dans la barre du haut si vous présentez votre écran et souhaitez flouter les chiffres sensibles.'
      },
      {
        id: 'dash-switch',
        selector: '[data-tour="dashboard-view-switch"]',
        title: 'Vue Opérations vs Performance',
        description: 'Basculez entre le cockpit opérationnel quotidien et le tableau de benchmarking inter-sites / rentabilité SLA.',
        tip: 'Idéal pour préparer un point terrain ou exporter le rapport COMEX PDF.'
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
        title: 'Filtres multi-critères',
        description: 'Combinez statut, site et priorité pour isoler immédiatement les dossiers urgents ou en cours.',
        tip: 'Vos filtres restent mémorisés lorsque vous naviguez entre les pages.'
      },
      {
        id: 'tasks-list',
        selector: '[data-tour="tasks-list"]',
        title: 'Détail & validation par tiroir',
        description: 'Cliquez sur n’importe quelle opération pour ouvrir son tiroir complet : blocs d’étapes, pièces jointes, journal et Gantt.',
        tip: 'Vous gardez toujours la liste en arrière-plan sans perdre votre contexte.'
      }
    ]
  },
  kanban: {
    pageKey: 'kanban',
    routeMatch: '/kanban',
    pageTitle: 'Flux Kanban',
    introText: 'Visualisez l’avancement par colonne et mettez à jour les statuts en un geste.',
    steps: [
      {
        id: 'kanban-header',
        selector: '[data-tour="kanban-header"]',
        title: 'Filtrage par site',
        description: 'Isolez le flux d’une usine ou d’un dépôt spécifique, ou affichez l’ensemble de votre périmètre.',
        tip: 'La barre de recherche du haut filtre également les cartes Kanban en direct.'
      },
      {
        id: 'kanban-board',
        selector: '[data-tour="kanban-board"]',
        title: 'Glisser-déposer & actions rapides',
        description: 'Déplacez une carte d’une colonne à l’autre pour faire avancer son statut, ou utilisez ses boutons rapides (Démarrer, Valider, Bloquer).',
        tip: 'Un clic sur le titre d’une carte ouvre son tiroir détaillé.'
      }
    ]
  },
  calendar: {
    pageKey: 'calendar',
    routeMatch: '/calendar',
    pageTitle: 'Calendrier',
    introText: 'Repérez vos échéances du jour et vos jalons critiques sur le planning mensuel.',
    steps: [
      {
        id: 'cal-rail',
        selector: '[data-tour="calendar-rail"]',
        title: 'Mini-calendrier & priorités à la demande',
        description: 'La grille occupe 100 % de la largeur par défaut. Cliquez ici pour déplier le mini-calendrier, les opérations du jour et vos urgences.',
        tip: 'Le badge chiffré indique le nombre d’échéances prioritaires en attente.'
      },
      {
        id: 'cal-grid',
        selector: '[data-tour="calendar-grid"]',
        title: 'Grille mensuelle interactive',
        description: 'Naviguez de mois en mois et cliquez sur une pastille pour consulter immédiatement l’opération correspondante.',
        tip: 'Les badges de couleur reflètent la priorité et l’état de l’opération.'
      }
    ]
  },
  analysis: {
    pageKey: 'analysis',
    routeMatch: '/analysis',
    pageTitle: 'Analyses & Comparaisons',
    introText: 'Comparez objectivement plusieurs offres ou options grâce au scoring multicritères.',
    steps: [
      {
        id: 'ana-new',
        selector: '[data-tour="analysis-new"]',
        title: 'Créer une matrice pondérée',
        description: 'Créez un tableau comparatif basé sur les critères standards (prix, délai, qualité…) définis par votre organisation.',
        tip: 'Les scores sur 100 % se recalculent en direct à chaque saisie.'
      },
      {
        id: 'ana-grid',
        selector: '[data-tour="analysis-grid"]',
        title: 'Consulter & exporter en PDF',
        description: 'Rouvre une analyse sauvegardée pour l’ajuster ou générer un rapport PDF certifié prêt pour validation.',
        tip: 'Vous pouvez aussi lier une analyse directement à une étape d’opération.'
      }
    ]
  },
  settings: {
    pageKey: 'settings',
    routeMatch: '/settings',
    pageTitle: 'Paramètres',
    introText: 'Pilotez l’ensemble de la plateforme : règles SLA, workflows, AD/LDAP, SMTP et journal d’audit.',
    steps: [
      {
        id: 'set-nav',
        selector: '[data-tour="settings-nav"]',
        title: 'Sections d’administration & recherche',
        description: 'Les réglages sont regroupés en 4 familles avec une recherche dédiée en haut du menu pour trouver instantanément un paramètre.',
        tip: 'Les actions critiques (RBAC, LDAP, SMTP, suppressions) demandent une confirmation explicite.',
        adminOnly: true
      },
      {
        id: 'set-content',
        selector: '[data-tour="settings-content"]',
        title: 'Modification fluide & sécurisée',
        description: 'Chaque panneau se sauvegarde de façon autonome. Les secrets AD et SMTP sont chiffrés en base (AES-256-GCM) et jamais réaffichés.',
        tip: 'Dans RBAC & Journal d’audit, exportez les logs en CSV ou JSON pour vos audits de conformité.',
        adminOnly: true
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
    pageKeys: ['dashboard', 'tasks', 'kanban', 'calendar', 'analysis', 'profile', 'settings'],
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
      'Ouvrez le tiroir d’une opération puis dépliez le bloc d’étapes actif dans l’onglet « Plan d’action ».',
      'Cliquez sur « Fait » une fois l’action réalisée, ou sur « Bloqué » si un obstacle empêche d’avancer.',
      'Ajoutez une note ou une photo justificative si l’étape le demande.',
      'Un responsable ou administrateur clique ensuite sur « Valider » pour déverrouiller automatiquement l’étape suivante.'
    ],
    keywords: ['etape', 'valider', 'fait', 'bloque', 'blocage', 'justificatif', 'note', 'photo', 'focus']
  },
  {
    id: 'guide-kanban',
    title: 'Piloter l’avancement sur le tableau Kanban',
    summary: 'Organiser visuellement le flux à sens unique entre Nouveau, En cours, Validation et Terminé.',
    pageKeys: ['kanban'],
    category: 'Pilotage',
    steps: [
      'Ouvrez le tiroir « Filtres » pour isoler un site, un porteur, une priorité ou un tag tout en gardant 100 % de la largeur.',
      'Glissez-déposez une carte vers une colonne suivante pour faire avancer son statut : une tâche lancée ne peut plus revenir en arrière.',
      'Les cartes engagées affichent un badge cadenas discret indiquant leur verrouillage en sens unique.',
      'Cliquez sur une carte pour ouvrir son détail complet dans un tiroir sans quitter le Kanban.'
    ],
    keywords: ['kanban', 'colonne', 'glisser', 'deposer', 'statut', 'drag', 'verrouillage', 'sens unique']
  },
  {
    id: 'guide-sla-calendar',
    title: 'Comprendre les délais SLA, alertes et calendrier',
    summary: 'Anticiper les retards et surveiller la santé opérationnelle.',
    pageKeys: ['dashboard', 'calendar', 'tasks'],
    category: 'Pilotage',
    steps: [
      'Chaque étape dispose d’un délai cible (SLA) en heures défini dans les règles métier.',
      'Si un délai approche ou est dépassé, le statut de santé passe en « Attention » (ambre) puis « Critique » (rouge).',
      'Dans le Calendrier, le panneau de gauche liste automatiquement vos échéances du jour et les dossiers prioritaires.'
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
    id: 'guide-admin-security',
    title: 'Configurer Active Directory (LDAP), SMTP et RBAC',
    summary: 'Administration centralisée des accès, notifications e-mail et journal d’audit.',
    pageKeys: ['settings'],
    category: 'Administration',
    adminOnly: true,
    steps: [
      'Ouvrez Paramètres → Annuaire AD / LDAP pour renseigner l’URL LDAPS/StartTLS, le compte de service et le mapping de vos groupes AD.',
      'Testez toujours la connexion avec le bouton « Tester la connexion » avant d’activer le mode LDAP.',
      'Dans Relais SMTP central, configurez votre serveur d’entreprise puis envoyez un e-mail de test vers votre compte Admin.',
      'Dans RBAC & Journal d’audit, ajustez les permissions par rôle et exportez les traces sécurité en CSV ou JSON.'
    ],
    keywords: ['admin', 'ldap', 'active directory', 'smtp', 'email', 'rbac', 'audit', 'csv', 'json', 'securite']
  }
];

export function resolvePageKey(pathname: string): string {
  if (pathname === '/' || pathname === '') return 'dashboard';
  if (pathname.startsWith('/tasks')) return 'tasks';
  if (pathname.startsWith('/kanban')) return 'kanban';
  if (pathname.startsWith('/calendar')) return 'calendar';
  if (pathname.startsWith('/analysis')) return 'analysis';
  if (pathname.startsWith('/settings')) return 'settings';
  if (pathname.startsWith('/profile')) return 'profile';
  return 'dashboard';
}
