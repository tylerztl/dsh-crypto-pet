/**
 * 设置页的写路径：把表单整包存进用户层，或把内置默认整份同步过去。
 *
 * 保存是两层写入：先 PUT /config（main 实例 + 全局字段），再逐个 POST /pet-config（有改动的
 * 种类层）。写完必须立刻把成品交给容器（`petBridge.reload`）并让通知引擎重读——两条都是
 * 「保存即生效」的实现前提。结果归一成判别联合，弹窗与红字由设置页决定。
 * @module dsh-crypto-pet/src/client/settings/config/persist
 */
import { petBridge } from '../bridge.ts';
import { buildSaveBody, saveConfig, syncConfig, type SaveFields } from './http.ts';
import type { MergedConfig } from './read.ts';

/** 保存结果；`corrupt` 带出真实写入路径，`partial` 列出没写成功的种类。 */
export type SaveResult = { kind: 'ok' } | { kind: 'invalid' } | { kind: 'error' } | { kind: 'corrupt'; path: string };

/**
 * 保存表单。
 *
 * @param fields - 要提交的全部字段（main 实例 + 全局字段）。
 * @param force - 用户在损坏弹窗里确认过才为 `true`。
 * @param fallbackUserFile - 宿主没回写入路径时的兜底（meta 里读到的用户配置路径）。
 * @returns 保存结果；成功或部分成功时已完成容器重载与通知重读。
 */
export async function persistSettings(
  fields: SaveFields,
  force: boolean,
  fallbackUserFile: string,
): Promise<SaveResult> {
  const outcome = await saveConfig(buildSaveBody(fields), force);
  if (outcome.kind === 'corrupt') return { kind: 'corrupt', path: outcome.userFile ?? fallbackUserFile };
  if (outcome.kind !== 'ok') return { kind: outcome.kind };
  petBridge.reload(outcome.merged);
  return { kind: 'ok' };
}

/**
 * 把内置默认配置整份同步到用户层。
 *
 * @returns 写入后的成品聚合（调用方还要用它刷新表单）；失败返回 `null`。
 */
export async function syncSettings(): Promise<MergedConfig | null> {
  const merged = await syncConfig();
  if (merged === null) return null;
  petBridge.reload(merged);
  return merged;
}
