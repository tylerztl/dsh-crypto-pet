/**
 * 通知气泡队列：多条 `/notify` 同时到达时逐条显示，而不是互相覆盖。
 *
 * 每条消息的展示时长仍由它自己的 `duration` 决定；两条之间再等
 * `notifyIntervalSec` 秒（设置页可改），给上一条留出看完与播报的时间。
 * 历史/未读仍由 AlertStore 立即写入，这里只负责气泡与对应动画的出场顺序。
 * @module dsh-crypto-pet/src/host/notify-queue
 */

/** 一条等待展示的通知气泡。 */
export interface NotifyDelivery {
  /** 目标宠物。 */
  readonly petId: string;
  /** 气泡正文。 */
  readonly text: string;
  /** 可选配图（http/https）。 */
  readonly image?: string;
  /** 气泡停留时长（ms）。 */
  readonly duration: number;
  /** 可选事件动画；与气泡同时播放。 */
  readonly anim?: string;
  /** 投递方是否请求语音；真正是否出声还要看设置。 */
  readonly speak: boolean;
  /** 宠物当前显示端（web/desktop/both/none），写 voiceTo 时用。 */
  readonly display: string;
}

/** 队列参数。 */
export interface NotifyQueueOptions {
  /** 真正写 `say` / `anim` 叶子的函数。 */
  readonly write: (delivery: NotifyDelivery) => void;
  /** 当前两条消息之间的间隔（秒）；每次出队现读，改设置无需重建队列。 */
  readonly intervalSec: () => number;
  /** 日志出口。 */
  readonly log?: { info?(message: string): void; warn?(message: string): void };
  /** 每只宠物最多排队多少条（超出丢弃；历史仍保留）。 */
  readonly max?: number;
}

const DEFAULT_INTERVAL_SEC = 8;
const DEFAULT_MAX = 20;

/** 每只宠物独立排队，避免多宠物互相拖延。 */
export class NotifyQueue {
  declare private readonly queues: Map<string, NotifyDelivery[]>;
  declare private readonly timers: Map<string, ReturnType<typeof setTimeout>>;
  declare private readonly writing: Set<string>;
  declare private readonly options: NotifyQueueOptions;
  declare private readonly max: number;
  declare private disposed: boolean;

  constructor(options: NotifyQueueOptions) {
    this.options = options;
    this.queues = new Map();
    this.timers = new Map();
    this.writing = new Set();
    this.max = options.max ?? DEFAULT_MAX;
    this.disposed = false;
  }

  /** 入队一条；返回是否被接受（队列满时丢弃气泡，但告警历史已由调用方写入）。 */
  enqueue(delivery: NotifyDelivery): boolean {
    if (this.disposed) return false;
    const queue = this.queues.get(delivery.petId) ?? [];
    if (queue.length >= this.max) {
      this.options.log?.warn?.(
        `[dsh-crypto-pet] notify queue full (max ${this.max}) pet=${delivery.petId}，已丢弃气泡（历史仍保留）`,
      );
      return false;
    }
    queue.push(delivery);
    this.queues.set(delivery.petId, queue);
    if (!this.writing.has(delivery.petId) && !this.timers.has(delivery.petId)) {
      this.drain(delivery.petId);
    }
    return true;
  }

  /** 清空所有待展示消息并取消计时器（插件卸载时调用）。 */
  dispose(): void {
    this.disposed = true;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.queues.clear();
    this.writing.clear();
  }

  private intervalMs(): number {
    const raw = Number(this.options.intervalSec());
    const sec = Number.isFinite(raw) && raw >= 0 ? Math.min(raw, 600) : DEFAULT_INTERVAL_SEC;
    return sec * 1000;
  }

  private drain(petId: string): void {
    if (this.disposed) return;
    this.writing.add(petId);
    const queue = this.queues.get(petId);
    const delivery = queue?.shift();
    if (delivery === undefined) {
      this.writing.delete(petId);
      this.queues.delete(petId);
      return;
    }
    try {
      this.options.write(delivery);
    } catch (error) {
      this.options.log?.warn?.(
        `[dsh-crypto-pet] notify queue write failed pet=${petId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    this.writing.delete(petId);
    // 即使当前队列已空也要占住这一条消息的展示窗口：同一批通知在 duration+interval
    // 内到达时才会排到后面，而不是把上一条瞬间覆盖掉。
    if (!this.disposed) {
      const wait = Math.max(0, delivery.duration) + this.intervalMs();
      const timer = setTimeout(() => {
        this.timers.delete(petId);
        this.drain(petId);
      }, wait);
      this.timers.set(petId, timer);
      timer.unref?.();
    } else {
      this.queues.delete(petId);
    }
  }
}
