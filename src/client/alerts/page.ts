/**
 * 「加密宠物 → 消息通知」侧栏页：告警历史列表（按参考稿布局）+ 左侧导航入口。
 *
 * 数据来自宿主 GET /alerts；分类取告警的 category（旧数据按 price 处理）。
 * 页面只读展示与两处置写：全部已读、清空；点条目标记已读并按 page 跳转对应插件页。
 * 颜色全部读 DSH 主题 token，背景跟随当前主题。
 * @module dsh-crypto-pet/src/client/alerts/page
 */
import { ROUTE_PATH } from '../../shared/constants.ts';
import {
  attachmentUrl,
  avatarUrl,
  clearHistory,
  fetchHistory,
  memeUrl,
  sendMessage,
  type ChatMessageView,
} from '../chat/api.ts';
import { setSidebarPetMode } from '../pet/overlay-mode.ts';
import { encodeImageFile } from '../../shared/chat/encode.ts';
import { firstImageFromClipboard } from '../../shared/chat/image-pick.ts';
import type { ChatAttachment } from '../../shared/chat/send.ts';
import { flattenConfigPets } from '../../shared/config.ts';
import type { Pet } from '../../shared/types.ts';
import { navigateToPanel } from './nav.ts';
import type { ReactNode } from 'react';
import type { jsx } from 'react/jsx-runtime';

/** 侧栏入口 / 主面板共用的 id。 */
export const ALERTS_PANEL_ID = 'dsh-crypto-pet';

/** 一行告警（宿主 /alerts 的线上形状）。 */
interface AlertRow {
  id: string;
  source: string;
  level: 'info' | 'warn' | 'critical';
  category?: string;
  categoryDisplay?: string;
  title: string;
  body?: string;
  page?: string;
  url?: string;
  image?: string;
  ts: number;
  read: boolean;
  count: number;
}

/** react 能力（由 factory 注入，端上不 import react）。 */
export interface AlertPageRt {
  h: typeof jsx;
  useState: <T>(initial: T | (() => T)) => [T, (next: T | ((prev: T) => T)) => void];
  useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => void;
  useRef: <T>(initial: T) => { current: T };
}

/** 文案取值。 */
type Translate = (key: string) => string;

/** 调用 jsx-runtime 的 h：把变参 children 包成 props.children，key 走第三参数。 */
type El = (type: string, props?: Record<string, unknown> | null, ...children: ReactNode[]) => ReactNode;

function makeEl(h: typeof jsx): El {
  return (type, props, ...children) => {
    const { key, ...rest } = props ?? {};
    const merged = {
      ...rest,
      ...(children.length === 0 ? {} : { children: children.length === 1 ? children[0] : children }),
    };
    return h(type as never, merged as never, key as never) as ReactNode;
  };
}

/** 内置分类的展示文案键；第三方自定义分类用 categoryDisplay，缺省显示 id。 */
const CATEGORY_LABEL: Readonly<Record<string, string>> = {
  price: 'tabPrice',
  market: 'tabMarket',
  product: 'tabProduct',
};

/** 分类 id：第三方可自定义；缺失归到 price。 */
function categoryOf(alert: AlertRow): string {
  return typeof alert.category === 'string' && alert.category !== '' ? alert.category : 'price';
}

/** 分类展示名：优先投递时给的 categoryDisplay，其次内置文案，最后原样 id。 */
function categoryText(t: Translate, alert: AlertRow): string {
  if (alert.categoryDisplay !== undefined && alert.categoryDisplay !== '') return alert.categoryDisplay;
  const key = CATEGORY_LABEL[categoryOf(alert)];
  return key === undefined ? categoryOf(alert) : t(key);
}

