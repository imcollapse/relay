'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from './primitives';

export function Code({ name, source }: { name: string; source: string }) {
  const [state, setState] = useState('');
  const parts = source.split(/("[^"\n]*"|'[^'\n]*'|\b(?:curl|const|import|from|await|fetch|process|Bearer)\b|--[\w-]+)/g);
  return <div className="code-block panel">
    <div className="panel-heading py-1.5">
      <span className="eyebrow">{name}</span>
      <Button className="btn-icon" title="Copy example" aria-label="Copy example"
        onClick={async () => {
          try { await navigator.clipboard.writeText(source); setState('Copied'); }
          catch { setState('Clipboard unavailable'); }
        }}>{state === 'Copied' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}</Button>
      <span role="status" className="sr-only">{state}</span>
    </div>
    <pre tabIndex={0}><code>{parts.map((part, index) => index % 2
      ? <span key={index} className={part.startsWith('"') || part.startsWith("'") ? 'code-string' : 'code-keyword'}>{part}</span>
      : part)}</code></pre>
  </div>;
}
