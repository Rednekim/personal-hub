"use client";

import type * as React from "react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  count?: number;
  icon?: React.ReactNode;
}

interface SegmentedControlProps<T extends string> {
  ariaLabel: string;
  value: T;
  options: ReadonlyArray<SegmentedOption<T>>;
  onChange: (value: T) => void;
  size?: "compact" | "default" | "responsive";
  fullWidth?: boolean;
  disabled?: boolean;
  uppercase?: boolean;
  className?: string;
}

const BUTTON_SIZE_CLASSES = {
  compact: "h-7 px-2.5 text-[13px]",
  default: "h-8 px-3.5 text-[13px]",
  responsive: "min-h-11 min-w-11 px-2.5 text-[13px] sm:px-3.5 md:min-h-8 md:min-w-0 md:px-3",
} as const;

function getOverflowMaskImage(canScrollLeft: boolean, canScrollRight: boolean): string | undefined {
  if (canScrollLeft && canScrollRight) {
    return "linear-gradient(to right, transparent 0, black 20px, black calc(100% - 20px), transparent 100%)";
  }
  if (canScrollRight) {
    return "linear-gradient(to right, black calc(100% - 20px), transparent 100%)";
  }
  if (canScrollLeft) {
    return "linear-gradient(to right, transparent 0, black 20px, black 100%)";
  }
  return undefined;
}

function measureScrollEdges(el: HTMLElement): { left: boolean; right: boolean } {
  const maxScroll = el.scrollWidth - el.clientWidth;
  const style = typeof getComputedStyle === "function" ? getComputedStyle(el) : null;
  // Larger touch areas on the buttons add to `scrollWidth`, so a control that lets them
  // overflow has nothing to scroll to and gets no fade.
  if (maxScroll <= 2 || style?.overflowX === "visible") {
    return { left: false, right: false };
  }
  const offset = Math.abs(el.scrollLeft);
  if (style?.direction === "rtl") {
    return { left: maxScroll - offset > 2, right: offset > 2 };
  }
  return { left: offset > 2, right: maxScroll - offset > 2 };
}

/** Shared pill segmented control for theme, locale, currency, and workspace filter toggles. */
export function SegmentedControl<T extends string>({
  ariaLabel,
  value,
  options,
  onChange,
  size = "default",
  fullWidth = false,
  disabled = false,
  uppercase = false,
  className,
}: SegmentedControlProps<T>) {
  const fieldsetRef = useRef<HTMLFieldSetElement | null>(null);
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false });

  function syncScrollEdges() {
    const el = fieldsetRef.current;
    if (!el) {
      return;
    }
    const next = measureScrollEdges(el);
    setScrollEdges((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
  }

  useEffect(() => {
    const el = fieldsetRef.current;
    if (!el) {
      return;
    }
    const update = () => {
      const next = measureScrollEdges(el);
      setScrollEdges((prev) =>
        prev.left === next.left && prev.right === next.right ? prev : next,
      );
    };
    const frameId = requestAnimationFrame(update);
    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resizeObserver?.observe(el);
    const mutationObserver =
      typeof MutationObserver === "undefined" ? null : new MutationObserver(update);
    mutationObserver?.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, []);

  const maskImage = getOverflowMaskImage(scrollEdges.left, scrollEdges.right);

  return (
    <fieldset
      ref={fieldsetRef}
      aria-label={ariaLabel}
      onScroll={syncScrollEdges}
      style={maskImage ? { maskImage, WebkitMaskImage: maskImage } : undefined}
      className={cn(
        "min-w-0 max-w-full overflow-x-auto rounded-full border border-border bg-muted p-0.5 transition-opacity duration-150 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        fullWidth ? "grid w-full grid-flow-col auto-cols-fr" : "inline-flex",
        disabled && "opacity-70",
        className,
      )}
    >
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              BUTTON_SIZE_CLASSES[size],
              uppercase && "uppercase",
              active
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.icon}
            <span>{option.label}</span>
            {typeof option.count === "number" ? (
              <span className="tabular-nums text-[11.5px] sm:text-[12px]">{option.count}</span>
            ) : null}
          </button>
        );
      })}
    </fieldset>
  );
}
