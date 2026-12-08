/**
 * 动画链的两个判定结果与「播完之后做什么」的纯决策。
 *
 * 只回答「这一段播完了该进哪条分支」，不碰 DOM、不读时钟、不上报回执——
 * 回执与停顿门禁由动画链处理，React 状态由组件按结果改。
 * @module dsh-crypto-pet/src/client/pet/animation/cues
 */
import { isEventAnim } from '../../../shared/pickers.ts';
import type { Animations } from '../../../shared/types.ts';

/** 播完之后该做什么。 */
export type EndedCue =
  { kind: 'ignore' } | { kind: 'event-done' } | { kind: 'turn' } | { kind: 'interaction-done' } | { kind: 'random' };

/** 冻结状态翻转。 */
export type FreezeCue = { kind: 'frozen' } | { kind: 'resumed' };

/** 播完判定的输入。 */
export interface EndedInput {
  /** 该宠物的动画池。 */
  animations: Animations;
  /** 刚播完的动画名。 */
  current: string;
}

/**
 * 决定播完之后进哪条分支。
 *
 * @param input - 动画池与刚播完的动画。
 * @returns 分支判定；拖拽中与冻结由调用方在更前面拦掉。
 */
export function decideEndedCue(input: EndedInput): EndedCue {
  const { animations, current } = input;
  if (isEventAnim(animations.events, current)) return { kind: 'event-done' };
  if (animations.turn.includes(current)) return { kind: 'turn' };
  if (
    animations.drag.includes(current) ||
    animations.clicks.includes(current) ||
    (animations.impacts ?? []).includes(current)
  )
    return { kind: 'interaction-done' };
  return { kind: 'random' };
}
