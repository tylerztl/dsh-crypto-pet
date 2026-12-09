/**
 * 网页端宠物的「侧栏常驻」模式：在「加密宠物」页打开时，即使配置的 display 是 desktop，
 * 也把同一只宠物渲染到网页侧栏底部，供用户直接互动。
 * 只影响可见性筛选，不改配置、不改动画与数据源。
 * @module dsh-crypto-pet/src/client/pet/overlay-mode
 */
export const SIDEBAR_PET_EVENT = 'dsh-crypto-pet:sidebar-pet-mode';

let sidebarMode = false;

/** 当前是否处于侧栏常驻模式。 */
export function isSidebarPetMode(): boolean {
  return sidebarMode;
}

/** 开关侧栏常驻模式，并通知已挂载的宠物容器重算可见列表。 */
export function setSidebarPetMode(on: boolean): void {
  if (sidebarMode === on) return;
  sidebarMode = on;
  window.dispatchEvent(new Event(SIDEBAR_PET_EVENT));
}
