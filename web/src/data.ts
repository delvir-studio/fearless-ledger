import type { Scout } from "./types";

export type LoadResult =
  | { kind: "ok"; data: Scout }
  | { kind: "locked"; wrongCode: boolean }
  | { kind: "missing" }
  | { kind: "error"; message: string };

const KEY = "fl-access";

export function savedCode(): string {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export async function loadData(code = savedCode()): Promise<LoadResult> {
  let res: Response;
  try {
    res = await fetch("/api/data", {
      headers: code ? { "x-access-code": code } : {},
      cache: "no-store",
    });
  } catch {
    return { kind: "error", message: "The board could not reach its data. Check your connection and try again." };
  }
  if (res.status === 401) return { kind: "locked", wrongCode: Boolean(code) };
  if (res.status === 503) return { kind: "missing" };
  if (!res.ok) return { kind: "error", message: `The data service answered with status ${res.status}. Try again in a minute.` };
  try {
    const data = (await res.json()) as Scout;
    if (code) {
      try {
        sessionStorage.setItem(KEY, code);
      } catch {
        /* private mode: the code is simply asked again next visit */
      }
    }
    return { kind: "ok", data };
  } catch {
    return { kind: "error", message: "The data file could not be read. Rebuild it and reload." };
  }
}
