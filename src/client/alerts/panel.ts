/**
 * 告警面板（浏览器半侧）：浮层列表 + 点击跳转侧栏页。
 *
 * 纯 DOM 实现，不依赖 React：面板挂在 body 上，随开随建；数据每次打开时从 /alerts 现拉。
 * 点击条目只做两件事：标记已读、按条目里的 page 调 layout.selectPanel（拿不到 layout 时不跳，只标已读）。
 * @module dsh-crypto-pet/src/client/alerts/panel
 */
import { ROUTE_PATH } from '../../shared/constants.ts';

/** 一条告警（与宿主 /alerts 的返回同形）。 */
interface AlertItem {
  id: string;
  source: string;
  level: 'info' | 'warn' | 'critical';
  title: string;
  body?: string;
  page?: string;
  image?: string;
  ts: number;
  read: boolean;
  count: number;
}

/** 跳转侧栏页的能力；由装配层注入（拿不到 = 只标已读不跳转）。 */
type PanelNavigator = (page: string) => void;

let navigate: PanelNavigator | undefined;
let panel: HTMLDivElement | null = null;
let listEl: HTMLDivElement | null = null;
let unreadEl: HTMLSpanElement | null = null;
let styleInstalled = false;

/** 注入跳转能力（装配层调用一次）。 */
export function setAlertNavigator(fn: PanelNavigator | undefined): void {
  navigate = fn;
}

/** 跳转到侧栏页（桌面端经 /focus-panel 中转时也走这里）；没有 layout 服务时静默跳过。 */
export function navigateToPanel(page: string): void {
  if (navigate === undefined) return;
  try {
    navigate(page);
  } catch (error) {
    console.warn('[dsh-crypto-pet] 打开侧栏页失败：' + (error instanceof Error ? error.message : String(error)));
  }
}

/** 注入面板样式（只注入一次）。 */
function installStyles(): void {
  if (styleInstalled || typeof document === 'undefined') return;
  styleInstalled = true;
  const tag = document.createElement('style');
  tag.dataset.plugin = 'dsh-crypto-pet';
  tag.dataset.pluginCss = 'dsh-crypto-pet/alerts';
  tag.textContent = `
.dsh-crypto-pet-alert-panel{position:fixed;top:16px;right:16px;z-index:2147483000;width:min(360px,calc(100vw - 32px));max-height:min(60vh,520px);display:flex;flex-direction:column;background:rgba(255,255,255,.97);border:1px solid rgba(0,0,0,.12);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.18);font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1f1f1f;overflow:hidden}
.dsh-crypto-pet-alert-head{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(0,0,0,.08)}
.dsh-crypto-pet-alert-head strong{font-size:13px}
.dsh-crypto-pet-alert-unread{font-size:11px;color:#b4543c;font-weight:650}
.dsh-crypto-pet-alert-actions{margin-left:auto;display:flex;gap:6px}
.dsh-crypto-pet-alert-actions button{border:0;background:rgba(0,0,0,.06);border-radius:6px;padding:3px 8px;font-size:11px;cursor:pointer;color:#333}
.dsh-crypto-pet-alert-actions button:hover{background:rgba(0,0,0,.12)}
.dsh-crypto-pet-alert-list{overflow:auto;padding:4px 0}
.dsh-crypto-pet-alert-empty{padding:18px 12px;color:#888;text-align:center}
.dsh-crypto-pet-alert-item{display:flex;gap:8px;padding:8px 12px;cursor:pointer;border-left:3px solid transparent}
.dsh-crypto-pet-alert-item:hover{background:rgba(0,0,0,.04)}
.dsh-crypto-pet-alert-item.is-unread{background:rgba(63,110,168,.06)}
.dsh-crypto-pet-alert-item[data-level="warn"]{border-left-color:#d9a441}
.dsh-crypto-pet-alert-item[data-level="critical"]{border-left-color:#c0503c}
.dsh-crypto-pet-alert-item[data-level="info"]{border-left-color:#6f8fb5}
.dsh-crypto-pet-alert-dot{width:7px;height:7px;border-radius:50%;margin-top:5px;flex:none;background:#9bb0c7}
.dsh-crypto-pet-alert-item[data-level="warn"] .dsh-crypto-pet-alert-dot{background:#d9a441}
.dsh-crypto-pet-alert-item[data-level="critical"] .dsh-crypto-pet-alert-dot{background:#c0503c}
.dsh-crypto-pet-alert-body{min-width:0;flex:1}
.dsh-crypto-pet-alert-title{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-crypto-pet-alert-text{color:#555;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-crypto-pet-alert-meta{color:#999;font-size:11px;margin-top:2px;display:flex;gap:6px}
.dsh-crypto-pet-alert-time{margin-left:auto}
`;
  document.head.appendChild(tag);
}

