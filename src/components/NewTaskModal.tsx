import React, { useState } from 'react';
import { useStore } from '../store/useStore';
import { Objective, Priority, ObjectiveType, ObjectiveStatus, HealthStatus } from '../types';
import { Users, DollarSign, Info, Settings2, Zap } from 'lucide-react';
import { useForm, FormProvider, Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { motion, AnimatePresence } from 'framer-motion';

import { TaskGeneralInfo } from './task-form/TaskGeneralInfo';
import { TaskOrganization } from './task-form/TaskOrganization';
import { TaskFinancials } from './task-form/TaskFinancials';
import { TaskExtraData } from './task-form/TaskExtraData';
import { getVisibleSites } from '../lib/scope';
import { Drawer } from './ui/Drawer';
import { Button } from './ui/button';

const objectiveSchema = z
  .object({
    title: z.string().min(1, 'Le titre est requis'),
    description: z.string().min(1, 'La description est requise'),
    objectiveType: z.string().min(1, 'Le type d\'opération est requis'),
    siteId: z.string().min(1, 'Le site est requis'),
    department: z.string().min(1, 'Le département est requis'),
    assigneeId: z.string().min(1, 'Le porteur de l\'opération est requis'),
    managerId: z.string().min(1, 'Le donneur d\'ordre est requis'),
    priority: z.enum(['Faible', 'Normale', 'Haute', 'Urgent']),
    startDate: z.string().min(1, 'La date de début est requise'),
    dueDate: z.string().min(1, 'La date limite est requise'),
    supplierName: z.string().optional(),
    quoteNumber: z.string().optional(),
    quoteAmount: z.string().optional(),
    currency: z.string(),
    internalReference: z.string().optional(),
    initialComment: z.string().optional()
  })
  .refine((data) => new Date(data.dueDate) >= new Date(data.startDate), {
    message: "La date d'échéance doit être postérieure ou égale à la date de début",
    path: ['dueDate']
  });

type ObjectiveFormValues = z.infer<typeof objectiveSchema>;

interface NewTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultStatus?: ObjectiveStatus;
  defaultDueDate?: string;
}

const TABS = [
  { id: 'general', label: 'Informations', icon: Info, color: 'text-emerald-400' },
  { id: 'organization', label: 'Ressources', icon: Users, color: 'text-blue-400' },
  { id: 'financials', label: 'Finance', icon: DollarSign, color: 'text-amber-400' },
  { id: 'extras', label: 'Configuration', icon: Settings2, color: 'text-purple-400' }
] as const;

type TabId = (typeof TABS)[number]['id'];

const getInitialDates = () => {
  const now = new Date();
  const future = new Date(now.getTime() + 86400000 * 7);
  return {
    start: now.toISOString().split('T')[0],
    due: future.toISOString().split('T')[0]
  };
};

