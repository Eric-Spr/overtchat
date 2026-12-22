import React, { act, useRef, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { parseHTML } from "linkedom";
import {
  chatMcpServers,
  toggleChatMcpServer,
} from "@overtchat/shared";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nextProvider } from "react-i18next";
import { i18n } from "@overtchat/shared/i18n";

vi.mock("@expo/vector-icons", () => ({
  Ionicons: ({ name }: { name: string }) => <i data-icon={name} />,
}));
vi.mock("expo-localization", () => ({
  getLocales: () => [{ languageTag: "en-US" }],
  useLocales: () => [{ languageTag: "en-US" }],
}));
vi.mock("expo-secure-store", () => ({
  getItem: () => null,
  setItem: () => {},
  deleteItemAsync: async () => {},
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("@/components/ui/SheetChrome", () => ({
  SheetBackdrop: () => null,
  SheetHandle: () => null,
}));
vi.mock("expo-haptics", () => ({ selectionAsync: async () => {} }));
vi.mock("@/components/ui/SheetRows", () => ({
  SheetRowGroup: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  SheetToggleRow: ({ label }: { label: string }) => <span role="switch">{label}</span>,
  SheetActionRow: ({ label }: { label: string }) => <span>{label}</span>,
}));
vi.mock("@/lib/theme", () => ({
  useTheme: () => ({
    colors: {
      background: "#000",
      border: "#333",
      muted: "#222",
      mutedForeground: "#888",
      popover: "#111",
      popoverForeground: "#fff",
      primary: "#9c6",
    },
    radii: { lg: 12, xl: 16 },
    fonts: {
      sansRegular: "System",
      sansMedium: "System",
      sansSemiBold: "System",
      serifSemiBold: "System",
    },
  }),
}));
vi.mock("@gorhom/bottom-sheet", async () => {
  const { useState, useImperativeHandle, forwardRef } = await import("react");
  const { View } = await import("react-native");
  return {
    BottomSheetBackdrop: View,
    BottomSheetView: View,
    BottomSheetScrollView: View,
    BottomSheetModal: forwardRef(
      ({ children }: { children: ReactNode }, ref) => {
        const [open, setOpen] = useState(false);
        useImperativeHandle(ref, () => ({
          present: () => setOpen(true),
          dismiss: () => setOpen(false),
        }));
        return open ? <div role="dialog">{children}</div> : null;
      },
    ),
    useBottomSheet: () => ({ close: () => {} }),
  };
});
vi.mock("react-native", () => {
  const View = ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  );
  return {
    View,
    Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
    StyleSheet: { create: (value: unknown) => value },
    useWindowDimensions: () => ({ width: 400, height: 800 }),
    Switch: ({
      value,
      disabled,
      onValueChange,
      accessibilityLabel,
    }: {
      value?: boolean;
      disabled?: boolean;
      onValueChange?: (next: boolean) => void;
      accessibilityLabel?: string;
    }) => (
      <button
        role="switch"
        aria-checked={value ? "true" : "false"}
        aria-label={accessibilityLabel}
        disabled={disabled}
        onClick={() => onValueChange?.(!value)}
      />
    ),
    Pressable: ({
      children,
      onPress,
      disabled,
      accessibilityRole,
      accessibilityState,
    }: {
      children?: ReactNode;
      onPress?: () => void;
      disabled?: boolean;
      accessibilityRole?: string;
      accessibilityState?: { selected?: boolean; expanded?: boolean };
    }) => (
      <button
        data-row
        data-role={accessibilityRole}
        aria-checked={accessibilityState?.selected ? "true" : undefined}
        aria-expanded={accessibilityState?.expanded ? "true" : undefined}
        disabled={disabled}
        onClick={onPress}
      >
        {children}
      </button>
    ),
  };
});

import { AddToChatSheet, type AddToChatSheetRef } from "./AddToChatSheet";
import type { ChatResponseProfile } from "@overtchat/shared";

let chosen: ChatResponseProfile[];

/** The sheet wired the way the chat screen wires it. */
function Harness({ withProfiles = true }: { withProfiles?: boolean }) {
  const add = useRef<AddToChatSheetRef>(null);
  const [profile, setProfile] = useState<ChatResponseProfile>("auto");
  return (
    <>
      <button data-open onClick={() => add.current?.present()} />
      <AddToChatSheet
        ref={add}
        searchAvailable
        searchUnavailableReason=""
        searchRequested={false}
        onToggleSearchRequested={() => {}}
        responseProfile={profile}
        onSelectResponseProfile={
          withProfiles
            ? (next) => {
                chosen.push(next);
                setProfile(next);
              }
            : undefined
        }
      />
    </>
  );
}

let root: Root;
let container: HTMLElement;

beforeEach(() => {
  chosen = [];
  const { window } = parseHTML('<html><body><div id="root"></div></body></html>');
  for (const [key, value] of Object.entries({
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    Event: window.Event,
    IS_REACT_ACT_ENVIRONMENT: true,
  }))
    vi.stubGlobal(key, value);
  container = window.document.getElementById("root") as unknown as HTMLElement;
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

async function open(props: Parameters<typeof Harness>[0] = {}) {
  await act(async () => {
    root.render(
      <I18nextProvider i18n={i18n}>
        <Harness {...props} />
      </I18nextProvider>,
    );
  });
  await click(container.querySelector("button[data-open]"));
}

const click = (element: Element | null | undefined) =>
  act(async () => {
    (element as HTMLElement).click();
  });

const header = () =>
  [...container.querySelectorAll("button[data-row]")].find((row) =>
    row.textContent?.includes("Response style"),
  );
const option = (label: string) =>
  [...container.querySelectorAll('button[data-role="radio"]')].find((row) =>
    row.textContent?.startsWith(label),
  );

it("shows the chosen reply style and lists the four when opened", async () => {
  await open();
  expect(header()?.textContent).toContain("Auto");
  expect(container.querySelectorAll('button[data-role="radio"]')).toHaveLength(0);

  await click(header());
  expect(header()?.getAttribute("aria-expanded")).toBe("true");
  const rows = [...container.querySelectorAll('button[data-role="radio"]')];
  expect(rows.map((row) => row.textContent?.split(/(?<=[a-z])(?=[A-Z])/)[0])).toHaveLength(4);
  expect(option("Auto")?.getAttribute("aria-checked")).toBe("true");
  expect(option("Visual")?.getAttribute("aria-checked")).toBeNull();
  expect(container.textContent).toContain("Tables, callouts, and interactive visuals when useful");
});

it("selects a style, closes the list and shows the new choice", async () => {
  await open();
  await click(header());
  await click(option("Visual"));
  expect(chosen).toEqual(["visual"]);
  expect(container.querySelectorAll('button[data-role="radio"]')).toHaveLength(0);
  expect(header()?.textContent).toContain("Visual");
});

it("has no row when the screen offers no choice", async () => {
  await open({ withProfiles: false });
  expect(header()).toBeUndefined();
});
