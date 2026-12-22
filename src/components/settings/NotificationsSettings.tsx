import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Check, Bell, Save, RefreshCw } from 'lucide-react';
import { useStore } from '../../store/useStore';

export function NotificationsSettings() {
  const { currentUser, updateSelfProfile, showToast } = useStore();

  const initialPrefs = useMemo(
    () => ({
      email: currentUser?.notificationPreferences?.email ?? true,
      push: currentUser?.notificationPreferences?.push ?? true,
      taskAssigned: currentUser?.notificationPreferences?.taskAssigned ?? true,
      workflowStepCompleted: currentUser?.notificationPreferences?.workflowStepCompleted ?? true,
      validationRequired: currentUser?.notificationPreferences?.validationRequired ?? true,
      taskOverdue: currentUser?.notificationPreferences?.taskOverdue ?? true,
      newComment: currentUser?.notificationPreferences?.newComment ?? true,
      taskCompleted: currentUser?.notificationPreferences?.taskCompleted ?? true
    }),
    [currentUser?.notificationPreferences]
  );

  const [notificationPrefs, setNotificationPrefs] = useState(initialPrefs);
  const [isSavingPrefs, setIsSavingPrefs] = useState(false);
  const [savePrefsSuccess, setSavePrefsSuccess] = useState(false);

  const isDirty = useMemo(
    () => JSON.stringify(notificationPrefs) !== JSON.stringify(initialPrefs),
    [notificationPrefs, initialPrefs]
  );

  const handleSaveNotificationPrefs = async () => {
    if (!currentUser) return;
    setIsSavingPrefs(true);
    const res = await updateSelfProfile({ notificationPreferences: notificationPrefs });
    setIsSavingPrefs(false);
    if (res.ok) {
      setSavePrefsSuccess(true);
      showToast({ message: 'Préférences de notifications enregistrées', type: 'success' });
      setTimeout(() => setSavePrefsSuccess(false), 3000);
    }
  };

  const eventRows: Array<{ key: keyof typeof notificationPrefs; label: string; desc: string }> = [
    { key: 'taskAssigned', label: 'Nouvelle opération assignée', desc: 'Alerte immédiate lorsqu’un dossier vous est confié' },
    { key: 'workflowStepCompleted', label: 'Étape de workflow terminée', desc: 'Progression d’un jalon sur une opération que vous suivez' },
    { key: 'validationRequired', label: 'Validation hiérarchique requise', desc: 'Demande d’approbation bloquante en attente de votre visa' },
    { key: 'taskOverdue', label: 'Opération en retard (alerte SLA)', desc: 'Notification prioritaire dès franchissement de l’échéance' },
    { key: 'newComment', label: 'Nouveau commentaire', desc: 'Mention ou observation ajoutée sur le fil d’une fiche' },
    { key: 'taskCompleted', label: 'Opération clôturée', desc: 'Confirmation finale lorsqu’une opération atteint Terminé' }
  ];

  return (
    <div className="space-y-4">
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <Bell className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[var(--foreground)]">Notifications & règles d’alerting</h2>
              {isDirty && (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                  Modifié
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">Canaux temps réel et déclencheurs d’alertes métier</p>
          </div>
        </div>

        <Button onClick={handleSaveNotificationPrefs} size="sm" disabled={isSavingPrefs || !isDirty}>
          {isSavingPrefs ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : savePrefsSuccess ? (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {savePrefsSuccess ? 'Enregistré' : 'Enregistrer'}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-5">
          <CardHeader className="pb-4">
            <CardTitle className="text-base">Canaux de diffusion</CardTitle>
            <CardDescription className="text-xs">Mode de réception des alertes système et SLA</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <label className="liquid-surface flex cursor-pointer items-center justify-between gap-4 rounded-2xl p-4">
              <div>
                <p className="text-sm font-medium text-slate-50">Notifications dans l’application</p>
                <p className="mt-0.5 text-xs text-slate-400">Alertes instantanées temps réel dans la cloche du header</p>
              </div>
              <input
                type="checkbox"
                checked={notificationPrefs.push}
                onChange={(e) => setNotificationPrefs({ ...notificationPrefs, push: e.target.checked })}
                className="h-5 w-5 shrink-0 accent-emerald-600"
              />
            </label>

            <label className="liquid-surface flex cursor-pointer items-center justify-between gap-4 rounded-2xl p-4">
              <div>
                <p className="text-sm font-medium text-slate-50">Relais e-mail d’entreprise</p>
                <p className="mt-0.5 text-xs text-slate-400">Envoi automatique via le serveur SMTP central</p>
              </div>
              <input
                type="checkbox"
                checked={notificationPrefs.email}
                onChange={(e) => setNotificationPrefs({ ...notificationPrefs, email: e.target.checked })}
                className="h-5 w-5 shrink-0 accent-emerald-600"
              />
            </label>
          </CardContent>
        </Card>

        <Card className="xl:col-span-7">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-4">
            <div>
              <CardTitle className="text-base">Événements déclencheurs</CardTitle>
              <CardDescription className="text-xs">Sélectionnez les alertes pertinentes pour votre suivi</CardDescription>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-[11px]"
                onClick={() =>
                  setNotificationPrefs((p) => ({
                    ...p,
                    taskAssigned: true,
                    workflowStepCompleted: true,
                    validationRequired: true,
                    taskOverdue: true,
                    newComment: true,
                    taskCompleted: true
                  }))
                }
              >
                Tout activer
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2.5 text-[11px]"
                onClick={() =>
                  setNotificationPrefs((p) => ({
                    ...p,
                    taskAssigned: true,
                    workflowStepCompleted: false,
                    validationRequired: true,
                    taskOverdue: true,
                    newComment: false,
                    taskCompleted: false
                  }))
                }
              >
                Essentiel SLA
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-[var(--surface-hairline)] overflow-hidden rounded-2xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
              {eventRows.map((row) => (
                <label
                  key={row.key}
                  className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-[var(--surface-glass)]"
                >
                  <div>
                    <span className="block text-sm font-medium text-slate-100">{row.label}</span>
                    <span className="text-xs text-slate-400">{row.desc}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={notificationPrefs[row.key]}
                    onChange={(e) => setNotificationPrefs({ ...notificationPrefs, [row.key]: e.target.checked })}
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                </label>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
