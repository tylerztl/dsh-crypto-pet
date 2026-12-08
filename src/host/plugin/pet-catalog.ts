/**
 * 宠物目录与周期换算：从成品配置拍平出宠物列表，提供命令与调度共用的查询/命名工具。
 *
 * 不实现取数与文案（归 chat-memory / whisper 生成侧），模块内不读全局、不建单例。
 * @module dsh-crypto-pet/src/host/plugin/pet-catalog
 */
import { flattenPetList, readAllConfig } from '../config.ts';
import { clampPeriodSec } from './period.ts';
import type { ChatMemory } from './chat-memory.ts';
import type { HostSetup } from './setup.ts';

/** 宠物目录的输入：装配期对象。 */
export type PetCatalogInput = {
  /** 宿主配置路径。 */
  configPaths: HostSetup['configPaths'];
  /** 当前交互桌宠（/pet 选择，进程内）。 */
  getActivePetId: ChatMemory['getActivePetId'];
};

/**
 * 创建宠物目录工具。
 */
export function createPetCatalog(deps: PetCatalogInput) {
  const { configPaths, getActivePetId } = deps;

  /** 当前生效宠物列表：成品配置拍平（合并器已保证 id 唯一、字段填满），命令与桌面模式共用。 */
  const effectivePetList = (): Record<string, unknown>[] => flattenPetList(readAllConfig(configPaths));

  /** 碎碎念周期（秒）：该宠物所属条目的 eventsRefreshSec.whisper（合并器已填默认；非法兜底 300）。 */
  const whisperPeriodSec = (conf: Record<string, unknown>): number => {
    const ers = conf.eventsRefreshSec as Record<string, unknown> | undefined;
    return clampPeriodSec(ers?.whisper, 300);
  };

  /** 当前交互桌宠 id：/pet 已选且仍存在 → 该宠物；未选/已失效 → 有效宠物列表第一只（进程内，重启回默认） */
  const resolveActivePetId = (): string => {
    try {
      const eff = effectivePetList();
      if (eff.length === 0) return '';
      if (getActivePetId() && eff.some((p) => String(p.id) === getActivePetId())) return getActivePetId();
      return String(eff[0].id);
    } catch {
      return getActivePetId();
    }
  };

  /** 宠物的显示名（name，缺失回落 id）——命令文案用 */
  const petDisplayName = (pet: Record<string, unknown>): string => {
    const n = String(pet.name ?? '').trim();
    return n || String(pet.id ?? '');
  };

  return { effectivePetList, whisperPeriodSec, resolveActivePetId, petDisplayName };
}

/** 宠物目录工具的产出（供下游工厂按需 Pick）。 */
export type PetCatalog = ReturnType<typeof createPetCatalog>;
