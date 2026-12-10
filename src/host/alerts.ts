/**
 * 告警存储：第三方插件投递的通知，落盘 + 内存索引，供 /alerts 与 /state 读取。
 *
 * 只做去重、容量与读写；不决定展示（气泡/动画/面板归客户端），不订阅任何事件。
 * 去重：同 source + key 在窗口内只保留一条，计数递增、时间刷新并挪到最前。
 * @module dsh-crypto-pet/src/host/alerts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** 告警级别；决定前端角标颜色与（可选的）动画档位。 */
export const ALERT_LEVELS = ['info', 'warn', 'critical'] as const;
export type AlertLevel = (typeof ALERT_LEVELS)[number];

/** 分类 id：第三方自定义，小写 kebab-case；通知页按实际出现的分类动态生成 Tab。 */
export const CATEGORY_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/;
export type AlertCategory = string;

/** 行情插件的历史提醒都带 `alert:<no>` key：没有显式 url 时按 EQN 原文地址补全。 */
export function derivedArticleUrl(source: string, key: string | undefined): string | undefined {
  if (source !== 'dsh-crypto-market' || key === undefined) return undefined;
  const match = /^alert:(\d+)$/.exec(key);
  return match === null ? undefined : 'https://eqn.news/monitor/' + match[1];
}

/** 一条告警。 */
export interface Alert {
  /** 稳定 id（写入时生成），已读 / 删除按它定位。 */
  id: string;
  /** 投递方标识，用于静音与图标（如 dsh-crypto-market）。 */
  source: string;
  level: AlertLevel;
  /** 分类 id（如 price / market / product 或第三方自定义）。 */
  category: AlertCategory;
  /** 分类展示名；缺省按内置分类名或 id 显示。 */
  categoryDisplay?: string;
  title: string;
  body?: string;
  /** 点击跳转的侧栏页 id（如 dsh-crypto-market）。 */
  page?: string;
  /** 原文链接（http/https）。 */
  url?: string;
  /** 气泡配图（http/https 完整地址）。 */
  image?: string;
  ts: number;
  read: boolean;
  /** 同一条去重命中次数（1 = 没命中过）。 */
  count: number;
}

/** 对外快照：未读数 + 最近若干条。 */
export interface AlertSnapshot {
  unread: number;
  latest: Alert[];
}

/** 投递输入（已由路由校验）。 */
export interface AlertInput {
  source: string;
  level: AlertLevel;
  /** 分类 id（如 price / market / product 或第三方自定义）。 */
  category: AlertCategory;
  /** 分类展示名；缺省按内置分类名或 id 显示。 */
  categoryDisplay?: string;
  title: string;
  body?: string;
  page?: string;
  /** 原文链接（http/https）。 */
  url?: string;
  image?: string;
  /** 去重键；缺省不去重。 */
  key?: string;
}

/** 存储参数。 */
export interface AlertStoreOptions {
  /** 落盘路径（用户数据根下的 alerts.json）。 */
  file: string;
  /** 容量上限，超出丢最旧的。 */
  max?: number;
  /** 去重窗口（ms）。 */
  dedupeWindowMs?: number;
  /** 日志出口。 */
  log?: (level: 'info' | 'warn', message: string) => void;
}

const DEFAULT_MAX = 200;
const DEFAULT_DEDUPE_MS = 60_000;

/** 从磁盘读回告警；坏文件按空列表处理（不阻断插件启动）。 */
function load(file: string, log?: AlertStoreOptions['log']): Alert[] {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is Alert => {
        const a = item as Partial<Alert> | null;
        return (
          !!a &&
          typeof a.id === 'string' &&
          typeof a.source === 'string' &&
          typeof a.title === 'string' &&
          typeof a.ts === 'number' &&
          (ALERT_LEVELS as readonly string[]).includes(String(a.level))
        );
      })
      .map((a) => ({
        ...a,
        category:
          String(a.category) === 'system'
            ? 'price'
            : typeof a.category === 'string' && CATEGORY_PATTERN.test(a.category)
              ? a.category
              : 'price',
        ...(typeof a.categoryDisplay === 'string' && a.categoryDisplay !== ''
          ? { categoryDisplay: a.categoryDisplay }
          : {}),
        url:
          a.url ??
          derivedArticleUrl(
            String(a.source),
            typeof (a as Alert & { key?: unknown }).key === 'string'
              ? String((a as Alert & { key?: unknown }).key)
              : undefined,
          ),
      }));
  } catch {
    log?.('warn', '告警文件缺失或损坏，已按空列表启动：' + file);
    return [];
  }
}

