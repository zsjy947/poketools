/**
 * 统一 localStorage JSON 持久化工具（供 state/user.ts 与 battle/storage.ts 共用）：
 * 安全读取 + QuotaExceededError 识别 + 可选淘汰重试回调（如对局记录满配额逐条丢弃最旧记录）。
 */

export interface WriteStorageOptions<T> {
  /** 写入失败（如配额不足）时返回缩减后的待写值继续重试；返回 undefined 停止重试。 */
  evict?: (current: T) => T | undefined;
}

export interface WriteStorageResult<T> {
  ok: boolean;
  value: T;
  quotaExceeded: boolean;
}

export function getStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; code?: number };
  return (
    e.name === "QuotaExceededError" ||
    e.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    e.code === 22 ||
    e.code === 1014
  );
}

/** 安全读取 JSON；键缺失、解析失败或存储不可用时返回 fallback。 */
export function readStorageJson<T>(key: string, fallback: T): T {
  const s = getStorage();
  if (!s) return fallback;
  try {
    const raw = s.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** 安全写入 JSON：支持配额不足时通过 options.evict 迭代缩减并重试。 */
export function writeStorageJson<T>(
  key: string,
  value: T,
  options?: WriteStorageOptions<T>,
): WriteStorageResult<T> {
  const s = getStorage();
  if (!s) return { ok: false, value, quotaExceeded: false };
  let cur = value;
  for (;;) {
    try {
      s.setItem(key, JSON.stringify(cur));
      return { ok: true, value: cur, quotaExceeded: false };
    } catch (err) {
      const quotaExceeded = isQuotaExceededError(err);
      if (options?.evict) {
        const next = options.evict(cur);
        if (next !== undefined && next !== cur) {
          cur = next;
          continue;
        }
      }
      return { ok: false, value: cur, quotaExceeded };
    }
  }
}
