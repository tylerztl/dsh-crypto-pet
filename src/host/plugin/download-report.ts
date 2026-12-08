/**
 * 桌面 Helper 的 Electron 下载进度上报：只写日志。
 *
 * 不发起下载，只转发进度。工作状态联动已移除，进度因此只进宿主日志（桌面用户可在日志里查）。
 * @module dsh-crypto-pet/src/host/plugin/download-report
 */
import type { HostSetup } from './setup.ts';

/** 下载进度上报的输入。 */
export type DownloadReportInput = Pick<HostSetup, 'log'>;

/**
 * 创建下载进度上报。
 */
export function createDownloadReport(deps: DownloadReportInput) {
  const { log } = deps;
  /** 转发一条下载进度：保留原签名（text / 状态 / 是否终态），日志里带状态便于排查。 */
  const reportDownload = (text: string, state: string, terminal = false): void => {
    log.info(`[dsh-crypto-pet] Electron 下载 ${state}${terminal ? '（结束）' : ''}：${text}`);
  };
  return { reportDownload, stopDownloadSlotTimer: (): void => {} };
}

/** 下载进度上报的产出。 */
export type DownloadReport = ReturnType<typeof createDownloadReport>;
