/**
 * 页面打开时一次性拉取的宿主数据：落盘位置清单（`/config/meta`）与候选模型清单（`/models`）。
 * 两个请求互不依赖、失败都不阻塞表单：缺 meta 只影响两张路径卡，缺候选清单只影响下拉框。
 * 成功结果在模块内缓存，设置页反复挂载时不再重复请求；失败不缓存，下次进入可重试。
 * @module dsh-crypto-pet/src/client/settings/use-remote-data
 */
import { type ConfigMeta, loadMeta, loadModelCatalog } from './config/index.ts';
import type { ModelCatalogGroup } from './picker/index.ts';
import type { SettingsRuntime } from './runtime.ts';

/** 一次性拉取的结果。 */
export interface RemoteData {
  /** 路径与存储清单；`null` = 还没拿到或读取失败。 */
  paths: ConfigMeta | null;
  /** 候选模型清单；`null` = 还没拉到或拉取失败。 */
  catalog: ModelCatalogGroup[] | null;
  /** 候选清单拉取失败（下拉框要显示一行提示）。 */
  catalogFailed: boolean;
}

let cachedPaths: ConfigMeta | undefined;
let cachedCatalog: ModelCatalogGroup[] | undefined;
let pendingPaths: Promise<ConfigMeta | null> | undefined;
let pendingCatalog: Promise<ModelCatalogGroup[] | null> | undefined;

/** 拉一次 meta；并发共用请求，成功才缓存。 */
function loadMetaOnce(): Promise<ConfigMeta | null> {
  if (cachedPaths !== undefined) return Promise.resolve(cachedPaths);
  if (pendingPaths !== undefined) return pendingPaths;
  pendingPaths = loadMeta()
    .then((meta) => {
      if (meta !== null) cachedPaths = meta;
      return meta;
    })
    .finally(() => {
      pendingPaths = undefined;
    });
  return pendingPaths;
}

/** 拉一次模型候选；并发共用请求，成功才缓存。 */
function loadCatalogOnce(): Promise<ModelCatalogGroup[] | null> {
  if (cachedCatalog !== undefined) return Promise.resolve(cachedCatalog);
  if (pendingCatalog !== undefined) return pendingCatalog;
  pendingCatalog = loadModelCatalog()
    .then((groups) => {
      if (groups !== null) cachedCatalog = groups;
      return groups;
    })
    .finally(() => {
      pendingCatalog = undefined;
    });
  return pendingCatalog;
}

/**
 * 拉取元信息与候选清单。
 *
 * @param rt - 只用到 `useState` 与 `useEffect`。
 * @returns 三个只读结果。
 */
export function useRemoteData(rt: Pick<SettingsRuntime, 'useState' | 'useEffect'>): RemoteData {
  const { useState, useEffect } = rt;
  const [paths, setPaths] = useState<ConfigMeta | null>(cachedPaths ?? null);
  const [catalog, setCatalog] = useState<ModelCatalogGroup[] | null>(cachedCatalog ?? null);
  const [catalogFailed, setCatalogFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    if (cachedPaths !== undefined) {
      return () => {
        alive = false;
      };
    }
    void loadMetaOnce().then((meta) => {
      if (alive && meta !== null) setPaths(meta);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    if (cachedCatalog !== undefined) {
      return () => {
        alive = false;
      };
    }
    void loadCatalogOnce().then((groups) => {
      if (!alive) return;
      if (groups === null) setCatalogFailed(true);
      else setCatalog(groups);
    });
    return () => {
      alive = false;
    };
  }, []);

  return { paths, catalog, catalogFailed };
}
