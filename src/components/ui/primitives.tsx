import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { clsx } from 'clsx';

export function Button({ className, tone, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'danger';
}) {
  return <button type="button" className={clsx('btn', tone && `btn-${tone}`, className)} {...props} />;
}

export function Badge({ children, tone }: { children: ReactNode; tone?: 'success' | 'error' | 'warning' | 'info' }) {
  return <span className={clsx('badge', tone && `badge-${tone}`)}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Skeleton({ label }: { label: string }) {
  return <div className="panel space-y-4 p-4" role="status"><span className="sr-only">{label}</span>
    <div className="skeleton w-2/5" /><div className="skeleton w-4/5" />
  </div>;
}

export function Table({ label, columns, children }: { label: string; columns: string[]; children: ReactNode }) {
  return <div className="data-region" role="region" tabIndex={0} aria-label={label}>
    <table className="w-full"><thead><tr>{columns.map((column) => <th scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  return <span className="tooltip-anchor">{children}<span aria-hidden className="tooltip-label">{text}</span></span>;
}

export function Toast({ message, dismiss }: { message: string; dismiss: () => void }) {
  return message ? <div className="toast">
    <span role="status">{message}</span>
    <Button className="btn-icon" aria-label="Dismiss notification" onClick={dismiss}>×</Button>
  </div> : null;
}
