import { beforeEach, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  value: null as string | null,
  set: vi.fn(),
  remove: vi.fn(async () => {}),
}));
vi.mock("expo-secure-store", () => ({
  getItem: () => store.value,
  setItem: (_key: string, value: string) => {
    store.value = value;
    store.set(value);
  },
  deleteItemAsync: async () => {
    store.value = null;
    await store.remove();
  },
}));

async function load(stored: string | null) {
  vi.resetModules();
  store.value = stored;
  store.set.mockClear();
  store.remove.mockClear();
  return import("./responseProfilePreferences");
}

beforeEach(() => vi.resetModules());

it("starts on the default when nothing is stored", async () => {
  const mod = await load(null);
  expect(mod.getResponseProfile()).toBe("auto");
});

it("restores a stored profile and ignores a value it does not know", async () => {
  expect((await load("visual")).getResponseProfile()).toBe("visual");
  expect((await load("ornate")).getResponseProfile()).toBe("auto");
});

it("stores a chosen profile and drops the stored value for the default", async () => {
  const mod = await load(null);
  mod.setResponseProfile("brief");
  expect(store.set).toHaveBeenCalledWith("brief");
  expect(mod.getResponseProfile()).toBe("brief");
  mod.setResponseProfile("auto");
  expect(store.remove).toHaveBeenCalledTimes(1);
  // Choosing what is already chosen writes nothing.
  store.remove.mockClear();
  mod.setResponseProfile("auto");
  expect(store.remove).not.toHaveBeenCalled();
});
