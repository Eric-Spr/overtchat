import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nextProvider } from "react-i18next";
import { i18n } from "@overtchat/shared/i18n";
import {
  CompareBlock,
  StatsBlock,
  StepsBlock,
  ThresholdBlock,
  VerdictBlock,
} from "./RichBlocks";

await vi.hoisted(async () => {
  const { parseHTML } = await import("linkedom");
  const { window } = parseHTML("<html><body></body></html>");
  Object.defineProperty(window.document, "oninput", { value: null });
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", window.document);
});

let container: HTMLElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(element: React.ReactElement) {
  act(() => root.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
  return container;
}

const verdictCode = `title: Nimm Gerät B
tag: −58,77 € bei 35 ct
---
Bei deinem heutigen Tarif sparst du in drei Jahren knapp 59 €.`;

it("renders a complete verdict block", () => {
  const node = render(<VerdictBlock code={verdictCode} language="verdict" isIncomplete={false} />);
  expect(node.textContent).toContain("Nimm Gerät B");
  expect(node.textContent).toContain("Bei deinem heutigen Tarif");
  expect(node.textContent).toContain("−58,77 € bei 35 ct");
});

it("renders a still-streaming verdict without its separator yet, instead of throwing", () => {
  const node = render(<VerdictBlock code="title: Nimm Gerät B" language="verdict" isIncomplete={true} />);
  expect(node.textContent).toContain("Nimm Gerät B");
});

it("falls back to the raw fenced text for a finished but invalid verdict block", () => {
  const node = render(<VerdictBlock code="title: only a title" language="verdict" isIncomplete={false} />);
  expect(node.textContent).toContain("title: only a title");
});

it("renders stats with exactly one good figure accented", () => {
  const node = render(
    <StatsBlock
      code={["58,77 € | gespart | good", "19,0 ct | Kipppunkt", "text: Zusammenfassung."].join("\n")}
      language="stats"
      isIncomplete={false}
    />,
  );
  expect(node.textContent).toContain("58,77 €");
  expect(node.textContent).toContain("gespart");
  expect(node.textContent).toContain("Zusammenfassung.");
});

it("falls back when a compare block has two winners in one group", () => {
  const node = render(
    <CompareBlock
      code={["unit: €", "## A", "X: 1 | win", "Y: 2 | win", "text: t"].join("\n")}
      language="compare"
      isIncomplete={false}
    />,
  );
  expect(node.querySelector("[data-streamdown=code-block]")).not.toBeNull();
});

it("renders a threshold block with its marks", () => {
  const node = render(
    <ThresholdBlock
      code={[
        "min: 10",
        "max: 40",
        "unit: ct/kWh",
        "at: 19",
        "below: A günstiger",
        "above: B günstiger",
        "mark: 18 | möglich",
        "mark: 35 | heute",
        "text: Der Kipppunkt liegt bei 19 ct/kWh.",
      ].join("\n")}
      language="threshold"
      isIncomplete={false}
    />,
  );
  expect(node.textContent).toContain("möglich");
  expect(node.textContent).toContain("A günstiger");
});

it("collapses steps past 'visible' behind a translated summary", () => {
  const node = render(
    <StepsBlock
      code={[
        "visible: 1",
        "1. Erster Schritt",
        "2. Zweiter Schritt",
        "3. Dritter Schritt",
        "text: Drei Schritte.",
      ].join("\n")}
      language="steps"
      isIncomplete={false}
    />,
  );
  expect(node.textContent).toContain("Erster Schritt");
  expect(node.querySelector("summary")?.textContent).toContain("+2");
  // Still in the DOM for search/screen readers, just behind <details> — not
  // one of the expanded, always-visible items.
  expect(node.querySelector("ol")?.textContent).not.toContain("Dritter Schritt");
  expect(node.querySelector("details")?.textContent).toContain("Dritter Schritt");
});
