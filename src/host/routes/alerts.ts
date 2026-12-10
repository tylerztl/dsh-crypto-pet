/**
 * 告警路由：`POST /notify` 投递，`GET /alerts` 历史，`POST /alerts/read` 已读，`DELETE /alerts` 清空。
 *
 * 只解析与校验输入、写状态与气泡；展示（角标/面板）归客户端。不主动调模型。
 * @module dsh-crypto-pet/src/host/routes/alerts
 */
import {
  ALERT_LEVELS,
  CATEGORY_PATTERN,
  derivedArticleUrl,
  type AlertCategory,
  type AlertInput,
  type AlertLevel,
} from '../alerts.ts';
import { readAllConfig } from '../config.ts';
import { pickVoiceSurface } from '../surface.ts';
import type { RouteResult } from '../http.ts';
import { failResult, invalidJson, methodNotAllowed, okResult } from './result.ts';
import type { PetRouteDeps, RouteInput } from './types.ts';

/** 一个字段的文本上限。 */
const SOURCE_MAX = 64;
const TITLE_MAX = 80;
const BODY_MAX = 200;
const PAGE_MAX = 64;
/** 气泡停留时长（ms）。 */
const DEFAULT_DURATION_MS = 10_000;
const MAX_DURATION_MS = 60_000;

/** 控制字符：标题与来源里出现即拒绝（防止把终端/日志搅乱）。 */
// eslint-disable-next-line no-control-regex -- 标题/来源必须拒绝 \x00-\x1f 与 \x7f 控制字符，去掉匹配等于放行
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;

/** 文本收窄：trim 后非空、不超长、不含控制字符。 */
function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '' || trimmed.length > max || CONTROL_CHARS.test(trimmed)) return null;
  return trimmed;
}

/** 侧栏页 id：小写 kebab-case。 */
const PAGE_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** http/https 图片地址。 */
function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** 级别：缺省 info，非法拒绝。 */
function levelOf(value: unknown): AlertLevel | null {
  if (value === undefined || value === null) return 'info';
  return typeof value === 'string' && (ALERT_LEVELS as readonly string[]).includes(value)
    ? (value as AlertLevel)
    : null;
}

