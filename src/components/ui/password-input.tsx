"use client";

import { Check, Circle, Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import { Input, type InputProps } from "@/components/ui/input";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

export interface PasswordInputProps extends Omit<InputProps, "type"> {
  showStrength?: boolean;
  wrapperClassName?: string;
}

const STRENGTH_BAR_COLORS = [
  "bg-destructive",
  "bg-amber-500",
  "bg-yellow-500",
  "bg-emerald-500",
] as const;

/** Password input with an accessible visibility toggle and optional strength meter. */
export function PasswordInput({
  className,
  wrapperClassName,
  showStrength = false,
  value,
  ...props
}: PasswordInputProps) {
  const { t } = useLocale();
  const [visible, setVisible] = useState(false);

  const textValue = typeof value === "string" ? value : "";
  const checks = [
    { key: "len", label: t.auth.passwordReqLength, met: textValue.length >= 8 },
    { key: "upper", label: t.auth.passwordReqUpper, met: /[A-Z]/.test(textValue) },
    { key: "num", label: t.auth.passwordReqNumber, met: /[0-9]/.test(textValue) },
    { key: "sym", label: t.auth.passwordReqSymbol, met: /[^A-Za-z0-9]/.test(textValue) },
  ];
  const score = checks.filter((item) => item.met).length;

  return (
    <div className={cn("space-y-2", wrapperClassName)}>
      <div className="relative">
        <Input
          type={visible ? "text" : "password"}
          value={value}
          className={cn("w-full pr-10", className)}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          onMouseDown={(event) => event.preventDefault()}
          aria-label={visible ? t.auth.hidePassword : t.auth.showPassword}
          aria-pressed={visible}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-1 before:absolute before:-inset-2.5 before:content-[''] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {showStrength && textValue.length > 0 ? (
        <div className="space-y-1.5">
          <div className="flex h-1 gap-1" aria-hidden="true">
            {[0, 1, 2, 3].map((index) => (
              <div
                key={index}
                className={cn(
                  "h-full flex-1 rounded-full transition-colors",
                  score > index ? STRENGTH_BAR_COLORS[score - 1] : "bg-muted",
                )}
              />
            ))}
          </div>
          <ul className="grid grid-cols-2 gap-1 text-xs text-muted-foreground">
            {checks.map((item) => (
              <li
                key={item.key}
                className={cn(
                  "flex items-center gap-1.5",
                  item.met ? "text-emerald-500" : "text-muted-foreground",
                )}
              >
                {item.met ? (
                  <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Circle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                )}
                <span>{item.label}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
