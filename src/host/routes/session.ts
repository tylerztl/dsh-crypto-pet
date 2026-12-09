/**
 * 侧栏页跳转：把「切到某个插件页」的意图写进 `sections.focusPanel`，由页面自己消费。
 *
 * 桌面宠物跑在独立渲染进程里，拿不到页面的布局服务，只能由宿主中转这一次；
 * 写入带 `ts`，消费端据此判断信号是否已处理——页面晚于写入加载时仍能重放一次。
 * 只校验输入并写状态，不判断页面是否存在（那是页面的事），也不碰其它叶子。
 * @module dsh-crypto-pet/src/host/routes/session
 */
import type { RouteResult } from '../http.ts';
import { failResult, invalidJson, methodNotAllowed, okResult } from './result.ts';
import type { PetRouteDeps, RouteInput } from './types.ts';

/**
 * 跳转领域：未命中返回 undefined，命中返回应答。
 *
 * @param deps - 路由依赖；本领域只读 `state`。
 * @param input - 本次请求。
 * @returns 命中则应答，否则 undefined 交给下一个处理器。
 */
export async function handleSessionRoutes(deps: PetRouteDeps, input: RouteInput): Promise<RouteResult | undefined> {
  // 必须写成正向比较：check:openapi 只扫描正向分支，反向守卫它看不见（注释里也不要写那种形式的字面量）。
  // 侧栏页跳转：桌宠「打开网站」与告警条目都用它让网页切到「加密宠物」页。
  if (input.rest === 'focus-panel') {
    if (input.method !== 'POST') return methodNotAllowed();
    let panelPayload: { page?: unknown } | null;
    try {
      panelPayload = JSON.parse(input.body ?? '') as { page?: unknown } | null;
    } catch {
      return invalidJson();
    }
    const page = typeof panelPayload?.page === 'string' ? panelPayload.page.trim() : '';
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(page) || page.length > 64) {
      return failResult('bad-request', 'page 必须是侧栏页 id（小写 kebab-case）');
    }
    const panelTs = Date.now();
    deps.state.writeSection('focusPanel', { page, ts: panelTs });
    return okResult({ ok: true, page, ts: panelTs });
  }
  return undefined;
}
