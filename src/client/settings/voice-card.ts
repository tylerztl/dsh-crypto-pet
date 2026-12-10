/**
 * 语音卡：四个播报开关与音色、音量。
 *
 * 切换只改本地状态、随「保存」整包写入——即时写盘会重启桌面 Helper、重建全部桌面宠物窗口。
 * 音色选择器由外壳注入（与模型卡注入 picker 同构），卡片本身不硬编码任何音色 id。
 * @module dsh-crypto-pet/src/client/settings/voice-card
 */
import type { FunctionComponent } from 'react';
import { makeSelect } from './panel/select.ts';
import type { VoiceOption, VoicePickerProps } from './picker/voice-picker.ts';
import type { SettingsRuntime } from './runtime.ts';
import { makeUiKit, numberInputProps } from './ui.ts';

export type { VoiceOption } from './picker/voice-picker.ts';

/** 语音卡的默认值切片：只含本卡控件对应的那几项。 */
export interface VoiceCardDefaults {
  /** 手动播报开关。 */
  readonly enabled: boolean;
  readonly voiceName: string;
  readonly volume: number;
  readonly whisperEnabled: boolean;
  readonly alertEnabled: boolean;
  readonly notifyInterval: number;
  readonly speechProvider: string;
}

/** 语音卡的输入。 */
export interface VoiceCardProps {
  /** 保存中或配置未就绪时禁用全部控件。 */
  readonly busy: boolean;
  /** 手动播报开关的当前值：手动触发的碎碎念与对话回复。 */
  readonly enabled: boolean;
  /** 当前音色 id。 */
  readonly voiceName: string;
  /** 播放音量系数：0–1 的小数，1 = 最大音量。 */
  readonly volume: number;
  /** 可选音色；为空时选择器只显示当前值（列表还没拉回来或拉取失败）。 */
  readonly voices: readonly VoiceOption[];
  /** 周期碎碎念要不要念出来。 */
  readonly whisperEnabled: boolean;
  /** 行情/第三方告警要不要念出来。 */
  readonly alertEnabled: boolean;
  /** 多条消息气泡之间的额外等待（秒）。 */
  readonly notifyInterval: number;
  /** 待办提醒要不要念出来。 */
  /** 工作状态播报要不要念出来。 */
  /** 切换手动播报开关。 */
  readonly onToggle: (value: boolean) => void;
  /** 选择音色。 */
  readonly onVoiceChange: (voiceName: string) => void;
  /** 调整播放音量。 */
  readonly onVolumeChange: (volume: number) => void;
  /** 切换周期碎碎念的播报。 */
  readonly onWhisperToggle: (value: boolean) => void;
  /** 切换行情/告警的播报。 */
  readonly onAlertToggle: (value: boolean) => void;
  /** 调整多条消息之间的间隔。 */
  readonly onNotifyIntervalChange: (value: number) => void;
  /** 当前语音识别实现 id。 */
  readonly speechProvider: string;
  /** 可选识别实现；为空时下拉只显示当前值（列表还没拉回来或拉取失败）。 */
  readonly speechProviders: readonly { readonly id: string; readonly name: string }[];
  /** 选择语音识别实现。 */
  readonly onSpeechProviderChange: (providerId: string) => void;
  /** 内置默认值；读不到时「恢复默认」按钮禁用。 */
  readonly defaults: VoiceCardDefaults | null;
  /** 恢复默认：外壳先弹确认，确认后填表并立即保存。 */
  readonly onReset: (next: VoiceCardDefaults) => void;
}

/**
 * 造语音卡。
 *
 * @param rt - 注入的 react 能力与翻译函数。
 * @param picker - 音色选择器组件；与模型卡一样由装配根造一次后注入，保证组件类型跨渲染稳定。
 * @returns 卡片组件。
 */
export function makeVoiceCard(
  rt: SettingsRuntime,
  picker: FunctionComponent<VoicePickerProps>,
): FunctionComponent<VoiceCardProps> {
  const { h, t } = rt;
  const { cardHead, field, resetButton, toggleCell } = makeUiKit({ h, t });
  // 识别下拉单层、无副标题，直接复用通用下拉；与音色选择器分开造，两者布局不同
  const Select = makeSelect(rt);

  return function VoiceCard(props: VoiceCardProps) {
    return h('div', {
      className: 'dsh-crypto-pet-cfg__card',
      children: [
        cardHead(
          t('voiceTitle'),
          t('voiceHint'),
          resetButton(
            () => {
              if (props.defaults !== null) props.onReset({ ...props.defaults });
            },
            props.busy || props.defaults === null,
          ),
        ),
        // 第一行四个开关：四类语音各一个，必须相邻，读得出是「同一类」；
        // 后两行是音色、音量与识别实现——每格都要可见标签，只显示当前值读者猜不出是什么。
        h('div', {
          className: 'dsh-crypto-pet-cfg__grid4',
          children: [
            toggleCell('voiceEnabled', props.enabled, props.busy, props.onToggle),
            toggleCell('voiceWhisperEnabled', props.whisperEnabled, props.busy, props.onWhisperToggle),
            toggleCell('voiceAlertEnabled', props.alertEnabled, props.busy, props.onAlertToggle),
          ],
        }),
        h('div', {
          className: 'dsh-crypto-pet-cfg__grid2',
          children: [
            field(
              t('voiceNameLabel'),
              h(picker, {
                label: t('voiceNameLabel'),
                value: props.voiceName,
                options: props.voices,
                disabled: props.busy,
                onChange: props.onVoiceChange,
              }),
              t('voiceNameHint'),
            ),
            field(
              t('voiceVolumeLabel'),
              h(
                'input',
                numberInputProps(props.volume, props.onVolumeChange, {
                  step: '0.05',
                  min: '0',
                  max: '1',
                  disabled: props.busy,
                }),
              ),
              t('voiceVolumeHint'),
            ),
          ],
        }),
        // 多消息排队间隔 + 识别实现：前者决定气泡节奏，后者决定「谁来听」。
        h('div', {
          className: 'dsh-crypto-pet-cfg__grid2',
          children: [
            field(
              t('notifyIntervalLabel'),
              h(
                'input',
                numberInputProps(props.notifyInterval, props.onNotifyIntervalChange, {
                  step: '1',
                  min: '0',
                  max: '600',
                  disabled: props.busy,
                }),
              ),
              t('notifyIntervalHint'),
            ),
            field(
              t('speechProviderLabel'),
              h(Select, {
                label: t('speechProviderLabel'),
                value: props.speechProvider,
                options: props.speechProviders.map((item) => ({ id: item.id, label: item.name })),
                disabled: props.busy,
                onChange: props.onSpeechProviderChange,
              }),
              t('speechProviderHint'),
            ),
          ],
        }),
      ],
    });
  };
}
