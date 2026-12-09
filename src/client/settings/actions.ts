/**
 * 操作区：保存、同步两个按钮，以及保存 / 同步结果的就地反馈。
 * 「同步」会把内置默认整份覆盖用户层，副作用说明收进问号；反馈只在有内容时出现，不占位。
 * @module dsh-crypto-pet/src/client/settings/actions
 */
import type { FunctionComponent } from 'react';
import type { SettingsRuntime } from './runtime.ts';
import { makeUiKit } from './ui.ts';

/** 一处反馈：文案与是否错误。 */
export interface Feedback {
  kind: 'ok' | 'err' | '';
  text: string;
}

/** 操作区的输入。 */
export interface ActionsProps {
  /** 保存中或配置未就绪时禁用保存与同步。 */
  busy: boolean;
  /** 保存 / 同步的结果。 */
  msg: Feedback;
  /** 保存全部配置。 */
  onSave: () => void;
  /** 重载配置（不写盘）。 */
  onReload: () => void;
  /** 请求同步（会先弹确认）。 */
  onSync: () => void;
}

/**
 * 造操作区。
 *
 * @param rt - 注入的 react 能力与翻译函数。
 * @returns 操作区组件。
 */
export function makeActions(rt: SettingsRuntime): FunctionComponent<ActionsProps> {
  const { h, t } = rt;
  const { tip, q } = makeUiKit({ h, t });

  return function Actions(props: ActionsProps) {
    const { busy, msg } = props;
    return h('div', {
      className: 'dsh-crypto-pet-cfg__actions',
      children: [
        h('button', {
          type: 'button',
          disabled: busy,
          onClick: props.onSave,
          className: 'dsh-crypto-pet-cfg__btn is-primary',
          // 悬浮按钮即出快捷键气泡。
          ...tip(t('saveHotkey')),
          children: t('save'),
        }),
        h('button', {
          type: 'button',
          disabled: busy,
          onClick: props.onReload,
          className: 'dsh-crypto-pet-cfg__btn',
          children: t('reload'),
        }),
        h('button', {
          type: 'button',
          disabled: busy,
          onClick: props.onSync,
          className: 'dsh-crypto-pet-cfg__btn',
          children: t('sync'),
        }),
        q(t('syncHint')),
        msg.text
          ? h('span', {
              className: 'dsh-crypto-pet-cfg__msg' + (msg.kind === 'err' ? ' is-err' : ''),
              children: msg.text,
            })
          : null,
      ],
    });
  };
}
