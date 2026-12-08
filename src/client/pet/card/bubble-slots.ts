/**
 * 气泡单槽：说话气泡的显隐与停留计时。
 *
 * 不负责何时点亮与动画联动（归 PetCard / cue-effects），也不负责外观（哑组件在 client/bubble.ts）。
 * @module dsh-crypto-pet/src/client/pet/card/bubble-slots
 */
import {
  BUBBLE_HOLD_IDLE,
  reduceBubbleHold,
  utteranceToHold,
  type BubbleHoldEvent,
  type BubbleHoldState,
} from '../../../shared/bubble-hold.ts';
import { subscribeVoiceState, subscribeVoiceUtterance, type VoiceState } from '../../../shared/voice.ts';
import { BUBBLE_DURATION_MS } from '../timings.ts';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type * as ReactNS from 'react';
import type { jsx } from 'react/jsx-runtime';

/** 说话气泡组件；配图二选一，props 与 `client/bubble.ts` 的 WhisperBubble 一致。 */
export type WhisperBubbleComponent = (props: {
  text: string;
  image?: string;
  url?: string;
  assetRoot?: string;
  on: boolean;
  voiceState?: VoiceState;
  /** 戳破回调；只有说话气泡给。 */
  onPop?: () => void;
}) => ReactNode;

/** 注入的 react 能力。 */
export interface BubbleSlotsRuntime {
  /** 创建元素。 */
  h: typeof jsx;
  /** 状态。 */
  useState: <T>(init: T) => [T, Dispatch<SetStateAction<T>>];
  /** 引用。 */
  useRef: <T>(initial: T) => ReactNS.MutableRefObject<T>;
  /** 副作用；用于卸载时清计时器。 */
  useEffect: (effect: ReactNS.EffectCallback, deps?: ReactNS.DependencyList) => void;
}

/** 单种气泡组件。 */
export interface BubbleComponents {
  /** 说话气泡。 */
  whisperBubble: WhisperBubbleComponent;
}

/** 每次渲染由 PetCard 提供的视图输入。 */
export interface BubbleSlotsInput {
  /** 说话气泡配图的素材根。 */
  assetRoot?: string;
}

/** 气泡单槽对外的读写面。 */
export interface BubbleSlots {
  /** 点亮说话气泡；duration 为 0 时不改动当前气泡，undefined 用默认时长。 */
  showWhisper(text: string, parts: { image?: string; url?: string }, duration?: number): void;
  /** 收起说话气泡；不碰动画。 */
  clearWhisper(): void;
  /** 按当前状态渲染气泡；无气泡时为 null。 */
  node(): ReactNode;
}

/**
 * 制造气泡单槽的 hook，每个 PetCard 调一次。
 */
export function createBubbleSlots(rt: BubbleSlotsRuntime, components: BubbleComponents) {
  const { h, useState, useRef, useEffect } = rt;
  const WhisperBubble = components.whisperBubble;

  return function useBubbleSlots(input: BubbleSlotsInput): BubbleSlots {
    // 说话气泡：显隐、文本与配图（池内名与完整地址二选一）。收起时机在 bubbleHoldRef：
    // 语音合成期间挂起计时，播完再留一小段尾巴（见 shared/bubble-hold）。
    const [whisperOn, setWhisperOn] = useState(false);
    const [whisperText, setWhisperText] = useState<string | null>(null);
    const [whisperImage, setWhisperImage] = useState<string | undefined>(undefined);
    const [whisperUrl, setWhisperUrl] = useState<string | undefined>(undefined);
    const whisperHoldRef = useRef<BubbleHoldState>(BUBBLE_HOLD_IDLE);
    const whisperTextRef = useRef<string | null>(null);
    const whisperTimerRef = useRef<number | null>(null);
    // 语音播报状态：只在手动触发的那一句上有值，气泡据此显示转圈 / 喇叭
    const [voiceState, setVoiceState] = useState<VoiceState>('idle');

    // 订阅是模块级单例：卸载时必须退订，否则旧卡片会被后续状态推送重渲染
    useEffect(() => subscribeVoiceState(setVoiceState), []);

    // 卸载后不再 setState：计时器在这里清。
    useEffect(
      () => () => {
        if (whisperTimerRef.current !== null) window.clearTimeout(whisperTimerRef.current);
      },
      [],
    );

    /** 推进说话气泡的收起计划，并按新计划重排计时器。 */
    const applyWhisperHold = (event: BubbleHoldEvent): void => {
      const next = reduceBubbleHold(whisperHoldRef.current, event);
      if (next === whisperHoldRef.current) return; // 同引用 = 无事发生，别白白重排计时器
      whisperHoldRef.current = next;
      setWhisperOn(next.on);
      if (whisperTimerRef.current !== null) window.clearTimeout(whisperTimerRef.current);
      whisperTimerRef.current = null;
      if (next.delayMs === null) return;
      whisperTimerRef.current = window.setTimeout(() => {
        whisperTimerRef.current = null;
        applyWhisperHold({ kind: 'hide' });
      }, next.delayMs);
    };

    // 语音报开始/结束时推进收起计划：合成慢的时候气泡得挂住，播完再收。
    // 只认文本相同的那一句——同一页面上的其他宠物共用这份模块单例状态。
    useEffect(
      () =>
        subscribeVoiceUtterance((event) => {
          if (event.text !== whisperTextRef.current) return;
          applyWhisperHold(utteranceToHold(event));
        }),
      // eslint-disable-next-line react-hooks/exhaustive-deps -- 订阅只建一次：收起计划全部经 ref 现读，重订阅只会漏事件
      [],
    );

    const showWhisper = (text: string, parts: { image?: string; url?: string }, duration?: number) => {
      if (duration === 0) return; // 只联动动画、不改气泡时走这里。
      setWhisperText(text);
      whisperTextRef.current = text;
      setWhisperImage(parts.image);
      setWhisperUrl(parts.url);
      applyWhisperHold({ durationMs: duration ?? BUBBLE_DURATION_MS, kind: 'show' });
    };

    const clearWhisper = () => {
      whisperTextRef.current = null;
      setWhisperText(null);
      setWhisperImage(undefined);
      applyWhisperHold({ kind: 'clear' });
    };

    const node = (): ReactNode => {
      if (!whisperOn || whisperText === null) return null;
      return h(WhisperBubble, {
        text: whisperText,
        image: whisperImage,
        url: whisperUrl,
        assetRoot: input.assetRoot,
        on: whisperOn,
        voiceState,
        // 戳破：动画播完由组件回调收起，只动气泡。
        onPop: clearWhisper,
      });
    };

    return { clearWhisper, node, showWhisper };
  };
}
