import Link from 'next/link';

export function Pagination({ label, page, previous, next }: {
  label: string; page: number; previous: string | null; next: string | null;
}) {
  if (!previous && !next) return null;
  return <nav aria-label={label} className="flex flex-wrap items-center gap-3 border-t px-4 py-2">
    {previous && <Link className="btn" href={previous}>Previous</Link>}
    <span className="meta">Page {page}</span>
    {next && <Link className="btn" href={next}>Next</Link>}
  </nav>;
}
