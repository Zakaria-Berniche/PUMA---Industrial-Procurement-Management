import React, { useEffect, useState } from 'react';
import { Sun, Moon, Monitor, Check } from 'lucide-react';
import { useStore } from '../store/useStore';

type Theme = 'light' | 'dark' | 'system';

const getThemeKey = (userId?: string) => (userId ? `puma_theme_${userId}` : 'puma_theme_default');

const applyThemeToDOM = (t: Theme) => {
  const root = window.document.documentElement;
  root.classList.remove('light', 'dark');
  if (t === 'system') {
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    root.classList.add(systemTheme);
  } else {
    root.classList.add(t);
  }
};

export function ThemeToggle() {
  const currentUser = useStore((s) => s.currentUser);
  const updateSelfProfile = useStore((s) => s.updateSelfProfile);
  const themeKey = getThemeKey(currentUser?.id);

  const [prevThemeKey, setPrevThemeKey] = useState(themeKey);
  const [theme, setTheme] = useState<Theme>(() => {
    const saved =
      localStorage.getItem(getThemeKey(currentUser?.id)) || currentUser?.themePreference || localStorage.getItem('theme');
    return (saved as Theme) || 'dark';
  });

  const [isOpen, setIsOpen] = useState(false);

  if (themeKey !== prevThemeKey) {
    setPrevThemeKey(themeKey);
    const saved = localStorage.getItem(themeKey) || currentUser?.themePreference;
    if (saved && saved !== theme) {
      setTheme(saved as Theme);
    } else if (!saved && theme !== 'dark') {
      setTheme('dark');
    }
  }

  useEffect(() => {
    applyThemeToDOM(theme);
    localStorage.setItem(themeKey, theme);

    if (currentUser && currentUser.themePreference !== theme) {
      updateSelfProfile({ themePreference: theme }).catch(() => {});
    }

    if (theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const handleChange = () => applyThemeToDOM('system');
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
  }, [theme, themeKey, currentUser, updateSelfProfile]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (isOpen && !(e.target as Element).closest('.theme-toggle-container')) {
        setIsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('click', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  const options: { value: Theme; label: string; Icon: React.ElementType }[] = [
    { value: 'light', label: 'Clair', Icon: Sun },
    { value: 'dark', label: 'Sombre', Icon: Moon },
    { value: 'system', label: 'Système', Icon: Monitor }
  ];

  const CurrentIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  return (
    <div className="relative theme-toggle-container">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
        aria-label="Changer le thème"
        aria-expanded={isOpen}
        title={`Apparence : ${theme === 'light' ? 'Clair' : theme === 'dark' ? 'Sombre' : 'Système'}`}
      >
        <CurrentIcon className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          role="menu"
          className="liquid-glass-strong absolute right-0 mt-2 w-40 rounded-2xl p-1.5 z-50 animate-in fade-in slide-in-from-top-2 duration-150"
        >
          {options.map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              role="menuitem"
              onClick={() => {
                setTheme(value);
                setIsOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm transition-colors ${
                theme === value
                  ? 'bg-emerald-500/12 font-medium text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-300 hover:bg-[var(--surface-subtle)] hover:text-slate-50'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </span>
              {theme === value && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
