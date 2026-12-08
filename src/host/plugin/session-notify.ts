/**
 * 会话通知帧：完成提醒的去抖与入队。
 *
 * 不订阅事件（订阅在 session-watch），不渲染气泡；只做「对话完成」的活动门延迟与帧入队。
 * 依赖由 apply 显式传入，模块内不读全局、不建单例。
 * @module dsh-crypto-pet/src/host/plugin/session-notify
 */
import { reduceNotifyFrame, sessionIdOf, withSessionId, type HostNotifyFrame } from '../notify-events.ts';
import { ACTIVITY_GATE_DELAY_MS, hasRunningWork } from './session-activity.ts';
import type { HostSetup } from './setup.ts';
import type { HostContext } from './context.ts';

/** 会话通知的输入：宿主上下文与轮询状态。 */
export type SessionNotifyInput = {
  /** 宿主上下文（apply 收到的那一个）。 */
  ctx: HostContext;
} & Pick<HostSetup, 'state'>;

/**
 * 创建会话通知。
 */
export function createSessionNotify(deps: SessionNotifyInput) {
  const { ctx, state } = deps;
  // 系统通知帧：写进 S 的 sections.notify，浏览器轮询 /state 后弹 toast。
  // 单槽（后到覆盖先到）：1 秒内连弹多条本身没有意义，所以不带 seq / 增量帧队列。
  const pushNotifyFrame = (frame: HostNotifyFrame): void => {
    state.writeSection('notify', frame);
  };

  /** 每会话最后一段回复文本：完成通知的正文靠它。取用即出队——活动门会把它延后 1.5s。 */
  const lastReplyText = new Map<string, string>();

  // 通知活动门（issue #114）：「对话完成」先挂起，到点确认这条会话确实没活了再弹
  // （在跑的子代理 / 团队成员、后台任务、活跃提醒任一非空 → 丢弃这一帧）。
  /** 每会话一个待查定时器（同会话连续收尾只保留最后一次：后到覆盖先到，与单槽帧同语义） */
  const notifyActivityTimers = new Map<string, ReturnType<typeof setTimeout>>();

  /** 排一个活动门定时器：到点确认空闲才推这一帧 */
  const scheduleCompletionNotify = (sessionId: string, event: unknown): void => {
    // 取用即出队：同一回合的 assistant/message 已经到齐，文本不会再变。
    const replyText = lastReplyText.get(sessionId);
    lastReplyText.delete(sessionId);
    const prev = notifyActivityTimers.get(sessionId);
    if (prev !== undefined) clearTimeout(prev);
    notifyActivityTimers.set(
      sessionId,
      setTimeout(() => {
        notifyActivityTimers.delete(sessionId);
        void (async () => {
          if (await hasRunningWork(ctx, sessionId)) return; // 还有活：等真正的收尾轮再弹
          const frame = reduceNotifyFrame(event as Parameters<typeof reduceNotifyFrame>[0], replyText);
          if (frame) pushNotifyFrame(withSessionId(frame, sessionId));
        })();
      }, ACTIVITY_GATE_DELAY_MS),
    );
  };

  return { pushNotifyFrame, lastReplyText, notifyActivityTimers, scheduleCompletionNotify, sessionIdOf };
}
/** 会话通知的产出（供下游工厂按需 Pick）。 */
export type SessionNotify = ReturnType<typeof createSessionNotify>;
