import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Error state for a message shown inside a form or panel. When a request fails after the user
 * closed that form or panel, the message becomes a toast instead of getting lost.
 */
export function useInlineError(): [string | null, (message: string | null) => void] {
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function reportError(message: string | null) {
    if (mountedRef.current) {
      setError(message);
    } else if (message) {
      toast.error(message);
    }
  }

  return [error, reportError];
}
