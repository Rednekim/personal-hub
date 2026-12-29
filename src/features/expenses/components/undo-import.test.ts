import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDictionary } from "@/lib/i18n";

import { undoImport } from "./undo-import";

const { action, toast } = vi.hoisted(() => ({
  action: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/expenses/actions", () => ({ undoImportAction: action }));

const messages = getDictionary("it").expenses;

describe("undoImport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("confirms an undo that worked", async () => {
    action.mockResolvedValue({ ok: true, data: { deletedExpenses: 2 } });

    expect(await undoImport("import-1", messages)).toBe(true);
    expect(action).toHaveBeenCalledWith({ id: "import-1" });
    expect(toast.success).toHaveBeenCalledWith(messages.importUndone);
  });

  it("shows the server's reason when the undo is refused", async () => {
    action.mockResolvedValue({ ok: false, error: "Importazione non trovata." });

    expect(await undoImport("import-1", messages)).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("Importazione non trovata.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("reports a request that never got an answer", async () => {
    action.mockRejectedValue(new Error("offline"));

    expect(await undoImport("import-1", messages)).toBe(false);
    expect(toast.error).toHaveBeenCalledWith(messages.undoImportError);
  });
});