/** 告警领域：未命中返回 undefined，命中返回应答。 */
export async function handleAlertRoutes(deps: PetRouteDeps, input: RouteInput): Promise<RouteResult | undefined> {
  const { alerts, configPaths, effectivePetList, state } = deps;
  const { body, method, rest, url } = input;

  if (rest === 'notify') {
    if (method !== 'POST') return methodNotAllowed();
    let parsed: unknown;
    try {
      parsed = JSON.parse(body ?? '');
    } catch {
      return invalidJson();
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return invalidJson();
    const o = parsed as Record<string, unknown>;
    const source = text(o.source, SOURCE_MAX);
    const title = text(o.title, TITLE_MAX);
    const level = levelOf(o.level);
    let category: AlertCategory = 'price';
    if (o.category !== undefined) {
      if (typeof o.category !== 'string' || (o.category !== 'system' && !CATEGORY_PATTERN.test(o.category))) {
        return failResult('bad-request', 'category 必须是小写 kebab-case（≤32 字符）');
      }
      // 兼容旧调用方：system 落盘/展示时统一归到 price。
      category = o.category === 'system' ? 'price' : o.category;
    }
    const categoryDisplay = o.categoryDisplay === undefined ? undefined : text(o.categoryDisplay, 32);
    if (o.categoryDisplay !== undefined && categoryDisplay === null) {
      return failResult('bad-request', 'categoryDisplay 必须是 ≤32 字符的文本');
    }
    if (source === null) return failResult('bad-request', `source 必填（≤${SOURCE_MAX} 字符、禁控制字符）`);
    if (title === null) return failResult('bad-request', `title 必填（≤${TITLE_MAX} 字符、禁控制字符）`);
    if (level === null) return failResult('bad-request', `level 必须是 ${ALERT_LEVELS.join(' / ')} 之一`);
    const bodyText = o.body === undefined ? undefined : text(o.body, BODY_MAX);
    if (o.body !== undefined && bodyText === null)
      return failResult('bad-request', `body 必须是 ≤${BODY_MAX} 字符的文本`);
    let page: string | undefined;
    if (o.page !== undefined) {
      const p = typeof o.page === 'string' ? o.page.trim() : '';
      if (p === '' || p.length > PAGE_MAX || !PAGE_ID.test(p)) {
        return failResult('bad-request', 'page 必须是侧栏页 id（小写 kebab-case）');
      }
      page = p;
    }
    let articleUrl: string | undefined;
    if (o.url !== undefined) {
      const link = httpUrl(o.url);
      if (link === null) return failResult('bad-request', 'url 必须是 http/https 完整地址');
      articleUrl = link;
    }
    let image: string | undefined;
    if (o.image !== undefined) {
      const img = httpUrl(o.image);
      if (img === null) return failResult('bad-request', 'image 必须是 http/https 完整地址');
      image = img;
    }
    let key: string | undefined;
    if (o.key !== undefined) {
      const k = text(o.key, SOURCE_MAX);
      if (k === null) return failResult('bad-request', 'key 必须是 1–64 字符');
      key = k;
    }
    if (articleUrl === undefined) articleUrl = derivedArticleUrl(source, key);
    const durationRaw = o.duration === undefined ? DEFAULT_DURATION_MS : Number(o.duration);
    if (!Number.isFinite(durationRaw) || durationRaw < 1000 || durationRaw > MAX_DURATION_MS) {
      return failResult('bad-request', `duration 必须是 1000–${MAX_DURATION_MS} 的毫秒数`);
    }
    const duration = Math.round(durationRaw);

    const inputAlert: AlertInput = {
      source,
      level,
      category,
      ...(categoryDisplay === null || categoryDisplay === undefined ? {} : { categoryDisplay }),
      title,
      ...(bodyText === null || bodyText === undefined ? {} : { body: bodyText }),
      ...(page === undefined ? {} : { page }),
      ...(articleUrl === undefined ? {} : { url: articleUrl }),
      ...(image === undefined ? {} : { image }),
      ...(key === undefined ? {} : { key }),
    };
    const { alert, duplicate } = alerts.add(inputAlert);
    state.writeSection('alerts', alerts.snapshot());

    // 气泡：投递到指定宠物（缺省 = 有效列表第一只）。
    const requested = String(url.searchParams.get('pet') ?? '').trim();
    const pets = effectivePetList();
    const targetPet =
      requested !== '' ? pets.find((p: Record<string, unknown>) => String(p.id) === requested) : pets[0];
    if (targetPet !== undefined) {
      const petId = String(targetPet.id ?? '');
      const textLine = bodyText === undefined ? title : `${title}：${bodyText}`;
      const cfg = readAllConfig(configPaths);
      // 级别 → 动画：配置 animations.events.alert = [info, warn, critical] 时按档位播。
      const pool = cfg.main?.animations as { events?: { alert?: unknown } } | undefined;
      const slots = Array.isArray(pool?.events?.alert) ? (pool.events.alert as unknown[]) : [];
      const idx = ALERT_LEVELS.indexOf(level);
      const slot = slots[idx];
      const anim =
        typeof slot === 'string' ? slot : Array.isArray(slot) ? slot.find((x) => typeof x === 'string') : null;
      const delivery = {
        petId,
        text: textLine,
        ...(image === undefined ? {} : { image }),
        duration,
        ...(typeof anim === 'string' && anim !== '' ? { anim } : {}),
        speak: o.speak === true,
        display: String(targetPet.display ?? ''),
      };
      // 同一条告警在 60s 去重窗口内重复投递时只更新历史，不再重放气泡。
      if (!duplicate) {
        if (deps.notifyQueue !== undefined) deps.notifyQueue.enqueue(delivery);
        else {
          // 路由单测 / 没有装配队列时保留旧的立即展示行为。
          const voiceTo =
            delivery.speak && cfg.main?.voiceAlertEnabled === true ? pickVoiceSurface(delivery.display) : null;
          state.writePet(petId, 'say', {
            text: textLine,
            ...(image === undefined ? {} : { url: image }),
            duration,
            anim: false,
            ...(voiceTo === null ? {} : { voiceTo }),
          });
          if (delivery.anim !== undefined) state.writePet(petId, 'anim', { name: delivery.anim });
        }
      }
    }
    return okResult({ ok: true, id: alert.id, unread: alerts.unread(), duplicate });
  }

  if (rest === 'alerts') {
    if (method === 'GET') {
      const raw = Number(url.searchParams.get('limit') ?? '50');
      const limit = Number.isFinite(raw) ? Math.max(1, Math.min(200, Math.floor(raw))) : 50;
      return okResult({ ok: true, alerts: alerts.recent(limit), unread: alerts.unread() });
    }
    if (method === 'DELETE') {
      const removed = alerts.clear();
      state.writeSection('alerts', alerts.snapshot());
      return okResult({ ok: true, removed, unread: 0 });
    }
    return methodNotAllowed();
  }

  if (rest.startsWith('alerts/') && rest !== 'alerts/read') {
    if (method !== 'DELETE') return methodNotAllowed();
    let id: string;
    try {
      id = decodeURIComponent(rest.slice('alerts/'.length));
    } catch {
      return failResult('bad-request', 'id 编码非法');
    }
    if (id === '') return failResult('bad-request', 'id 必填');
    const removed = alerts.remove(id);
    state.writeSection('alerts', alerts.snapshot());
    return okResult({ ok: true, removed: removed ? 1 : 0, unread: alerts.unread() });
  }

  if (rest === 'alerts/read') {
    if (method !== 'POST') return methodNotAllowed();
    let parsed: unknown = {};
    if (body !== undefined && body.trim() !== '') {
      try {
        parsed = JSON.parse(body);
      } catch {
        return invalidJson();
      }
    }
    const o = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    const all = o.all === true;
    const ids = Array.isArray(o.ids) ? o.ids.filter((x): x is string => typeof x === 'string' && x !== '') : undefined;
    if (!all && (ids === undefined || ids.length === 0)) {
      return failResult('bad-request', '需要 all:true 或非空 ids');
    }
    const unread = alerts.markRead({ ...(all ? { all: true } : {}), ...(ids === undefined ? {} : { ids }) });
    state.writeSection('alerts', alerts.snapshot());
    return okResult({ ok: true, unread });
  }

  return undefined;
}
