import { Menu, shell, type MenuItemConstructorOptions } from 'electron';
import log from 'electron-log/main';
import type { WorkspaceCommand } from '@shared/contracts';
import type { AppLanguage } from '@shared/language';
import type { UpdateCapability, UpdatePhase } from '@shared/updates';
import { nativeMessages } from './native-messages';

export interface UpdateMenuState {
  phase: UpdatePhase;
  capability: UpdateCapability;
  version?: string;
  onCheckForUpdates: () => void;
  onRestartToUpdate: () => void;
  onOpenAbout: () => void;
}

const chineseLabels = new Map(
  Object.entries({
    filemenu: '文件(&F)',
    editmenu: '编辑(&E)',
    viewmenu: '视图(&V)',
    windowmenu: '窗口(&W)',
    help: '帮助(&H)',
    about: '关于 TerraCommander',
    services: '服务',
    hide: '隐藏 TerraCommander',
    hideothers: '隐藏其他应用',
    unhide: '全部显示',
    quit: '退出',
    undo: '撤销',
    redo: '重做',
    cut: '剪切',
    copy: '复制',
    paste: '粘贴',
    pasteandmatchstyle: '粘贴并匹配样式',
    delete: '删除',
    selectall: '全选',
    startspeaking: '开始朗读',
    stopspeaking: '停止朗读',
    reload: '重新加载',
    forcereload: '强制重新加载',
    toggledevtools: '切换开发者工具',
    resetzoom: '实际大小',
    zoomin: '放大',
    zoomout: '缩小',
    togglefullscreen: '切换全屏',
    minimize: '最小化',
    zoom: '缩放',
    close: '关闭',
    front: '全部置于最前',
    window: '窗口',
  }),
);

const japaneseLabels = new Map(
  Object.entries({
    filemenu: 'ファイル(&F)',
    editmenu: '編集(&E)',
    viewmenu: '表示(&V)',
    windowmenu: 'ウィンドウ(&W)',
    help: 'ヘルプ(&H)',
    about: 'TerraCommander について',
    services: 'サービス',
    hide: 'TerraCommander を隠す',
    hideothers: 'ほかを隠す',
    unhide: 'すべてを表示',
    quit: '終了',
    undo: '元に戻す',
    redo: 'やり直す',
    cut: '切り取り',
    copy: 'コピー',
    paste: '貼り付け',
    pasteandmatchstyle: 'ペーストしてスタイルを合わせる',
    delete: '削除',
    selectall: 'すべて選択',
    startspeaking: '読み上げを開始',
    stopspeaking: '読み上げを停止',
    reload: '再読み込み',
    forcereload: '強制的に再読み込み',
    toggledevtools: '開発者ツールを切り替え',
    resetzoom: '実際のサイズ',
    zoomin: '拡大',
    zoomout: '縮小',
    togglefullscreen: '全画面表示を切り替え',
    minimize: '最小化',
    zoom: 'ズーム',
    close: '閉じる',
    front: 'すべてを手前に移動',
    window: 'ウィンドウ',
  }),
);

const localizedMenuLabels: Partial<Record<AppLanguage, ReadonlyMap<string, string>>> = {
  'zh-CN': chineseLabels,
  ja: japaneseLabels,
};

const closeWindowMenuId = 'close-window';

function localizeMenu(menu: Menu, labels: ReadonlyMap<string, string>): void {
  for (const item of menu.items) {
    if (item.id !== closeWindowMenuId) {
      const label = labels.get(item.role?.toLowerCase() ?? '');
      if (label) item.label = label;
    }
    if (item.submenu) localizeMenu(item.submenu, labels);
  }
}

function buildUpdateMenuItem(
  language: AppLanguage,
  updateMenu: UpdateMenuState,
): MenuItemConstructorOptions {
  const messages = nativeMessages[language];
  if (updateMenu.phase === 'ready' && updateMenu.capability === 'auto-install') {
    const label = updateMenu.version
      ? `${messages.restartToUpdate} (v${updateMenu.version})`
      : messages.restartToUpdate;
    return {
      label,
      click: updateMenu.onRestartToUpdate,
    };
  }
  if (updateMenu.phase === 'checking') {
    return {
      label: messages.checkingForUpdates,
      enabled: false,
    };
  }
  if (updateMenu.phase === 'downloading') {
    return {
      label: messages.downloadingUpdate,
      click: updateMenu.onOpenAbout,
    };
  }
  if (updateMenu.phase === 'available') {
    return {
      label: messages.updateAvailable,
      click: updateMenu.onOpenAbout,
    };
  }
  return {
    label: messages.checkForUpdates,
    click: updateMenu.onCheckForUpdates,
  };
}

export function setApplicationMenu(
  language: AppLanguage,
  updateMenu?: UpdateMenuState,
  onWorkspaceCommand?: (command: WorkspaceCommand) => void,
): void {
  const messages = nativeMessages[language];
  const helpSubmenu: MenuItemConstructorOptions[] = [];
  if (updateMenu && updateMenu.capability !== 'unsupported') {
    helpSubmenu.push(buildUpdateMenuItem(language, updateMenu), { type: 'separator' });
  }
  helpSubmenu.push({
    label: messages.learnMore,
    click() {
      void shell.openExternal('https://electronjs.org').catch(() => {
        log.warn('Could not open the help link');
      });
    },
  });

  const closeWindowMenuItem: MenuItemConstructorOptions = {
    id: closeWindowMenuId,
    label: messages.closeWindow,
    role: 'close',
    accelerator: 'CmdOrCtrl+Shift+W',
  };

  const fileSubmenu: MenuItemConstructorOptions[] = [
    {
      label: messages.newTab,
      accelerator: 'CmdOrCtrl+T',
      click() {
        onWorkspaceCommand?.('new-tab');
      },
    },
    {
      label: messages.closeTab,
      accelerator: 'CmdOrCtrl+W',
      click() {
        onWorkspaceCommand?.('close-tab');
      },
    },
    { type: 'separator' },
    process.platform === 'darwin' ? closeWindowMenuItem : { role: 'quit' },
  ];

  const windowMenu: MenuItemConstructorOptions =
    process.platform === 'darwin'
      ? { role: 'windowMenu' }
      : {
          role: 'windowMenu',
          submenu: [{ role: 'minimize' }, closeWindowMenuItem],
        };

  const template: MenuItemConstructorOptions[] = [
    { role: 'fileMenu', submenu: fileSubmenu },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    windowMenu,
    {
      role: 'help',
      submenu: helpSubmenu,
    },
  ];
  if (process.platform === 'darwin') template.unshift({ role: 'appMenu' });
  const menu = Menu.buildFromTemplate(template);
  const labels = localizedMenuLabels[language];
  if (labels) localizeMenu(menu, labels);
  Menu.setApplicationMenu(menu);
}
