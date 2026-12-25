"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface RouteTransitionProps {
  children: React.ReactNode;
}

/** Applies a subtle fade and vertical lift animation when navigating between app routes. */
export function RouteTransition({ children }: RouteTransitionProps) {
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previousPathnameRef = useRef(pathname);

  useIsomorphicLayoutEffect(() => {
    if (previousPathnameRef.current === pathname) {
      return;
    }
    previousPathnameRef.current = pathname;

    const container = containerRef.current;
    if (!container || typeof container.animate !== "function") {
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const animation = container.animate(
      [
        { opacity: 0, transform: "translateY(12px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      {
        duration: 240,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
    );

    return () => {
      animation.cancel();
    };
  }, [pathname]);

  return <div ref={containerRef}>{children}</div>;
}
