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
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-slate-300">Mots-clés (Entrée pour ajouter)</label>
        <div className="liquid-input flex min-h-[40px] flex-wrap items-center gap-1.5 rounded-xl p-1.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-lg border border-violet-500/25 bg-violet-500/12 px-2 py-0.5 text-xs font-medium text-violet-700"
            >
              {tag}
              <button
                type="button"
                onClick={() => removeTag(tag)}
                aria-label={`Supprimer le mot-clé ${tag}`}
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
            className="min-w-[120px] flex-1 border-none bg-transparent px-1.5 py-0.5 text-xs text-[var(--foreground)] outline-none placeholder:text-slate-400"
            placeholder="Ajouter un mot-clé…"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-slate-300">Note pour l’équipe</label>
        <textarea
          {...initialCommentReg}
          onBlur={(e) => {
            const res = normalizeDescription(e.target.value, inputGovernance);
            if (res.changed) setValue('initialComment', res.value, { shouldDirty: true });
            initialCommentReg.onBlur(e);
          }}
          rows={2}
          className="liquid-input w-full resize-none rounded-xl px-3 py-2 text-xs text-[var(--foreground)] placeholder:text-slate-400"
          placeholder="Instruction ou rappel pour le responsable…"
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-300">Informations libres</span>
          <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={addCustomField}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Ajouter
          </Button>
        </div>

        {customFields.length > 0 && (
          <div className="space-y-2">
            {customFields.map((field, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="text"
                  value={field.key}
                  onChange={(e) => updateCustomField(index, 'key', e.target.value)}
                  onBlur={(e) => {
                    const res = normalizeShortText(e.target.value, inputGovernance, { stripTrailingPeriod: true });
                    if (res.changed) updateCustomField(index, 'key', res.value);
                  }}
                  className="liquid-input h-9 flex-1 rounded-xl px-3 text-xs text-[var(--foreground)] placeholder:text-slate-400"
                  placeholder="Nom (ex. N° Conteneur)"
                />
                <input
                  type="text"
                  value={field.value}
                  onChange={(e) => updateCustomField(index, 'value', e.target.value)}
                  onBlur={(e) => {
                    const res = normalizeShortText(e.target.value, inputGovernance, { stripTrailingPeriod: false });
                    if (res.changed) updateCustomField(index, 'value', res.value);
                  }}
                  className="liquid-input h-9 flex-1 rounded-xl px-3 text-xs text-[var(--foreground)] placeholder:text-slate-400"
                  placeholder="Valeur"
                />
                <button
                  type="button"
                  onClick={() => removeCustomField(index)}
                  aria-label="Supprimer le champ"
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-500"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
