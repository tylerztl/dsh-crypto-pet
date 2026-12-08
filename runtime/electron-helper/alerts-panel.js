/**
 * 桌面端告警面板：窗口内浮层，列出 /alerts 历史，点击条目跳转侧栏插件页。
 *
 * 经典 script：由 sprite/menu.js 在「告警」菜单里调用 window.mountAlertsPanel 挂载。
 * 只做 DOM 与请求；开窗、穿透与关闭后的交互恢复由 PetSprite 负责（与对话弹窗同一套）。
 * @module dsh-crypto-pet/runtime/electron-helper/alerts-panel
 */
'use strict';

(function () {
  /** 样式只注入一次；与 PetSprite 的窗口内浮层共存，z-index 高于气泡。 */
  let styleInstalled = false;
  function installStyles() {
    if (styleInstalled) return;
    styleInstalled = true;
    const style = document.createElement('style');
    style.textContent = `
.pet-alerts-panel{position:fixed;left:8px;top:8px;width:332px;max-height:calc(100vh - 16px);display:flex;flex-direction:column;background:rgba(28,30,34,.96);color:#f2f3f5;border:1px solid rgba(255,255,255,.12);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.4);font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;z-index:20;overflow:hidden}
.pet-alerts-head{display:flex;align-items:center;gap:6px;padding:9px 10px;border-bottom:1px solid rgba(255,255,255,.1);cursor:default}
.pet-alerts-head strong{font-size:13px}
.pet-alerts-unread{font-size:11px;color:#e7b27a;font-weight:650}
.pet-alerts-actions{margin-left:auto;display:flex;gap:5px}
.pet-alerts-actions button{border:0;background:rgba(255,255,255,.12);color:#eee;border-radius:6px;padding:3px 7px;font-size:11px;cursor:pointer}
.pet-alerts-actions button:hover{background:rgba(255,255,255,.2)}
.pet-alerts-list{overflow:auto;padding:4px 0}
.pet-alerts-empty{padding:16px 10px;color:#9aa0a8;text-align:center}
.pet-alerts-item{display:flex;gap:8px;padding:7px 10px;cursor:pointer;border-left:3px solid transparent}
.pet-alerts-item:hover{background:rgba(255,255,255,.08)}
.pet-alerts-item.is-unread{background:rgba(105,150,210,.12)}
.pet-alerts-item[data-level="info"]{border-left-color:#6f8fb5}
.pet-alerts-item[data-level="warn"]{border-left-color:#d9a441}
.pet-alerts-item[data-level="critical"]{border-left-color:#c0503c}
.pet-alerts-dot{width:7px;height:7px;border-radius:50%;margin-top:5px;flex:none;background:#9bb0c7}
.pet-alerts-item[data-level="warn"] .pet-alerts-dot{background:#d9a441}
.pet-alerts-item[data-level="critical"] .pet-alerts-dot{background:#c0503c}
.pet-alerts-body{min-width:0;flex:1}
.pet-alerts-title{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pet-alerts-text{color:#b9bec6;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pet-alerts-meta{color:#8b919a;font-size:11px;margin-top:2px;display:flex;gap:6px}
.pet-alerts-time{margin-left:auto}
`;
    document.head.appendChild(style);
  }

  /** 时间：今天显示 时:分，否则 月-日 时:分。 */
  function timeText(ts) {
    const d = new Date(ts);
    const now = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return d.toDateString() === now.toDateString()
      ? hh + ':' + mm
      : d.getMonth() + 1 + '-' + d.getDate() + ' ' + hh + ':' + mm;
  }

  /**
   * 挂载面板。
   *
   * @param opts.baseUrl - 插件路由根（BASE，形如 .../dsh-crypto-pet）。
   * @param opts.onClose - 用户关窗。
   * @param opts.onOpenPage - 条目带 page 且已写 /focus-panel 后调用（用于提宿主窗口）。
   */
  function mountAlertsPanel(opts) {
    installStyles();
    const base = opts.baseUrl;
    const el = document.createElement('div');
    el.className = 'pet-alerts-panel';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '告警');
    // 面板内部不触发宠物拖拽/右键：事件到此为止。
    for (const type of ['mousedown', 'pointerdown', 'contextmenu', 'wheel']) {
      el.addEventListener(type, (e) => e.stopPropagation());
    }

    const head = document.createElement('div');
    head.className = 'pet-alerts-head';
    const title = document.createElement('strong');
    title.textContent = '告警';
    const unreadEl = document.createElement('span');
    unreadEl.className = 'pet-alerts-unread';
    const actions = document.createElement('div');
    actions.className = 'pet-alerts-actions';
    const readAll = document.createElement('button');
    readAll.type = 'button';
    readAll.textContent = '全部已读';
    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.textContent = '刷新';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '关闭';
    actions.append(readAll, refreshBtn, closeBtn);
    head.append(title, unreadEl, actions);

    const list = document.createElement('div');
    list.className = 'pet-alerts-list';
    el.append(head, list);

    let alive = true;
    let navigate = opts.onOpenPage || (() => {});

    async function markRead(ids) {
      try {
        await fetch(base + '/alerts/read', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(ids === undefined ? { all: true } : { ids: ids }),
        });
      } catch {
        /* 标记失败不挡跳转 */
      }
    }

    function render(alerts, unread) {
      if (!alive) return;
      unreadEl.textContent = unread > 0 ? '· ' + unread + ' 条未读' : '';
      list.textContent = '';
      if (!alerts.length) {
        const empty = document.createElement('div');
        empty.className = 'pet-alerts-empty';
        empty.textContent = '还没有告警';
        list.appendChild(empty);
        return;
      }
      for (const alert of alerts) {
        const item = document.createElement('div');
        item.className = 'pet-alerts-item' + (alert.read ? '' : ' is-unread');
        item.dataset.level = alert.level;
        item.title = alert.page === undefined ? alert.title : alert.title + '（点击打开 ' + alert.page + '）';
        const dot = document.createElement('span');
        dot.className = 'pet-alerts-dot';
        const body = document.createElement('div');
        body.className = 'pet-alerts-body';
        const t = document.createElement('div');
        t.className = 'pet-alerts-title';
        t.textContent = alert.title;
        body.appendChild(t);
        if (alert.body) {
          const text = document.createElement('div');
          text.className = 'pet-alerts-text';
          text.textContent = alert.body;
          body.appendChild(text);
        }
        const meta = document.createElement('div');
        meta.className = 'pet-alerts-meta';
        const source = document.createElement('span');
        source.textContent = alert.source;
        const time = document.createElement('span');
        time.className = 'pet-alerts-time';
        time.textContent = timeText(alert.ts) + (alert.count > 1 ? ' ×' + alert.count : '');
        meta.append(source, time);
        body.appendChild(meta);
        item.append(dot, body);
        item.addEventListener('click', () => {
          void (async () => {
            await markRead([alert.id]);
            if (typeof alert.page === 'string' && alert.page !== '') {
              try {
                await fetch(base + '/focus-panel', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ page: alert.page }),
                });
              } catch {
                /* 宿主没收到也仍然尝试提窗口 */
              }
              navigate(alert.page);
            }
            await refresh();
          })();
        });
        list.appendChild(item);
      }
    }

    async function refresh() {
      try {
        const res = await fetch(base + '/alerts?limit=100', { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (!alive || !data || data.ok !== true || !Array.isArray(data.alerts)) return;
        render(data.alerts, typeof data.unread === 'number' ? data.unread : 0);
      } catch (error) {
        if (!alive) return;
        list.textContent = '';
        const fail = document.createElement('div');
        fail.className = 'pet-alerts-empty';
        fail.textContent = '告警读取失败，稍后再试';
        list.appendChild(fail);
        console.warn('[dsh-crypto-pet] 告警面板读取失败：' + (error && error.message ? error.message : String(error)));
      }
    }

    readAll.addEventListener(
      'click',
      () =>
        void (async () => {
          await markRead();
          await refresh();
        })(),
    );
    refreshBtn.addEventListener('click', () => void refresh());
    closeBtn.addEventListener('click', () => opts.onClose && opts.onClose());

    void refresh();
    return {
      el,
      refresh,
      dispose() {
        alive = false;
        el.remove();
      },
    };
  }

  window.mountAlertsPanel = mountAlertsPanel;
})();
