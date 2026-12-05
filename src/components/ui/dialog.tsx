'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './primitives';

export function Dialog({ open, close, title, children }: {
  open: boolean; close: () => void; title: string; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const node = dialog.current;
    if (open && node && !node.open) {
      node.showModal();
      node.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
    }
    if (!open && node?.open) node.close();
  }, [open]);

  return <dialog className="ui-dialog" ref={dialog} aria-labelledby={heading}
    onCancel={(event) => { event.preventDefault(); close(); }}>
    <div className="panel-heading">
      <h2 className="section-title" id={heading}>{title}</h2>
      <Button className="btn-icon" onClick={close} aria-label="Close dialog"><X size={16} aria-hidden /></Button>
    </div>
    {open && children}
  </dialog>;
}

export function Confirm({ open, cancel, title, children, action, busy, confirm }: {
  open: boolean; cancel: () => void; title: string; children: ReactNode;
  action: string; busy: boolean; confirm: () => void;
}) {
  return <Dialog open={open} close={() => { if (!busy) cancel(); }} title={title}>
    <div className="space-y-4 p-4">
      <p className="text-gray-500">{children}</p>
      <div className="flex justify-end gap-2">
        <Button disabled={busy} onClick={cancel}>Cancel</Button>
        <Button tone="danger" disabled={busy} onClick={confirm}>{busy ? 'Working…' : action}</Button>
      </div>
    </div>
  </Dialog>;
}

export function Credential({ secret, label, done }: { secret: string; label: string; done: () => void }) {
  const [message, setMessage] = useState('');
  return <Dialog open close={done} title={label}>
    <div className="space-y-4 p-4">
      <p className="text-gray-500">Copy this credential now. Relay displays it only once.</p>
      <code className="block break-all rounded border bg-gray-50 p-3 text-xs" data-credential>{secret}</code>
      <div className="flex flex-wrap items-center gap-2">
        <Button tone="primary" onClick={async () => {
          try { await navigator.clipboard.writeText(secret); setMessage('Copied to clipboard.'); }
          catch { setMessage('Clipboard unavailable. Select the credential to copy it.'); }
        }}>Copy credential</Button>
        <Button onClick={done}>Done</Button>
      </div>
      <p role="status" className="meta">{message}</p>
    </div>
  </Dialog>;
}
