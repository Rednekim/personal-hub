import { toast } from "sonner";

import { undoImportAction } from "@/features/expenses/actions";
import type { Dictionary } from "@/lib/i18n/en";

/** Undoes a statement import and reports the result in a toast. Resolves to true when it worked. */
export async function undoImport(
  importId: string,
  messages: Dictionary["expenses"],
): Promise<boolean> {
  try {
    const result = await undoImportAction({ id: importId });
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    toast.success(messages.importUndone);
    return true;
  } catch {
    toast.error(messages.undoImportError);
    return false;
  }
}
