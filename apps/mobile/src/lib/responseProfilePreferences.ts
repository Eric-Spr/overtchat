import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import {
  DEFAULT_RESPONSE_PROFILE,
  RESPONSE_PROFILE_STORAGE_KEY,
  isChatResponseProfile,
  type ChatResponseProfile,
} from "@overtchat/shared";

function read(): ChatResponseProfile {
  const stored = SecureStore.getItem(RESPONSE_PROFILE_STORAGE_KEY);
  return isChatResponseProfile(stored) ? stored : DEFAULT_RESPONSE_PROFILE;
}

const listeners = new Set<() => void>();
let cached: ChatResponseProfile = read();

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function getSnapshot() {
  return cached;
}

/** The reply style this device asks for. */
export function useResponseProfile(): ChatResponseProfile {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function getResponseProfile(): ChatResponseProfile {
  return cached;
}

export function setResponseProfile(profile: ChatResponseProfile) {
  if (profile === cached) return;
  cached = profile;
  // The default needs no stored value: a fresh or cleared device resolves to it.
  if (profile === DEFAULT_RESPONSE_PROFILE) {
    SecureStore.deleteItemAsync(RESPONSE_PROFILE_STORAGE_KEY).catch(() => {});
  } else {
    SecureStore.setItem(RESPONSE_PROFILE_STORAGE_KEY, profile);
  }
  listeners.forEach((callback) => callback());
}
