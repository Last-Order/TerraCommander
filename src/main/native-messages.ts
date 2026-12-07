import type { AppLanguage } from '@shared/language';

const en = {
  startupFailed: 'TerraCommander could not start. Check the application log.',
  rendererFailed: 'TerraCommander could not load. Restart the application.',
  callbackReceived: 'Authorization response received. Return to TerraCommander.',
  callbackIncomplete: 'Authorization was not completed. Return to TerraCommander.',
  callbackDuplicate: 'This authorization response has already been received.',
  callbackInvalid: 'Invalid authorization callback.',
  learnMore: 'Learn More',
  checkForUpdates: 'Check for Updates…',
  checkingForUpdates: 'Checking for Updates…',
  downloadingUpdate: 'Downloading Update…',
  restartToUpdate: 'Restart to Update',
  updateAvailable: 'Update Available…',
};

export const nativeMessages: Record<AppLanguage, typeof en> = {
  en,
  'zh-CN': {
    startupFailed: '应用启动失败，请查看应用日志。',
    rendererFailed: '应用加载失败，请重新启动。',
    callbackReceived: '已收到授权响应，请返回 TerraCommander。',
    callbackIncomplete: '未完成授权，请返回 TerraCommander。',
    callbackDuplicate: '已收到过此授权响应。',
    callbackInvalid: '授权回调无效。',
    learnMore: '了解更多',
    checkForUpdates: '检查更新…',
    checkingForUpdates: '正在检查更新…',
    downloadingUpdate: '正在下载更新…',
    restartToUpdate: '重启并更新',
    updateAvailable: '发现新版本…',
  },
  ja: {
    startupFailed:
      'TerraCommander を起動できませんでした。アプリケーションログを確認してください。',
    rendererFailed: 'TerraCommander を読み込めませんでした。アプリケーションを再起動してください。',
    callbackReceived: '認証応答を受信しました。TerraCommander に戻ってください。',
    callbackIncomplete: '認証が完了しませんでした。TerraCommander に戻ってください。',
    callbackDuplicate: 'この認証応答はすでに受信しています。',
    callbackInvalid: '無効な認証コールバックです。',
    learnMore: '詳細を見る',
    checkForUpdates: 'アップデートを確認…',
    checkingForUpdates: 'アップデートを確認中…',
    downloadingUpdate: 'アップデートをダウンロード中…',
    restartToUpdate: '再起動してアップデート',
    updateAvailable: 'アップデートがあります…',
  },
};
