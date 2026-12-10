import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NotifyQueue, type NotifyDelivery } from './notify-queue.ts';

const delivery = (text: string): NotifyDelivery => ({
  petId: 'main',
  text,
  duration: 1,
  speak: false,
  display: 'desktop',
});

test('多条通知按队列顺序逐条展示，而不是互相覆盖', async () => {
  const writes: string[] = [];
  const queue = new NotifyQueue({
    write: (item) => writes.push(item.text),
    intervalSec: () => 0.005,
  });
  queue.enqueue(delivery('a'));
  queue.enqueue(delivery('b'));
  queue.enqueue(delivery('c'));
  assert.deepEqual(writes, ['a']);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(writes, ['a', 'b', 'c']);
  queue.dispose();
});

test('队列达到上限时丢弃气泡，但已接受的消息仍按顺序展示', () => {
  const writes: string[] = [];
  const queue = new NotifyQueue({
    write: (item) => writes.push(item.text),
    intervalSec: () => 1,
    max: 1,
  });
  assert.equal(queue.enqueue(delivery('a')), true);
  assert.equal(queue.enqueue(delivery('b')), true);
  assert.equal(queue.enqueue(delivery('c')), false);
  assert.deepEqual(writes, ['a']);
  queue.dispose();
});
