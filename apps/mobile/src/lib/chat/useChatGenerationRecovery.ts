import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  ChatGenerationCoordinator,
  type ChatGenerationState,
} from "@overtchat/shared";
import type { UIMessage } from "ai";
import { AppState } from "react-native";
import * as Network from "expo-network";
import { authFetch } from "@/lib/api";

export function useChatGenerationRecovery({
  baseURL,
  chatId,
  status,
  temporary = false,
  enabled,
  suspended = false,
  recoverOnMount,
  stopLocalStream,
  resumeStream,
  clearError,
  setMessages,
  onSettled,
}: {
  baseURL: string;
  chatId: string;
  status: string;
  temporary?: boolean;
  enabled: boolean;
  suspended?: boolean;
  recoverOnMount: boolean;
  stopLocalStream: () => void | Promise<void>;
  resumeStream: () => Promise<void>;
  clearError: () => void;
  setMessages: (
    messages: UIMessage[] | ((current: UIMessage[]) => UIMessage[]),
  ) => void;
  onSettled: () => void;
}) {
  const latest = useRef({
    temporary,
    stopLocalStream,
    resumeStream,
    clearError,
    setMessages,
    onSettled,
  });
  const generation = useMemo(
    () => new ChatGenerationCoordinator("ready"),
    [baseURL, chatId],
  );

  useLayoutEffect(() => {
    latest.current = {
      temporary,
      stopLocalStream,
      resumeStream,
      clearError,
      setMessages,
      onSettled,
    };
    generation.observeStatus(status);
  });
  useEffect(
    () => {
      if (suspended) return;
      return generation.attach({
        temporary: () => latest.current.temporary,
        read: async (signal) => {
          const response = await authFetch(
            `${baseURL}/api/chat/${encodeURIComponent(chatId)}/stream/status`,
            { signal },
          );
          if (response.status === 404) return null;
          if (!response.ok) throw new Error("Could not inspect generation");
          return (await response.json()) as ChatGenerationState;
        },
        cancel: async (signal) => {
          const response = await authFetch(
            `${baseURL}/api/chat/${encodeURIComponent(chatId)}/stream/cancel`,
            { method: "POST", signal },
          );
          if (!response.ok) throw new Error("Could not cancel generation");
        },
        stopReader: () => latest.current.stopLocalStream(),
        resumeReader: () => {
          latest.current.clearError();
          return latest.current.resumeStream();
        },
        apply: (state) => {
          const message = state.responseMessage;
          if (message)
            latest.current.setMessages((current) =>
              current.some((item) => item.id === message.id)
                ? current.map((item) =>
                    item.id === message.id ? message : item,
                  )
                : [...current, message],
            );
          latest.current.clearError();
          latest.current.onSettled();
        },
        foreground: () => AppState.currentState === "active",
      });
    },
    [generation, baseURL, chatId, suspended],
  );

  useEffect(() => {
    if (!enabled || suspended) return;
    let disposed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const clearRetry = () => {
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
    };
    // Unlocking the device can race the OS still bringing the network back
    // up, so the first read after a foreground/reconnect event can fail.
    // Without a retry that leaves the stale error on screen until an
    // unrelated later event (or remounting the screen) tries again.
    const recover = (retriesLeft = 1) => {
      if (AppState.currentState !== "active") return;
      clearRetry();
      void generation.reconcile().catch(() => {
        if (disposed || retriesLeft <= 0) return;
        retryTimer = setTimeout(() => recover(retriesLeft - 1), 2_000);
      });
    };
    let foreground = AppState.currentState === "active";
    const appState = AppState.addEventListener("change", (state) => {
      const nextForeground = state === "active";
      if (nextForeground && !foreground) recover();
      foreground = nextForeground;
    });
    // Android also emits capability changes while connectivity stays online.
    // Only an offline -> online transition should trigger network recovery.
    // Mount and foreground recovery handle the initial/unknown state.
    let online: boolean | undefined;
    let observedNetworkEvent = false;
    const isOnline = (state: Network.NetworkState) => {
      if (state.isConnected === false || state.isInternetReachable === false)
        return false;
      return state.isConnected === true ? true : undefined;
    };
    const network = Network.addNetworkStateListener((state) => {
      observedNetworkEvent = true;
      const nextOnline = isOnline(state);
      if (nextOnline === undefined) return;
      const reconnected = online === false && nextOnline;
      online = nextOnline;
      if (reconnected) recover();
    });
    // Seed offline state even if the platform does not emit an initial event.
    // A late snapshot must never overwrite a newer listener notification.
    void Network.getNetworkStateAsync()
      .then((state) => {
        if (!disposed && !observedNetworkEvent) online = isOnline(state);
      })
      .catch(() => undefined);
    if (recoverOnMount) recover();
    return () => {
      disposed = true;
      clearRetry();
      appState.remove();
      network.remove();
    };
  }, [enabled, suspended, generation, recoverOnMount]);
  return generation;
}