const generateId = (prefix: string) => `${prefix}${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;

export function NewTaskModal({ isOpen, onClose, defaultStatus = 'Nouveau', defaultDueDate }: NewTaskModalProps) {
  const { users, sites, workflowTemplates, addObjective, currentUser, getScope, showToast } = useStore();
  const [activeTab, setActiveTab] = useState<TabId>('general');

  const userScope = getScope(currentUser);
  const allowedSites = React.useMemo(() => getVisibleSites(sites, currentUser, userScope), [sites, currentUser, userScope]);
  const defaultSiteId = React.useMemo(() => {
    if (currentUser?.siteId && allowedSites.some((s) => s.id === currentUser.siteId)) {
      return currentUser.siteId;
    }
    return allowedSites[0]?.id || '';
  }, [currentUser, allowedSites]);

  const dates = getInitialDates();

  const methods = useForm<ObjectiveFormValues>({
    mode: 'onBlur',
    resolver: zodResolver(objectiveSchema) as unknown as Resolver<ObjectiveFormValues>,
    defaultValues: {
      title: '',
      description: '',
      objectiveType: 'Achat Standard',
      siteId: defaultSiteId,
      department: currentUser?.department || 'Achat',
      assigneeId: currentUser?.id || (users || [])[0]?.id || '',
      managerId: currentUser?.id || (users || [])[0]?.id || '',
      priority: 'Normale',
      startDate: dates.start,
      dueDate: defaultDueDate || dates.due,
      supplierName: '',
      quoteNumber: '',
      quoteAmount: '',
      currency: 'EUR',
      internalReference: '',
      initialComment: ''
    }
  });

  const { handleSubmit, reset, setValue, formState: { errors } } = methods;

  React.useEffect(() => {
    if (isOpen && defaultSiteId) {
      setValue('siteId', defaultSiteId);
    }
    if (isOpen && defaultDueDate) {
      setValue('dueDate', defaultDueDate);
    }
  }, [isOpen, defaultSiteId, defaultDueDate, setValue]);

  const [tags, setTags] = useState<string[]>([]);
  const [customFields, setCustomFields] = useState<{ key: string; value: string }[]>([]);

  if (!isOpen) return null;

  const onSubmit = (formData: ObjectiveFormValues) => {
    const customFieldsRecord: Record<string, string> = {};
    customFields.forEach((f) => {
      if (f.key.trim()) {
        customFieldsRecord[f.key.trim()] = f.value.trim();
      }
    });

    const newId = generateId('obj');

    const newObjective: Objective = {
      id: newId,
      title: formData.title,
      description: formData.description,
      type: formData.objectiveType as ObjectiveType,
      siteId: formData.siteId,
      department: formData.department,
      assigneeId: formData.assigneeId,
      managerId: formData.managerId,
      priority: formData.priority as Priority,
      status: defaultStatus,
      healthStatus: 'Stable' as HealthStatus,
      riskScore: 0,
      riskLevel: 'Faible',
      complexityScore: 'Simple',
      startDate: new Date(formData.startDate).toISOString(),
      dueDate: new Date(formData.dueDate).toISOString(),
      createdAt: new Date().toISOString(),
      blocks: [], 
      workflow: [], 
      supplierName: formData.supplierName || undefined,
      quoteNumber: formData.quoteNumber || undefined,
      quoteAmount: formData.quoteAmount ? parseFloat(formData.quoteAmount) : undefined,
      currency: formData.quoteAmount ? formData.currency : undefined,
      internalReference: formData.internalReference || undefined,
      tags: tags.length > 0 ? tags : undefined,
      initialComment: formData.initialComment || undefined,
      customFields: customFieldsRecord,
      comments: [],
      auditLog: [], 
      attachments: [],
      dependencies: []
    };

    addObjective(newObjective);
    showToast({
      message: `Opération « ${formData.title} » créée (${defaultStatus})`,
      type: 'success'
    });
    reset();
    setTags([]);
    setCustomFields([]);
    onClose();
  };

  const hasTabError = (tabId: TabId) => {
    if (tabId === 'general') return !!(errors.title || errors.description || errors.objectiveType || errors.startDate || errors.dueDate);
    if (tabId === 'organization') return !!(errors.siteId || errors.department || errors.assigneeId || errors.managerId);
    return false;
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={handleClose}
      size="xl"
      headerLeft={
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
          <Zap className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      title="Nouvelle opération industrielle"
      subtitle="Les étapes du modèle de workflow correspondant seront générées automatiquement"
      footer={
        <div className="flex items-center justify-end gap-3">
          <Button type="button" variant="ghost" onClick={handleClose}>
            Annuler
          </Button>
          <Button type="submit" form="new-objective-form">
            <Zap className="h-4 w-4" aria-hidden="true" />
            Lancer l'opération
          </Button>
        </div>
      }
      bodyClassName="flex flex-col p-0"
    >
      {/* Top Segmented Step Bar */}
      <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-6 py-3">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const hasError = hasTabError(tab.id);
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex min-h-[38px] items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-[var(--surface-glass-strong)] text-slate-50 shadow-sm'
                  : 'text-slate-400 hover:bg-[var(--surface-glass)] hover:text-slate-100'
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive ? tab.color : 'text-slate-400'}`} aria-hidden="true" />
              <span>{tab.label}</span>
              {hasError && <span className="h-2 w-2 rounded-full bg-red-500" />}
            </button>
          );
        })}
      </div>

      {/* Form Content Area */}
      <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
        <FormProvider {...methods}>
          <form id="new-objective-form" onSubmit={handleSubmit(onSubmit)}>
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.15 }}
              >
                {activeTab === 'general' && <TaskGeneralInfo />}
                {activeTab === 'organization' && (
                  <TaskOrganization sites={allowedSites} users={users} workflowTemplates={workflowTemplates} />
                )}
                {activeTab === 'financials' && <TaskFinancials />}
                {activeTab === 'extras' && (
                  <TaskExtraData
                    tags={tags}
                    setTags={setTags}
                    customFields={customFields}
                    setCustomFields={setCustomFields}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </form>
        </FormProvider>
      </div>
    </Drawer>
  );
}
