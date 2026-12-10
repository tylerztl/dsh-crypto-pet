import assert from 'node:assert/strict';
import { test } from 'node:test';
import { saveUserConfig } from './save.ts';

const pet = {
  id: 'main',
  name: '主宠',
  size: 462,
  whisperEnabled: false,
  fixedEnabled: false,
  display: 'both',
  position: { corner: 'top-right', marginX: 24, marginY: 100 },
};

test('保存用户层时 eventsRefreshSec 会覆盖旧值，而不是被透传旧值覆盖', () => {
  const saved = saveUserConfig(
    { pets: [pet], eventsRefreshSec: { whisper: 600 } },
    { pets: [pet], eventsRefreshSec: { whisper: 300, sleepTalk: 60 } },
  );
  assert.ok(saved);
  assert.deepEqual(saved.eventsRefreshSec, { whisper: 600 });
});

test('保存用户层时 notifyIntervalSec 会落盘', () => {
  const saved = saveUserConfig({ pets: [pet], notifyIntervalSec: 12 }, { pets: [pet], notifyIntervalSec: 8 });
  assert.ok(saved);
  assert.equal(saved.notifyIntervalSec, 12);
});

test('eventsRefreshSec 非法时整包拒绝并保留旧配置', () => {
  assert.equal(saveUserConfig({ pets: [pet], eventsRefreshSec: { whisper: 0 } }), null);
  assert.equal(saveUserConfig({ pets: [pet], eventsRefreshSec: { whisper: 'abc' } }), null);
});
