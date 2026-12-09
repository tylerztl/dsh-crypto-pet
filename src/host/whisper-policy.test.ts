import assert from 'node:assert/strict';
import { test } from 'node:test';

import { automaticWhisperSchedule, shouldSkipForHiddenPage } from './whisper-policy.ts';

test('调度只看宠物自身开关，并原样带出配置周期', () => {
  assert.deepEqual(automaticWhisperSchedule(true, 125), { enabled: true, periodSec: 125 });
  assert.deepEqual(automaticWhisperSchedule(false, 125), { enabled: false, periodSec: 125 });
});

test('周期不做二次换算：写多少就是多少', () => {
  assert.equal(automaticWhisperSchedule(true, 61).periodSec, 61);
  assert.equal(automaticWhisperSchedule(true, 7200).periodSec, 7200);
});

test('页面不可见只拦 display=web：桌面小窗与 both 照常', () => {
  assert.equal(shouldSkipForHiddenPage('web', false), true, '网页端没人看时该停口');
  assert.equal(shouldSkipForHiddenPage('web', true), false, '网页端可见时照常说');
  for (const display of ['desktop', 'both', 'none']) {
    assert.equal(
      shouldSkipForHiddenPage(display, false),
      false,
      `${display} 不受 DSH 页面可见性影响——桌宠自己的桌面小窗不在这个页面里`,
    );
  }
});
