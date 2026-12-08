/**
 * 会话事件 → 系统通知：订阅 DSH 宿主事件，生成通知帧交给 session-notify 入队。
 *
 * 事件源：turn/end、approval/asked、tool/call（ask_user_question）、agent/error。
 * 两道门：会话门（子代理/委派不发）与活动门（只拦「对话完成」，延迟确认没活了再弹）。
 * 不实现帧到文案的映射（归 shared/notify），不写状态（归 session-notify）。
 * @module dsh-crypto-pet/src/host/plugin/session-watch
 */
import {
  agentErrorFrame,
  isCompletionTurnEnd,
  lastAssistantText,
  reduceNotifyFrame,
  sessionIdOf,
  shouldNotifySession,
  withSessionId,
} from '../notify-events.ts';
import { createScheduleRounds } from './schedule-rounds.ts';
import type { SessionNotify } from './session-notify.ts';
import type { HostContext } from './context.ts';

/** 会话事件监听的输入。 */
export type SessionWatchInput = {
  /** 宿主上下文（apply 收到的那一个）。 */
  ctx: HostContext;
  /** 全局开关：定时任务投递开启的轮次是否完全静默。 */
  isAutomationSilent: () => boolean;
} & Pick<SessionNotify, 'lastReplyText'> &
  Pick<SessionNotify, 'notifyActivityTimers'> &
  Pick<SessionNotify, 'pushNotifyFrame'> &
  Pick<SessionNotify, 'scheduleCompletionNotify'>;

/** 注册会话事件监听；返回的清理函数由 ctx.effect 收集。 */
export function registerSessionWatch(deps: SessionWatchInput): void {
  const { ctx, isAutomationSilent, lastReplyText, notifyActivityTimers, pushNotifyFrame, scheduleCompletionNotify } =
    deps;
  // 自动化轮：通知持一个判定器，轮内完全静默。
  const notifySilentRounds = createScheduleRounds(isAutomationSilent);

  ctx.effect(() => {
    const sessionDispose = ctx.on(
      'session/event',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- session/event 载荷无公开类型，any 只用于接收，函数内立刻交给 shouldNotifySession / reduceNotifyFrame 推导
      (session: any, event: any) => {
        // 会话门（issue #82）：子代理 / 委派会话不发通知——你等的是父对话，不是某一路子代理跑完。
        if (!shouldNotifySession(session)) return;
        // 自动化轮完全静默：完成、失败、等待一律不推帧。
        if (notifySilentRounds.observe(sessionIdOf(session), event)) return;
        // 回复正文来源：只记最近一段 assistant 文本，供完成通知的正文使用。
        if (event?.type === 'assistant/message') {
          const text = lastAssistantText(event as { type?: string; data?: Record<string, unknown> });
          if (text) lastReplyText.set(sessionIdOf(session), text);
        }
        // 活动门（issue #114）：「对话完成」延迟确认这条会话确实没活了再弹。
        if (isCompletionTurnEnd(event)) {
          scheduleCompletionNotify(sessionIdOf(session), event);
          return;
        }
        // 非完成收尾（出错 / 输出截断 / 中止）用不到这段正文，一并清掉，免得留到下一次完成。
        if (event?.type === 'turn/end') lastReplyText.delete(sessionIdOf(session));
        const frame = reduceNotifyFrame(event as Parameters<typeof reduceNotifyFrame>[0]);
        // 帧带上「这条通知是哪条会话发出的」：点击时网页据此跳到那条会话（见 withSessionId）
        if (frame) pushNotifyFrame(withSessionId(frame, sessionIdOf(session)));
      },
    );
    // agent/error（agent-loop dispatch.emit）：无回合位置的生成失败。
    const errorDispose = ctx.on(
      'agent/error',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- agent/error 载荷无公开类型，且低版本 DSH 可能不带 error 字段
      (payload: any) => {
        pushNotifyFrame(agentErrorFrame(payload?.error));
      },
    );
    return () => {
      // 卸载时清掉待查的定时器：否则插件已卸载，到点还去写一次 S
      for (const t of notifyActivityTimers.values()) clearTimeout(t);
      notifyActivityTimers.clear();
      sessionDispose();
      errorDispose();
    };
  }, 'dsh-crypto-pet: notify frames');
}
