import { useEffect, useRef, useState } from 'react';

export function useCanvasSetup() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rect = useRef({ width: 0, height: 0 });
  const isVisible = useRef(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateSize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const r = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      rect.current = { width: r.width, height: r.height };
      canvas.width = Math.max(1, Math.floor(r.width * dpr));
      canvas.height = Math.max(1, Math.floor(r.height * dpr));
    };

    updateSize();

    const ro = new ResizeObserver(updateSize);
    if (canvas.parentElement) {
      ro.observe(canvas.parentElement);
    }

    const io = new IntersectionObserver(
      (entries) => {
        isVisible.current = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.01 }
    );
    io.observe(canvas);

    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return { canvasRef, rect, isVisible, reducedMotion };
}
