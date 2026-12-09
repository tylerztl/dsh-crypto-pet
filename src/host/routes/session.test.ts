/**
 * 侧栏页跳转端点（`POST /focus-panel`）：出入参分档与叶子写入。
 *
 * 只测端点自己的判断和写入结果；页面怎么消费这条信号不在本文件范围。
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { handleSessionRoutes } from './session.ts';
import { PollStateStore } from '../state.ts';
import type { RouteResult } from '../http.ts';
import type { PetRouteDeps } from './types.ts';

/** 路由只用到 state。 */
function makeDeps(): { deps: PetRouteDeps; state: PollStateStore } {
  const state = new PollStateStore();
  return { deps: { state } as unknown as PetRouteDeps, state };
}

/** 调一次端点。 */
function call(
  deps: PetRouteDeps,
  method: string,
  body?: string,
  rest = 'focus-panel',
): Promise<RouteResult | undefined> {
  return handleSessionRoutes(deps, { url: new URL('http://localhost/focus-panel'), rest, method, body });
}

/** 断言是 JSON 应答并取出状态码与响应体。 */
function asJson(result: RouteResult | undefined): { status: number; obj: Record<string, unknown> } {
  assert.ok(result !== undefined, '处理器应给出应答');
  assert.equal(result.kind, 'json');
  return { status: result.status, obj: result.obj as Record<string, unknown> };
}

describe('handleSessionRoutes —— 路径与方法', () => {
  test('非 focus-panel 路径 → undefined（交给下一个处理器）', async () => {
    const { deps } = makeDeps();
    assert.equal(await call(deps, 'POST', '{}', 'other'), undefined);
  });

  test('非 POST → 405', async () => {
    const { deps } = makeDeps();
    const { status, obj } = asJson(await call(deps, 'GET'));
    assert.equal(status, 405);
    assert.equal(obj.reason, 'method-not-allowed');
  });
});

describe('handleSessionRoutes —— 输入校验', () => {
  test('请求体不是 JSON → 400 invalid-json', async () => {
    const { deps } = makeDeps();
    const { status, obj } = asJson(await call(deps, 'POST', 'not json'));
    assert.equal(status, 400);
    assert.equal(obj.reason, 'invalid-json');
  });

  test('缺 page / 非法 page → bad-request，且不写叶子', async () => {
    const { deps, state } = makeDeps();
    for (const body of ['{}', '{"page":"Bad Page"}', '{"page":"../x"}', '{"page":42}']) {
      const { status, obj } = asJson(await call(deps, 'POST', body));
      assert.equal(status, 200);
      assert.equal(obj.reason, 'bad-request');
    }
    assert.equal(state.read().sections.focusPanel.data, null, '校验失败不该留下半条信号');
  });
});

describe('handleSessionRoutes —— 写 sections.focusPanel', () => {
  test('成功 → 200 ok，并把 page 与 ts 写进快照', async () => {
    const { deps, state } = makeDeps();
    const { status, obj } = asJson(await call(deps, 'POST', '{"page":"dsh-crypto-pet"}'));
    assert.equal(status, 200);
    assert.equal(obj.ok, true);
    const leaf = state.read().sections.focusPanel;
    assert.deepEqual(leaf.data, { page: 'dsh-crypto-pet', ts: obj.ts });
    assert.ok(leaf.counter > 0, '写入必须推进 counter，否则页面拿不到变化');
  });

  test('首尾空白被裁掉后落库', async () => {
    const { deps, state } = makeDeps();
    await call(deps, 'POST', '{"page":"  dsh-crypto-market  "}');
    const data = state.read().sections.focusPanel.data as { page: string };
    assert.equal(data.page, 'dsh-crypto-market');
  });
});