/** 相对时间：刚刚 / N 分钟前 / N 小时前 / 昨天 HH:MM / M月D日 HH:MM。 */
function relativeTime(t: Translate, ts: number, now: number): string {
  const diff = Math.max(0, now - ts);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return t('justNow');
  if (minutes < 60) return t('minutesAgo').replace('{n}', String(minutes));
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('hoursAgo').replace('{n}', String(hours));
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) {
    return t('yesterday').replace('{time}', `${hh}:${mm}`);
  }
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm}`;
}

/** 分类图标：铃铛 / 火焰 / 方块。 */
function CategoryGlyph(el: El, category: string, size = 22): ReactNode {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.8,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  } as const;
  if (category === 'market') {
    return el(
      'svg',
      common,
      el('path', {
        d: 'M12 3c2.5 3 4 5.2 4 8a4 4 0 0 1-8 0c0-1.2.4-2.3 1-3.2.3 1 .9 1.7 1.6 2 .6-2.3 1.4-4.2 1.4-6.8Z',
      }),
      el('path', { d: 'M8 15.5c1 1.8 2.4 2.7 4 2.7s3-.9 4-2.7' }),
    );
  }
  if (category === 'product') {
    return el(
      'svg',
      common,
      el('path', { d: 'm12 3 7 4v10l-7 4-7-4V7l7-4Z' }),
      el('path', { d: 'm5 7 7 4 7-4' }),
      el('path', { d: 'M12 11v10' }),
    );
  }
  return el(
    'svg',
    common,
    el('path', { d: 'M18 8a6 6 0 1 0-12 0c0 7-2 7-2 9h16c0-2-2-2-2-9' }),
    el('path', { d: 'M10 21h4' }),
  );
}

/** 侧栏导航图标：铃铛 + 宠物耳朵。 */
export function makeAlertsNavIcon(rt: { h: typeof jsx }) {
  const el = makeEl(rt.h);
  return function AlertsNavIcon(props: { size?: number }) {
    const size = props.size ?? 18;
    return el(
      'svg',
      {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 1.8,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      el('path', { d: 'M18 8a6 6 0 1 0-12 0c0 7-2 7-2 9h16c0-2-2-2-2-9' }),
      el('path', { d: 'M10 21h4' }),
      el('path', { d: 'm9 3-1.5-1.5M15 3l1.5-1.5' }),
    );
  };
}

/** 样式：全部走主题 token；分类色仅作图标/标签点缀。 */
const CSS = `
body.dcp-pet-sidebar .dsh-crypto-pet-root[data-corner]{position:fixed;left:var(--dcp-pet-side-center,50%);transform:translateX(-50%);bottom:var(--dcp-pet-side-bottom,24px);top:auto;right:auto;}
.dcp-page{--dcp-accent:var(--dsw-alias-brand-primary);display:flex;height:100%;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.dcp-side{width:280px;flex:none;display:flex;flex-direction:column;gap:4px;padding:16px 10px;border-right:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.dcp-side__newrow{flex:none;margin:0 2px 8px}
.dcp-side__new{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;height:38px;padding:8px 12px;box-sizing:border-box;border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-button-elevated-fill);color:var(--dsw-alias-label-primary);font-size:14px;font-weight:500;line-height:22px;cursor:pointer}
.dcp-side__new:hover:not(:disabled){background:var(--dsw-alias-button-floating-hover)}
.dcp-side__new:disabled{opacity:.5;cursor:default}
.dcp-side__newlabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcp-side__item{display:flex;align-items:center;gap:10px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);padding:9px 10px;border-radius:8px;font-size:13px;cursor:pointer;text-align:left}
.dcp-side__item:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dcp-side__item.is-active{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:650}
.dcp-side__icon{display:inline-flex;align-items:center;justify-content:center}
.dcp-main{flex:1;min-width:0;min-height:0;overflow:auto;padding:clamp(16px,3vh,32px) 18px;box-sizing:border-box}
.dcp-main .dcp-alerts{background:transparent;padding:0;height:auto;overflow:visible;box-sizing:border-box}
.dcp-chat{width:min(620px,100%);height:auto;min-height:100%;margin:0 auto;display:flex;flex-direction:column;gap:12px}
.dcp-chat__history{flex:none;min-height:0;overflow:visible;display:flex;flex-direction:column;gap:8px;padding:2px}
.dcp-chat__msgrow{display:flex;gap:8px;align-items:flex-start;max-width:85%}
.dcp-chat__msgrow.is-assistant{align-self:flex-start}
.dcp-chat__msgrow.is-user{align-self:flex-end;justify-content:flex-end}
.dcp-chat__avatar{width:32px;height:32px;border-radius:50%;object-fit:cover;flex:none;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1)}
.dcp-chat__msg{max-width:100%;padding:8px 11px;border-radius:10px;font-size:13px;line-height:1.55;white-space:pre-wrap;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1)}
.dcp-chat__image{display:block;max-width:190px;max-height:190px;border-radius:8px;margin-bottom:4px;object-fit:contain}
.dcp-chat__msg.is-user{background:var(--dsw-alias-bg-layer-2)}
.dcp-chat__empty{margin:auto;color:var(--dsw-alias-label-secondary);font-size:12.5px}
.dcp-chat__error{display:flex;align-items:flex-start;gap:8px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 30%,transparent);border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);color:var(--dsw-alias-state-error-primary);font-size:12px;padding:8px 10px}
.dcp-chat__errortext{flex:1;min-width:0}
.dcp-chat__errorclose{border:0;background:transparent;color:inherit;font-size:15px;line-height:1;padding:0 2px;cursor:pointer}
.dcp-interact{display:flex;flex-direction:column;gap:14px;padding:4px 0 8px;width:min(620px,100%);margin:0 auto}
.dcp-interact__title{margin:0;font-size:16px;font-weight:650}
.dcp-interact__head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.dcp-interact__tabs{display:inline-flex;gap:2px;padding:3px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.dcp-interact__tab{border:0;background:transparent;color:var(--dsw-alias-label-secondary);padding:6px 16px;border-radius:8px;font-size:12.5px;cursor:pointer}
.dcp-interact__tab:hover{color:var(--dsw-alias-label-primary)}
.dcp-interact__tab.is-active{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}
.dcp-interact.is-meme{height:min(72vh,720px);min-height:380px;display:flex;flex-direction:column;gap:12px}
.dcp-main.is-meme{display:flex;flex-direction:column;overflow:hidden;padding-bottom:16px}
.dcp-main.is-meme .dcp-interact.is-meme{flex:1;height:auto;min-height:0}
.dcp-main.is-chat{display:flex;flex-direction:column;overflow:hidden;padding-bottom:16px}
.dcp-main.is-chat .dcp-chat{width:100%;max-width:none;flex:1;height:auto;min-height:0}
.dcp-main.is-chat .dcp-chat__history{flex:1;min-height:0;overflow:auto;padding:2px max(0px,calc((100% - 620px)/2))}
.dcp-main.is-chat .dcp-chat__composer{position:static;width:min(620px,100%);margin:0 auto}
.dcp-meme-layout{display:flex;flex-direction:column;gap:10px;flex:1;min-height:0}
.dcp-meme-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px;flex:1;min-height:0;overflow:auto;align-content:start;padding-right:4px}
.dcp-interact__whisper{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:0;border-radius:8px;padding:7px 16px;min-height:30px;background:var(--dsw-alias-button-info-fill,var(--dcp-accent,#4d6bfe));color:var(--dsw-alias-label-on-color,#fff);font-size:12.5px;font-weight:600;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.dcp-interact__whisper:hover:not(:disabled){background:var(--dsw-alias-button-info-hover,var(--dcp-accent,#4d6bfe))}
.dcp-interact__whisper:disabled{opacity:.5;cursor:default}
.dcp-interact__dock{flex:none;height:180px}
.dcp-interact__preview{display:flex;gap:14px;height:100%;box-sizing:border-box;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.dcp-interact__previewimgwrap{width:140px;flex:none;border-radius:9px;background:var(--dsw-alias-bg-layer-2);display:flex;align-items:center;justify-content:center;overflow:hidden;color:var(--dsw-alias-label-secondary);font-size:12px}
.dcp-interact__previewempty{opacity:.7}
.dcp-interact__previewimg{max-width:100%;max-height:100%;object-fit:contain;border-radius:8px}
.dcp-interact__previewmain{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.dcp-interact__previewtext{flex:1;min-height:0;overflow:auto;font-size:13px;line-height:1.55;white-space:pre-wrap;color:var(--dsw-alias-label-primary)}
.dcp-interact__previewactions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex:none;flex-wrap:wrap}
.dcp-interact__previewactions .dcp-interact__msg{margin-right:auto;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dcp-meme-card{display:flex;flex-direction:column;gap:6px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:8px;cursor:pointer;color:var(--dsw-alias-label-primary);text-align:center}
.dcp-meme-card:hover:not(:disabled){border-color:var(--dcp-accent);background:var(--dsw-alias-bg-layer-2)}
.dcp-meme-card:disabled{opacity:.5;cursor:default}
.dcp-meme-card__img{width:100%;aspect-ratio:1;object-fit:contain;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.dcp-meme-card__name{font-size:12px;line-height:1.35;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.dcp-anim-sections{display:flex;flex-direction:column;gap:14px}
.dcp-anim-section{display:flex;flex-direction:column;gap:8px}
.dcp-anim-title{margin:0;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dcp-anim-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
.dcp-anim-card{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:10px 12px;text-align:left;font-size:13px;cursor:pointer}
.dcp-anim-card:hover{background:var(--dsw-alias-bg-layer-2)}
.dcp-anim-card:disabled{opacity:.45;cursor:default}
.dcp-interact__empty{font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.dcp-interact__msg{font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.dcp-chat__composer{position:sticky;bottom:0;z-index:2;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:10px 10px 8px;display:flex;flex-direction:column;gap:8px;transition:border-color .15s;box-shadow:0 6px 20px rgba(0,0,0,.08)}
.dcp-chat__composer:focus-within{border-color:var(--dcp-accent)}
.dcp-chat__preview{width:64px;height:64px;border-radius:8px;object-fit:cover;border:1px solid var(--dsw-alias-border-l1);display:block}
.dcp-chat__input{width:100%;min-height:56px;max-height:180px;border:0;outline:none;resize:none;field-sizing:content;background:transparent;color:var(--dsw-alias-label-primary);font:13.5px/1.55 inherit}
.dcp-chat__row{display:flex;align-items:center;gap:12px}
.dcp-chat__roundbtn{display:grid;place-items:center;flex:none;width:32px;height:32px;border:none;border-radius:999px;background:var(--dsw-specific-selector,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);cursor:pointer}
.dcp-chat__roundbtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-solid,var(--dsw-alias-bg-layer-2))}
.dcp-chat__send{display:grid;place-items:center;flex:none;width:32px;height:32px;border:none;border-radius:999px;background:var(--dsw-alias-button-info-fill,var(--dcp-accent));color:var(--dsw-alias-label-on-color,#fff);cursor:pointer;transition:background-color .1s ease;margin-left:auto}
.dcp-chat__send:hover:not(:disabled){background:var(--dsw-alias-button-info-hover,var(--dcp-accent))}
.dcp-chat__send:disabled{opacity:.4;cursor:default}
.dcp-chat__sending{animation:dcp-spin .8s linear infinite}
@keyframes dcp-spin{to{transform:rotate(360deg)}}
.dcp-settings{width:min(860px,100%);margin:0 auto;padding-bottom:28px}
.dcp-settings .dsh-crypto-pet-cfg-shell{max-width:860px;margin:0 auto}
.dcp-settings .dsh-crypto-pet-cfg__actions{position:sticky;bottom:-1px;z-index:2;background:var(--dsw-alias-bg-base);padding:10px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.dcp-alerts{--dcp-accent:var(--dsw-alias-brand-primary);background:transparent;color:var(--dsw-alias-label-primary);height:auto;overflow:visible;padding:0;font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
.dcp-alerts__inner{width:min(760px,100%);margin:0 auto;background:transparent;border:0;border-radius:0;box-shadow:none}
.dcp-alerts__unread{display:inline-flex;align-items:center;border-radius:999px;padding:2px 8px;background:color-mix(in srgb,var(--dcp-accent) 12%,transparent);color:var(--dcp-accent);font-size:11px;font-weight:650;white-space:nowrap}
.dcp-alerts__actions{margin-left:auto;display:flex;align-items:center;gap:6px}
.dcp-alerts__pill{border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);border-radius:8px;padding:5px 10px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.dcp-alerts__pill:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.dcp-alerts__pill:disabled{opacity:.45;cursor:default}
.dcp-alerts__pill:hover{background:var(--dsw-alias-bg-layer-1)}
.dcp-alerts__iconbtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dcp-alerts__iconbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dcp-alerts__confirm{display:flex;align-items:center;gap:8px;margin:0 12px 8px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);font-size:12px}
.dcp-alerts__confirm button{border:0;border-radius:6px;padding:3px 9px;font-size:11px;cursor:pointer;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dcp-alerts__confirm button.is-danger{background:var(--dsw-alias-state-error-primary);color:#fff}
.dcp-alerts__sectionhead{display:flex;align-items:center;gap:8px;padding:16px 16px 10px}
.dcp-alerts__sectiontitle{margin:0;font-size:16px;font-weight:650;color:var(--dsw-alias-label-primary)}
.dcp-alerts__toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 12px 12px}
.dcp-alerts__tabs{display:inline-flex;gap:2px;margin:0;padding:3px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2);overflow:auto;max-width:calc(100% - 24px)}
.dcp-alerts__tab{position:relative;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12.5px;padding:6px 12px;cursor:pointer;white-space:nowrap;border-radius:8px}
.dcp-alerts__tab:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.dcp-alerts__tab.is-active{color:var(--dsw-alias-label-primary);font-weight:650;background:var(--dsw-alias-bg-layer-1);box-shadow:0 1px 3px rgba(0,0,0,.08)}
.dcp-alerts__filter{border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:8px;padding:6px 10px;font-size:12px;cursor:pointer;white-space:nowrap}
.dcp-alerts__filter:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dcp-alerts__filter.is-active{border-color:var(--dcp-accent);color:var(--dcp-accent);background:color-mix(in srgb,var(--dcp-accent) 8%,transparent)}
.dcp-alerts__group{padding:6px 16px 4px;font-size:11px;font-weight:650;color:var(--dsw-alias-label-secondary);letter-spacing:.02em}
.dcp-alerts__skeleton{padding:0 12px 12px;display:flex;flex-direction:column;gap:8px}
.dcp-alerts__skeletonrow{height:64px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:linear-gradient(90deg,var(--dsw-alias-bg-layer-1),var(--dsw-alias-bg-layer-2),var(--dsw-alias-bg-layer-1));background-size:200% 100%;animation:dcp-skeleton 1.2s linear infinite}
@keyframes dcp-skeleton{from{background-position:200% 0}to{background-position:-200% 0}}
.dcp-alerts__row{--dcp-cat:var(--dcp-accent);display:flex;gap:12px;align-items:flex-start;margin:0 12px 8px;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-left:3px solid var(--dsw-alias-border-l2);border-radius:12px;background:transparent;cursor:default;transition:background .15s,box-shadow .15s,transform .15s}
.dcp-alerts__row[data-category="price"]{--dcp-cat:var(--dsw-alias-state-idle-primary)}
.dcp-alerts__row[data-category="market"]{--dcp-cat:var(--dsw-alias-state-warn-primary)}
.dcp-alerts__row[data-category="product"]{--dcp-cat:var(--dcp-accent)}
.dcp-alerts__row.is-unread{border-left-color:var(--dsw-alias-state-warn-primary);background:transparent}
.dcp-alerts__row.is-clickable{cursor:pointer}
.dcp-alerts__row.is-clickable:hover{background:var(--dsw-alias-bg-layer-2);box-shadow:0 6px 16px rgba(0,0,0,.08);transform:translateY(-1px)}
.dcp-alerts__avatarwrap{position:relative;flex:none;margin-top:1px}
.dcp-alerts__avatar{width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--dcp-cat) 12%,transparent);color:var(--dcp-cat)}
.dcp-alerts__delete{position:absolute;inset:0;width:100%;height:100%;border:1px solid var(--dsw-alias-state-error-primary);border-radius:50%;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-state-error-primary);padding:0;display:flex;align-items:center;justify-content:center;cursor:pointer;opacity:0;pointer-events:none;transition:opacity .12s,background .12s,color .12s;z-index:2}
.dcp-alerts__row:hover .dcp-alerts__delete,.dcp-alerts__row:focus-within .dcp-alerts__delete{opacity:1;pointer-events:auto}
.dcp-alerts__delete:hover{background:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-bg-layer-1)}
.dcp-alerts__row.is-deleting{animation:dcp-alert-delete .22s ease forwards;pointer-events:none}
@keyframes dcp-alert-delete{to{opacity:0;transform:translateX(14px) scale(.985)}}
@media (hover:none){.dcp-alerts__delete{opacity:1;pointer-events:auto}}



.dcp-alerts__main{min-width:0;flex:1}
.dcp-alerts__rowtitle{display:flex;align-items:center;gap:8px}
.dcp-alerts__rowtitle strong{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcp-alerts__time{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:11px;white-space:nowrap;flex:none}
.dcp-alerts__snippet{margin-top:4px;color:var(--dsw-alias-label-secondary);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcp-alerts__body{margin-top:6px;color:var(--dsw-alias-label-secondary);font-size:12px;white-space:pre-wrap}
.dcp-alerts__tags{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px}
.dcp-alerts__source{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border:1px solid var(--dsw-alias-border-l2);border-radius:5px;padding:2px 7px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:600;cursor:pointer}
.dcp-alerts__source:hover{color:var(--dcp-accent);border-color:var(--dcp-accent)}
.dcp-alerts__tag{display:inline-flex;align-items:center;padding:2px 7px;border-radius:5px;font-size:11px;font-weight:600;background:color-mix(in srgb,var(--dcp-cat) 12%,transparent);color:var(--dcp-cat)}



.dcp-alerts__speak{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);margin:0;flex:none;cursor:pointer;transition:background .15s,color .15s}
.dcp-alerts__speak:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dcp-accent)}
.dcp-alerts__speak:disabled{opacity:.4;cursor:default}
.dcp-alerts__speak.is-speaking{color:var(--dcp-accent);animation:dcp-speak-pulse .9s ease-in-out infinite}
@keyframes dcp-speak-pulse{50%{opacity:.45}}
.dcp-alerts__link{margin-top:6px;border:0;background:transparent;color:var(--dcp-accent);font-size:12px;padding:0;cursor:pointer;text-align:left}
.dcp-alerts__empty{padding:48px 16px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12.5px}
.dcp-alerts__empty strong{display:block;color:var(--dsw-alias-label-primary);font-size:13.5px;margin-bottom:5px}
.dcp-alerts__empty svg{opacity:.5;margin-bottom:8px}
.dcp-alerts__error{padding:18px 12px;color:var(--dsw-alias-state-error-primary);font-size:12px}

@media (max-width:720px){
.dcp-page{flex-direction:column}
.dcp-side{width:auto;flex-direction:row;align-items:center;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l1);padding:8px;overflow:auto}
.dcp-side__newrow{flex:none;margin:0 2px 8px}
.dcp-side__new{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;height:38px;padding:8px 12px;box-sizing:border-box;border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-button-elevated-fill);color:var(--dsw-alias-label-primary);font-size:14px;font-weight:500;line-height:22px;cursor:pointer}
.dcp-side__new:hover:not(:disabled){background:var(--dsw-alias-button-floating-hover)}
.dcp-side__new:disabled{opacity:.5;cursor:default}
.dcp-side__newlabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcp-side__item{flex:1;justify-content:center;white-space:nowrap}
.dcp-main{padding:14px}
body.dcp-pet-sidebar .dsh-crypto-pet-root[data-corner]{left:var(--dcp-pet-side-center,50%);transform:translateX(-50%);bottom:var(--dcp-pet-side-bottom,24px);}
.dcp-interact__previewimgwrap{width:100px}
}
`;

/** 造页面组件；`t` 与 locale 由 slot 注入。 */
export function makeAlertsPage(rt: AlertPageRt) {
  const { h, useEffect, useRef, useState } = rt;
  const el = makeEl(h);

  return function AlertsPage(props: {
    t: Translate;
    /** 侧栏标题解析：按页 id 取 DSH 注册的插件标题，拿不到时回退 source。 */
    panelTitle?: (page: string) => string | undefined;
    SettingsPanel?: (settingsProps: {
      onReload?: () => Promise<boolean>;
      onDirtyChange?: (dirty: boolean) => void;
    }) => ReactNode;
  }) {
    const t = props.t;
    const [items, setItems] = useState<AlertRow[] | null>(null);
    const [failed, setFailed] = useState(false);
    const [tab, setTab] = useState('all');
    const [unreadOnly, setUnreadOnly] = useState(false);
    const [now, setNow] = useState(Date.now());
    const [confirmClear, setConfirmClear] = useState(false);
    const [expanded, setExpanded] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<string | null>(null);
    const [speakingId, setSpeakingId] = useState<string | null>(null);
    const [speakError, setSpeakError] = useState('');
    const [pet, setPet] = useState<Pet | null>(null);
    const [asleep, setAsleep] = useState(false);
    const [interactTab, setInteractTab] = useState<'meme' | 'anim'>('meme');
    // 页面内的四个分区：消息 / 对话 / 互动 / 设置。
    const [view, setView] = useState<'messages' | 'chat' | 'interact' | 'settings'>('chat');
    const [settingsDirty, setSettingsDirty] = useState(false);
    const [chatMessages, setChatMessages] = useState<ChatMessageView[]>([]);
    const [chatText, setChatText] = useState('');
    const [chatAttachment, setChatAttachment] = useState<ChatAttachment | null>(null);
    const [chatPreview, setChatPreview] = useState('');
    const [chatSending, setChatSending] = useState(false);
    const [chatError, setChatError] = useState('');
    const [chatClearing, setChatClearing] = useState(false);
    const [interactMessage, setInteractMessage] = useState('');
    const [interactBusy, setInteractBusy] = useState(false);
    const [interactReply, setInteractReply] = useState<{ text: string; image?: string } | null>(null);
    const chatFileRef = useRef<HTMLInputElement | null>(null);
    const chatHistoryRef = useRef<HTMLDivElement | null>(null);
    const sideRef = useRef<HTMLElement | null>(null);
    // 宠物页打开时，把全局可交互宠物固定到侧栏底部（离开页面后回到角落位置）。
    useEffect(() => {
      document.body.classList.add('dcp-pet-sidebar');
      setSidebarPetMode(true);
      return () => {
        document.body.classList.remove('dcp-pet-sidebar');
        setSidebarPetMode(false);
      };
    }, []);

    // 整个页面被关掉/刷新时，浏览器再提醒一次。
    useEffect(() => {
      if (!settingsDirty) return;
      const onBeforeUnload = (event: BeforeUnloadEvent): void => {
        event.preventDefault();
        event.returnValue = '';
      };
      window.addEventListener('beforeunload', onBeforeUnload);
      return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [settingsDirty]);

    // 侧栏宽度按宠物本体放大，并把全局宠物居中固定在侧栏底部（页面自己的侧栏，不是 DSH 外壳）。
    useEffect(() => {
      const sync = (): void => {
        const rect = sideRef.current?.getBoundingClientRect();
        if (rect === undefined) return;
        document.body.style.setProperty('--dcp-pet-side-center', rect.left + rect.width / 2 + 'px');
        document.body.style.setProperty('--dcp-pet-side-bottom', window.innerHeight - rect.bottom + 24 + 'px');
      };
      sync();
      window.addEventListener('resize', sync);
      return () => {
        window.removeEventListener('resize', sync);
        document.body.style.removeProperty('--dcp-pet-side-center');
        document.body.style.removeProperty('--dcp-pet-side-bottom');
      };
    }, []);

    const load = () => {
      void fetch(ROUTE_PATH + '/alerts?limit=200', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { ok?: boolean; alerts?: AlertRow[] } | null) => {
          if (!body || body.ok !== true || !Array.isArray(body.alerts)) {
            setFailed(true);
            return;
          }
          setFailed(false);
          setItems(body.alerts);
        })
        .catch(() => setFailed(true));
    };

    useEffect(() => {
      load();
      const timer = window.setInterval(load, 5000);
      const onVisible = () => {
        if (document.visibilityState === 'visible') load();
      };
      document.addEventListener('visibilitychange', onVisible);
      return () => {
        window.clearInterval(timer);
        document.removeEventListener('visibilitychange', onVisible);
      };
    }, []);

    useEffect(() => {
      const timer = window.setInterval(() => setNow(Date.now()), 30_000);
      return () => window.clearInterval(timer);
    }, []);

    const loadPet = () => {
      void (async () => {
        try {
          const [cfgRes, stateRes] = await Promise.all([
            fetch(ROUTE_PATH + '/config', { cache: 'no-store' }),
            fetch(ROUTE_PATH + '/state', { cache: 'no-store' }),
          ]);
          if (!cfgRes.ok) return;
          const merged = (await cfgRes.json()) as Record<string, Record<string, unknown>>;
          const first = flattenConfigPets(merged)[0] ?? null;
          setPet(first);
          if (stateRes.ok && first !== null) {
            const state = (await stateRes.json()) as {
              pets?: Record<string, { sleep?: { data?: unknown } }>;
            };
            setAsleep(Boolean(state.pets?.[first.id]?.sleep?.data));
          }
        } catch {
          /* 控制区拿不到配置时保持禁用，不影响通知列表 */
        }
      })();
    };

    useEffect(() => {
      loadPet();
      const onConfig = () => loadPet();
      window.addEventListener('dsh-crypto-pet:config-applied', onConfig);
      return () => window.removeEventListener('dsh-crypto-pet:config-applied', onConfig);
    }, []);

    // 对话历史：切到对话页或宠物变化时拉一次；发送成功后再拉一次。
    useEffect(() => {
      if (view !== 'chat' || pet === null) return;
      let alive = true;
      void fetchHistory(pet.id)
        .then((messages) => {
          if (alive) setChatMessages(messages);
        })
        .catch(() => {
          /* 历史失败不挡输入，用户可以继续发 */
        });
      return () => {
        alive = false;
      };
    }, [view, pet]);

    const all = items ?? [];
    // 分类只来自实际消息：没有消息时 tabs 只有「全部」。
    const categoryLabels = new Map<string, string>();
    for (const alert of all) {
      const id = categoryOf(alert);
      if (!categoryLabels.has(id)) categoryLabels.set(id, categoryText(t, alert));
    }
    const tabs: Array<{ id: string; label: string }> = [
      { id: 'all', label: t('tabAll') },
      ...[...categoryLabels].map(([id, label]) => ({ id, label })),
    ];
    const counts: Record<string, number> = { all: all.length };
    for (const id of categoryLabels.keys()) {
      counts[id] = all.filter((alert) => categoryOf(alert) === id).length;
    }
    const visible = (tab === 'all' ? all : all.filter((a) => categoryOf(a) === tab)).filter(
      (a) => !unreadOnly || !a.read,
    );
    const unread = all.filter((a) => !a.read).length;

    // 当前分类的消息被清空/删完后，回到「全部」。
    useEffect(() => {
      if (tab !== 'all' && !categoryLabels.has(tab)) setTab('all');
    }, [tab, items]);

    const markAll = () => {
      setItems((prev) => (prev ?? []).map((a) => ({ ...a, read: true })));
      void fetch(ROUTE_PATH + '/alerts/read', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ all: true }),
      }).catch(() => undefined);
    };

    const clearAll = () => {
      setConfirmClear(false);
      setItems([]);
      void fetch(ROUTE_PATH + '/alerts', { method: 'DELETE' }).catch(() => undefined);
    };

    const openRow = (alert: AlertRow) => {
      if (!alert.read) {
        setItems((prev) => (prev ?? []).map((a) => (a.id === alert.id ? { ...a, read: true } : a)));
        void fetch(ROUTE_PATH + '/alerts/read', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ids: [alert.id] }),
        }).catch(() => undefined);
      }
      if (typeof alert.url === 'string' && alert.url !== '') {
        window.open(alert.url, '_blank', 'noopener,noreferrer');
        return;
      }
      if (typeof alert.page === 'string' && alert.page !== '') {
        navigateToPanel(alert.page);
        return;
      }
      setExpanded((prev) => (prev === alert.id ? null : alert.id));
    };

    const deleteRow = (alert: AlertRow): void => {
      if (deleting !== null) return;
      const previous = items;
      // 先播 220ms 的退场动画，再从列表移除；失败则整条恢复。
      setDeleting(alert.id);
      window.setTimeout(() => {
        setItems((prev) => (prev ?? []).filter((a) => a.id !== alert.id));
        setExpanded((prev) => (prev === alert.id ? null : prev));
        setDeleting(null);
        void fetch(ROUTE_PATH + '/alerts/' + encodeURIComponent(alert.id), { method: 'DELETE' })
          .then((res) => {
            if (!res.ok) setItems(previous);
          })
          .catch(() => setItems(previous));
      }, 220);
    };

    const petId = pet?.id ?? '';
    const speakAlert = async (alert: AlertRow): Promise<void> => {
      if (speakingId !== null || petId === '') return;
      setSpeakingId(alert.id);
      setSpeakError('');
      const text = [alert.title, alert.body].filter((part): part is string => !!part).join('：');
      // /broadcast 的 speak 只在 surface 指定到具体一端时才写 voiceTo；any/both 会被消费端忽略。
      const surface = pet?.display === 'desktop' || pet?.display === 'both' ? 'desktop' : 'web';
      try {
        const res = await fetch(ROUTE_PATH + '/broadcast?pet=' + encodeURIComponent(petId) + '&surface=' + surface, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            text,
            ...(alert.image === undefined ? {} : { url: alert.image }),
            duration: 12000,
            anim: false,
            speak: true,
          }),
        });
        const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
        if (!res.ok || body?.ok === false) setSpeakError(body?.message ?? t('speakFailed'));
      } catch {
        setSpeakError(t('speakFailed'));
      } finally {
        setSpeakingId(null);
      }
    };
    const canSend = chatText.trim() !== '' || chatAttachment !== null;
    const fire = (path: string) => {
      void fetch(ROUTE_PATH + path, { method: 'POST' }).catch(() => undefined);
    };
    const postJson = (path: string, body: unknown) =>
      fetch(ROUTE_PATH + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    const triggerWhisper = async (image?: string): Promise<void> => {
      if (petId === '') {
        setInteractMessage(t('whisperNoPet'));
        return;
      }
      setInteractBusy(true);
      setInteractMessage(t('whisperPending'));
      setInteractReply(null);
      const pic = image === undefined ? '' : '&image=' + encodeURIComponent(image);
      try {
        const res = await fetch(ROUTE_PATH + '/whisper?pet=' + encodeURIComponent(petId) + '&surface=any' + pic, {
          method: 'POST',
        });
        const body = (await res.json().catch(() => null)) as {
          ok?: boolean;
          message?: string;
          text?: string;
          image?: string;
        } | null;
        if (!res.ok || body?.ok === false) {
          setInteractMessage(body?.message ?? t('whisperFailed'));
          return;
        }
        setInteractMessage('');
        if (typeof body?.text === 'string') {
          setInteractReply({
            text: body.text,
            ...(typeof body.image === 'string' ? { image: body.image } : {}),
          });
        }
      } catch {
        setInteractMessage(t('whisperFailed'));
      } finally {
        setInteractBusy(false);
      }
    };
    const setSleep = (sleep: boolean): void => {
      if (petId === '') return;
      fire('/' + (sleep ? 'sleep' : 'wake') + '?pet=' + encodeURIComponent(petId));
      setAsleep(sleep);
    };
    const playAnim = (name: string) => {
      if (petId === '') return;
      void postJson('/anim?pet=' + encodeURIComponent(petId) + '&surface=any', { name }).catch(() => undefined);
    };
    const reloadConfig = async (): Promise<boolean> => {
      try {
        const res = await fetch(ROUTE_PATH + '/reload', { method: 'POST' });
        return res.ok;
      } catch {
        return false;
      }
    };
    const sendChatNow = async (): Promise<void> => {
      if (pet === null || chatSending) return;
      const text = chatText.trim() || (chatAttachment === null ? '' : '看图');
      if (text === '') return;
      setChatSending(true);
      setChatError('');
      try {
        const result = await sendMessage(pet.id, text, chatAttachment ?? undefined);
        if (!result.ok) {
          setChatError(result.message || t('chatError'));
          return;
        }
        setChatText('');
        setChatAttachment(null);
        setChatPreview((previous) => {
          if (previous !== '') URL.revokeObjectURL(previous);
          return '';
        });
        setChatMessages(await fetchHistory(pet.id));
      } catch {
        setChatError(t('chatError'));
      } finally {
        setChatSending(false);
      }
    };
    const pickChatImage = (file: File | undefined): void => {
      if (file === undefined) return;
      const preview = URL.createObjectURL(file);
      setChatPreview((previous) => {
        if (previous !== '') URL.revokeObjectURL(previous);
        return preview;
      });
      void encodeImageFile(file)
        .then((image) => setChatAttachment({ mediaType: image.mediaType, data: image.base64 }))
        .catch(() => {
          setChatError(t('chatError'));
          URL.revokeObjectURL(preview);
          setChatPreview('');
        });
    };

    const startNewChat = async (): Promise<void> => {
      if (pet === null || chatClearing) return;
      if (!window.confirm(t('newChatConfirm'))) return;
      setChatClearing(true);
      setChatError('');
      try {
        const result = await clearHistory(pet.id);
        if (!result.ok) {
          setChatError(result.message);
          return;
        }
        setChatMessages([]);
        setView('chat');
        setChatText('');
        setChatAttachment(null);
        setChatPreview((previous) => {
          if (previous !== '') URL.revokeObjectURL(previous);
          return '';
        });
      } catch {
        setChatError(t('chatError'));
      } finally {
        setChatClearing(false);
      }
    };

    const memes = Object.keys(pet?.memes ?? {});
    const animGroups = pet
      ? [
          ...(pet.animations?.categories ?? []).map((c) => ({ name: c.id, actions: c.actions ?? [] })),
          {
            name: '',
            actions: (pet.animations?.moves?.actions ?? []).map((a) => a.name),
          },
        ].filter((g) => g.actions.length > 0)
      : [];
    const canSleep = (pet?.animations?.sleep ?? []).length > 0;
    let lastGroup = '';
    const rows = visible.flatMap((alert) => {
      const category = categoryOf(alert);
      const isOpen = expanded === alert.id;
      const sourceLabel = props.panelTitle?.(alert.page ?? alert.source) ?? alert.source;
      const day = new Date(alert.ts);
      const groupKey = day.toDateString();
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const groupLabel =
        groupKey === today.toDateString()
          ? t('groupToday')
          : groupKey === yesterday.toDateString()
            ? t('groupYesterday')
            : day.toLocaleDateString();
      const header =
        groupKey === lastGroup ? null : el('div', { className: 'dcp-alerts__group', key: 'g-' + groupKey }, groupLabel);
      lastGroup = groupKey;
      return [
        header,
        el(
          'div',
          {
            key: alert.id,
            className:
              'dcp-alerts__row is-clickable' +
              (alert.read ? '' : ' is-unread') +
              (deleting === alert.id ? ' is-deleting' : ''),
            'data-category': category,
            onClick: () => openRow(alert),
          },
          el(
            'span',
            { className: 'dcp-alerts__avatarwrap' },
            el('span', { className: 'dcp-alerts__avatar', 'data-category': category }, CategoryGlyph(el, category, 18)),
            el(
              'button',
              {
                type: 'button',
                className: 'dcp-alerts__delete',
                title: t('delete'),
                'aria-label': t('delete'),
                onClick: (event: MouseEvent) => {
                  event.stopPropagation();
                  deleteRow(alert);
                },
              },
              el(
                'svg',
                {
                  width: 17,
                  height: 17,
                  viewBox: '0 0 24 24',
                  fill: 'none',
                  stroke: 'currentColor',
                  'stroke-width': 2,
                  'stroke-linecap': 'round',
                  'stroke-linejoin': 'round',
                  'aria-hidden': 'true',
                },
                el('path', { d: 'M4 7h16' }),
                el('path', { d: 'M9 7V5h6v2' }),
                el('path', { d: 'M7 7l1 13h8l1-13' }),
                el('path', { d: 'M10 11v5M14 11v5' }),
              ),
            ),
          ),
          el(
            'div',
            { className: 'dcp-alerts__main' },
            el(
              'div',
              { className: 'dcp-alerts__rowtitle' },
              el('strong', null, alert.title + (alert.count > 1 ? ` ×${alert.count}` : '')),
              el('span', { className: 'dcp-alerts__time' }, relativeTime(t, alert.ts, now)),
              el(
                'button',
                {
                  type: 'button',
                  className: 'dcp-alerts__speak' + (speakingId === alert.id ? ' is-speaking' : ''),
                  title: t('speakAlert'),
                  'aria-label': t('speakAlert'),
                  'aria-busy': speakingId === alert.id,
                  disabled: speakingId !== null || petId === '' || pet?.display === 'none',
                  onClick: (event: MouseEvent) => {
                    event.stopPropagation();
                    void speakAlert(alert);
                  },
                },
                el(
                  'svg',
                  {
                    width: 16,
                    height: 16,
                    viewBox: '0 0 24 24',
                    fill: 'none',
                    stroke: 'currentColor',
                    'stroke-width': 2,
                    'stroke-linecap': 'round',
                    'stroke-linejoin': 'round',
                    'aria-hidden': 'true',
                  },
                  el('path', { d: 'M11 5 6 9H3v6h3l5 4V5Z' }),
                  el('path', { d: 'M15 9a4 4 0 0 1 0 6' }),
                  el('path', { d: 'M18 6a8 8 0 0 1 0 12' }),
                ),
              ),
            ),
            alert.body
              ? el('div', { className: 'dcp-alerts__snippet' }, isOpen || alert.page ? alert.body : alert.body)
              : null,
            isOpen ? el('div', { className: 'dcp-alerts__body' }, alert.body ?? '') : null,
            isOpen && alert.page
              ? el(
                  'button',
                  {
                    className: 'dcp-alerts__link',
                    type: 'button',
                    onClick: (e: MouseEvent) => {
                      e.stopPropagation();
                      navigateToPanel(String(alert.page));
                    },
                  },
                  t('openSource'),
                )
              : null,
            el(
              'div',
              { className: 'dcp-alerts__tags' },
              el(
                'button',
                {
                  type: 'button',
                  className: 'dcp-alerts__source',
                  title: sourceLabel,
                  onClick: (event: MouseEvent) => {
                    event.stopPropagation();
                    const target = alert.page ?? alert.source;
                    if (target !== '') navigateToPanel(target);
                  },
                },
                sourceLabel,
              ),
              el('span', { className: 'dcp-alerts__tag', 'data-category': category }, categoryText(t, alert)),
            ),
          ),
        ),
      ];
    });

    const memeGrid = el(
      'div',
      { className: 'dcp-meme-grid' },
      memes.length === 0
        ? el('div', { className: 'dcp-interact__empty' }, t('noMemes'))
        : memes.map((name) =>
            el(
              'button',
              {
                key: name,
                type: 'button',
                className: 'dcp-meme-card',
                disabled: interactBusy,
                onClick: () => void triggerWhisper(name),
              },
              el('img', {
                className: 'dcp-meme-card__img',
                src: memeUrl(name, pet?.assetRoot ?? ''),
                alt: name,
              }),
              el('span', { className: 'dcp-meme-card__name' }, name),
            ),
          ),
    );

    // 配图页底部固定预览：左侧配图，右侧文字与操作，不跟随图片列表滚动。
    const interactDock = el(
      'div',
      { className: 'dcp-interact__dock' },
      el(
        'div',
        { className: 'dcp-interact__preview' },
        el(
          'div',
          { className: 'dcp-interact__previewimgwrap' },
          interactReply?.image === undefined
            ? el('span', { className: 'dcp-interact__previewempty' }, t('meme'))
            : el('img', {
                className: 'dcp-interact__previewimg',
                src: memeUrl(interactReply.image, pet?.assetRoot ?? ''),
                alt: interactReply.image,
              }),
        ),
        el(
          'div',
          { className: 'dcp-interact__previewmain' },
          el('div', { className: 'dcp-interact__previewtext' }, interactReply?.text ?? t('interactPreviewHint')),
          el(
            'div',
            { className: 'dcp-interact__previewactions' },
            interactMessage !== '' ? el('span', { className: 'dcp-interact__msg' }, interactMessage) : null,
            el(
              'button',
              {
                type: 'button',
                className: 'dcp-interact__whisper',
                disabled: interactBusy,
                onClick: () => void triggerWhisper(),
              },
              t('whisper'),
            ),
          ),
        ),
      ),
    );

    const memePane = el('div', { className: 'dcp-meme-layout' }, memeGrid, interactDock);

    const commonActions = el(
      'div',
      { className: 'dcp-anim-grid' },
      canSleep
        ? el(
            'button',
            { type: 'button', className: 'dcp-anim-card', disabled: asleep, onClick: () => setSleep(true) },
            t('sleep'),
          )
        : null,
      canSleep
        ? el(
            'button',
            { type: 'button', className: 'dcp-anim-card', disabled: !asleep, onClick: () => setSleep(false) },
            t('wake'),
          )
        : null,
    );

    const animPane = el(
      'div',
      { className: 'dcp-anim-sections' },
      el(
        'section',
        { className: 'dcp-anim-section' },
        el('h3', { className: 'dcp-anim-title' }, t('common')),
        commonActions,
      ),
      animGroups.length === 0
        ? el('div', { className: 'dcp-interact__empty' }, t('noActions'))
        : animGroups.map((group, index) =>
            el(
              'section',
              { className: 'dcp-anim-section', key: index },
              group.name !== '' ? el('h3', { className: 'dcp-anim-title' }, group.name) : null,
              el(
                'div',
                { className: 'dcp-anim-grid' },
                group.actions.map((name) =>
                  el(
                    'button',
                    {
                      key: name,
                      type: 'button',
                      className: 'dcp-anim-card',
                      onClick: () => playAnim(name),
                    },
                    name,
                  ),
                ),
              ),
            ),
          ),
    );

    const interactionPane = el(
      'div',
      { className: 'dcp-interact' + (interactTab === 'meme' ? ' is-meme' : '') },
      el(
        'div',
        { className: 'dcp-interact__head' },
        el('h2', { className: 'dcp-interact__title' }, t('interact')),
        el(
          'div',
          { className: 'dcp-interact__tabs' },
          el(
            'button',
            {
              type: 'button',
              className: 'dcp-interact__tab' + (interactTab === 'meme' ? ' is-active' : ''),
              onClick: () => setInteractTab('meme'),
            },
            t('meme'),
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'dcp-interact__tab' + (interactTab === 'anim' ? ' is-active' : ''),
              onClick: () => setInteractTab('anim'),
            },
            t('actions'),
          ),
        ),
      ),
      interactTab === 'meme' ? memePane : animPane,
    );

    const messagesPane = el(
      'div',
      { className: 'dcp-alerts' },
      el(
        'div',
        { className: 'dcp-alerts__inner' },
        el(
          'div',
          { className: 'dcp-alerts__sectionhead' },
          el('h2', { className: 'dcp-alerts__sectiontitle' }, t('pageTitle')),
          unread > 0
            ? el('span', { className: 'dcp-alerts__unread' }, t('unreadCount').replace('{n}', String(unread)))
            : null,
          el(
            'div',
            { className: 'dcp-alerts__actions' },
            el(
              'button',
              { className: 'dcp-alerts__pill', type: 'button', disabled: unread === 0, onClick: markAll },
              t('markAllRead'),
            ),
            el(
              'button',
              {
                className: 'dcp-alerts__iconbtn',
                type: 'button',
                'aria-label': t('clearAll'),
                title: t('clearAll'),
                onClick: () => setConfirmClear(true),
              },
              el(
                'svg',
                {
                  width: 18,
                  height: 18,
                  viewBox: '0 0 24 24',
                  fill: 'none',
                  stroke: 'currentColor',
                  'stroke-width': 1.8,
                  'stroke-linecap': 'round',
                  'stroke-linejoin': 'round',
                  'aria-hidden': 'true',
                },
                el('path', { d: 'M4 7h16' }),
                el('path', { d: 'M9 7V5h6v2' }),
                el('path', { d: 'M6 7l1 14h10l1-14' }),
                el('path', { d: 'M10 11v6M14 11v6' }),
              ),
            ),
          ),
        ),
        confirmClear
          ? el(
              'div',
              { className: 'dcp-alerts__confirm' },
              el('span', null, t('confirmClear')),
              el('button', { type: 'button', onClick: () => setConfirmClear(false) }, t('cancel')),
              el('button', { className: 'is-danger', type: 'button', onClick: clearAll }, t('clearAll')),
            )
          : null,
        el(
          'div',
          { className: 'dcp-alerts__toolbar' },
          el(
            'div',
            { className: 'dcp-alerts__tabs' },
            tabs.map((item) =>
              el(
                'button',
                {
                  key: item.id,
                  type: 'button',
                  className: 'dcp-alerts__tab' + (tab === item.id ? ' is-active' : ''),
                  onClick: () => setTab(item.id),
                },
                item.label + ` (${counts[item.id]})`,
              ),
            ),
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'dcp-alerts__filter' + (unreadOnly ? ' is-active' : ''),
              'aria-pressed': unreadOnly,
              onClick: () => setUnreadOnly((value) => !value),
            },
            t('unreadOnly') + (unread > 0 ? ' ' + unread : ''),
          ),
        ),
        failed ? el('div', { className: 'dcp-alerts__error' }, t('loadFailed')) : null,
        speakError !== '' ? el('div', { className: 'dcp-alerts__error', role: 'alert' }, speakError) : null,
        items === null && !failed
          ? el(
              'div',
              { className: 'dcp-alerts__skeleton' },
              [0, 1, 2].map((index) => el('div', { className: 'dcp-alerts__skeletonrow', key: index })),
            )
          : null,
        items !== null && rows.length === 0
          ? el(
              'div',
              { className: 'dcp-alerts__empty' },
              el(
                'svg',
                {
                  width: 40,
                  height: 40,
                  viewBox: '0 0 24 24',
                  fill: 'none',
                  stroke: 'currentColor',
                  'stroke-width': 1.5,
                  'stroke-linecap': 'round',
                  'stroke-linejoin': 'round',
                  'aria-hidden': 'true',
                },
                el('path', { d: 'M18 8a6 6 0 1 0-12 0c0 7-2 7-2 9h16c0-2-2-2-2-9' }),
                el('path', { d: 'M10 21h4' }),
              ),
              el('strong', null, t('empty')),
              t('emptyHint'),
            )
          : rows,
      ),
    );

    const navItems: Array<{ id: 'messages' | 'chat' | 'interact' | 'settings'; label: string }> = [
      { id: 'chat', label: t('navChat') },
      { id: 'messages', label: t('navMessages') },
      { id: 'interact', label: t('interact') },
      { id: 'settings', label: t('navSettings') },
    ];
    const navIcon = (id: 'messages' | 'chat' | 'interact' | 'settings'): ReactNode => {
      const svg = {
        width: 16,
        height: 16,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 1.8,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
      } as const;
      if (id === 'messages')
        return el(
          'svg',
          svg,
          el('path', { d: 'M18 8a6 6 0 1 0-12 0c0 7-2 7-2 9h16c0-2-2-2-2-9' }),
          el('path', { d: 'M10 21h4' }),
        );
      if (id === 'chat')
        return el('svg', svg, el('path', { d: 'M21 12a8 8 0 0 1-8 8H7l-4 3v-7a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z' }));
      if (id === 'interact')
        return el(
          'svg',
          svg,
          el('path', {
            d: 'M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
          }),
          el('circle', { cx: 12, cy: 12, r: 3 }),
        );
      return el(
        'svg',
        svg,
        el('circle', { cx: 12, cy: 12, r: 3 }),
        el('path', {
          d: 'M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.3 1a7 7 0 0 0-1.7-1L14.5 3h-4l-.4 2.6a7 7 0 0 0-1.7 1l-2.3-1-2 3.4L6 11a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7 7 0 0 0 1.7-1l2.3 1 2-3.4-2-1.5c.1-.3.1-.6.1-1Z',
        }),
      );
    };
    /** 离开设置且存在未保存修改时先确认，避免静默丢表单。 */
    const selectView = (next: 'messages' | 'chat' | 'interact' | 'settings'): void => {
      if (view === 'settings' && next !== 'settings') {
        if (settingsDirty && !window.confirm(t('unsavedConfirm'))) return;
        setSettingsDirty(false);
      }
      setView(next);
    };

    const sidebar = el(
      'aside',
      { ref: sideRef, className: 'dcp-side', 'aria-label': t('panelTitle') },
      el(
        'div',
        { className: 'dcp-side__newrow' },
        el(
          'button',
          {
            type: 'button',
            className: 'dcp-side__new',
            disabled: chatClearing,
            onClick: () => void startNewChat(),
          },
          el(
            'svg',
            {
              width: 16,
              height: 16,
              viewBox: '0 0 16 16',
              fill: 'none',
              stroke: 'currentColor',
              'stroke-width': 1.5,
              'stroke-linecap': 'round',
              'aria-hidden': 'true',
            },
            el('path', { d: 'M8 3v10M3 8h10' }),
          ),
          el('span', { className: 'dcp-side__newlabel' }, t('newChat')),
        ),
      ),
      navItems.map((item) =>
        el(
          'button',
          {
            key: item.id,
            type: 'button',
            className: 'dcp-side__item' + (view === item.id ? ' is-active' : ''),
            'aria-current': view === item.id ? 'page' : undefined,
            onClick: () => selectView(item.id),
          },
          el('span', { className: 'dcp-side__icon' }, navIcon(item.id)),
          item.label,
        ),
      ),
    );

    const chatPane = el(
      'div',
      { className: 'dcp-chat' },
      chatError !== ''
        ? el(
            'div',
            { className: 'dcp-chat__error', role: 'alert' },
            el('span', { className: 'dcp-chat__errortext' }, chatError),
            el(
              'button',
              {
                type: 'button',
                className: 'dcp-chat__errorclose',
                'aria-label': t('cancel'),
                onClick: () => setChatError(''),
              },
              '×',
            ),
          )
        : null,
      el(
        'div',
        { className: 'dcp-chat__history', ref: chatHistoryRef },
        chatMessages.length === 0
          ? el('div', { className: 'dcp-chat__empty' }, t('chatEmpty'))
          : chatMessages.map((message, index) => {
              const isUser = message.role === 'user';
              const bubble = el(
                'div',
                {
                  key: message.ts + '-' + message.role + '-' + index + '-bubble',
                  className: 'dcp-chat__msg' + (isUser ? ' is-user' : ''),
                },
                isUser && message.image !== undefined
                  ? el('img', { className: 'dcp-chat__image', src: attachmentUrl(message.image), alt: '' })
                  : null,
                message.text,
              );
              return el(
                'div',
                {
                  key: message.ts + '-' + message.role + '-' + index,
                  className: 'dcp-chat__msgrow' + (isUser ? ' is-user' : ' is-assistant'),
                },
                isUser
                  ? null
                  : el('img', {
                      className: 'dcp-chat__avatar',
                      src:
                        message.meme !== undefined
                          ? memeUrl(message.meme, pet?.assetRoot ?? '')
                          : avatarUrl(pet?.assetRoot ?? '', 0),
                      alt: '',
                    }),
                bubble,
              );
            }),
      ),
      el(
        'div',
        { className: 'dcp-chat__composer' },
        chatPreview !== '' ? el('img', { className: 'dcp-chat__preview', src: chatPreview, alt: '' }) : null,
        el('textarea', {
          className: 'dcp-chat__input',
          placeholder: t('chatPlaceholder'),
          value: chatText,
          onInput: (e: { currentTarget: HTMLTextAreaElement }) => setChatText(e.currentTarget.value),
          onPaste: (e: { clipboardData: DataTransfer | null; preventDefault: () => void }) => {
            const file = firstImageFromClipboard(e.clipboardData);
            if (file !== undefined) {
              e.preventDefault();
              pickChatImage(file);
            }
          },
          onKeyDown: (e: KeyboardEvent) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void sendChatNow();
            }
          },
        }),
        el(
          'div',
          { className: 'dcp-chat__row' },
          el('input', {
            ref: chatFileRef,
            type: 'file',
            accept: 'image/*',
            style: { display: 'none' },
            onChange: (e: { currentTarget: HTMLInputElement }) => {
              pickChatImage(e.currentTarget.files?.[0]);
              e.currentTarget.value = '';
            },
          }),
          el(
            'button',
            {
              type: 'button',
              className: 'dcp-chat__roundbtn',
              title: t('chatAttach'),
              'aria-label': t('chatAttach'),
              onClick: () => chatFileRef.current?.click(),
            },
            el(
              'svg',
              {
                width: 14,
                height: 14,
                viewBox: '0 0 16 16',
                fill: 'none',
                stroke: 'currentColor',
                'stroke-width': 1.6,
                'stroke-linecap': 'round',
                'aria-hidden': 'true',
              },
              el('path', { d: 'M8 3v10M3 8h10' }),
            ),
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'dcp-chat__send',
              disabled: chatSending || !canSend,
              'aria-label': t('chatSend'),
              title: t('chatSend'),
              onClick: () => void sendChatNow(),
            },
            chatSending
              ? el(
                  'svg',
                  {
                    className: 'dcp-chat__sending',
                    width: 16,
                    height: 16,
                    viewBox: '0 0 16 16',
                    'aria-hidden': 'true',
                  },
                  el('circle', {
                    cx: 8,
                    cy: 8,
                    r: 6,
                    fill: 'none',
                    stroke: 'currentColor',
                    'stroke-opacity': 0.35,
                    'stroke-width': 2,
                  }),
                  el('path', {
                    d: 'M8 2a6 6 0 0 1 6 6',
                    fill: 'none',
                    stroke: 'currentColor',
                    'stroke-width': 2,
                    'stroke-linecap': 'round',
                  }),
                )
              : el(
                  'svg',
                  { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': 'true' },
                  el('path', {
                    d: 'M8.3125 0.980183C8.66767 1.0531 8.97902 1.20418 9.2627 1.43233C9.48724 1.61297 9.73029 1.85793 9.97949 2.10714L14.707 6.83468L13.293 8.24874L9 3.95577V15.0417H7V3.95577L2.70703 8.24874L1.29297 6.83468L6.02051 2.10714C6.26971 1.85793 6.51277 1.61297 6.7373 1.43233C6.97662 1.23986 7.28445 1.04402 7.6875 0.980183C7.8973 0.947006 8.1031 0.95516 8.3125 0.980183Z',
                    fill: 'currentColor',
                  }),
                ),
          ),
        ),
      ),
    );

    const settingsPane = el(
      'div',
      { className: 'dcp-settings' },
      props.SettingsPanel === undefined
        ? null
        : h(props.SettingsPanel, { onReload: reloadConfig, onDirtyChange: setSettingsDirty }),
    );

    return el(
      'div',
      { className: 'dcp-page' },
      el('style', null, CSS),
      sidebar,
      el(
        'div',
        {
          className:
            'dcp-main' +
            (view === 'chat' ? ' is-chat' : '') +
            (view === 'interact' ? ' is-interact' : '') +
            (view === 'interact' && interactTab === 'meme' ? ' is-meme' : ''),
        },
        view === 'messages'
          ? messagesPane
          : view === 'chat'
            ? chatPane
            : view === 'interact'
              ? interactionPane
              : settingsPane,
      ),
    );
  };
}
