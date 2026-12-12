import { useEffect, useRef } from "react";

export function useKeyboard(handler: (event: KeyboardEvent) => void) {
  const currentHandler = useRef(handler);
  useEffect(() => { currentHandler.current = handler; }, [handler]);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => currentHandler.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}
