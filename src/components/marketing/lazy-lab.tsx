'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

const Lab = dynamic(() => import('./lab'), { loading: () => <Placeholder /> });

function Placeholder() {
  return <div className="relay-lab-placeholder" role="status"><span className="meta">Loading the interactive demos…</span></div>;
}

export function LazyLab() {
  const section = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!section.current || !('IntersectionObserver' in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    }, { rootMargin: '360px' });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={section} data-reveal>{visible ? <Lab /> : <Placeholder />}</div>;
}
