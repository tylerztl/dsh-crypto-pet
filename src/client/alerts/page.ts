/**
 * 「加密宠物 → 消息通知」侧栏页：告警历史列表（按参考稿布局）+ 左侧导航入口。
 *
 * 数据来自宿主 GET /alerts；分类取告警的 category（旧数据按 system 处理）。
 * 页面只读展示与两处置写：全部已读、清空；点条目标记已读并按 page 跳转对应插件页。
 * 颜色全部读 DSH 主题 token，背景跟随当前主题。
 * @module dsh-crypto-pet/src/client/alerts/page
 */
import { ROUTE_PATH } from '../../shared/constants.ts';
import { attachmentUrl, avatarUrl, fetchHistory, memeUrl, sendMessage, type ChatMessageView } from '../chat/api.ts';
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

/** 分类。 */
type Category = 'all' | 'system' | 'market' | 'product';

/** 一行告警（宿主 /alerts 的线上形状）。 */
interface AlertRow {
  id: string;
  source: string;
  level: 'info' | 'warn' | 'critical';
  category?: string;
  title: string;
  body?: string;
  page?: string;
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

/** 分类标签键。 */
const CATEGORY_LABEL: Record<Exclude<Category, 'all'>, string> = {
  system: 'tabSystem',
  market: 'tabMarket',
  product: 'tabProduct',
};

/** 把未知分类收窄到三种之一。 */
function categoryOf(alert: AlertRow): Exclude<Category, 'all'> {
  return alert.category === 'market' || alert.category === 'product' ? alert.category : 'system';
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
function CategoryGlyph(el: El, category: Exclude<Category, 'all'>, size = 22): ReactNode {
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
body.dcp-pet-chat .dsh-crypto-pet-root[data-corner]{position:fixed;left:calc(50% + 94px - var(--dsh-crypto-pet-size,462px)/2);bottom:170px;top:auto;right:auto}
.dcp-page{display:flex;height:100%;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.dcp-side{width:188px;flex:none;display:flex;flex-direction:column;gap:4px;padding:16px 10px;border-right:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.dcp-side__brand{padding:4px 10px 14px;font-size:15px;font-weight:700;letter-spacing:.2px}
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
.dcp-chat__error{color:var(--dsw-alias-state-error-primary);font-size:12px;text-align:center}
.dcp-interact{display:flex;flex-direction:column;gap:14px;padding:4px 0 8px;width:min(620px,100%);margin:0 auto}
.dcp-interact__title{margin:0;font-size:16px;font-weight:650}
.dcp-interact__grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
.dcp-interact__action{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);padding:16px 14px;text-align:left;font-size:13.5px;cursor:pointer;transition:border-color .15s,background-color .15s}
.dcp-interact__action:hover{background:var(--dsw-alias-bg-layer-2)}
.dcp-interact__action.is-active{border-color:var(--dcp-accent);background:var(--dsw-alias-bg-layer-2)}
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
.dcp-alerts{--dcp-accent:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);height:100%;overflow:auto;padding:clamp(20px,5vh,56px) 16px;font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
.dcp-alerts__inner{width:min(520px,100%);margin:0 auto;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:16px;box-shadow:0 12px 32px rgba(0,0,0,.1);overflow:hidden}
.dcp-alerts__unread{font-size:11px;color:var(--dcp-accent);font-weight:650;white-space:nowrap}
.dcp-alerts__actions{margin-left:auto;display:flex;align-items:center;gap:6px}
.dcp-alerts__pill{border:0;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:7px;padding:5px 10px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.dcp-alerts__pill:hover{background:var(--dsw-alias-bg-layer-1)}
.dcp-alerts__iconbtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dcp-alerts__iconbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dcp-alerts__confirm{display:flex;align-items:center;gap:8px;margin:0 12px 8px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);font-size:12px}
.dcp-alerts__confirm button{border:0;border-radius:6px;padding:3px 9px;font-size:11px;cursor:pointer;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dcp-alerts__confirm button.is-danger{background:var(--dsw-alias-state-error-primary);color:#fff}
.dcp-pet__drawer{padding:8px 0 2px}
.dcp-pet__chips{display:flex;flex-wrap:wrap;gap:5px;max-height:160px;overflow:auto}
.dcp-pet__chip{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:6px;padding:3px 8px;font-size:11.5px;cursor:pointer}
.dcp-pet__chip:hover{border-color:var(--dcp-accent)}
.dcp-pet__chip.is-active{border-color:var(--dcp-accent);color:var(--dcp-accent)}
.dcp-pet__group{margin-bottom:8px}
.dcp-pet__groupname{font-size:11px;color:var(--dsw-alias-label-secondary);margin-bottom:4px}
.dcp-pet__empty{font-size:12px;color:var(--dsw-alias-label-secondary)}
.dcp-alerts__sectionhead{display:flex;align-items:center;gap:8px;padding:0 14px 8px}
.dcp-alerts__sectiontitle{margin:0;font-size:12px;font-weight:650;color:var(--dsw-alias-label-secondary);letter-spacing:.3px}
.dcp-alerts__tabs{display:flex;gap:2px;margin:0 8px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);overflow:auto}
.dcp-alerts__tab{position:relative;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12.5px;padding:8px 10px 10px;cursor:pointer;white-space:nowrap;border-radius:7px 7px 0 0}
.dcp-alerts__tab:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.dcp-alerts__tab.is-active{color:var(--dcp-accent);font-weight:650}
.dcp-alerts__tab.is-active::after{content:"";position:absolute;left:8px;right:8px;bottom:-1px;height:2px;background:var(--dcp-accent);border-radius:2px}
.dcp-alerts__row{--dcp-cat:var(--dcp-accent);display:flex;gap:10px;align-items:flex-start;margin:0 10px 8px;padding:9px 10px;border:1px solid var(--dsw-alias-border-l1);border-left:3px solid var(--dcp-cat);border-radius:10px;background:transparent;cursor:default;transition:background .15s,box-shadow .15s,transform .15s}
.dcp-alerts__row[data-category="system"]{--dcp-cat:var(--dsw-alias-state-idle-primary)}
.dcp-alerts__row[data-category="market"]{--dcp-cat:var(--dsw-alias-state-warn-primary)}
.dcp-alerts__row[data-category="product"]{--dcp-cat:var(--dcp-accent)}
.dcp-alerts__row.is-unread{background:linear-gradient(90deg,color-mix(in srgb,var(--dcp-cat) 8%,transparent),transparent 70%)}
.dcp-alerts__row.is-clickable{cursor:pointer}
.dcp-alerts__row.is-clickable:hover{background:var(--dsw-alias-bg-layer-2);box-shadow:0 6px 16px rgba(0,0,0,.1);transform:translateY(-1px)}
.dcp-alerts__dot{width:7px;height:7px;border-radius:50%;background:var(--dcp-accent);flex:none;margin-top:12px;visibility:hidden}
.dcp-alerts__row.is-unread .dcp-alerts__dot{visibility:visible}
.dcp-alerts__avatar{width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex:none;margin-top:1px;background:color-mix(in srgb,var(--dcp-cat) 12%,transparent);color:var(--dcp-cat)}



.dcp-alerts__main{min-width:0;flex:1}
.dcp-alerts__rowtitle{display:flex;align-items:baseline;gap:8px}
.dcp-alerts__rowtitle strong{font-size:13px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcp-alerts__time{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:11px;white-space:nowrap;flex:none}
.dcp-alerts__snippet{margin-top:3px;color:var(--dsw-alias-label-secondary);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcp-alerts__body{margin-top:6px;color:var(--dsw-alias-label-secondary);font-size:12px;white-space:pre-wrap}
.dcp-alerts__tag{display:inline-flex;align-items:center;margin-top:6px;padding:2px 7px;border-radius:5px;font-size:11px;font-weight:600;background:color-mix(in srgb,var(--dcp-cat) 12%,transparent);color:var(--dcp-cat)}



.dcp-alerts__chev{color:var(--dsw-alias-label-secondary);margin-top:10px;flex:none;transition:transform .15s}
.dcp-alerts__chev.is-open{transform:rotate(90deg)}
.dcp-alerts__link{margin-top:6px;border:0;background:transparent;color:var(--dcp-accent);font-size:12px;padding:0;cursor:pointer;text-align:left}
.dcp-alerts__empty{padding:38px 12px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12.5px}
.dcp-alerts__empty strong{display:block;color:var(--dsw-alias-label-primary);font-size:13.5px;margin-bottom:5px}
.dcp-alerts__empty svg{opacity:.5;margin-bottom:8px}
.dcp-alerts__error{padding:18px 12px;color:var(--dsw-alias-state-error-primary);font-size:12px}

@media (max-width:720px){
.dcp-page{flex-direction:column}
.dcp-side{width:auto;flex-direction:row;align-items:center;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l1);padding:8px;overflow:auto}
.dcp-side__brand{display:none}
.dcp-side__item{flex:1;justify-content:center;white-space:nowrap}
.dcp-main{padding:14px}
body.dcp-pet-chat .dsh-crypto-pet-root[data-corner]{left:calc(50% - var(--dsh-crypto-pet-size,462px)/2)}
}
`;

/** 造页面组件；`t` 与 locale 由 slot 注入。 */
export function makeAlertsPage(rt: AlertPageRt) {
  const { h, useEffect, useRef, useState } = rt;
  const el = makeEl(h);

  return function AlertsPage(props: {
    t: Translate;
    SettingsPanel?: (settingsProps: {
      onReload?: () => Promise<boolean>;
      onDirtyChange?: (dirty: boolean) => void;
    }) => ReactNode;
  }) {
    const t = props.t;
    const [items, setItems] = useState<AlertRow[] | null>(null);
    const [failed, setFailed] = useState(false);
    const [tab, setTab] = useState<Category>('all');
    const [now, setNow] = useState(Date.now());
    const [confirmClear, setConfirmClear] = useState(false);
    const [expanded, setExpanded] = useState<string | null>(null);
    const [pet, setPet] = useState<Pet | null>(null);
    const [asleep, setAsleep] = useState(false);
    const [drawer, setDrawer] = useState<'meme' | 'anim' | null>(null);
    // 页面内的四个分区：消息 / 对话 / 互动 / 设置。
    const [view, setView] = useState<'messages' | 'chat' | 'interact' | 'settings'>('messages');
    const [settingsDirty, setSettingsDirty] = useState(false);
    const [chatMessages, setChatMessages] = useState<ChatMessageView[]>([]);
    const [chatText, setChatText] = useState('');
    const [chatAttachment, setChatAttachment] = useState<ChatAttachment | null>(null);
    const [chatPreview, setChatPreview] = useState('');
    const [chatSending, setChatSending] = useState(false);
    const [chatError, setChatError] = useState('');
    const chatFileRef = useRef<HTMLInputElement | null>(null);
    const chatHistoryRef = useRef<HTMLDivElement | null>(null);
    // 对话页打开时，把全局那只宠物移到对话框上方（其余页面保持角落位置）。
    useEffect(() => {
      document.body.classList.toggle('dcp-pet-chat', view === 'chat' || view === 'interact');
      return () => document.body.classList.remove('dcp-pet-chat');
    }, [view]);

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
    const counts = {
      all: all.length,
      system: all.filter((a) => categoryOf(a) === 'system').length,
      market: all.filter((a) => categoryOf(a) === 'market').length,
      product: all.filter((a) => categoryOf(a) === 'product').length,
    };
    const visible = tab === 'all' ? all : all.filter((a) => categoryOf(a) === tab);
    const unread = all.filter((a) => !a.read).length;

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
      if (typeof alert.page === 'string' && alert.page !== '') {
        navigateToPanel(alert.page);
        return;
      }
      setExpanded((prev) => (prev === alert.id ? null : alert.id));
    };

    const petId = pet?.id ?? '';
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

    const triggerWhisper = (image?: string) => {
      if (petId === '') return;
      const pic = image === undefined ? '' : '&image=' + encodeURIComponent(image);
      fire('/whisper?pet=' + encodeURIComponent(petId) + '&surface=web' + pic);
    };
    const toggleSleep = () => {
      if (petId === '') return;
      fire('/' + (asleep ? 'wake' : 'sleep') + '?pet=' + encodeURIComponent(petId));
      setAsleep((prev) => !prev);
    };
    const playAnim = (name: string) => {
      if (petId === '') return;
      void postJson('/anim?pet=' + encodeURIComponent(petId), { name }).catch(() => undefined);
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
    const tabs: Array<{ id: Category; label: string }> = [
      { id: 'all', label: t('tabAll') },
      { id: 'system', label: t('tabSystem') },
      { id: 'market', label: t('tabMarket') },
      { id: 'product', label: t('tabProduct') },
    ];

    const rows = visible.map((alert) => {
      const category = categoryOf(alert);
      const isOpen = expanded === alert.id;
      return el(
        'div',
        {
          key: alert.id,
          className: 'dcp-alerts__row is-clickable' + (alert.read ? '' : ' is-unread'),
          'data-category': category,
          role: 'button',
          tabIndex: 0,
          onClick: () => openRow(alert),
          onKeyDown: (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openRow(alert);
            }
          },
        },
        el('span', { className: 'dcp-alerts__dot', 'aria-hidden': 'true' }),
        el('span', { className: 'dcp-alerts__avatar', 'data-category': category }, CategoryGlyph(el, category, 18)),
        el(
          'div',
          { className: 'dcp-alerts__main' },
          el(
            'div',
            { className: 'dcp-alerts__rowtitle' },
            el('strong', null, alert.title + (alert.count > 1 ? ` ×${alert.count}` : '')),
            el('span', { className: 'dcp-alerts__time' }, relativeTime(t, alert.ts, now)),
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
          el('span', { className: 'dcp-alerts__tag', 'data-category': category }, t(CATEGORY_LABEL[category])),
        ),
        el(
          'span',
          { className: 'dcp-alerts__chev' + (isOpen ? ' is-open' : ''), 'aria-hidden': 'true' },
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
            },
            el('path', { d: 'm9 6 6 6-6 6' }),
          ),
        ),
      );
    });

    const memeDrawer =
      drawer === 'meme'
        ? el(
            'div',
            { className: 'dcp-pet__drawer' },
            memes.length === 0
              ? el('div', { className: 'dcp-pet__empty' }, t('noMemes'))
              : el(
                  'div',
                  { className: 'dcp-pet__chips' },
                  memes.map((name) =>
                    el(
                      'button',
                      {
                        key: name,
                        type: 'button',
                        className: 'dcp-pet__chip',
                        onClick: () => triggerWhisper(name),
                      },
                      name,
                    ),
                  ),
                ),
          )
        : null;
    const animDrawer =
      drawer === 'anim'
        ? el(
            'div',
            { className: 'dcp-pet__drawer' },
            animGroups.length === 0
              ? el('div', { className: 'dcp-pet__empty' }, t('noActions'))
              : animGroups.map((group, index) =>
                  el(
                    'div',
                    { className: 'dcp-pet__group', key: index },
                    group.name !== '' ? el('div', { className: 'dcp-pet__groupname' }, group.name) : null,
                    el(
                      'div',
                      { className: 'dcp-pet__chips' },
                      group.actions.map((name) =>
                        el(
                          'button',
                          {
                            key: name,
                            type: 'button',
                            className: 'dcp-pet__chip',
                            onClick: () => playAnim(name),
                          },
                          name,
                        ),
                      ),
                    ),
                  ),
                ),
          )
        : null;

    const interactionPane = el(
      'div',
      { className: 'dcp-interact' },
      el('h2', { className: 'dcp-interact__title' }, t('interact')),
      el(
        'div',
        { className: 'dcp-interact__grid' },
        el(
          'button',
          { type: 'button', className: 'dcp-interact__action', onClick: () => triggerWhisper() },
          t('whisper'),
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'dcp-interact__action' + (drawer === 'meme' ? ' is-active' : ''),
            onClick: () => setDrawer(drawer === 'meme' ? null : 'meme'),
          },
          t('meme'),
        ),
        canSleep
          ? el(
              'button',
              { type: 'button', className: 'dcp-interact__action', onClick: toggleSleep },
              asleep ? t('wake') : t('sleep'),
            )
          : null,
        el(
          'button',
          {
            type: 'button',
            className: 'dcp-interact__action' + (drawer === 'anim' ? ' is-active' : ''),
            onClick: () => setDrawer(drawer === 'anim' ? null : 'anim'),
          },
          t('actions'),
        ),
      ),
      memeDrawer,
      animDrawer,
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
            el('button', { className: 'dcp-alerts__pill', type: 'button', onClick: markAll }, t('markAllRead')),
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
        failed ? el('div', { className: 'dcp-alerts__error' }, t('loadFailed')) : null,
        items === null && !failed ? el('div', { className: 'dcp-alerts__empty' }, t('loading')) : null,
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
      { id: 'interact', label: t('interact') },
      { id: 'messages', label: t('navMessages') },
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
      { className: 'dcp-side', 'aria-label': t('panelTitle') },
      el('div', { className: 'dcp-side__brand' }, t('panelTitle')),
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
      chatError !== '' ? el('div', { className: 'dcp-chat__error' }, chatError) : null,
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
        { className: 'dcp-main' },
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
