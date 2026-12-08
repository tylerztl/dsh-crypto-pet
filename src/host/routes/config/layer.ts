/**
 * 配置层的定位：把「条目名」解析成该层要写的文件、目录与磁盘原对象。
 *
 * 单宠物只有 main 层（用户主配置）；pet pack 已移除。
 * 不读合并成品、不校验宠物字段：entry 是否合法、找不到文件该报什么 reason，都由调用方决定。
 * @module dsh-crypto-pet/src/host/routes/config/layer
 */
import { readUserConfig } from '../../config.ts';
import type { PetRouteDeps } from '../types.ts';

/** 要写的那一层：文件路径、所在目录，以及该文件在磁盘上的原对象（透传递归用）。 */
export interface ConfigLayer {
  readonly path: string;
  readonly dir: string;
  readonly existing: Record<string, unknown> | undefined;
}

/** 定位结果：命中给出该层；未命中只说明「文件不存在」，具体 reason 由调用方按端点语义决定。 */
export type ConfigLayerLookup = { readonly ok: true; readonly layer: ConfigLayer } | { readonly ok: false };

/**
 * 定位目标层：`main` → 用户主配置；其余条目不存在。
 *
 * @param deps - 路由层依赖（路径集）。
 * @param entry - 宠物所属条目名（合并后由宿主反查得出，不接受调用方指定）。
 * @returns 命中给出该层；条目配置文件不存在时给出 `ok: false`。
 */
export function resolveConfigLayer(deps: PetRouteDeps, entry: string): ConfigLayerLookup {
  if (entry === 'main') {
    return {
      ok: true,
      layer: { path: deps.userConfigPath, dir: deps.userRoot, existing: readUserConfig(deps.configPaths) },
    };
  }
  // 单宠物：只有 main 层；其它条目（历史 pet pack）一律视为没有该层。
  return { ok: false };
}
