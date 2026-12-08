/**
 * 指令处理：说话、点播、位置、抛掷四条指令各一个消费函数。
 * 不负责判定口径（余额档位、工作状态索引、播完分支分别属于 shared 与动画链），也不持有驱动。
 * 依赖卡运行时与当帧 props；每条指令自带「这一拍是否已消费」的守卫。
 * 不变量：只有计数器变化才动手；占用锁生效时自动来源整拍丢弃，显式指令不挡。
 * @module dsh-crypto-pet/src/client/pet/card/cue-effects
 */
import { playSayVoice } from '../../../shared/voice.ts';
import type { CardHub } from './hub.ts';
import type { PetCardProps } from './props.ts';
import type * as ReactNS from 'react';

/** 注入的 react 能力。 */
export interface CueEffectsRuntime {
  /** 副作用；七个消费函数共用一个 effect。 */
  useEffect: (effect: ReactNS.EffectCallback, deps?: ReactNS.DependencyList) => void;
  /** 引用；守卫各自的已消费计数器。 */
  useRef: <T>(initial: T) => ReactNS.MutableRefObject<T>;
}

/**
 * 制造指令处理的 hook。
 *
 * @param rt - 注入的 react 能力。
 * @returns 接收运行时与 props 的 hook；内部只注册一个分派 effect。
 */
export function createCueEffects(rt: CueEffectsRuntime) {
  const { useEffect, useRef } = rt;

  return function useCueEffects(hub: CardHub, props: PetCardProps): void {
    const { animCue, animCueTick, posCue, posCueTick, say, sayTick, throwCue, throwCueTick } = props;

    const prevSayRef = useRef(0);
    const prevAnimRef = useRef(0);
    const prevPosRef = useRef(0);
    const prevThrowRef = useRef(0);

    /** 说话（碎碎念、命令气泡、对话回复、清空）：序号变化即执行清空或弹气泡。 */
    const consumeSay = (): void => {
      if (!say || say.seq === prevSayRef.current) return;
      prevSayRef.current = say.seq;
      if (say.kind === 'clear') {
        hub.bubbles.clearWhisper();
        return;
      }
      hub.speak(say.text, say.image, say.url, say.duration, say.anim);
      // 两端各判各的：叶子点名了本端才念，没点名或点了另一端就只弹气泡
      playSayVoice(say);
    };

    /** 点播动画：url 插播一段，名称走菜单同一套动作。 */
    const consumeAnimCue = (): void => {
      const card = hub.card;
      if (!animCue || animCue.seq === prevAnimRef.current) return;
      prevAnimRef.current = animCue.seq;
      // facing 必须在换源前落地，并同步镜像 ref：换源在 onReady 里读它。
      // 未传 facing 时保持当前朝向，不回落 left。
      const explicitFacing = animCue.facing !== undefined;
      if (animCue.facing !== undefined) {
        card.actions.setFacing(animCue.facing);
        card.facingRef.current = animCue.facing;
      }
      // url 形态只插播一段：停漫游、换源播一次，播完由播完判定回正常动画链；
      // 不走菜单动作——裸地址没有文字类、移动类这些属性。
      if (animCue.url !== undefined) {
        hub.stopMotion();
        hub.ownAnim.setCueUrl(animCue.url);
        card.actions.setOnce(true);
        card.actions.bumpSeq(); // 同一地址连播两次时状态不变，递增序号强制再走一遍换源。
        card.actions.setAnim(animCue.url);
        card.actions.setCuePlayback(animCue.playbackId ?? null);
        return;
      }
      if (animCue.name === undefined) return;
      // keepFacing：显式指定的朝向优先于「文字类强制朝左」的镜像修正。
      hub.playByName(animCue.name, animCue.playbackId, explicitFacing);
    };

    /** 位置指令：交给位置跟随；用户正按着宠物时由驱动整拍丢弃。 */
    const consumePosCue = (): void => {
      if (!posCue || posCue.seq === prevPosRef.current) return;
      prevPosRef.current = posCue.seq;
      hub.posFollow.apply(posCue.x, posCue.y, posCue.mode, posCue.duration);
    };

    /** 抛掷指令：交给抛掷驱动。 */
    const consumeThrowCue = (): void => {
      if (!throwCue || throwCue.seq === prevThrowRef.current) return;
      prevThrowRef.current = throwCue.seq;
      hub.applyThrow(throwCue.angle, throwCue.power);
    };

    // 七条指令共用一个 effect：每条自带已消费守卫，只有变化的那条真正动手。
    // 分开写七个 effect 时每个渲染期闭包都要重新订阅，守卫与依赖说明也重复七遍。
    useEffect(() => {
      consumeSay();
      consumeAnimCue();
      consumePosCue();
      consumeThrowCue();
      // 守卫函数每渲染重建，但只读 ref 与当拍的 props；进依赖会让每个渲染都重跑八个守卫。
      // eslint-disable-next-line react-hooks/exhaustive-deps -- 变化原因只有这八个计数器
    }, [sayTick, animCueTick, posCueTick, throwCueTick]);
  };
}
