/**
 * 右键菜单派发的契约测试：只剩第三方项 / 打开网站 / 回到初始位置三个动作。
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { createMenuActions } from './menu-actions.ts';
import type { MenuLeaf } from '../../shared/menu.ts';

/** 造一套记录调用的依赖。 */
function harness(calls: string[]) {
  return createMenuActions({
    petId: 'pet-1',
    openSite: () => calls.push('openSite'),
    resetPosition: () => calls.push('resetPosition'),
    stopMove: () => calls.push('stopMove'),
    stopThrow: () => calls.push('stopThrow'),
    warn: (message) => calls.push('warn:' + message),
  });
}

describe('createMenuActions —— 精简后的菜单', () => {
  test('打开网站 → 只有 openSite', () => {
    const calls: string[] = [];
    harness(calls).run({ label: '打开网站', action: 'open-site' });
    assert.deepEqual(calls, ['openSite']);
  });

  test('回到初始位置 → 停抛掷、停走位、清会话位置', () => {
    const calls: string[] = [];
    harness(calls).run({ label: '回到初始位置', action: 'home' });
    assert.deepEqual(calls, ['stopThrow', 'stopMove', 'resetPosition']);
  });

  test('第三方项 → 上报 menu/click（同页 mirror 由 menu-service 负责）', () => {
    const calls: string[] = [];
    harness(calls).run({ label: '弹弓', action: 'third-party', owner: 'demo' } as MenuLeaf);
    assert.deepEqual(calls, [], '本地没有副作用；HTTP 上报是 fire-and-forget');
  });

  test('未知叶子（旧菜单项）→ 什么都不做', () => {
    const calls: string[] = [];
    harness(calls).run({ label: '碎碎念', action: 'whisper' });
    assert.deepEqual(calls, []);
  });
});
