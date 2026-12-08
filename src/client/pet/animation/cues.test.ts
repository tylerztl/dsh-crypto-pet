/**
 * 播完判定（src/client/pet/animation/cues.ts）的契约测试。
 *
 * 三条契约：事件动画播完只回事件链，绝不进随机链；转向、拖拽、点击各自回自己的分支，其余才走随机链。
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { decideEndedCue } from './cues.ts';
import type { Animations } from '../../../shared/types.ts';

const animations = {
  idle: ['idle1'],
  turn: ['turn1'],
  drag: ['drag1'],
  clicks: ['click1'],
  impacts: ['impact1'],
  moves: { default: {}, actions: [] },
  categories: [],
  events: {
    whisper: ['w1'],
  },
} as unknown as Animations;

describe('decideEndedCue —— 播完之后进哪条分支', () => {
  test('普通自播动画播完：走随机链', () => {
    assert.deepEqual(decideEndedCue({ animations, current: 'idle1' }), { kind: 'random' });
  });

  test('转向动画播完：回 turn 分支（组件翻转朝向）', () => {
    assert.deepEqual(decideEndedCue({ animations, current: 'turn1' }), { kind: 'turn' });
  });

  test('拖拽与点击动画播完：回互动结束分支', () => {
    assert.deepEqual(decideEndedCue({ animations, current: 'drag1' }), {
      kind: 'interaction-done',
    });
    assert.deepEqual(decideEndedCue({ animations, current: 'click1' }), {
      kind: 'interaction-done',
    });
  });

  test('撞击动画播完：回互动结束分支，不进随机链', () => {
    assert.deepEqual(decideEndedCue({ animations, current: 'impact1' }), {
      kind: 'interaction-done',
    });
  });

  test('事件动画播完：回事件结束，不进随机链', () => {
    assert.deepEqual(decideEndedCue({ animations, current: 'w1' }), { kind: 'event-done' });
  });
});
