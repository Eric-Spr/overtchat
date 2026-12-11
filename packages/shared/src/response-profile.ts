/**
 * How a reply is presented: chosen per device and sent with every message.
 * The server owns what each profile tells the model, so these ids are the only
 * thing clients share. A client that sends none gets the model's own style.
 */
export const CHAT_RESPONSE_PROFILES = ["auto", "brief", "technical", "visual"] as const;
export type ChatResponseProfile = (typeof CHAT_RESPONSE_PROFILES)[number];

export function isChatResponseProfile(value: unknown): value is ChatResponseProfile {
  return typeof value === "string" && (CHAT_RESPONSE_PROFILES as readonly string[]).includes(value);
}

/** Device-local choice: web keeps it in localStorage, mobile in SecureStore. */
export const RESPONSE_PROFILE_STORAGE_KEY = "overtchat_response_profile";

export const DEFAULT_RESPONSE_PROFILE: ChatResponseProfile = "auto";
