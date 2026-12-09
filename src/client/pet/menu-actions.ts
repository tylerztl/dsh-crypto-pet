/**
 * 右键菜单的动作派发：菜单现在只有「打开网站 / 回到初始位置」与第三方菜单项，
 * 碎碎念 / 对话 / 配图 / 睡觉 / 动作 / 显示位置等都已迁到「加密宠物」页。
 *
 * 只做「点了之后发生什么」，不建菜单、不管浮层定位与开关时序。
 * @module dsh-crypto-pet/src/client/pet/menu-actions
 */
import type { MenuLeaf } from '../../shared/menu.ts';
import { ROUTE_PATH } from '../../shared/constants.ts';
import { postAction } from '../../shared/state.ts';
import { setMenuClick } from '../menu-service.ts';

/** 菜单派发的依赖。 */
export interface MenuActionDeps {
  /** 宠物 id：第三方菜单点击上报要带。 */
  petId: string;
  /** 停掉走位与位置跟随。 */
  stopMove: () => void;
  /** 停掉抛掷飞行。 */
  stopThrow: () => void;
  /** 清掉会话位置，回到配置角落。 */
  resetPosition: () => void;
  /** 打开网站（网页即切到「加密宠物」页）。 */
  openSite: () => void;
  /** 动作失败时打一行告警。 */
  warn: (message: string) => void;
}

/** 菜单动作派发器。 */
export interface MenuActions {
  /** 执行一个菜单叶子。 */
  run: (leaf: MenuLeaf) => void;
}

/**
 * 造菜单派发器。
 *
 * @param deps - 宠物标识与三个副作用回调。
 * @returns 单一入口 {@link MenuActions.run}。
 */
export function createMenuActions(deps: MenuActionDeps): MenuActions {
  const { petId } = deps;

  const run = (leaf: MenuLeaf): void => {
    if (leaf.action === 'third-party') {
      // 第三方菜单项只上报 owner、label 与当前宠物 id，具体动作由注册方查询。
      const owner = leaf.owner ?? '';
      if (owner === '') return;
      // 同页消费者（cryptoPetApi.menuEvents）当场就能取到；HTTP 照旧上报，桌面端与老扩展仍读宿主那份。
      setMenuClick(owner, leaf.label, petId);
      postAction(ROUTE_PATH + '/menu/click', { owner, label: leaf.label, pet: petId }).catch((error: unknown) =>
        deps.warn('[dsh-crypto-pet] 第三方菜单点击上报失败 ' + String(error)),
      );
      return;
    }
    if (leaf.action === 'open-site') {
      deps.openSite();
      return;
    }
    if (leaf.action === 'home') {
      // 回到初始位置：停漫游与抛掷，清掉会话位置，回配置角落。
      deps.stopThrow();
      deps.stopMove();
      deps.resetPosition();
    }
  };

  return { run };
}
