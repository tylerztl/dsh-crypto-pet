/**
 * 告警 UI 的侧栏跳转能力：布局服务可用时切到指定插件页。
 *
 * 由装配层注入一次（layout.selectPanel）；拿不到 layout 时只做无跳转降级。
 * @module dsh-crypto-pet/src/client/alerts/nav
 */

/** 跳转能力。 */
type PanelNavigator = (page: string) => void;

let navigate: PanelNavigator | undefined;

/** 注入跳转能力（装配层调用一次）。 */
export function setAlertNavigator(fn: PanelNavigator | undefined): void {
  navigate = fn;
}

/** 跳到侧栏插件页；拿不到 layout 服务时静默跳过。 */
export function navigateToPanel(page: string): void {
  if (navigate === undefined) return;
  try {
    navigate(page);
  } catch (error) {
    console.warn('[dsh-crypto-pet] 打开侧栏页失败：' + (error instanceof Error ? error.message : String(error)));
  }
}
