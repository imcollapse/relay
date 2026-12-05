'use client';

export default function DashboardError({ reset }: { reset: () => void }) {
  return (
    <section className="rounded-lg border bg-white p-4 text-sm">
      <p role="alert" className="text-red-600">Dashboard data is temporarily unavailable.</p>
      <button type="button" onClick={reset} className="mt-3 font-medium text-brand-700">Try again</button>
    </section>
  );
}
