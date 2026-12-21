import { TAB_STORAGE_KEY } from "@/lib/constants";
import { createUuid, isUuid } from "@/lib/uuid";

export function readTabId(): string {
  try {
    if (typeof sessionStorage === "undefined") {
      return createUuid();
    }

    const existing = sessionStorage.getItem(TAB_STORAGE_KEY);
    if (existing && isUuid(existing)) {
      return existing;
    }

    const created = createUuid();
    sessionStorage.setItem(TAB_STORAGE_KEY, created);
    return created;
  } catch {
    return createUuid();
  }
}