/** 告警存储。 */
export class AlertStore {
  declare private readonly file: string;
  declare private readonly max: number;
  declare private readonly dedupeWindowMs: number;
  declare private readonly log?: AlertStoreOptions['log'];
  /** 新到在前。 */
  declare private list: Alert[];

  constructor(options: AlertStoreOptions) {
    this.file = options.file;
    this.max = options.max ?? DEFAULT_MAX;
    this.dedupeWindowMs = options.dedupeWindowMs ?? DEFAULT_DEDUPE_MS;
    this.log = options.log;
    this.list = load(this.file, this.log).sort((a, b) => b.ts - a.ts);
  }

  /** 最近 limit 条（新到在前）。 */
  recent(limit = 50): Alert[] {
    const n = Math.max(1, Math.min(this.max, Math.floor(limit)));
    return this.list.slice(0, n).map((a) => ({ ...a }));
  }

  /** 未读数。 */
  unread(): number {
    return this.list.reduce((n, a) => (a.read ? n : n + 1), 0);
  }

  /** 未读 + 最近若干条（写 /state 用）。 */
  snapshot(latestCount = 20): AlertSnapshot {
    return { unread: this.unread(), latest: this.recent(latestCount) };
  }

  /** 投递一条；命中同 source+key 窗口时合并到已有条目。 */
  add(input: AlertInput): { alert: Alert; duplicate: boolean } {
    const now = Date.now();
    if (input.key !== undefined && input.key !== '') {
      const hit = this.list.find(
        (a) =>
          a.source === input.source && a.count >= 1 && now - a.ts <= this.dedupeWindowMs && this.keyOf(a) === input.key,
      );
      if (hit) {
        hit.ts = now;
        hit.count += 1;
        hit.read = false;
        hit.title = input.title;
        if (input.body !== undefined) hit.body = input.body;
        if (input.level) hit.level = input.level;
        if (input.category) hit.category = input.category;
        if (input.categoryDisplay !== undefined) hit.categoryDisplay = input.categoryDisplay;
        if (input.page !== undefined) hit.page = input.page;
        if (input.url !== undefined) hit.url = input.url;
        if (input.image !== undefined) hit.image = input.image;
        this.promote(hit);
        this.persist();
        return { alert: { ...hit }, duplicate: true };
      }
    }
    const alert: Alert = {
      id: 'a-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      source: input.source,
      level: input.level,
      category: input.category ?? 'price',
      ...(input.categoryDisplay === undefined ? {} : { categoryDisplay: input.categoryDisplay }),
      title: input.title,
      ...(input.body === undefined ? {} : { body: input.body }),
      ...(input.page === undefined ? {} : { page: input.page }),
      ...(input.url === undefined ? {} : { url: input.url }),
      ...(input.image === undefined ? {} : { image: input.image }),
      ts: now,
      read: false,
      count: 1,
      ...(input.key === undefined ? {} : { key: input.key }),
    } as Alert & { key?: string };
    this.list.unshift(alert);
    this.trim();
    this.persist();
    return { alert: { ...alert }, duplicate: false };
  }

  /** 标记已读：all = 全部；否则只标 ids 命中的。返回剩余未读。 */
  markRead(opts: { all?: boolean; ids?: readonly string[] }): number {
    const ids = new Set(opts.ids ?? []);
    for (const a of this.list) {
      if (opts.all === true || ids.has(a.id)) a.read = true;
    }
    this.persist();
    return this.unread();
  }

  /** 清空全部；返回删除条数。 */
  /** 删除单条；返回是否命中。 */
  remove(id: string): boolean {
    const index = this.list.findIndex((alert) => alert.id === id);
    if (index === -1) return false;
    this.list.splice(index, 1);
    this.persist();
    return true;
  }

  clear(): number {
    const n = this.list.length;
    this.list = [];
    this.persist();
    return n;
  }

  /** 去重键存在条目上（对外形状不暴露）。 */
  private keyOf(alert: Alert): string | undefined {
    return (alert as Alert & { key?: string }).key;
  }

  /** 把条目挪到最前（数组顺序即时间序）。 */
  private promote(alert: Alert): void {
    const i = this.list.indexOf(alert);
    if (i > 0) {
      this.list.splice(i, 1);
      this.list.unshift(alert);
    }
  }

  /** 容量裁剪。 */
  private trim(): void {
    if (this.list.length > this.max) this.list.length = this.max;
  }

  /** 落盘；失败只记日志，不影响投递结果。 */
  private persist(): void {
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(this.file, JSON.stringify(this.list, null, 2), 'utf8');
    } catch (e) {
      this.log?.('warn', '告警写盘失败：' + (e instanceof Error ? e.message : String(e)));
    }
  }
}
