'use client';

import { useEffect } from 'react';

export function LandingMotion() {
  useEffect(() => {
    const motion = window.matchMedia('(min-width: 640px) and (prefers-reduced-motion: no-preference)');
    if (!motion.matches) return;
    let disposed = false;
    let revert: (() => void) | undefined;

    Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(([{ gsap }, { ScrollTrigger }]) => {
      if (disposed) return;
      gsap.registerPlugin(ScrollTrigger);
      const media = gsap.matchMedia();
      media.add('(min-width: 640px) and (prefers-reduced-motion: no-preference)', () => {
        const intro = document.querySelectorAll('[data-stage]');
        const timeline = gsap.timeline({ defaults: { ease: 'power2.out', duration: .55 } });
        timeline.fromTo(intro, { y: 14 }, { y: 0, stagger: .07, clearProps: 'transform' });
        gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((node) => {
          gsap.fromTo(node, { y: 18 }, {
            y: 0, duration: .58, ease: 'power2.out', clearProps: 'transform', immediateRender: false,
            scrollTrigger: { trigger: node, start: 'top 91%', once: true },
          });
        });
      });
      revert = () => media.revert();
    }).catch(() => { /* The content is visible without animation. */ });

    return () => { disposed = true; revert?.(); };
  }, []);

  return null;
}
