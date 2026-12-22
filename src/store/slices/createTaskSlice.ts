import { StateCreator } from 'zustand';
import {
  Objective,
  ObjectiveStatus,
  AuditLogEntry,
  ObjectiveAttachment,
  StepStatus,
  BlockingReason,
  WorkflowStep,
  WorkflowBlock,
  BlockStatus,
  OperationalUnitType,
  GlobalRules,
  TaskConfiguration,
  WorkflowTemplate,
  WaitingThirdPartyType
} from '../../types';
import { api } from '../../lib/api';
import {
  canTransitionObjectiveStatus,
  canTransitionStepStatus,
  isObjectiveLockedTerminal
} from '../../lib/workflowStateMachine';
import { computeSequentialStepSchedule } from '../../lib/slaUtils';
import { NotificationSlice } from './createNotificationSlice';
import { AuthSlice } from './createAuthSlice';
import { DataSlice } from './createDataSlice';
import { UISlice } from './createUISlice';

export interface ObjectiveSlice {
  objectives: Objective[];
  addObjective: (objective: Objective) => Promise<void>;
  updateObjectiveStatus: (objectiveId: string, status: ObjectiveStatus) => Promise<boolean>;
  updateObjective: (objective: Objective) => Promise<boolean>;
  addAttachment: (objectiveId: string, attachment: Omit<ObjectiveAttachment, 'id'>) => Promise<void>;
  addComment: (taskId: string, content: string, stepId?: string) => Promise<void>;
  
  // Nouvelles méthodes industrielles
  toggleMicroStep: (objectiveId: string, stepId: string, microStepId: string) => Promise<boolean>;
  setStepBlocking: (objectiveId: string, stepId: string, reason: BlockingReason | null, comment?: string) => Promise<boolean>;
  pauseStepForThirdParty: (
    objectiveId: string,
    stepId: string,
    thirdParty: WaitingThirdPartyType,
    comment?: string
  ) => Promise<boolean>;
  resumeStepFromThirdParty: (objectiveId: string, stepId: string) => Promise<boolean>;
  logStepTime: (objectiveId: string, stepId: string, minutes: number) => Promise<void>;
  updateWorkflowStep: (taskId: string, stepId: string, updates: Partial<WorkflowStep>) => Promise<boolean>;
  deleteObjective: (taskId: string) => Promise<void>;
  cancelObjective: (taskId: string) => Promise<boolean>;
  recalculateRisks: () => void;
}

type CombinedState = ObjectiveSlice & NotificationSlice & AuthSlice & DataSlice & UISlice;

const flattenWorkflow = (blocks: WorkflowBlock[]): WorkflowStep[] => {
  return (blocks || []).flatMap(block => block.tasks);
};

const calculateObjectiveRisk = (objective: Objective): { score: number; level: 'Faible' | 'Modéré' | 'Élevé' | 'Critique' } => {
  let score = 0;
  const now = new Date();
  const allTasks = flattenWorkflow(objective.blocks);
  
  // 1. Check for blocked steps
  const blockedSteps = allTasks.filter(s => s.status === 'Bloqué').length;
  score += blockedSteps * 25;

  // 2. Check for overdue steps (ignore steps suspended in En attente tiers)
  const overdueSteps = allTasks.filter(
    (s) => s.dueDate && new Date(s.dueDate) < now && s.status !== 'Validé' && s.status !== 'En attente tiers'
  ).length;
  score += overdueSteps * 35;

  // 3. Overall Due Date
  if (new Date(objective.dueDate) < now && objective.status !== 'Terminé') {
    score += 50;
  }

  // 4. Complexity multiplier
  const complexityMultiplier = objective.complexityScore === 'Critique' ? 1.5 : objective.complexityScore === 'Complexe' ? 1.3 : 1;
  score = score * complexityMultiplier;

  // Cap at 100
  score = Math.min(score, 100);

  let level: 'Faible' | 'Modéré' | 'Élevé' | 'Critique' = 'Faible';
  if (score > 80) level = 'Critique';
  else if (score > 50) level = 'Élevé';
  else if (score > 20) level = 'Modéré';

  return { score: Math.round(score), level };
};

const createBlockFromRules = (
  title: string,
  type: OperationalUnitType,
  tasks: string[],
  rules: GlobalRules,
  taskConfigurations: TaskConfiguration[]
): WorkflowBlock => {
  const defaultSla = rules.slaMatrix[type] || 24;
  const blockConfig = taskConfigurations.find((c) => c.category === title || c.title === title);

  return {
    id: `block_${Math.random().toString(36).slice(2, 11)}`,
    title,
    type,
    customType: blockConfig?.customType,
    status: 'Locked',
    order: 0,
    tasks: tasks.map((t, idx) => {
      const config = taskConfigurations.find((c) => c.title === t);
      return {
        id: `task_${Math.random().toString(36).slice(2, 11)}`,
        title: t,
        type: config?.type || type,
        customType: config?.customType || blockConfig?.customType,
        status: 'Non démarré',
        isValidationRequired: (config?.type || type) === 'Validation',
        isMandatory: true,
        requireNote: config?.requireNote || false,
        requirePhoto: config?.requirePhoto || false,
        slaHours: config?.defaultSlaHours || defaultSla,
        microSteps: (config?.defaultMicroSteps || []).map((msTitle) => ({
          id: `ms_${Math.random().toString(36).slice(2, 8)}`,
          title: msTitle,
          isCompleted: false
        })),
        order: idx
      };
    })
  };
};

