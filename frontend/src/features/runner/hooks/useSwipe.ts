import { useRef, type TouchEvent } from "react";

export function useSwipe(onNext: () => void, onPrevious: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart(event: TouchEvent) {
      const target = event.target;
      if (target instanceof Element && target.closest("textarea, [data-scrollable='true']")) return;
      const touch = event.touches[0];
      if (touch) start.current = { x: touch.clientX, y: touch.clientY };
    },
    onTouchEnd(event: TouchEvent) {
      if (!start.current) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const delta = start.current.y - touch.clientY;
      if (Math.abs(delta) >= 50 && Math.abs(delta) > Math.abs(start.current.x - touch.clientX)) {
        if (delta > 0) onNext(); else onPrevious();
      }
      start.current = null;
    },
  };
}
