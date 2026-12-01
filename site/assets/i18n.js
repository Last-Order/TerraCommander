(() => {
  const STORAGE_KEY = 'terracommander-site-lang';

  const translations = {
    en: {
      'meta.homeTitle': 'TerraCommander — Unified Local & Cloud File Manager',
      'meta.homeDesc':
        'TerraCommander is an open-source desktop file manager for local storage and Google Drive with direct, local-first transfers.',
      'meta.privacyTitle': 'Privacy Policy — TerraCommander',
      'meta.privacyDesc':
        'Privacy Policy for TerraCommander, an open-source local-first desktop file manager.',
      'meta.termsTitle': 'Terms of Service — TerraCommander',
      'meta.termsDesc':
        'Terms of Service for TerraCommander, an open-source local-first desktop file manager.',
      'nav.privacy': 'Privacy',
      'nav.terms': 'Terms',
      'home.heroTitle': 'One quiet workspace for local and cloud files.',
      'home.heroSubtitle':
        'An open-source desktop file manager for local drives and Google Drive. Direct transfers, local encryption, zero cloud intermediaries.',
      'home.downloadCta': 'Download Release',
      'home.sourceCta': 'View on GitHub',
      'home.heroMeta': 'Windows Desktop · Open Source · Local-First',
      'mock.local': 'Local',
      'mock.thisPc': 'This PC',
      'mock.cloud': 'Google Drive',
      'mock.myDrive': 'My Drive',
      'mock.sharedDrives': 'Shared Drives',
      'mock.projects': 'Projects',
      'mock.transferring': '2 transfers active',
      'mock.colName': 'Name',
      'mock.colModified': 'Date modified',
      'mock.colSize': 'Size',
      'mock.folderDesign': 'Design Assets',
      'mock.folderBackups': 'Release Archives',
      'mock.dateToday': 'Today, 14:20',
      'mock.dateYesterday': 'Yesterday, 19:05',
      'mock.dateEarlier': 'Nov 28, 10:12',
      'home.featuresLabel': 'Built for clarity',
      'home.feat1Title': 'Unified Local & Cloud Browsing',
      'home.feat1Body':
        'Navigate local disks and multiple Google Drive accounts—including My Drive and Shared Drives—from one consistent desktop interface.',
      'home.feat2Title': 'Managed Background Transfers',
      'home.feat2Body':
        'Upload, download, copy, and move files across locations with configurable concurrency, pause/resume controls, and conflict protection.',
      'home.feat3Title': 'Direct & Local-First Privacy',
      'home.feat3Body':
        'No TerraCommander servers or telemetry. OAuth credentials are encrypted via OS storage and files move directly between your device and your provider.',
      'home.feat4Title': 'Fast Directory Workflow',
      'home.feat4Body':
        'In-directory search with case-sensitive and regex matching, drag-and-drop uploads, batch selection, and automatic light/dark appearance.',
      'home.privacyBandTitle': 'Your data stays on your machine.',
      'home.privacyBandBody':
        'TerraCommander runs purely on your desktop and follows Google API Services Limited Use principles. Read how accounts and credentials are handled.',
      'home.privacyBandLink': 'Read Privacy Policy',
      'footer.home': 'Home',
      'footer.privacy': 'Privacy Policy',
      'footer.terms': 'Terms of Service',
      'footer.releases': 'Releases',
      'privacy.backHome': 'Back to Home',
      'privacy.title': 'Privacy Policy',
      'privacy.updated': 'Last updated: December 1, 2026',
      'privacy.summary':
        'TerraCommander is a local-first, open-source desktop application. We do not operate backend servers, do not collect analytics or telemetry, and never transmit your files, account information, or OAuth credentials to us or any third party.',
      'privacy.s1Title': '1. Overview & Local-First Design',
      'privacy.s1Body1':
        'TerraCommander runs entirely on your local computer. You do not need to create a TerraCommander account to use the software, and the application does not include tracking SDKs, advertising libraries, or usage telemetry.',
      'privacy.s1Body2':
        'When you connect a cloud storage account such as Google Drive, TerraCommander communicates directly between your device and the storage provider’s official APIs.',
      'privacy.s2Title': '2. Information Accessed via Google APIs',
      'privacy.s2Intro':
        'If you choose to connect a Google Drive account, TerraCommander opens your system browser to authenticate via Google OAuth 2.0 (with PKCE) and requests only the scopes required to operate as a desktop file manager:',
      'privacy.s2ScopeIdentity':
        'Used to verify your account identity, distinguish multiple connected Google accounts, and display your account name and email in the local interface.',
      'privacy.s2ScopeDrive':
        'Used strictly to perform user-initiated file management actions across My Drive and Shared Drives, including listing folders, viewing file metadata, uploading, downloading, creating folders, renaming, copying, moving, and deleting items.',
      'privacy.s2Outro':
        'TerraCommander only reads or modifies files when you explicitly initiate an action in the application.',
      'privacy.s3Title': '3. How Data Is Stored & Protected',
      'privacy.s3Item1':
        'Local storage only: Application preferences, saved storage locations, and connected account metadata are stored exclusively in your local application data directory.',
      'privacy.s3Item2':
        'Encrypted credentials: OAuth refresh tokens are encrypted using your operating system’s native credential encryption (via Electron safeStorage) before being saved to disk.',
      'privacy.s3Item3':
        'In-memory tokens: Short-lived OAuth access tokens, ID tokens, authorization codes, and PKCE verifiers are kept in memory only and are not written to disk.',
      'privacy.s3Item4':
        'No server transmission: TerraCommander does not transmit your Google Drive files, folder listings, account details, or tokens to any developer-controlled or third-party server.',
      'privacy.s4Title': '4. Google API Services User Data Policy',
      'privacy.s4CalloutBefore':
        'TerraCommander’s use and transfer to any other app of information received from Google APIs will adhere to the ',
      'privacy.s4PolicyLink': 'Google API Services User Data Policy',
      'privacy.s4CalloutAfter': ', including the Limited Use requirements.',
      'privacy.s4Body':
        'TerraCommander does not sell Google user data, does not use it for advertising, and does not use Google Workspace or Google Drive data to develop, improve, or train generalized artificial intelligence or machine learning models.',
      'privacy.s5Title': '5. Data Retention, Deletion & Revoking Access',
      'privacy.s5Body1':
        'Because all application data lives on your device, you remain in full control of it at all times:',
      'privacy.s5Item1':
        'Removing an account inside TerraCommander immediately cancels active requests and deletes its locally saved metadata and encrypted credentials from your computer.',
      'privacy.s5Item2Before':
        'You can revoke TerraCommander’s remote access to your Google Account at any time through your ',
      'privacy.s5GoogleLink': 'Google Account Permissions',
      'privacy.s5Item2After': ' page.',
      'privacy.s5Item3':
        'Uninstalling the application and removing its local user-data folder removes all remaining preferences and local state.',
      'privacy.s6Title': '6. Changes & Contact',
      'privacy.s6Body1':
        'If this Privacy Policy changes in the future, the updated version will be published on this page with a revised update date and reflected in the public source repository.',
      'privacy.s6ContactBefore':
        'For privacy questions or security reports, please open an issue on ',
      'privacy.s6ContactAfter': '.',
      'terms.backHome': 'Back to Home',
      'terms.title': 'Terms of Service',
      'terms.updated': 'Last updated: December 2, 2026',
      'terms.summary':
        'TerraCommander is open-source desktop software provided “as is” for managing your local files and connected cloud storage accounts directly from your own device.',
      'terms.s1Title': '1. Acceptance of Terms',
      'terms.s1Body':
        'By downloading, installing, or using TerraCommander, you agree to be bound by these Terms of Service. If you do not agree to these terms, do not use the software.',
      'terms.s2Title': '2. Scope of the Software',
      'terms.s2Body1':
        'TerraCommander is a local-first desktop file manager that runs on your computer. It allows you to browse and manage local directories alongside supported third-party cloud storage services such as Google Drive.',
      'terms.s2Body2':
        'TerraCommander does not provide hosted cloud storage, backend sync servers, or user account hosting.',
      'terms.s3Title': '3. Third-Party Services',
      'terms.s3Body1':
        'When you connect an external storage provider (such as Google Drive), your use of that service remains subject to the provider’s own terms of service, privacy policy, and API quotas.',
      'terms.s3Body2':
        'We are not responsible for the availability, changes, rate limits, or policies of any third-party service.',
      'terms.s4Title': '4. Your Responsibilities',
      'terms.s4Item1':
        'You are solely responsible for the files and accounts you access through TerraCommander and for complying with all applicable laws.',
      'terms.s4Item2':
        'File operations such as overwriting, moving, or deleting items directly affect your local storage or connected cloud drives. Maintain independent backups of important data.',
      'terms.s4Item3':
        'You are responsible for safeguarding access to your local computer and operating system user profile where encrypted account credentials are stored.',
      'terms.s5Title': '5. Disclaimer of Warranties',
      'terms.s5Body':
        'TerraCommander is provided on an “AS IS” and “AS AVAILABLE” basis, without warranties of any kind, whether express, implied, or statutory, including but not limited to implied warranties of merchantability, fitness for a particular purpose, non-infringement, or uninterrupted operation.',
      'terms.s6Title': '6. Limitation of Liability',
      'terms.s6Body':
        'To the maximum extent permitted by applicable law, the authors and contributors of TerraCommander shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or any loss of data, files, revenue, or profits arising out of or related to your use of or inability to use the software.',
      'terms.s7Title': '7. Privacy',
      'terms.s7BodyBefore':
        'Details on how TerraCommander handles local preferences and Google OAuth credentials are described in our ',
      'terms.s7PrivacyLink': 'Privacy Policy',
      'terms.s7BodyAfter': '.',
      'terms.s8Title': '8. Changes & Contact',
      'terms.s8Body1':
        'We may update these Terms of Service from time to time. Updated terms take effect when published on this page with a revised update date.',
      'terms.s8ContactBefore': 'If you have questions about these terms, please open an issue on ',
      'terms.s8ContactAfter': '.',
    },
    'zh-CN': {
      'meta.homeTitle': 'TerraCommander — 极简本地与云端桌面文件管理器',
      'meta.homeDesc':
        'TerraCommander 是一款开源桌面文件管理器，统一管理本地磁盘与 Google Drive，直连传输、本地加密。',
      'meta.privacyTitle': '隐私政策 — TerraCommander',
      'meta.privacyDesc': 'TerraCommander 开源本地优先桌面文件管理器的隐私政策说明。',
      'meta.termsTitle': '服务条款 — TerraCommander',
      'meta.termsDesc': 'TerraCommander 开源本地优先桌面文件管理器的服务条款说明。',
      'nav.privacy': '隐私政策',
      'nav.terms': '服务条款',
      'home.heroTitle': '在一个安静的桌面空间，统一管理本地与云端文件。',
      'home.heroSubtitle':
        '面向本地磁盘与 Google Drive 的开源桌面文件管理器。直连传输、系统级加密存储，无任何云端中转服务器。',
      'home.downloadCta': '下载发行版',
      'home.sourceCta': '查看源码',
      'home.heroMeta': 'Windows 桌面端 · 开源软件 · 本地优先',
      'mock.local': '本地存储',
      'mock.thisPc': '此电脑',
      'mock.cloud': 'Google Drive',
      'mock.myDrive': '我的云端硬盘',
      'mock.sharedDrives': '共享云端硬盘',
      'mock.projects': '项目资料',
      'mock.transferring': '2 项传输进行中',
      'mock.colName': '名称',
      'mock.colModified': '修改日期',
      'mock.colSize': '大小',
      'mock.folderDesign': '设计资源',
      'mock.folderBackups': '发布归档',
      'mock.dateToday': '今天 14:20',
      'mock.dateYesterday': '昨天 19:05',
      'mock.dateEarlier': '11 月 28 日 10:12',
      'home.featuresLabel': '核心特性',
      'home.feat1Title': '本地与云端统一浏览',
      'home.feat1Body':
        '在一致的桌面界面中同时浏览本地磁盘与多个 Google Drive 账号，覆盖我的云端硬盘与共享云端硬盘。',
      'home.feat2Title': '可控的后台传输队列',
      'home.feat2Body':
        '支持跨存储位置的上传、下载、复制与移动，提供并发数配置、暂停恢复控制以及写入冲突保护。',
      'home.feat3Title': '直连架构与本地隐私',
      'home.feat3Body':
        '无开发者服务器、无使用遥测。OAuth 凭据通过操作系统原生加密保存，文件只在你的设备与云盘之间直连传输。',
      'home.feat4Title': '高效目录操作体验',
      'home.feat4Body':
        '支持区分大小写与正则表达式的目录内搜索、拖拽上传与复制、批量选择，以及自适应浅色/深色主题。',
      'home.privacyBandTitle': '你的数据始终留在你自己的设备上。',
      'home.privacyBandBody':
        'TerraCommander 纯本地运行，并遵循 Google API Services Limited Use（受限使用）规范。查看账号与凭据处理方式。',
      'home.privacyBandLink': '阅读隐私政策',
      'footer.home': '首页',
      'footer.privacy': '隐私政策',
      'footer.terms': '服务条款',
      'footer.releases': '版本发布',
      'privacy.backHome': '返回首页',
      'privacy.title': '隐私政策',
      'privacy.updated': '最后更新：2026 年 12 月 1 日',
      'privacy.summary':
        'TerraCommander 是一款本地优先的开源桌面应用。我们不运营任何后端服务器，不收集统计或遥测数据，也绝不会将你的文件、账号信息或 OAuth 凭据发送到开发者或任何第三方服务器。',
      'privacy.s1Title': '1. 概述与本地优先架构',
      'privacy.s1Body1':
        'TerraCommander 完全运行在你的本地电脑上。使用本软件无需注册 TerraCommander 账号，应用内也不包含任何追踪 SDK、广告库或行为遥测。',
      'privacy.s1Body2':
        '当你连接 Google Drive 等云存储账号时，所有请求均由你的设备直接与对应云服务商的官方 API 通信。',
      'privacy.s2Title': '2. 通过 Google API 访问的信息',
      'privacy.s2Intro':
        '当你主动选择添加 Google Drive 账号时，TerraCommander 会调用系统浏览器通过 Google OAuth 2.0（启用 PKCE）完成授权，并仅申请桌面文件管理器所必需的权限范围：',
      'privacy.s2ScopeIdentity':
        '用于验证你的账号身份、区分已连接的多个 Google 账号，并在本地界面中显示账号名称与邮箱。',
      'privacy.s2ScopeDrive':
        '严格用于执行你在应用内主动发起的文件管理操作（涵盖我的云端硬盘与共享云端硬盘），包括列出目录、查看文件元数据、上传、下载、新建文件夹、重命名、复制、移动与删除。',
      'privacy.s2Outro': 'TerraCommander 仅在你明确触发操作时读取或修改相关文件。',
      'privacy.s3Title': '3. 数据存储与安全保护',
      'privacy.s3Item1':
        '仅限本地存储：应用偏好设置、已保存的存储位置与已连接账号的元数据仅保存在你的本地应用数据目录中。',
      'privacy.s3Item2':
        '凭据加密保存：OAuth 刷新令牌（refresh token）在写入本地磁盘前会通过操作系统原生凭据加密机制（Electron safeStorage）进行加密。',
      'privacy.s3Item3':
        '临时令牌仅驻留内存：短期访问令牌（access token）、ID 令牌、授权码及 PKCE 校验值仅在内存中短暂使用，不写入磁盘。',
      'privacy.s3Item4':
        '无服务器传输：TerraCommander 不会将你的 Google Drive 文件、目录列表、账号信息或任何令牌发送至开发者控制或第三方运营的服务器。',
      'privacy.s4Title': '4. Google API 服务用户数据政策',
      'privacy.s4CalloutBefore':
        'TerraCommander 对从 Google API 获取的信息的使用及向其他应用的传输，均严格遵守 ',
      'privacy.s4PolicyLink': 'Google API 服务用户数据政策（Google API Services User Data Policy）',
      'privacy.s4CalloutAfter': '，包括其中的受限使用（Limited Use）要求。',
      'privacy.s4Body':
        'TerraCommander 绝不出售 Google 用户数据，不将其用于广告投放，也不会将 Google Workspace 或 Google Drive 数据用于开发、改进或训练通用人工智能或机器学习模型。',
      'privacy.s5Title': '5. 数据保留、删除与撤销授权',
      'privacy.s5Body1': '由于所有应用数据均保存在你的本地设备上，你始终拥有完全的控制权：',
      'privacy.s5Item1':
        '在 TerraCommander 中移除账号会立即取消进行中的相关请求，并从本地删除该账号保存的元数据与加密凭据。',
      'privacy.s5Item2Before': '你可随时前往 ',
      'privacy.s5GoogleLink': 'Google 账号权限管理',
      'privacy.s5Item2After': ' 页面，远程撤销 TerraCommander 对你 Google 账号的访问授权。',
      'privacy.s5Item3': '卸载本应用并删除本地用户数据目录即可彻底清除所有本地偏好设置与状态。',
      'privacy.s6Title': '6. 政策变更与联系方式',
      'privacy.s6Body1':
        '若本隐私政策未来发生变更，更新后的内容将在本页面发布并同步更新日期，变更记录亦可在开源仓库中公开查阅。',
      'privacy.s6ContactBefore': '如有隐私相关问题或安全反馈，请通过 ',
      'privacy.s6ContactAfter': ' 提交反馈。',
      'terms.backHome': '返回首页',
      'terms.title': '服务条款',
      'terms.updated': '最后更新：2026 年 12 月 2 日',
      'terms.summary':
        'TerraCommander 是一款按“现状”提供的开源桌面软件，用于在你的本地设备上直接管理本地文件及已连接的云存储账号。',
      'terms.s1Title': '1. 条款接受',
      'terms.s1Body':
        '下载、安装或使用 TerraCommander 即表示你同意遵守本服务条款。如果你不同意这些条款，请勿使用本软件。',
      'terms.s2Title': '2. 软件范围',
      'terms.s2Body1':
        'TerraCommander 是运行在你本地电脑上的文件管理器，支持在统一界面中浏览和管理本地目录及受支持的第三方云存储服务（如 Google Drive）。',
      'terms.s2Body2': 'TerraCommander 不提供托管云存储空间、后端同步服务器或用户账号托管服务。',
      'terms.s3Title': '3. 第三方服务',
      'terms.s3Body1':
        '当你连接外部存储服务商（如 Google Drive）时，你对该服务的使用仍受对应服务商自身的服务条款、隐私政策及 API 配额规则约束。',
      'terms.s3Body2': '我们不对任何第三方服务的可用性、接口变更、速率限制或其政策调整承担责任。',
      'terms.s4Title': '4. 用户责任',
      'terms.s4Item1':
        '你应对通过 TerraCommander 访问的所有文件与账号自行负责，并确保使用行为遵守相关适用法律法规。',
      'terms.s4Item2':
        '覆盖、移动、删除等文件操作会直接作用于你的本地存储或已连接的云端硬盘，请自行做好重要数据的独立备份。',
      'terms.s4Item3':
        '加密后的账号凭据保存在你本地的操作系统用户配置中，你应妥善保护个人电脑与系统账号的访问安全。',
      'terms.s5Title': '5. 免责声明',
      'terms.s5Body':
        'TerraCommander 按“现状（AS IS）”和“可用（AS AVAILABLE）”原则提供，不附带任何明示、默示或法定的保证，包括但不限于适销性、特定用途适用性、不侵权或持续不中断运行的保证。',
      'terms.s6Title': '6. 责任限制',
      'terms.s6Body':
        '在适用法律允许的最大范围内，TerraCommander 的作者与贡献者不对因使用或无法使用本软件而导致的任何间接、附带、特殊、衍生或惩罚性损害，或任何数据、文件、收入或利润损失承担责任。',
      'terms.s7Title': '7. 隐私说明',
      'terms.s7BodyBefore':
        '关于 TerraCommander 如何处理本地偏好设置及 Google OAuth 凭据的详细信息，请参阅我们的 ',
      'terms.s7PrivacyLink': '隐私政策',
      'terms.s7BodyAfter': '。',
      'terms.s8Title': '8. 条款变更与联系方式',
      'terms.s8Body1':
        '我们可能会不时更新本服务条款。更新后的条款自在本页面发布并更新日期之时起生效。',
      'terms.s8ContactBefore': '如对本服务条款有任何疑问，请通过 ',
      'terms.s8ContactAfter': ' 提交反馈。',
    },
  };

  function normalizeLang(value) {
    if (!value) return null;
    const lower = String(value).toLowerCase();
    if (lower.startsWith('zh')) return 'zh-CN';
    if (lower.startsWith('en')) return 'en';
    return null;
  }

  function readStoredLang() {
    try {
      return normalizeLang(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      return null;
    }
  }

  function writeStoredLang(lang) {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage failures in restricted contexts.
    }
  }

  function detectInitialLang() {
    const queryLang = normalizeLang(new URLSearchParams(window.location.search).get('lang'));
    if (queryLang) return queryLang;
    const stored = readStoredLang();
    if (stored) return stored;
    return normalizeLang(navigator.language) || 'en';
  }

  const pageMetaKeys = {
    home: ['meta.homeTitle', 'meta.homeDesc'],
    privacy: ['meta.privacyTitle', 'meta.privacyDesc'],
    terms: ['meta.termsTitle', 'meta.termsDesc'],
  };

  function applyLanguage(lang) {
    const dict = translations[lang] || translations.en;
    document.documentElement.lang = lang;

    const page = document.body.dataset.page || 'home';
    const [titleKey, descKey] = pageMetaKeys[page] || pageMetaKeys.home;

    if (dict[titleKey]) {
      document.title = dict[titleKey];
    }

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && dict[descKey]) {
      metaDesc.setAttribute('content', dict[descKey]);
    }

    const nodes = document.querySelectorAll('[data-i18n]');
    for (const node of nodes) {
      const key = node.getAttribute('data-i18n');
      if (key && Object.hasOwn(dict, key)) {
        node.textContent = dict[key];
      }
    }

    const buttons = document.querySelectorAll('.lang-btn[data-lang]');
    for (const btn of buttons) {
      const active = btn.getAttribute('data-lang') === lang;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  const initialLang = detectInitialLang();
  applyLanguage(initialLang);

  const buttons = document.querySelectorAll('.lang-btn[data-lang]');
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const selected = normalizeLang(btn.getAttribute('data-lang')) || 'en';
      writeStoredLang(selected);
      applyLanguage(selected);
    });
  }
})();
