import React, { useState, useEffect } from 'react';
import { Search, CornerDownLeft } from 'lucide-react';
import { useStore } from '../store/useStore';
import { useNavigate } from 'react-router-dom';

export function GlobalSearch() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const { objectives, users, currentUser, hasPermission } = useStore();
  const navigate = useNavigate();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const [prevQuery, setPrevQuery] = useState(query);
  if (query !== prevQuery) {
    setPrevQuery(query);
    setSelectedIndex(0);
  }

  const allItems = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const pages = [
      { name: 'Tableau de bord', path: '/', show: hasPermission(currentUser, 'modules.dashboard') },
      { name: 'Opérations (Tâches)', path: '/tasks', show: hasPermission(currentUser, 'modules.tasks') },
      { name: 'Flux Kanban', path: '/kanban', show: hasPermission(currentUser, 'modules.kanban') },
      { name: 'Calendrier des échéances', path: '/calendar', show: hasPermission(currentUser, 'modules.calendar') },
      { name: 'Analyses & Comparaisons', path: '/analysis', show: hasPermission(currentUser, 'modules.analysis') },
      { name: 'Paramètres du système', path: '/settings', show: hasPermission(currentUser, 'modules.admin') },
      { name: 'Mon profil', path: '/profile', show: true }
    ].filter((p) => p.show && p.name.toLowerCase().includes(q));

    const objs = (objectives || [])
      .filter((o) => o.title.toLowerCase().includes(q) || (o.description || '').toLowerCase().includes(q))
      .slice(0, 6);

    const usrs = (users || [])
      .filter((u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
      .slice(0, 5);

    return [
      ...pages.map((p) => ({ type: 'page' as const, label: p.name, value: p.path })),
      ...objs.map((o) => ({ type: 'task' as const, label: o.title, value: `/tasks?taskId=${o.id}` })),
      ...usrs.map((u) => ({ type: 'user' as const, label: u.name, value: '/profile' }))
    ];
  }, [query, objectives, users, currentUser, hasPermission]);

  useEffect(() => {
    if (!isOpen || allItems.length === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % allItems.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + allItems.length) % allItems.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (allItems[selectedIndex]) {
          navigate(allItems[selectedIndex].value);
          setIsOpen(false);
          setQuery('');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedIndex, allItems, navigate]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recherche rapide PUMA"
      className="fixed inset-0 z-[90] flex items-start justify-center bg-black/45 px-4 pt-[14vh] backdrop-blur-md animate-in fade-in duration-150 dark:bg-black/65"
      onClick={(e) => {
        if (e.target === e.currentTarget) setIsOpen(false);
      }}
    >
      <div className="liquid-glass-strong relative w-full max-w-xl overflow-hidden rounded-2xl animate-in zoom-in-95 duration-150">
        <div className="flex items-center gap-3 border-b border-[var(--surface-hairline)] px-4 py-3.5">
          <Search className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher une page, une opération, un collaborateur…"
            aria-label="Rechercher dans PUMA"
            className="w-full border-none bg-transparent text-sm text-slate-50 placeholder:text-slate-400 focus:outline-none sm:text-base"
            autoFocus
          />
          <kbd className="select-none rounded-md border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-[340px] space-y-1 overflow-y-auto p-2 custom-scrollbar">
          {allItems.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              Aucun résultat pour « {query} »
            </div>
          ) : (
            allItems.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={`${item.type}-${item.value}-${idx}`}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    navigate(item.value);
                    setIsOpen(false);
                    setQuery('');
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors ${
                    isSelected
                      ? 'bg-emerald-500/14 text-emerald-700 ring-1 ring-emerald-500/25 dark:text-emerald-300'
                      : 'text-slate-200 hover:bg-[var(--surface-subtle)] hover:text-slate-50'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        item.type === 'page'
                          ? 'bg-blue-500/12 text-blue-600 dark:text-blue-300'
                          : item.type === 'task'
                            ? 'bg-violet-500/12 text-violet-600 dark:text-violet-300'
                            : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {item.type === 'page' ? 'Page' : item.type === 'task' ? 'Opération' : 'Membre'}
                    </span>
                    <span className="truncate font-medium">{item.label}</span>
                  </div>
                  {isSelected && (
                    <span className="flex shrink-0 items-center gap-1 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                      <CornerDownLeft className="h-3.5 w-3.5" aria-hidden="true" /> Ouvrir
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-4 py-2.5 text-[11px] text-slate-400">
          <span>Flèches ↑↓ et Entrée pour naviguer</span>
          <span>Ctrl + K pour ouvrir / fermer</span>
        </div>
      </div>
    </div>
  );
}
