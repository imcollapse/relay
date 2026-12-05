'use client';

import { useEffect, useRef, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

const modes = [['system', 'System', Monitor], ['light', 'Light', Sun], ['dark', 'Dark', Moon]] as const;
type Mode = typeof modes[number][0];

export function ThemeSwitcher() {
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>('system');
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const read = () => {
      const current = document.documentElement.dataset.theme;
      setMode(current === 'light' || current === 'dark' ? current : 'system');
    };
    const sync = (event: StorageEvent) => {
      if (event.key !== 'relay-theme' && event.key !== null) return;
      if (event.newValue === 'light' || event.newValue === 'dark') document.documentElement.dataset.theme = event.newValue;
      else delete document.documentElement.dataset.theme;
      read();
    };
    read();
    setReady(true);
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function choose(next: Mode) {
    if (next === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    try { localStorage.setItem('relay-theme', next); } catch {}
    setMode(next);
    if (menu.current) menu.current.open = false;
    menu.current?.querySelector('summary')?.focus();
  }

  return (
    <details ref={menu} className="disclosure" onKeyDown={(event) => {
      if (event.key === 'Escape' && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector('summary')?.focus();
      }
    }}>
      <summary className="btn btn-icon" title="Change theme" aria-label="Change theme"><Sun size={16} aria-hidden /></summary>
      <div className="popup" role="group" aria-label="Color theme">
        {modes.map(([value, label, Icon]) => (
          <button type="button" key={value} disabled={!ready} aria-pressed={mode === value} onClick={() => choose(value)}>
            <Icon size={16} aria-hidden /> {label}{mode === value && <span className="ml-auto" aria-hidden>✓</span>}
          </button>
        ))}
      </div>
    </details>
  );
}