export function generateDefaultWorkflowBlocks(
  params: {
    type: string;
    priority: string;
    quoteAmount?: number;
    workflowTemplateId?: string;
    startDate?: string;
  },
  rules: GlobalRules,
  taskConfigurations: TaskConfiguration[],
  workflowTemplates: WorkflowTemplate[] = []
): WorkflowBlock[] {
  // 1. If a specific template is chosen, convert its units into ordered workflow blocks with calculated SLA deadlines
  if (params.workflowTemplateId) {
    const tpl = workflowTemplates.find((w) => w.id === params.workflowTemplateId);
    if (tpl && tpl.steps.length > 0) {
      const grouped: WorkflowBlock[] = [];
      tpl.steps
        .slice()
        .sort((a, b) => a.order - b.order)
        .forEach((step, idx) => {
          const groupTitle = (step.category || step.type).toUpperCase();
          const prev = grouped[grouped.length - 1];
          const mappedTask: WorkflowStep = {
            id: `task_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            title: step.title,
            description: step.description,
            category: step.category,
            serviceRole: step.serviceRole,
            type: step.type,
            customType: step.customType,
            role: step.role,
            raciRole: step.raciRole,
            status: 'Non démarré',
            isValidationRequired: step.isValidationRequired,
            isMandatory: step.isMandatory ?? true,
            requireNote: step.requireNote ?? false,
            requirePhoto: step.requirePhoto ?? false,
            slaHours: step.slaHours || rules.slaMatrix[step.type] || 24,
            microSteps: (step.microSteps || []).map((msTitle, mIdx) => ({
              id: `ms_${Date.now()}_${idx}_${mIdx}`,
              title: msTitle,
              isCompleted: false
            })),
            order: prev && prev.title === groupTitle ? prev.tasks.length : 0
          };

          if (prev && prev.title === groupTitle) {
            prev.tasks.push(mappedTask);
          } else {
            grouped.push({
              id: `block_${Date.now()}_${grouped.length}_${Math.random().toString(36).slice(2, 6)}`,
              title: groupTitle,
              type: step.type,
              customType: step.customType,
              status: grouped.length === 0 ? 'Active' : 'Locked',
              order: grouped.length,
              tasks: [mappedTask]
            });
          }
        });
      return computeSequentialStepSchedule(grouped, params.startDate).blocks;
    }
  }

  const isUrgent = params.priority === 'Urgent' || params.type.includes('Urgence') || params.type === 'Achat Urgent';
  const blocks: WorkflowBlock[] = [];
  const getTasksByCategory = (category: string) =>
    taskConfigurations.filter((tc) => tc.category === category).map((tc) => tc.title);

  if (isUrgent) {
    blocks.push(
      createBlockFromRules('ANALYSE ÉCLAIR', 'Analyse', ['Vérifier demande critique', 'Confirmer disponibilité stock immédiat'], rules, taskConfigurations)
    );
    blocks.push(
      createBlockFromRules('CONSULTATION DIRECTE', 'Consultation', ['Contacter fournisseur historique', 'Valider prix flash'], rules, taskConfigurations)
    );
    blocks.push(
      createBlockFromRules('VALIDATION ACCÉLÉRÉE', 'Validation', ['Validation Manager (Priorité Haute)'], rules, taskConfigurations)
    );
    blocks.push(
      createBlockFromRules('EXÉCUTION IMMÉDIATE', 'Administratif', ['Émettre BC Urgent', 'Confirmer ramassage/livraison express'], rules, taskConfigurations)
    );
    blocks.push(createBlockFromRules('CLÔTURE', 'Administratif', ['Archiver documents'], rules, taskConfigurations));
  } else {
    blocks.push(
      createBlockFromRules(
        'ANALYSE BESOIN',
        'Analyse',
        getTasksByCategory('ANALYSE BESOIN').length > 0
          ? getTasksByCategory('ANALYSE BESOIN')
          : ['Qualifier le besoin opérationnel', 'Vérifier budget et stock'],
        rules,
        taskConfigurations
      )
    );

    if (params.type === 'Consultation Fournisseur' || params.type.includes('Achat')) {
      blocks.push(
        createBlockFromRules(
          'CONSULTATION FOURNISSEURS',
          'Consultation',
          getTasksByCategory('CONSULTATION FOURNISSEURS').length > 0
            ? getTasksByCategory('CONSULTATION FOURNISSEURS')
            : ['Solliciter devis fournisseurs', 'Collecter offres techniques'],
          rules,
          taskConfigurations
        )
      );
      blocks.push(
        createBlockFromRules(
          'ANALYSE OFFRES',
          'Analyse',
          getTasksByCategory('ANALYSE & COMPARAISON').length > 0
            ? getTasksByCategory('ANALYSE & COMPARAISON')
            : ['Comparer les offres (matrice)'],
          rules,
          taskConfigurations
        )
      );
    }

    if (params.type === 'Achat Stratégique' || params.type === 'Achat Projet') {
      blocks.push(
        createBlockFromRules(
          'NÉGOCIATION',
          'Négociation',
          getTasksByCategory('NÉGOCIATION').length > 0
            ? getTasksByCategory('NÉGOCIATION')
            : ['Négocier tarifs et délais'],
          rules,
          taskConfigurations
        )
      );
    }

    const validationTasks = ['Préparer dossier achat', 'Envoyer validation manager', 'Attendre approbation'];
    if (params.quoteAmount && params.quoteAmount > rules.validationThresholdDZD) {
      validationTasks.push(`Envoyer validation direction (> ${Math.round(rules.validationThresholdDZD / 1000)}k)`);
    }
    blocks.push(createBlockFromRules('VALIDATION', 'Validation', validationTasks, rules, taskConfigurations));

    blocks.push(
      createBlockFromRules(
        'COMMANDE',
        'Administratif',
        getTasksByCategory('COMMANDE').length > 0 ? getTasksByCategory('COMMANDE') : ['Émettre bon de commande'],
        rules,
        taskConfigurations
      )
    );
    blocks.push(
      createBlockFromRules(
        'LIVRAISON',
        'Logistique',
        getTasksByCategory('SUIVI LIVRAISON').length > 0 ? getTasksByCategory('SUIVI LIVRAISON') : ['Suivre acheminement'],
        rules,
        taskConfigurations
      )
    );
    blocks.push(
      createBlockFromRules(
        'RÉCEPTION',
        'Contrôle',
        getTasksByCategory('RÉCEPTION').length > 0 ? getTasksByCategory('RÉCEPTION') : ['Contrôle quantitatif & qualitatif'],
        rules,
        taskConfigurations
      )
    );
    blocks.push(
      createBlockFromRules(
        'CLÔTURE',
        'Administratif',
        getTasksByCategory('CLÔTURE').length > 0 ? getTasksByCategory('CLÔTURE') : ['Archiver dossier'],
        rules,
        taskConfigurations
      )
    );
  }

  return computeSequentialStepSchedule(
    blocks.map((b, idx) => ({
      ...b,
      order: idx,
      status: (idx === 0 ? 'Active' : 'Locked') as BlockStatus
    })),
    params.startDate
  ).blocks;
}

export const createTaskSlice: StateCreator<CombinedState, [], [], ObjectiveSlice> = (set, get) => ({
  objectives: [],

  addObjective: async (objective) => {
    const state = get();
    const hasCustomBlocks = Array.isArray(objective.blocks) && objective.blocks.length > 0;
    const rawBlocks: WorkflowBlock[] = hasCustomBlocks
      ? objective.blocks.map((b, idx) => ({
          ...b,
          order: idx,
          status: (idx === 0 ? 'Active' : 'Locked') as BlockStatus,
          tasks: (b.tasks || []).map((t, tIdx) => ({ ...t, order: tIdx }))
        }))
      : generateDefaultWorkflowBlocks(
          {
            type: objective.type,
            priority: objective.priority,
            quoteAmount: objective.quoteAmount,
            workflowTemplateId: objective.workflowTemplateId,
            startDate: objective.startDate
          },
          state.globalRules,
          state.taskConfigurations,
          state.workflowTemplates
        );

    const scheduled = computeSequentialStepSchedule(rawBlocks, objective.startDate);
    const finalizedBlocks = scheduled.blocks;
    const totalSlaHours = scheduled.totalSlaHours;

    const enrichedObjective = {
      ...objective,
      blocks: finalizedBlocks,
      workflow: flattenWorkflow(finalizedBlocks),
      totalSlaHours
    };

    const risk = calculateObjectiveRisk(enrichedObjective as Objective);

    const newObjective = {
      ...enrichedObjective,
      riskScore: risk.score,
      riskLevel: risk.level,
      auditLog: [
        ...(objective.auditLog || []),
        {
          id: `log_${Date.now()}`,
          timestamp: new Date().toISOString(),
          userId: state.currentUser?.id || 'system',
          userName: state.currentUser?.name || 'Système',
          action: 'CRÉATION',
          details: hasCustomBlocks
            ? `Opération créée avec workflow personnalisé (${finalizedBlocks.length} blocs)`
            : `Opération créée avec moteur de blocs industriels`
        }
      ]
    };

    set((state) => ({
      objectives: [...state.objectives, newObjective as Objective]
    }));
    await api.post('/tasks', newObjective).catch(console.error);
  },

  updateObjectiveStatus: async (objectiveId, status) => {
    const state = get();
    const oldObjective = state.objectives.find(o => o.id === objectiveId);
    if (!oldObjective) return false;

    const transition = canTransitionObjectiveStatus(oldObjective.status, status);
    if (!transition.allowed) {
      state.showToast({
        message: transition.error || 'Action impossible : une tâche lancée ne peut pas revenir à un état antérieur.',
        type: 'error',
        durationMs: 6000
      });
      return false;
    }

    const auditEntry: AuditLogEntry = {
      id: `log_${Date.now()}`,
      timestamp: new Date().toISOString(),
      userId: state.currentUser?.id || 'system',
      userName: state.currentUser?.name || 'Système',
      action: 'CHANGEMENT_STATUT',
      details: `Statut passé de ${oldObjective.status} à ${status}`,
      oldValue: oldObjective.status,
      newValue: status
    };

    // Optimistic update
    set((state) => ({
      objectives: state.objectives.map((o) => {
        if (o.id === objectiveId) {
          const updated = { ...o, status, auditLog: [...o.auditLog, auditEntry] };
          const risk = calculateObjectiveRisk(updated);
          return { ...updated, riskScore: risk.score, riskLevel: risk.level };
        }
        return o;
      })
    }));

    const updated = get().objectives.find(o => o.id === objectiveId);
    if (updated) {
      try {
        await api.put(`/tasks/${objectiveId}`, updated);
        return true;
      } catch (err) {
        // Rollback on failure
        console.error('Rollback updateObjectiveStatus:', err);
        set((state) => ({
          objectives: state.objectives.map((o) => o.id === objectiveId ? oldObjective : o)
        }));
        get().showToast({
          message: err instanceof Error ? err.message : 'Transition de statut refusée par le serveur.',
          type: 'error',
          durationMs: 6000
        });
        return false;
      }
    }
    return false;
  },

  updateObjective: async (updatedObjective) => {
    const state = get();
    const oldObjective = state.objectives.find((o) => o.id === updatedObjective.id);
    if (!oldObjective) return false;

    const statusCheck = canTransitionObjectiveStatus(oldObjective.status, updatedObjective.status);
    if (!statusCheck.allowed) {
      state.showToast({
        message: statusCheck.error || 'Action impossible : une tâche lancée ne peut pas revenir à un état antérieur.',
        type: 'error',
        durationMs: 6000
      });
      return false;
    }

    const oldStepMap = new Map<string, StepStatus>();
    for (const step of flattenWorkflow(oldObjective.blocks)) {
      oldStepMap.set(step.id, step.status);
    }
    for (const nextStep of flattenWorkflow(updatedObjective.blocks)) {
      const prevStatus = oldStepMap.get(nextStep.id);
      if (prevStatus) {
        const stepCheck = canTransitionStepStatus(prevStatus, nextStep.status);
        if (!stepCheck.allowed) {
          state.showToast({
            message: stepCheck.error || 'Action impossible : une étape engagée ne peut pas revenir à un état antérieur.',
            type: 'error',
            durationMs: 6000
          });
          return false;
        }
      }
    }

    const auditEntry: AuditLogEntry = {
      id: `log_${Date.now()}`,
      timestamp: new Date().toISOString(),
      userId: state.currentUser?.id || 'system',
      userName: state.currentUser?.name || 'Système',
      action: 'MISE_À_JOUR',
      details: "Informations de l'opération modifiées"
    };

    // Recalculate workflow from blocks if blocks changed
    const finalObjective = {
      ...updatedObjective,
      workflow: flattenWorkflow(updatedObjective.blocks),
      auditLog: [...(updatedObjective.auditLog || []), auditEntry]
    };

    const risk = calculateObjectiveRisk(finalObjective as Objective);
    finalObjective.riskScore = risk.score;
    finalObjective.riskLevel = risk.level;

    // Optimistic update
    set((state) => ({
      objectives: state.objectives.map((o) => (o.id === updatedObjective.id ? finalObjective as Objective : o))
    }));
    try {
      await api.put(`/tasks/${updatedObjective.id}`, finalObjective);
      return true;
    } catch (err) {
      // Rollback on failure
      console.error('Rollback updateObjective:', err);
      set((state) => ({
        objectives: state.objectives.map((o) => o.id === updatedObjective.id ? oldObjective : o)
      }));
      get().showToast({
        message: err instanceof Error ? err.message : 'Mise à jour refusée par le serveur.',
        type: 'error',
        durationMs: 6000
      });
      return false;
    }
  },

  addAttachment: async (objectiveId, attachmentData) => {
    const state = get();
    const objective = state.objectives.find((o) => o.id === objectiveId);
    if (!objective) return;

    const attachment: ObjectiveAttachment = {
      ...attachmentData,
      id: `att_${Date.now()}`
    };

    const updatedObjective: Objective = {
      ...objective,
      attachments: [...(objective.attachments || []), attachment],
      // AUTO-START: If task was Nouveau, move to En cours
      status: objective.status === 'Nouveau' ? 'En cours' : objective.status,
      auditLog: [...(objective.auditLog || []), {
        id: `log_${Date.now()}`,
        timestamp: new Date().toISOString(),
        userId: state.currentUser?.id || 'system',
        userName: state.currentUser?.name || 'Système',
        action: 'AJOUT_DOCUMENT',
        details: `Document "${attachment.name}" ajouté ${attachment.stepId ? 'à une étape' : ''} ${objective.status === 'Nouveau' ? '(Démarrage automatique)' : ''}`
      }]
    };

    set((state) => ({
      objectives: state.objectives.map((o) => (o.id === objectiveId ? updatedObjective : o))
    }));
    await api.put(`/tasks/${objectiveId}`, updatedObjective).catch(console.error);
  },

  toggleMicroStep: async (objectiveId, stepId, microStepId) => {
    const state = get();
    const objective = state.objectives.find((o) => o.id === objectiveId);
    if (!objective) return false;

    if (isObjectiveLockedTerminal(objective.status)) {
      state.showToast({
        message: `Action impossible : une tâche au statut « ${objective.status} » est verrouillée définitivement.`,
        type: 'error',
        durationMs: 6000
      });
      return false;
    }

    const existingStep = flattenWorkflow(objective.blocks).find((s) => s.id === stepId);
    if (existingStep?.status === 'Validé') {
      state.showToast({
        message: 'Action impossible : une étape validée est verrouillée et ne peut plus être modifiée.',
        type: 'error',
        durationMs: 6000
      });
      return false;
    }

    const updatedBlocks = objective.blocks.map(block => ({
      ...block,
      tasks: block.tasks.map(task => {
        if (task.id === stepId) {
          return {
            ...task,
            microSteps: task.microSteps.map(ms => 
              ms.id === microStepId ? { ...ms, isCompleted: !ms.isCompleted } : ms
            )
          };
        }
        return task;
      })
    }));

    const allTasks = flattenWorkflow(updatedBlocks);
    const completedTasks = allTasks.filter(t => t.status === 'Validé').length;
    const totalTasks = allTasks.length;
    
    let newStatus = objective.status;
    if (newStatus === 'Nouveau' && completedTasks > 0) {
      newStatus = 'En cours';
    }

    // AUTO-COMPLETION / VALIDATION
    if (totalTasks > 0 && completedTasks === totalTasks && newStatus !== 'Terminé' && newStatus !== 'En validation') {
      const hasValidationStep = allTasks.some(t => t.isValidationRequired || t.type === 'Validation');
      newStatus = hasValidationStep ? 'En validation' : 'Terminé';
    }

    const updatedObjective: Objective = { 
      ...objective, 
      blocks: updatedBlocks,
      workflow: allTasks,
      status: newStatus
    };

    set((state) => ({
      objectives: state.objectives.map((o) => (o.id === objectiveId ? updatedObjective : o))
    }));
    try {
      await api.put(`/tasks/${objectiveId}`, updatedObjective);
      return true;
    } catch (err) {
      console.error('Rollback toggleMicroStep:', err);
      set((state) => ({
        objectives: state.objectives.map((o) => (o.id === objectiveId ? objective : o))
      }));
      return false;
    }
  },

  setStepBlocking: async (objectiveId, stepId, reason, comment) => {
    const state = get();
    const objective = state.objectives.find((o) => o.id === objectiveId);
    if (!objective) return false;

    if (isObjectiveLockedTerminal(objective.status)) {
      state.showToast({
        message: `Action impossible : une tâche au statut « ${objective.status} » est verrouillée définitivement.`,
        type: 'error',
        durationMs: 6000
      });
      return false;
    }

    const existingStep = flattenWorkflow(objective.blocks).find((s) => s.id === stepId);
    const nextStepStatus = (reason ? 'Bloqué' : 'En traitement') as StepStatus;
    if (existingStep) {
      const stepCheck = canTransitionStepStatus(existingStep.status, nextStepStatus);
      if (!stepCheck.allowed) {
        state.showToast({
          message: stepCheck.error || 'Action impossible : cette étape est verrouillée.',
          type: 'error',
          durationMs: 6000
        });
        return false;
      }
    }

    const updatedBlocks = objective.blocks.map(block => ({
      ...block,
      tasks: block.tasks.map(task => {
        if (task.id === stepId) {
          return {
            ...task,
            status: nextStepStatus,
            blockingReason: reason || undefined,
            blockingComment: comment
          };
        }
        return task;
      })
    }));

    const nextObjectiveStatus: ObjectiveStatus =
      reason && canTransitionObjectiveStatus(objective.status, 'Bloqué').allowed
        ? 'Bloqué'
        : objective.status;

    const updatedObjective = { 
      ...objective, 
      blocks: updatedBlocks,
      workflow: flattenWorkflow(updatedBlocks),
      status: nextObjectiveStatus
    };
    
    set((state) => ({
      objectives: state.objectives.map((o) => (o.id === objectiveId ? updatedObjective : o))
    }));
    try {
      await api.put(`/tasks/${objectiveId}`, updatedObjective);
      return true;
    } catch (err) {
      console.error('Rollback setStepBlocking:', err);
      set((state) => ({
        objectives: state.objectives.map((o) => (o.id === objectiveId ? objective : o))
      }));
      get().showToast({
        message: err instanceof Error ? err.message : 'Modification refusée par le serveur.',
        type: 'error',
        durationMs: 6000
      });
      return false;
    }
  },

  pauseStepForThirdParty: async (objectiveId, stepId, thirdParty, comment) => {
    const state = get();
    const objective = state.objectives.find((o) => o.id === objectiveId);
    if (!objective) return false;

    if (isObjectiveLockedTerminal(objective.status)) {
      state.showToast({
        message: `Action impossible : une tâche au statut « ${objective.status} » est verrouillée définitivement.`,
        type: 'error',
        durationMs: 6000
      });
      return false;
    }

    const existingStep = flattenWorkflow(objective.blocks).find((s) => s.id === stepId);
    if (!existingStep) return false;

    const stepCheck = canTransitionStepStatus(existingStep.status, 'En attente tiers');
    if (!stepCheck.allowed) {
      state.showToast({
        message: stepCheck.error || 'Action impossible : cette étape est verrouillée.',
        type: 'error',
        durationMs: 6000
      });
      return false;
    }

    const nowIso = new Date().toISOString();
    const updatedBlocks = objective.blocks.map((block) => ({
      ...block,
      tasks: block.tasks.map((task) =>
        task.id === stepId
          ? {
              ...task,
              status: 'En attente tiers' as StepStatus,
              waitingThirdParty: thirdParty,
              slaPausedAt: task.slaPausedAt || nowIso,
              blockingComment: comment || task.blockingComment
            }
          : task
      )
    }));

    const nextObjectiveStatus: ObjectiveStatus =
      objective.status === 'Nouveau' ? 'En cours' : objective.status;

    const updatedObjective: Objective = {
      ...objective,
      blocks: updatedBlocks,
      workflow: flattenWorkflow(updatedBlocks),
      status: nextObjectiveStatus,
      auditLog: [
        ...(objective.auditLog || []),
        {
          id: `log_pause_${Date.now()}`,
          timestamp: nowIso,
          userId: state.currentUser?.id || 'system',
          userName: state.currentUser?.name || 'Système',
          action: 'SLA_PAUSE_TIERS',
          details: `Chrono SLA suspendu sur « ${existingStep.title} » (En attente tiers : ${thirdParty})${comment ? ` — ${comment}` : ''}`
        }
      ]
    };

    const risk = calculateObjectiveRisk(updatedObjective);
    updatedObjective.riskScore = risk.score;
    updatedObjective.riskLevel = risk.level;

    set((s) => ({
      objectives: s.objectives.map((o) => (o.id === objectiveId ? updatedObjective : o))
    }));
    try {
      await api.put(`/tasks/${objectiveId}`, updatedObjective);
      state.showToast({
        message: `Décompte SLA suspendu — En attente tiers (${thirdParty})`,
        type: 'info'
      });
      return true;
    } catch (err) {
      console.error('Rollback pauseStepForThirdParty:', err);
      set((s) => ({
        objectives: s.objectives.map((o) => (o.id === objectiveId ? objective : o))
      }));
      get().showToast({
        message: err instanceof Error ? err.message : 'Suspension SLA refusée par le serveur.',
        type: 'error',
        durationMs: 6000
      });
      return false;
    }
  },

  resumeStepFromThirdParty: async (objectiveId, stepId) => {
    const state = get();
    const objective = state.objectives.find((o) => o.id === objectiveId);
    if (!objective) return false;

    if (isObjectiveLockedTerminal(objective.status)) return false;

    const existingStep = flattenWorkflow(objective.blocks).find((s) => s.id === stepId);
    if (!existingStep || existingStep.status !== 'En attente tiers') return false;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const pausedAtMs = existingStep.slaPausedAt ? new Date(existingStep.slaPausedAt).getTime() : nowMs;
    const pauseDeltaMs = Number.isFinite(pausedAtMs) ? Math.max(0, nowMs - pausedAtMs) : 0;

    const updatedBlocks = objective.blocks.map((block) => ({
      ...block,
      tasks: block.tasks.map((task) => {
        if (task.id !== stepId) return task;
        const origDueMs = task.dueDate ? new Date(task.dueDate).getTime() : NaN;
        const extendedDueDate = Number.isFinite(origDueMs)
          ? new Date(origDueMs + pauseDeltaMs).toISOString()
          : task.dueDate;
        return {
          ...task,
          status: 'En traitement' as StepStatus,
          slaPausedAt: undefined,
          waitingThirdParty: undefined,
          slaPausedTotalMs: (task.slaPausedTotalMs || 0) + pauseDeltaMs,
          dueDate: extendedDueDate
        };
      })
    }));

    const updatedObjective: Objective = {
      ...objective,
      blocks: updatedBlocks,
      workflow: flattenWorkflow(updatedBlocks),
      auditLog: [
        ...(objective.auditLog || []),
        {
          id: `log_resume_${nowMs}`,
          timestamp: nowIso,
          userId: state.currentUser?.id || 'system',
          userName: state.currentUser?.name || 'Système',
          action: 'SLA_REPRISE',
          details: `Reprise du chrono SLA sur « ${existingStep.title} » (échéance décalée de ${Math.round(pauseDeltaMs / 60_000)} min)`
        }
      ]
    };

    const risk = calculateObjectiveRisk(updatedObjective);
    updatedObjective.riskScore = risk.score;
    updatedObjective.riskLevel = risk.level;

    set((s) => ({
      objectives: s.objectives.map((o) => (o.id === objectiveId ? updatedObjective : o))
    }));
    try {
      await api.put(`/tasks/${objectiveId}`, updatedObjective);
      state.showToast({
        message: 'Décompte SLA repris (échéance ajustée automatiquement)',
        type: 'success'
      });
      return true;
    } catch (err) {
      console.error('Rollback resumeStepFromThirdParty:', err);
      set((s) => ({
        objectives: s.objectives.map((o) => (o.id === objectiveId ? objective : o))
      }));
      return false;
    }
  },

  logStepTime: async (objectiveId, stepId, minutes) => {
    const objective = get().objectives.find((o) => o.id === objectiveId);
    if (!objective) return;

    const updatedBlocks = objective.blocks.map(block => ({
      ...block,
      tasks: block.tasks.map(task => {
        if (task.id === stepId) {
          return { ...task, timeSpentMinutes: (task.timeSpentMinutes || 0) + minutes };
        }
        return task;
      })
    }));

    const allTasks = flattenWorkflow(updatedBlocks);
    const totalMinutes = allTasks.reduce((acc, s) => acc + (s.timeSpentMinutes || 0), 0);

    const updatedObjective = { 
      ...objective, 
      blocks: updatedBlocks,
      workflow: allTasks,
      totalTimeSpentMinutes: totalMinutes
    };

    set((state) => ({
      objectives: state.objectives.map((o) => (o.id === objectiveId ? updatedObjective : o))
    }));
    await api.put(`/tasks/${objectiveId}`, updatedObjective).catch(console.error);
  },

  updateWorkflowStep: async (taskId, stepId, updates) => {
    const state = get();
    const objective = state.objectives.find((o) => o.id === taskId);
    if (!objective) return false;

    if (isObjectiveLockedTerminal(objective.status)) {
      state.showToast({
        message: `Action impossible : une tâche au statut « ${objective.status} » est verrouillée définitivement.`,
        type: 'error',
        durationMs: 6000
      });
      return false;
    }

    const existingStep = flattenWorkflow(objective.blocks).find((s) => s.id === stepId);
    if (existingStep && updates.status) {
      const stepCheck = canTransitionStepStatus(existingStep.status, updates.status);
      if (!stepCheck.allowed) {
        state.showToast({
          message: stepCheck.error || 'Action impossible : une étape engagée ne peut pas revenir à un état antérieur.',
          type: 'error',
          durationMs: 6000
        });
        return false;
      }
    }

    const updatedBlocks = objective.blocks.map((block) => ({
      ...block,
      tasks: block.tasks.map((task) => {
        if (task.id !== stepId) return task;
        // Finalize any active third-party SLA pause if moving directly to Fait/Validé
        const nextTask = { ...task, ...updates };
        if (task.status === 'En attente tiers' && updates.status && updates.status !== 'En attente tiers') {
          const pausedAtMs = task.slaPausedAt ? new Date(task.slaPausedAt).getTime() : Date.now();
          const delta = Number.isFinite(pausedAtMs) ? Math.max(0, Date.now() - pausedAtMs) : 0;
          nextTask.slaPausedTotalMs = (task.slaPausedTotalMs || 0) + delta;
          nextTask.slaPausedAt = undefined;
          nextTask.waitingThirdParty = undefined;
        }
        return nextTask;
      })
    }));

    const allTasks = flattenWorkflow(updatedBlocks);
    const completedTasks = allTasks.filter(t => t.status === 'Validé').length;
    const totalTasks = allTasks.length;

    let newStatus = objective.status;
    if (newStatus === 'Nouveau' && (updates.status === 'En traitement' || updates.status === 'Validé' || updates.status === 'Fait' || updates.status === 'Bloqué')) {
      newStatus = 'En cours';
    }

    // AUTO-COMPLETION / VALIDATION (strictly forward-only)
    const hasPendingValidation = allTasks.some(t => t.status === 'Fait' || t.status === 'Bloqué');
    if (hasPendingValidation && canTransitionObjectiveStatus(newStatus, 'En validation').allowed && newStatus !== 'Terminé' && newStatus !== 'Annulé') {
      newStatus = 'En validation';
    }

    if (totalTasks > 0 && completedTasks === totalTasks && newStatus !== 'Terminé') {
      const hasValidationStep = allTasks.some(t => t.isValidationRequired || t.type === 'Validation');
      const candidate: ObjectiveStatus = hasValidationStep ? 'En validation' : 'Terminé';
      if (canTransitionObjectiveStatus(newStatus, candidate).allowed) {
        newStatus = candidate;
      }
    }

    const updatedObjective: Objective = { 
      ...objective, 
      blocks: updatedBlocks,
      workflow: allTasks,
      status: newStatus
    };

    set((state) => ({
      objectives: state.objectives.map((o) => (o.id === taskId ? updatedObjective : o))
    }));
    try {
      await api.put(`/tasks/${taskId}`, updatedObjective);
      return true;
    } catch (err) {
      console.error('Rollback updateWorkflowStep:', err);
      set((state) => ({
        objectives: state.objectives.map((o) => (o.id === taskId ? objective : o))
      }));
      get().showToast({
        message: err instanceof Error ? err.message : 'Transition refusée par le serveur.',
        type: 'error',
        durationMs: 6000
      });
      return false;
    }
  },

  deleteObjective: async (taskId) => {
    const state = get();
    const oldObjective = state.objectives.find(o => o.id === taskId);

    // Optimistic removal
    set((state) => ({
      objectives: state.objectives.filter((o) => o.id !== taskId)
    }));
    try {
      await api.delete(`/tasks/${taskId}`);
    } catch (err) {
      // Rollback on failure
      console.error('Rollback deleteObjective:', err);
      if (oldObjective) {
        set((state) => ({
          objectives: [...state.objectives, oldObjective]
        }));
      }
    }
  },

  cancelObjective: async (taskId) => {
    const state = get();
    const objective = state.objectives.find(o => o.id === taskId);
    if (!objective) return false;

    const check = canTransitionObjectiveStatus(objective.status, 'Annulé');
    if (!check.allowed) {
      state.showToast({
        message: check.error || 'Action impossible : cette tâche est déjà verrouillée.',
        type: 'error',
        durationMs: 6000
      });
      return false;
    }

    const updatedObjective = { 
      ...objective, 
      status: 'Annulé' as ObjectiveStatus,
      auditLog: [...objective.auditLog, {
        id: `log_cancel_${Date.now()}`,
        timestamp: new Date().toISOString(),
        userId: state.currentUser?.id || 'system',
        userName: state.currentUser?.name || 'Système',
        action: 'ANNULATION',
        details: `Opération annulée`
      }]
    };

    set((state) => ({
      objectives: state.objectives.map((o) => (o.id === taskId ? updatedObjective : o))
    }));
    try {
      await api.put(`/tasks/${taskId}`, updatedObjective);
      return true;
    } catch (err) {
      console.error('Rollback cancelObjective:', err);
      set((state) => ({
        objectives: state.objectives.map((o) => (o.id === taskId ? objective : o))
      }));
      get().showToast({
        message: err instanceof Error ? err.message : 'Annulation refusée par le serveur.',
        type: 'error',
        durationMs: 6000
      });
      return false;
    }
  },

  addComment: async (taskId, content, stepId) => {
    const state = get();
    const objective = state.objectives.find(o => o.id === taskId);
    if (!objective) return;

    const newComment = {
      id: `comm_${Date.now()}`,
      taskId,
      userId: state.currentUser?.id || 'system',
      content,
      createdAt: new Date().toISOString(),
      stepId
    };

    const updatedObjective = {
      ...objective,
      comments: [...(objective.comments || []), newComment],
      auditLog: [...(objective.auditLog || []), {
        id: `log_comm_${Date.now()}`,
        timestamp: new Date().toISOString(),
        userId: state.currentUser?.id || 'system',
        userName: state.currentUser?.name || 'Système',
        action: 'COMMENTAIRE',
        details: `Nouveau commentaire ${stepId ? 'sur une étape' : 'global'}`
      }]
    };

    set((state) => ({
      objectives: state.objectives.map(o => o.id === taskId ? updatedObjective : o)
    }));
    await api.put(`/tasks/${taskId}`, updatedObjective).catch(console.error);

    // Si c'est un commentaire sur une étape, on peut aussi déclencher une notification
    if (stepId) {
      const step = objective.workflow.find(s => s.id === stepId);
      if (step) {
        // Notification logic here if needed
      }
    }
  },

  recalculateRisks: () => {
    set((state) => ({
      objectives: state.objectives.map((obj) => {
        const risk = calculateObjectiveRisk(obj);
        return { ...obj, riskScore: risk.score, riskLevel: risk.level };
      })
    }));
  }
});
