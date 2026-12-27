import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const effectCleanups: Array<() => void> = [];
const mockRefs: Array<{ current: unknown }> = [];

vi.mock("react", () => ({
  useRef: (initial: unknown) => {
    const ref = { current: initial };
    mockRefs.push(ref);
    return ref;
  },
  useEffect: (effect: () => void | (() => void)) => {
    const cleanup = effect();
    if (typeof cleanup === "function") {
      effectCleanups.push(cleanup);
    }
  },
}));

import { useWorkspaceShortcuts } from "./use-workspace-shortcuts";

interface MockKeyEvent {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  target?: { tagName?: string; isContentEditable?: boolean } | null;
  preventDefault: ReturnType<typeof vi.fn>;
}

describe("src/lib/use-workspace-shortcuts", () => {
  let listener: ((event: KeyboardEvent) => void) | null = null;
  let addEventListener: ReturnType<typeof vi.fn>;
  let removeEventListener: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    effectCleanups.length = 0;
    mockRefs.length = 0;
    listener = null;
    addEventListener = vi.fn((type: string, handler: EventListener) => {
      if (type === "keydown") {
        listener = handler as (event: KeyboardEvent) => void;
      }
    });
    removeEventListener = vi.fn();
    vi.stubGlobal("window", {
      addEventListener,
      removeEventListener,
    });
  });

  afterEach(() => {
    for (const cleanup of effectCleanups) {
      cleanup();
    }
    vi.unstubAllGlobals();
  });

  function fireKey(overrides: Partial<MockKeyEvent> & { key: string }): MockKeyEvent {
    const event: MockKeyEvent = {
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      target: { tagName: "BODY", isContentEditable: false },
      preventDefault: vi.fn(),
      ...overrides,
    };
    listener?.(event as unknown as KeyboardEvent);
    return event;
  }

  it("handles / search and n create shortcuts and removes the listener on cleanup", () => {
    const onSearch = vi.fn();
    const onCreate = vi.fn();
    useWorkspaceShortcuts({ disabled: false, canSearch: true, onSearch, onCreate });

    const slashEvent = fireKey({ key: "/" });
    expect(slashEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onCreate).not.toHaveBeenCalled();

    const createEvent = fireKey({ key: "N" });
    expect(createEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledTimes(1);

    for (const cleanup of effectCleanups) {
      cleanup();
    }
    effectCleanups.length = 0;
    expect(removeEventListener).toHaveBeenCalledWith("keydown", listener);
  });

  it("ignores / when canSearch is false and ignores modified or disabled events", () => {
    const onSearch = vi.fn();
    const onCreate = vi.fn();
    useWorkspaceShortcuts({ disabled: false, canSearch: false, onSearch, onCreate });

    expect(fireKey({ key: "/" }).preventDefault).not.toHaveBeenCalled();
    expect(fireKey({ key: "n", metaKey: true }).preventDefault).not.toHaveBeenCalled();
    expect(fireKey({ key: "n", ctrlKey: true }).preventDefault).not.toHaveBeenCalled();
    expect(fireKey({ key: "n", altKey: true }).preventDefault).not.toHaveBeenCalled();
    expect(onSearch).not.toHaveBeenCalled();
    expect(onCreate).not.toHaveBeenCalled();

    useWorkspaceShortcuts({ disabled: true, canSearch: true, onSearch, onCreate });
    expect(fireKey({ key: "/" }).preventDefault).not.toHaveBeenCalled();
    expect(fireKey({ key: "n" }).preventDefault).not.toHaveBeenCalled();
  });

  it("ignores shortcuts while focus is inside form controls or contenteditable elements", () => {
    const onSearch = vi.fn();
    const onCreate = vi.fn();
    useWorkspaceShortcuts({ disabled: false, canSearch: true, onSearch, onCreate });

    for (const target of [
      { tagName: "INPUT" },
      { tagName: "TEXTAREA" },
      { tagName: "SELECT" },
      { tagName: "DIV", isContentEditable: true },
    ]) {
      const event = fireKey({ key: "n", target });
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
    expect(onSearch).not.toHaveBeenCalled();
    expect(onCreate).not.toHaveBeenCalled();
  });
});
