/**
 * 设置页的宠物状态：单宠物模式下只有 main 一只，state 只需维护当前实例与选中项。
 *
 * 列表初值来自容器拍平的成品，加载完成前先显示它；`replace` 在加载 / 同步后整体换新。
 * 不负责写盘（归 config/persist），也不管弹窗。
 * @module dsh-crypto-pet/src/client/settings/use-pet-list
 */
import type { Pet } from '../../shared/types.ts';
import type { ConfigEntry } from './config/index.ts';
import { petBridge } from './bridge.ts';
import type { PetPatch } from './pet-card-parts.ts';
import type { SettingsRuntime } from './runtime.ts';

/** 宠物状态与操作。 */
export interface PetList {
  /** 当前实例列表（单宠物：长度恒为 1）。 */
  pets: Pet[];
  /** `PUT /config` 的提交内容。 */
  mainPets: Pet[];
  /** 当前选中的宠物 id。 */
  selId: string;
  /** 条目级人设正文，作为实例人设「留空时跟随什么」的预览。 */
  entryPrompt: string;
  /** 改当前宠物的字段。 */
  update: (patch: PetPatch) => void;
  /** 用成品里的条目列表整体替换（加载 / 同步后）。 */
  replace: (entries: readonly ConfigEntry[]) => void;
}

/**
 * 管理单宠物状态。
 *
 * @param rt - 只用到 `useState`、`useCallback` 与 `useRef`。
 * @returns 当前宠物与编辑操作。
 */
export function usePetList(rt: Pick<SettingsRuntime, 'useState' | 'useCallback' | 'useRef'>): PetList {
  const { useState, useCallback, useRef } = rt;
  const initial = petBridge.current;
  const [pets, setPets] = useState<Pet[]>(initial.map((pet) => ({ ...pet, position: { ...pet.position } })));
  const [selId, setSelId] = useState<string>(initial[0]?.id ?? '');
  const loadedRef = useRef<readonly ConfigEntry[]>([]);

  const update = (patch: PetPatch): void =>
    setPets((list) =>
      list.map((pet) => {
        if (pet.id !== selId) return pet;
        const { position: posPatch, ...rest } = patch;
        return { ...pet, ...rest, position: posPatch ? { ...pet.position, ...posPatch } : pet.position };
      }),
    );

  const replace = useCallback((entries: readonly ConfigEntry[]): void => {
    loadedRef.current = entries;
    const loaded = entries.flatMap((entry) => entry.pets);
    setPets(loaded);
    setSelId((id) => (loaded.some((pet) => pet.id === id) ? id : (loaded[0]?.id ?? '')));
  }, []);

  const entryPrompt = loadedRef.current.find((item) => item.key === 'main')?.entryPrompt ?? '';

  return {
    pets,
    mainPets: pets.filter((pet) => (pet.assetRoot ?? 'main') === 'main'),
    selId,
    entryPrompt,
    update,
    replace,
  };
}
