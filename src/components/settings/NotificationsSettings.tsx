import React, { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Check, Bell } from 'lucide-react';
import { useStore } from '../../store/useStore';

export function NotificationsSettings() {
  const { currentUser, updateSelfProfile } = useStore();

  const [notificationPrefs, setNotificationPrefs] = useState({
    email: currentUser?.notificationPreferences?.email ?? true,
    push: currentUser?.notificationPreferences?.push ?? true,
    taskAssigned: currentUser?.notificationPreferences?.taskAssigned ?? true,
    workflowStepCompleted: currentUser?.notificationPreferences?.workflowStepCompleted ?? true,
    validationRequired: currentUser?.notificationPreferences?.validationRequired ?? true,
    taskOverdue: currentUser?.notificationPreferences?.taskOverdue ?? true,
    newComment: currentUser?.notificationPreferences?.newComment ?? true,
    taskCompleted: currentUser?.notificationPreferences?.taskCompleted ?? true
  });

  const [isSavingPrefs, setIsSavingPrefs] = useState(false);
  const [savePrefsSuccess, setSavePrefsSuccess] = useState(false);

  const handleSaveNotificationPrefs = async () => {
    if (!currentUser) return;
    setIsSavingPrefs(true);
    const res = await updateSelfProfile({ notificationPreferences: notificationPrefs });
    setIsSavingPrefs(false);
    if (res.ok) {
      setSavePrefsSuccess(true);
      setTimeout(() => setSavePrefsSuccess(false), 3000);
    }
  };

  const eventRows: Array<{ key: keyof typeof notificationPrefs; label: string }> = [
    { key: 'taskAssigned', label: 'Nouvelle opération assignée' },
    { key: 'workflowStepCompleted', label: 'Étape de workflow terminée' },
    { key: 'validationRequired', label: 'Validation hiérarchique requise' },
    { key: 'taskOverdue', label: 'Opération en retard (alerte SLA)' },
    { key: 'newComment', label: 'Nouveau commentaire' },
    { key: 'taskCompleted', label: 'Opération clôturée' }
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
            <Bell className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <CardTitle className="text-lg">Préférences de notifications</CardTitle>
            <CardDescription>Choisissez comment et sur quels événements vous souhaitez être alerté.</CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Canaux de notification</h3>

          <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-2xl p-4">
            <div>
              <p className="text-sm font-medium text-slate-50">Notifications dans l’application</p>
              <p className="mt-0.5 text-xs text-slate-400">Alertes instantanées en temps réel dans la cloche du header</p>
            </div>
            <input
              type="checkbox"
              checked={notificationPrefs.push}
              onChange={(e) => setNotificationPrefs({ ...notificationPrefs, push: e.target.checked })}
              className="h-5 w-5 accent-emerald-600"
            />
          </label>

          <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-2xl p-4">
            <div>
              <p className="text-sm font-medium text-slate-50">Relais e-mail d’entreprise</p>
              <p className="mt-0.5 text-xs text-slate-400">Envoi automatique vers votre adresse professionnelle</p>
            </div>
            <input
              type="checkbox"
              checked={notificationPrefs.email}
              onChange={(e) => setNotificationPrefs({ ...notificationPrefs, email: e.target.checked })}
              className="h-5 w-5 accent-emerald-600"
            />
          </label>
        </div>

        <div className="space-y-2 border-t border-[var(--surface-hairline)] pt-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Événements déclencheurs</h3>
          <div className="divide-y divide-[var(--surface-hairline)] overflow-hidden rounded-2xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
            {eventRows.map((row) => (
              <label
                key={row.key}
                className="flex cursor-pointer items-center justify-between px-4 py-3.5 transition-colors hover:bg-[var(--surface-glass)]"
              >
                <span className="text-sm text-slate-200">{row.label}</span>
                <input
                  type="checkbox"
                  checked={notificationPrefs[row.key]}
                  onChange={(e) => setNotificationPrefs({ ...notificationPrefs, [row.key]: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button onClick={handleSaveNotificationPrefs} disabled={isSavingPrefs}>
            {isSavingPrefs ? (
              'Enregistrement…'
            ) : savePrefsSuccess ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                Préférences enregistrées
              </>
            ) : (
              'Enregistrer les préférences'
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
