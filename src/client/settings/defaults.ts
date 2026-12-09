/**
 * 内置默认值的读取：设置页「恢复默认」的取值来源。
 * 与成品配置共用同一套解析（`readMainConfig`），所以默认值不需要前端再抄一份。
 * 读不到（接口失败 / 业务失败）时返回 `null`，卡片的恢复按钮随之禁用。
 * 成功结果在模块内缓存：设置页反复挂载时不再重复请求；失败不缓存，下次进入可重试。
 * @module dsh-crypto-pet/src/client/settings/defaults
 */
import { loadDefaults, type MainConfigPatch, readMainConfig } from './config/index.ts';
import type { SettingsRuntime } from './runtime.ts';

let cachedDefaults: MainConfigPatch | undefined;
let pendingDefaults: Promise<MainConfigPatch | null> | undefined;

/** 拉一次默认配置并转成 main 补丁；并发调用共用同一个请求。 */
function loadDefaultsOnce(): Promise<MainConfigPatch | null> {
  if (cachedDefaults !== undefined) return Promise.resolve(cachedDefaults);
  if (pendingDefaults !== undefined) return pendingDefaults;
  pendingDefaults = loadDefaults()
    .then((merged) => {
      if (merged === null) return null;
      const patch = readMainConfig(merged);
      if (patch !== null) cachedDefaults = patch;
      return patch;
    })
    .finally(() => {
      pendingDefaults = undefined;
    });
  return pendingDefaults;
}

/**
 * 造「读一次内置默认值」的 hook。
 *
 * @param rt - 只用到 `useState` / `useEffect`。
 * @returns 默认值补丁；还没加载到或读取失败时为 `null`。
 */
export function createDefaults(rt: Pick<SettingsRuntime, 'useState' | 'useEffect'>) {
  return function useDefaults(): MainConfigPatch | null {
    const [defaults, setDefaults] = rt.useState<MainConfigPatch | null>(cachedDefaults ?? null);

    rt.useEffect(() => {
      // 卸载后不再 setState：请求不能被取消，但要防止迟到响应改到已卸载的组件
      let alive = true;
      if (cachedDefaults !== undefined) {
        setDefaults(cachedDefaults);
        return () => {
          alive = false;
        };
      }
      void loadDefaultsOnce().then((patch) => {
        if (alive && patch !== null) setDefaults(patch);
      });
      return () => {
        alive = false;
      };
    }, []);

    return defaults;
  };
}
