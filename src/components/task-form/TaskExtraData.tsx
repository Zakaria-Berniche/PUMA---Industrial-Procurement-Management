import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useFormContext } from 'react-hook-form';
import { useStore } from '../../store/useStore';
import { normalizeDescription, normalizeShortText } from '../../lib/textNormalization';
import { Button } from '../ui/button';

interface TaskExtraDataProps {
  tags: string[];
  setTags: React.Dispatch<React.SetStateAction<string[]>>;
  customFields: { key: string; value: string }[];
  setCustomFields: React.Dispatch<React.SetStateAction<{ key: string; value: string }[]>>;
}

export function TaskExtraData({ tags, setTags, customFields, setCustomFields }: TaskExtraDataProps) {
  const { register, setValue } = useFormContext();
  const inputGovernance = useStore((s) => s.inputGovernance);
  const [tagsInput, setTagsInput] = useState('');
  const initialCommentReg = register('initialComment');

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && tagsInput.trim()) {
      e.preventDefault();
      const cleanTag = normalizeShortText(tagsInput, inputGovernance, {
        stripTrailingPeriod: true,
        filterSpecialChars: true
      }).value;
      if (cleanTag && !tags.includes(cleanTag)) {
        setTags([...tags, cleanTag]);
      }
      setTagsInput('');
    }
  };

  const removeTag = (tagToRemove: string) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  const addCustomField = () => {
    setCustomFields([...customFields, { key: '', value: '' }]);
  };

  const updateCustomField = (index: number, field: 'key' | 'value', val: string) => {
    const newFields = [...customFields];
    newFields[index][field] = val;
    setCustomFields(newFields);
  };

  const removeCustomField = (index: number) => {
    setCustomFields(customFields.filter((_, i) => i !== index));
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-1 rounded-full bg-violet-500" />
          <h3 className="text-base font-semibold text-slate-50">Métadonnées & mots-clés</h3>
        </div>

        <div className="liquid-surface space-y-2 rounded-2xl p-5">
          <label className="text-xs font-semibold text-slate-300">Mots-clés (Entrée pour ajouter)</label>
          <div className="liquid-input flex min-h-[46px] flex-wrap items-center gap-2 rounded-xl p-2">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/25 bg-violet-500/12 px-2.5 py-1 text-xs font-medium text-violet-700"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => removeTag(tag)}
                  aria-label={`Supprimer le tag ${tag}`}
                  title="Supprimer le tag"
                  className="cursor-pointer rounded hover:text-red-500"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              onKeyDown={handleAddTag}
              className="min-w-[140px] flex-1 border-none bg-transparent py-1 text-sm text-slate-50 outline-none placeholder:text-slate-400"
              placeholder="Ajouter un mot-clé…"
            />
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-1 rounded-full bg-slate-400" />
          <h3 className="text-base font-semibold text-slate-50">Commentaire initial</h3>
        </div>

        <div className="liquid-surface rounded-2xl p-5">
          <textarea
            {...initialCommentReg}
            onBlur={(e) => {
              const res = normalizeDescription(e.target.value, inputGovernance);
              if (res.changed) setValue('initialComment', res.value, { shouldDirty: true });
              initialCommentReg.onBlur(e);
            }}
            rows={3}
            className="liquid-input w-full resize-none rounded-xl px-3.5 py-2.5 text-sm placeholder:text-slate-400"
            placeholder="Notes complémentaires pour l’équipe…"
          />
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-5 w-1 rounded-full bg-emerald-500" />
            <h3 className="text-base font-semibold text-slate-50">Champs personnalisés</h3>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={addCustomField}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter
          </Button>
        </div>

        {customFields.length > 0 ? (
          <div className="space-y-3">
            {customFields.map((field, index) => (
              <div key={index} className="liquid-surface flex items-center gap-3 rounded-2xl p-3.5">
                <input
                  type="text"
                  value={field.key}
                  onChange={(e) => updateCustomField(index, 'key', e.target.value)}
                  onBlur={(e) => {
                    const res = normalizeShortText(e.target.value, inputGovernance, { stripTrailingPeriod: true });
                    if (res.changed) updateCustomField(index, 'key', res.value);
                  }}
                  className="liquid-input min-h-[40px] flex-1 rounded-xl px-3.5 text-sm placeholder:text-slate-400"
                  placeholder="Clé (ex. N° Conteneur)"
                />
                <input
                  type="text"
                  value={field.value}
                  onChange={(e) => updateCustomField(index, 'value', e.target.value)}
                  onBlur={(e) => {
                    const res = normalizeShortText(e.target.value, inputGovernance, { stripTrailingPeriod: false });
                    if (res.changed) updateCustomField(index, 'value', res.value);
                  }}
                  className="liquid-input min-h-[40px] flex-1 rounded-xl px-3.5 text-sm placeholder:text-slate-400"
                  placeholder="Valeur"
                />
                <button
                  type="button"
                  onClick={() => removeCustomField(index)}
                  aria-label="Supprimer le champ"
                  title="Supprimer le champ"
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-500"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-7 text-center">
            <p className="text-xs font-medium text-slate-400">Aucun champ personnalisé défini</p>
          </div>
        )}
      </div>
    </div>
  );
}
