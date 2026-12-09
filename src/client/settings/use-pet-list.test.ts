/**
 * 单宠物状态（usePetList）的契约测试。
 *
 * 契约：初值取容器拍平的成品；`update` 只改选中实例；`replace` 后选中项仍有效；
 * `mainPets` 只回 main 层（PUT /config 的提交内容）。
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { usePetList } from './use-pet-list.ts';
import { petBridge } from './bridge.ts';
import type { Pet } from '../../shared/types.ts';

/** 一只最小实例。 */
const pet = (id: string): Pet => ({
  id,
  name: id,
  size: 300,
  whisperEnabled: false,
  fixedEnabled: false,
  display: 'web',
  position: { corner: 'top-right', marginX: 0, marginY: 0 },
});

/** 极简 hook 运行时：状态按调用槽位保存，render() 重跑 hook 取最新视图。 */
function harness(initial: readonly Pet[], body: (render: () => ReturnType<typeof usePetList>) => void): void {
  const saved = petBridge.current;
  petBridge.current = initial.map((item) => ({ ...item, position: { ...item.position } }));
  const states: unknown[] = [];
  const refs: { current: unknown }[] = [];
  let cursor = 0;
  const rt = {
    useState<T>(init: T): [T, (next: T | ((prev: T) => T)) => void] {
      const slot = cursor++;
      if (!(slot in states)) states[slot] = init;
      return [
        states[slot] as T,
        (next) => {
          states[slot] = typeof next === 'function' ? (next as (prev: T) => T)(states[slot] as T) : next;
        },
      ];
    },
    useRef<T>(init: T): { current: T } {
      const slot = cursor++;
      if (!(slot in refs)) refs[slot] = { current: init };
      return refs[slot] as { current: T };
    },
    useCallback<T>(fn: T): T {
      return fn;
    },
  };
  try {
    body(() => {
      cursor = 0;
      return usePetList(rt as never);
    });
  } finally {
    petBridge.current = saved;
  }
}

describe('usePetList —— 单宠物状态', () => {
  test('初值来自容器拍平；update 只改选中实例', () => {
    harness([pet('main')], (render) => {
      let list = render();
      assert.deepEqual(
        list.pets.map((item) => item.id),
        ['main'],
      );
      list.update({ name: '新名字' });
      list = render();
      assert.equal(list.pets[0]?.name, '新名字');
      assert.equal(list.selId, 'main');
    });
  });

  test('replace 用成品条目整体替换，并保留仍然存在的选中项', () => {
    harness([pet('main')], (render) => {
      render().replace([{ key: 'main', pets: [pet('main')], entryPrompt: '人设' } as never]);
      const list = render();
      assert.deepEqual(
        list.pets.map((item) => item.id),
        ['main'],
      );
      assert.equal(list.selId, 'main');
      assert.equal(list.entryPrompt, '人设');
    });
  });

  test('mainPets 只回 main 层', () => {
    harness([pet('main')], (render) => {
      assert.deepEqual(
        render().mainPets.map((item) => item.id),
        ['main'],
      );
    });
  });
});
