import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  os: "android",
  native: null as null | {
    getScale: ReturnType<typeof vi.fn>;
    setScaleAndRestart: ReturnType<typeof vi.fn>;
  },
}));
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return mocks.os;
    },
  },
}));
vi.mock("expo", () => ({
  requireOptionalNativeModule: (name: string) =>
    name === "OvertChatUiScale" ? mocks.native : null,
}));

async function load() {
  vi.resetModules();
  return import("./uiScale");
}

beforeEach(() => {
  mocks.os = "android";
  mocks.native = {
    getScale: vi.fn(() => 120),
    setScaleAndRestart: vi.fn(() => false),
  };
});

describe("interface size", () => {
  it("reads the size the app runs at and saves a new one", async () => {
    const scale = await load();
    expect(scale.uiScaleSupported()).toBe(true);
    expect(scale.currentUiScale()).toBe(120);
    expect(scale.applyUiScale(90)).toBe(false);
    expect(mocks.native!.setScaleAndRestart).toHaveBeenCalledWith(90);
  });

  it("treats an unknown size as 100% and never saves one", async () => {
    mocks.native!.getScale.mockReturnValue(175);
    const scale = await load();
    expect(scale.currentUiScale()).toBe(100);
    expect(scale.applyUiScale(175 as never)).toBe(false);
    expect(mocks.native!.setScaleAndRestart).not.toHaveBeenCalled();
  });

  it("offers nothing on iOS or in a build without the module", async () => {
    mocks.os = "ios";
    let scale = await load();
    expect(scale.uiScaleSupported()).toBe(false);
    expect(scale.currentUiScale()).toBe(100);
    mocks.os = "android";
    mocks.native = null;
    scale = await load();
    expect(scale.uiScaleSupported()).toBe(false);
    expect(scale.applyUiScale(110)).toBe(false);
  });
});