/** 时间：今天显示 时:分，否则 月-日 时:分。 */
function timeText(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return sameDay ? `${hh}:${mm}` : `${d.getMonth() + 1}-${d.getDate()} ${hh}:${mm}`;
}

/** 拉取告警列表。 */
async function fetchAlerts(): Promise<{ alerts: AlertItem[]; unread: number } | null> {
  try {
    const res = await fetch(ROUTE_PATH + '/alerts?limit=100', { cache: 'no-store' });
    if (!res.ok) return null;
    const body = (await res.json()) as { ok?: boolean; alerts?: AlertItem[]; unread?: number };
    if (!body || body.ok !== true || !Array.isArray(body.alerts)) return null;
    return { alerts: body.alerts, unread: typeof body.unread === 'number' ? body.unread : 0 };
  } catch {
    return null;
  }
}

/** 标记已读。 */
async function markRead(ids?: string[]): Promise<void> {
  try {
    await fetch(ROUTE_PATH + '/alerts/read', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(ids === undefined ? { all: true } : { ids }),
    });
  } catch {
    /* 标记失败不影响点击跳转 */
  }
}

/** 渲染列表。 */
function render(alerts: AlertItem[], unread: number): void {
  if (!listEl || !unreadEl) return;
  unreadEl.textContent = unread > 0 ? `${unread} 条未读` : '';
  listEl.textContent = '';
  if (alerts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'dsh-crypto-pet-alert-empty';
    empty.textContent = '还没有告警';
    listEl.appendChild(empty);
    return;
  }
  for (const alert of alerts) {
    const item = document.createElement('div');
    item.className = 'dsh-crypto-pet-alert-item' + (alert.read ? '' : ' is-unread');
    item.dataset.level = alert.level;
    item.title = alert.page === undefined ? alert.title : `${alert.title}（点击打开 ${alert.page}）`;
    const dot = document.createElement('span');
    dot.className = 'dsh-crypto-pet-alert-dot';
    const body = document.createElement('div');
    body.className = 'dsh-crypto-pet-alert-body';
    const title = document.createElement('div');
    title.className = 'dsh-crypto-pet-alert-title';
    title.textContent = alert.title;
    body.appendChild(title);
    if (alert.body) {
      const text = document.createElement('div');
      text.className = 'dsh-crypto-pet-alert-text';
      text.textContent = alert.body;
      body.appendChild(text);
    }
    const meta = document.createElement('div');
    meta.className = 'dsh-crypto-pet-alert-meta';
    const source = document.createElement('span');
    source.textContent = alert.source;
    const time = document.createElement('span');
    time.className = 'dsh-crypto-pet-alert-time';
    time.textContent = timeText(alert.ts) + (alert.count > 1 ? ` ×${alert.count}` : '');
    meta.append(source, time);
    body.appendChild(meta);
    item.append(dot, body);
    item.addEventListener('click', () => {
      void (async () => {
        await markRead([alert.id]);
        if (alert.page !== undefined && navigate !== undefined) {
          try {
            navigate(alert.page);
          } catch (error) {
            console.warn(
              '[dsh-crypto-pet] 打开侧栏页失败：' + (error instanceof Error ? error.message : String(error)),
            );
          }
        }
        void refresh();
      })();
    });
    listEl.appendChild(item);
  }
}

/** 刷新面板数据。 */
async function refresh(): Promise<void> {
  const data = await fetchAlerts();
  if (!data) {
    render([], 0);
    return;
  }
  render(data.alerts, data.unread);
}

/** 打开告警面板（已开则刷新）。 */
export function openAlertsPanel(): void {
  if (typeof document === 'undefined') return;
  installStyles();
  if (panel !== null) {
    void refresh();
    return;
  }
  panel = document.createElement('div');
  panel.className = 'dsh-crypto-pet-alert-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '告警');
  const head = document.createElement('div');
  head.className = 'dsh-crypto-pet-alert-head';
  const title = document.createElement('strong');
  title.textContent = '告警';
  unreadEl = document.createElement('span');
  unreadEl.className = 'dsh-crypto-pet-alert-unread';
  const actions = document.createElement('div');
  actions.className = 'dsh-crypto-pet-alert-actions';
  const readAll = document.createElement('button');
  readAll.type = 'button';
  readAll.textContent = '全部已读';
  readAll.addEventListener(
    'click',
    () =>
      void (async () => {
        await markRead();
        await refresh();
      })(),
  );
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '关闭';
  close.addEventListener('click', () => closeAlertsPanel());
  actions.append(readAll, close);
  head.append(title, unreadEl, actions);
  listEl = document.createElement('div');
  listEl.className = 'dsh-crypto-pet-alert-list';
  panel.append(head, listEl);
  document.body.appendChild(panel);
  void refresh();
}

/** 关闭告警面板并清理 DOM。 */
export function closeAlertsPanel(): void {
  panel?.remove();
  panel = null;
  listEl = null;
  unreadEl = null;
}
