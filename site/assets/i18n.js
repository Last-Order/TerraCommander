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
      'meta.guideTitle': 'Google Drive OAuth Setup Guide — TerraCommander',
      'meta.guideDesc':
        'Step-by-step illustrated guide to creating a Google Cloud Desktop OAuth client ID and secret for TerraCommander.',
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
      'guide.backHome': 'Back to Home',
      'guide.title': 'Google Drive OAuth Setup Guide',
      'guide.subtitle':
        'Create your own Google Cloud Desktop OAuth Client ID and Client Secret in about 3 minutes, then import the JSON file directly into TerraCommander.',
      'guide.chipTime': '~3 minutes',
      'guide.chipFree': 'Free · No billing required',
      'guide.chipLocal': 'Stored locally & encrypted',
      'guide.flow1': 'Create project',
      'guide.flow2': 'Enable Drive API',
      'guide.flow3': 'Consent & test user',
      'guide.flow4': 'Desktop OAuth JSON',
      'guide.flow5': 'Import & authorize',
      'guide.s1Title': 'Create a Google Cloud Project',
      'guide.s1Action': 'Open New Project',
      'guide.s1Item1':
        'Sign in to Google Cloud Console with your Google account (no credit card or billing account is needed).',
      'guide.s1Item2':
        'Enter a recognizable Project name such as TerraCommander, leave Organization as default, and click Create.',
      'guide.s1Item3':
        'Wait a few seconds for creation to finish, and make sure the new project is selected in the top-left project switcher.',
      'guide.m1Title': 'New Project',
      'guide.m1ProjectLabel': 'Project name',
      'guide.m1Create': 'Create',
      'guide.m1Callout': '← Click Create, then select this project',
      'guide.m1Caption': 'Create a dedicated project for TerraCommander in Google Cloud Console.',
      'guide.s2Title': 'Enable Google Drive API',
      'guide.s2Action': 'Open Drive API Page',
      'guide.s2Item1':
        'Open the Google Drive API page above (or go to APIs & Services → Library and search for “Google Drive API”).',
      'guide.s2Item2':
        'Confirm your TerraCommander project is selected at the top bar, then click Enable.',
      'guide.m2Meta': 'Google Enterprise API · drive.googleapis.com',
      'guide.m2Enable': 'Enable',
      'guide.m2Callout': '← Enable for this project',
      'guide.m2Caption':
        'Enable Google Drive API so your OAuth client can browse and transfer Drive files.',
      'guide.s3Title': 'Configure Consent Screen & Add Test User',
      'guide.s3Action': 'Open Google Auth Platform',
      'guide.s3Item1':
        'In Google Auth Platform → Overview (formerly OAuth consent screen), click Get Started.',
      'guide.s3Item2':
        'Enter an App name (e.g. TerraCommander) and your email as User support email, select External for Audience (or Internal for Google Workspace organizations), fill in Contact Information, agree to the policy, and click Create.',
      'guide.s3Item3Before': 'Open the Audience tab in the left sidebar (or jump directly to ',
      'guide.s3AudienceLink': 'Audience',
      'guide.s3Item3After':
        '), scroll to Test users, click + Add users, and add every Google account email you want to connect in TerraCommander.',
      'guide.m3NavOverview': 'Overview',
      'guide.m3NavBranding': 'Branding',
      'guide.m3NavAudience': 'Audience',
      'guide.m3NavClients': 'Clients',
      'guide.m3Status': 'Status: Testing',
      'guide.m3Audience': 'User type: External',
      'guide.m3TestUsersTitle': 'Test users',
      'guide.m3AddUsers': '+ Add users',
      'guide.m3Callout': '← Required! Add your Gmail here',
      'guide.m3Added': 'Added',
      'guide.m3Caption': 'While in Testing status, only listed Test users are allowed to sign in.',
      'guide.s3Warn':
        'Skipping Test users is the most common cause of “Error 403: access_denied”. In Testing mode, no Google verification is required, and refresh tokens expire after 7 days (you can reauthorize in one click, or click Publish App in Audience if you prefer long-lived tokens for personal use).',
      'guide.s4Title': 'Create Desktop OAuth Client & Download JSON',
      'guide.s4Action': 'Open Clients Page',
      'guide.s4Item1':
        'Go to Google Auth Platform → Clients (or APIs & Services → Credentials) and click + Create client.',
      'guide.s4Item2':
        'Under Application type, you MUST choose Desktop app (do not choose Web application).',
      'guide.s4Item3': 'Enter a name such as TerraCommander Desktop and click Create.',
      'guide.s4Item4':
        'In the “OAuth client created” popup, click Download JSON to save the credential file (you can also copy Client ID and Client Secret directly).',
      'guide.m4LeftTitle': 'Create OAuth client ID',
      'guide.m4TypeLabel': 'Application type',
      'guide.m4TypeWeb': 'Web application',
      'guide.m4TypeDesktop': 'Desktop app',
      'guide.m4NameLabel': 'Name',
      'guide.m4Create': 'Create',
      'guide.m4RightTitle': 'OAuth client created',
      'guide.m4DownloadJson': 'Download JSON',
      'guide.m4Callout': '← Save this .json file',
      'guide.m4Caption':
        'Choose “Desktop app” as the application type, then download the generated JSON file.',
      'guide.s5Title': 'Import into TerraCommander & Authorize',
      'guide.s5Item1':
        'Return to TerraCommander’s New credential dialog (Settings → Credentials → Add credential, or inside Add storage → Google Drive).',
      'guide.s5Item2':
        'Click Import from file and select the downloaded JSON file. Client ID, Client Secret, and credential name will be filled in automatically.',
      'guide.s5Item3':
        'Click Create to save the credential, then click Authorize in browser when connecting your Google Drive account.',
      'guide.s5Item4':
        'If Google displays “Google hasn’t verified this app” (expected for your own private project), click Advanced → Go to TerraCommander (unsafe), then click Continue.',
      'guide.m5WindowTitle': 'TerraCommander · New credential',
      'guide.m5ImportBtn': 'Import from file',
      'guide.m5NameLabel': 'Credential name',
      'guide.m5WarnTitle': 'Google hasn’t verified this app',
      'guide.m5WarnBody':
        'This screen is normal because you are authorizing your own private Google Cloud project.',
      'guide.m5WarnStep1': 'Advanced',
      'guide.m5WarnStep2': 'Go to TerraCommander (unsafe)',
      'guide.m5WarnStep3': 'Continue',
      'guide.m5Caption':
        'Import the JSON in TerraCommander, then complete authorization in your browser.',
      'guide.faqTitle': 'Troubleshooting & FAQ',
      'guide.faq1Q': 'Error 403: access_denied during sign-in?',
      'guide.faq1A':
        'Open Google Auth Platform → Audience and make sure the Google account you are signing in with is added under Test users.',
      'guide.faq2Q': 'JSON import says the file is invalid?',
      'guide.faq2A':
        'Check that the OAuth client type is Desktop app (its JSON contains an “installed” section). Web application JSON files are not compatible with desktop loopback sign-in.',
      'guide.faq3Q': 'Does Google Cloud charge any fees?',
      'guide.faq3A':
        'No. Creating a project, enabling Google Drive API, and using an OAuth client for personal Drive access is free and does not require a billing account.',
      'guide.faq4Q': 'Where are my credentials stored?',
      'guide.faq4ABefore':
        'Your Client Secret and OAuth refresh tokens are encrypted by your operating system and stored locally on your device only. See our ',
      'guide.faq4PrivacyLink': 'Privacy Policy',
      'guide.faq4AAfter': '.',
    },
    'zh-CN': {
      'meta.homeTitle': 'TerraCommander — 极简本地与云端桌面文件管理器',
      'meta.homeDesc':
        'TerraCommander 是一款开源桌面文件管理器，统一管理本地磁盘与 Google Drive，直连传输、本地加密。',
      'meta.privacyTitle': '隐私政策 — TerraCommander',
      'meta.privacyDesc': 'TerraCommander 开源本地优先桌面文件管理器的隐私政策说明。',
      'meta.termsTitle': '服务条款 — TerraCommander',
      'meta.termsDesc': 'TerraCommander 开源本地优先桌面文件管理器的服务条款说明。',
      'meta.guideTitle': 'Google Drive OAuth 配置指南 — TerraCommander',
      'meta.guideDesc':
        '图文分步指南：在 Google Cloud 创建桌面端 OAuth Client ID 与 Client Secret，并导入 TerraCommander。',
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
      'guide.backHome': '返回首页',
      'guide.title': 'Google Drive OAuth 配置指南',
      'guide.subtitle':
        '约 3 分钟即可在 Google Cloud 创建你自己的桌面端 OAuth Client ID 与 Client Secret，并直接导入 TerraCommander。',
      'guide.chipTime': '约 3 分钟',
      'guide.chipFree': '免费 · 无需绑卡结算',
      'guide.chipLocal': '仅保存在本机并由系统加密',
      'guide.flow1': '创建项目',
      'guide.flow2': '启用 Drive API',
      'guide.flow3': '同意屏幕与测试用户',
      'guide.flow4': '创建桌面端 JSON',
      'guide.flow5': '导入并完成授权',
      'guide.s1Title': '创建 Google Cloud 项目',
      'guide.s1Action': '打开新建项目页面',
      'guide.s1Item1':
        '使用你的 Google 账号登录 Google Cloud Console（个人使用完全免费，不需要绑定信用卡或开通结算账号）。',
      'guide.s1Item2':
        '填写一个好记的项目名称（例如 TerraCommander），组织保持默认即可，点击“创建（Create）”。',
      'guide.s1Item3': '等待几秒完成创建，并确认页面左上角的项目选择器已经切换到刚创建的项目。',
      'guide.m1Title': '新建项目（New Project）',
      'guide.m1ProjectLabel': '项目名称（Project name）',
      'guide.m1Create': '创建（Create）',
      'guide.m1Callout': '← 点击创建，并确保顶部已选中该项目',
      'guide.m1Caption': '在 Google Cloud Console 中为 TerraCommander 创建一个专属项目。',
      'guide.s2Title': '启用 Google Drive API',
      'guide.s2Action': '打开 Drive API 页面',
      'guide.s2Item1':
        '直接点击右侧按钮打开 Google Drive API 页面（或前往“API 和服务 → 库”，搜索 “Google Drive API”）。',
      'guide.s2Item2': '确认顶部项目选择器为你的 TerraCommander 项目，点击“启用（Enable）”。',
      'guide.m2Meta': 'Google Enterprise API · drive.googleapis.com',
      'guide.m2Enable': '启用（Enable）',
      'guide.m2Callout': '← 为当前项目启用 Drive API',
      'guide.m2Caption': '启用 Google Drive API 后，OAuth 客户端才能访问与传输云端硬盘文件。',
      'guide.s3Title': '配置同意屏幕并添加测试用户',
      'guide.s3Action': '打开 Google Auth Platform',
      'guide.s3Item1':
        '进入“Google Auth Platform → 概览（Overview）”（旧版入口为“API 和服务 → OAuth 同意屏幕”），点击“开始使用（Get Started）”。',
      'guide.s3Item2':
        '填写应用名称（如 TerraCommander）和用户支持电子邮件；目标对象（Audience）选择“外部（External）”（Google Workspace 组织内部可选“内部”）；填写联系信息、勾选政策并点击“创建”。',
      'guide.s3Item3Before': '在左侧菜单点击“目标对象（Audience）”（或直接前往 ',
      'guide.s3AudienceLink': '目标对象页面',
      'guide.s3Item3After':
        '），找到“测试用户（Test users）”，点击“+ Add users”，把你打算在 TerraCommander 登录的 Google 账号邮箱添加进去并保存。',
      'guide.m3NavOverview': '概览 Overview',
      'guide.m3NavBranding': '品牌 Branding',
      'guide.m3NavAudience': '目标对象 Audience',
      'guide.m3NavClients': '客户端 Clients',
      'guide.m3Status': '状态：测试中（Testing）',
      'guide.m3Audience': '类型：外部（External）',
      'guide.m3TestUsersTitle': '测试用户（Test users）',
      'guide.m3AddUsers': '+ Add users',
      'guide.m3Callout': '← 必做！在此添加你的 Gmail',
      'guide.m3Added': '已添加',
      'guide.m3Caption': '应用处于“测试中（Testing）”状态时，只有列表里的测试用户才能授权登录。',
      'guide.s3Warn':
        '忘记添加测试用户是导致 “Error 403: access_denied” 最常见的原因。测试模式下无需提交 Google 审核，但授权令牌每 7 天会过期（到期后在 TerraCommander 一键重新授权即可；如希望长期有效，也可在“目标对象”里点击“发布应用”转为生产状态供自用）。',
      'guide.s4Title': '创建桌面端 OAuth 客户端并下载 JSON',
      'guide.s4Action': '打开客户端页面',
      'guide.s4Item1':
        '前往“Google Auth Platform → 客户端（Clients）”（或“API 和服务 → 凭据”），点击“+ 创建客户端（Create client）”。',
      'guide.s4Item2':
        '“应用类型（Application type）”务必选择“桌面应用（Desktop app）”（不要选 Web 应用）。',
      'guide.s4Item3': '填写名称（例如 TerraCommander Desktop），点击“创建（Create）”。',
      'guide.s4Item4':
        '在创建成功弹窗中点击“下载 JSON（Download JSON）”保存凭据文件（也可以直接复制 Client ID 和 Client Secret）。',
      'guide.m4LeftTitle': '创建 OAuth 客户端 ID',
      'guide.m4TypeLabel': '应用类型（Application type）',
      'guide.m4TypeWeb': 'Web 应用（请勿选择）',
      'guide.m4TypeDesktop': '桌面应用（Desktop app）',
      'guide.m4NameLabel': '名称（Name）',
      'guide.m4Create': '创建（Create）',
      'guide.m4RightTitle': '已创建 OAuth 客户端',
      'guide.m4DownloadJson': '下载 JSON',
      'guide.m4Callout': '← 保存这个 .json 文件',
      'guide.m4Caption': '应用类型必须选择“桌面应用（Desktop app）”，创建后下载 JSON 凭据文件。',
      'guide.s5Title': '导入 TerraCommander 并完成授权',
      'guide.s5Item1':
        '回到 TerraCommander 的“新增凭据”窗口（设置 → 凭据 → 新增凭据，或在侧栏“添加存储 → Google Drive”引导中进入）。',
      'guide.s5Item2':
        '点击右上角“从文件导入”，选择刚下载的 JSON 文件，系统会自动填好 Client ID、Client Secret 和凭据名称。',
      'guide.s5Item3': '点击“创建”保存凭据，接着在添加 Google Drive 连接时点击“在浏览器中授权”。',
      'guide.s5Item4':
        '如果浏览器提示“Google 尚未验证此应用”（因为是你自己创建的私有项目，属正常现象），点击“高级（Advanced）→ 转至 TerraCommander（不安全）”，然后点击“继续（Continue）”即可。',
      'guide.m5WindowTitle': 'TerraCommander · 新增凭据',
      'guide.m5ImportBtn': '从文件导入',
      'guide.m5NameLabel': '凭据名称',
      'guide.m5WarnTitle': 'Google 尚未验证此应用',
      'guide.m5WarnBody':
        '由于你授权的是自己创建的私有 Google Cloud 项目，出现此提示属于正常情况。',
      'guide.m5WarnStep1': '高级（Advanced）',
      'guide.m5WarnStep2': '转至 TerraCommander（不安全）',
      'guide.m5WarnStep3': '继续（Continue）',
      'guide.m5Caption': '在 TerraCommander 中导入 JSON 文件，随后在浏览器内确认授权即可。',
      'guide.faqTitle': '常见问题排查',
      'guide.faq1Q': '授权登录时出现 Error 403: access_denied？',
      'guide.faq1A':
        '请前往 Google Auth Platform → 目标对象（Audience），确认你正在登录的 Google 账号邮箱已经添加到“测试用户（Test users）”列表中。',
      'guide.faq2Q': '导入 JSON 时提示文件无效？',
      'guide.faq2A':
        '请检查创建的 OAuth 客户端类型是否为“桌面应用（Desktop app）”（对应 JSON 根节点应为 "installed"）。Web 应用（"web"）类型的 JSON 无法用于桌面端回调授权。',
      'guide.faq3Q': 'Google Cloud 会产生费用吗？',
      'guide.faq3A':
        '不会。创建项目、启用 Google Drive API 以及个人通过 OAuth 访问自己的 Google Drive 均完全免费，也不需要绑定结算方式。',
      'guide.faq4Q': '我的 Client Secret 和授权凭据安全吗？',
      'guide.faq4ABefore':
        '你创建的客户端仅归属于你的个人 Google Cloud 项目；Client Secret 与刷新令牌均通过操作系统加密后仅保存在本机。详情见 ',
      'guide.faq4PrivacyLink': '隐私政策',
      'guide.faq4AAfter': '。',
    },
    ja: {
      'meta.homeTitle':
        'TerraCommander — ローカルとクラウドを統合するデスクトップファイルマネージャー',
      'meta.homeDesc':
        'TerraCommander は、ローカルストレージと Google Drive を直接・ローカルファーストで転送・管理できるオープンソースのデスクトップファイルマネージャーです。',
      'meta.privacyTitle': 'プライバシーポリシー — TerraCommander',
      'meta.privacyDesc':
        'オープンソースのローカルファースト・デスクトップファイルマネージャー TerraCommander のプライバシーポリシーです。',
      'meta.termsTitle': '利用規約 — TerraCommander',
      'meta.termsDesc':
        'オープンソースのローカルファースト・デスクトップファイルマネージャー TerraCommander の利用規約です。',
      'meta.guideTitle': 'Google Drive OAuth 設定ガイド — TerraCommander',
      'meta.guideDesc':
        'TerraCommander 用の Google Cloud デスクトップ OAuth クライアント ID とシークレットを作成する図解ステップガイドです。',
      'nav.privacy': 'プライバシー',
      'nav.terms': '利用規約',
      'home.heroTitle': 'ローカルもクラウドも、ひとつの静かなワークスペースで。',
      'home.heroSubtitle':
        'ローカルドライブと Google Drive のためのオープンソース・デスクトップファイルマネージャー。直接転送、ローカル暗号化、クラウド中継サーバーなし。',
      'home.downloadCta': 'リリースをダウンロード',
      'home.sourceCta': 'GitHub で見る',
      'home.heroMeta': 'Windows デスクトップ · オープンソース · ローカルファースト',
      'mock.local': 'ローカル',
      'mock.thisPc': 'この PC',
      'mock.cloud': 'Google Drive',
      'mock.myDrive': 'マイドライブ',
      'mock.sharedDrives': '共有ドライブ',
      'mock.projects': 'プロジェクト',
      'mock.transferring': '2 件転送中',
      'mock.colName': '名前',
      'mock.colModified': '更新日時',
      'mock.colSize': 'サイズ',
      'mock.folderDesign': 'デザイン素材',
      'mock.folderBackups': 'リリースアーカイブ',
      'mock.dateToday': '今日 14:20',
      'mock.dateYesterday': '昨日 19:05',
      'mock.dateEarlier': '11月28日 10:12',
      'home.featuresLabel': '主な特長',
      'home.feat1Title': 'ローカルとクラウドをシームレスに閲覧',
      'home.feat1Body':
        'ローカルディスクと複数の Google Drive アカウント（マイドライブおよび共有ドライブ）を、統一されたデスクトップ画面から操作できます。',
      'home.feat2Title': '管理されたバックグラウンド転送',
      'home.feat2Body':
        '同時転送数の設定、一時停止・再開、競合保護を備えたキューで、場所をまたいだアップロード・ダウンロード・コピー・移動を行えます。',
      'home.feat3Title': '直接接続・ローカルファーストのプライバシー',
      'home.feat3Body':
        'TerraCommander のサーバーやテレメトリは一切ありません。OAuth 認証情報は OS の機能で暗号化され、ファイルはデバイスとプロバイダー間で直接転送されます。',
      'home.feat4Title': '軽快なフォルダ操作ワークフロー',
      'home.feat4Body':
        '大文字・小文字の区別や正規表現に対応したフォルダ内検索、ドラッグ＆ドロップでのアップロード、一括選択、自動ライト／ダークテーマに対応しています。',
      'home.privacyBandTitle': 'あなたのデータは、あなたのマシンにとどまります。',
      'home.privacyBandBody':
        'TerraCommander は完全にデスクトップ上で動作し、Google API Services Limited Use（限定的な使用）要件に準拠しています。アカウントと認証情報の取り扱いをご確認ください。',
      'home.privacyBandLink': 'プライバシーポリシーを読む',
      'footer.home': 'ホーム',
      'footer.privacy': 'プライバシーポリシー',
      'footer.terms': '利用規約',
      'footer.releases': 'リリース',
      'privacy.backHome': 'ホームに戻る',
      'privacy.title': 'プライバシーポリシー',
      'privacy.updated': '最終更新日：2026年12月1日',
      'privacy.summary':
        'TerraCommander はローカルファーストのオープンソース・デスクトップアプリケーションです。開発者はバックエンドサーバーを運営せず、分析データやテレメトリを収集しません。ファイル、アカウント情報、OAuth 認証情報を開発者や第三者へ送信することは一切ありません。',
      'privacy.s1Title': '1. 概要とローカルファースト設計',
      'privacy.s1Body1':
        'TerraCommander は完全にユーザーのローカルコンピューター上で動作します。利用にあたり TerraCommander アカウントを作成する必要はなく、トラッキング SDK、広告ライブラリ、利用状況テレメトリは一切含まれていません。',
      'privacy.s1Body2':
        'Google Drive などのクラウドストレージアカウントを接続すると、TerraCommander はユーザーのデバイスとストレージプロバイダーの公式 API 間で直接通信します。',
      'privacy.s2Title': '2. Google API を通じてアクセスする情報',
      'privacy.s2Intro':
        'Google Drive アカウントを接続する場合、TerraCommander はシステムブラウザを開いて Google OAuth 2.0（PKCE 対応）で認証を行い、デスクトップファイルマネージャーとして動作するために必要な最小限のスコープのみを要求します：',
      'privacy.s2ScopeIdentity':
        'アカウントの本人確認、接続された複数の Google アカウントの識別、およびローカル画面でのアカウント名とメールアドレスの表示に使用します。',
      'privacy.s2ScopeDrive':
        'マイドライブおよび共有ドライブにおける、フォルダ一覧の取得、ファイルメタデータの表示、アップロード、ダウンロード、フォルダ作成、名前変更、コピー、移動、削除など、ユーザーが明示的に実行したファイル管理操作のみに使用します。',
      'privacy.s2Outro':
        'TerraCommander は、ユーザーがアプリ内で明示的に操作を開始した場合にのみファイルを読み取りまたは変更します。',
      'privacy.s3Title': '3. データの保存と保護方法',
      'privacy.s3Item1':
        'ローカル保存のみ：アプリの設定、保存済みのストレージの場所、接続されたアカウントのメタデータは、すべてローカルのアプリケーションデータディレクトリにのみ保存されます。',
      'privacy.s3Item2':
        '認証情報の暗号化：OAuth リフレッシュトークンは、ディスクに保存される前に OS ネイティブの認証情報暗号化機能（Electron safeStorage）で暗号化されます。',
      'privacy.s3Item3':
        'メモリ内のみのトークン：有効期間の短い OAuth アクセストークン、ID トークン、認可コード、PKCE ベリファイアはメモリ内にのみ保持され、ディスクには書き込まれません。',
      'privacy.s3Item4':
        'サーバー送信なし：TerraCommander は、Google Drive のファイル、フォルダ一覧、アカウント詳細、トークンを開発者管理のサーバーまたは第三者のサーバーへ送信しません。',
      'privacy.s4Title': '4. Google API サービス ユーザーデータポリシー',
      'privacy.s4CalloutBefore':
        'TerraCommander による Google API から受け取った情報の使用および他のアプリへの転送は、',
      'privacy.s4PolicyLink':
        'Google API サービス ユーザーデータポリシー（Google API Services User Data Policy）',
      'privacy.s4CalloutAfter': '（限定的な使用（Limited Use）要件を含む）に準拠します。',
      'privacy.s4Body':
        'TerraCommander は Google ユーザーデータを販売せず、広告目的で使用せず、また Google Workspace や Google Drive のデータを汎用的な人工知能または機械学習モデルの開発、改善、学習に使用しません。',
      'privacy.s5Title': '5. データの保持、削除、およびアクセス権の取り消し',
      'privacy.s5Body1':
        'すべてのアプリケーションデータはユーザーのデバイス上に保存されるため、常にユーザー自身が完全に管理できます：',
      'privacy.s5Item1':
        'TerraCommander 内でアカウントを削除すると、進行中のリクエストが即座にキャンセルされ、ローカルに保存されたメタデータおよび暗号化された認証情報がコンピューターから削除されます。',
      'privacy.s5Item2Before': 'いつでも ',
      'privacy.s5GoogleLink': 'Google アカウントのアクセス権限',
      'privacy.s5Item2After':
        ' ページから、TerraCommander による Google アカウントへのリモートアクセスを取り消すことができます。',
      'privacy.s5Item3':
        'アプリケーションをアンインストールし、ローカルのユーザーデータフォルダを削除することで、残りのすべての設定とローカル状態を完全に消去できます。',
      'privacy.s6Title': '6. 変更およびお問い合わせ',
      'privacy.s6Body1':
        '将来本プライバシーポリシーが変更される場合、改訂版は更新日とともにこのページに公開され、公開ソースリポジトリにも反映されます。',
      'privacy.s6ContactBefore': 'プライバシーに関するご質問やセキュリティ報告は、',
      'privacy.s6ContactAfter': ' に Issue を作成してお知らせください。',
      'terms.backHome': 'ホームに戻る',
      'terms.title': '利用規約',
      'terms.updated': '最終更新日：2026年12月2日',
      'terms.summary':
        'TerraCommander は、ご自身のデバイスからローカルファイルおよび接続したクラウドストレージアカウントを直接管理するために「現状有姿」で提供されるオープンソースのデスクトップソフトウェアです。',
      'terms.s1Title': '1. 規約への同意',
      'terms.s1Body':
        'TerraCommander をダウンロード、インストール、または使用することにより、本利用規約に拘束されることに同意したものとみなされます。本規約に同意しない場合は、本ソフトウェアを使用しないでください。',
      'terms.s2Title': '2. ソフトウェアの範囲',
      'terms.s2Body1':
        'TerraCommander はユーザーのコンピューター上で動作するローカルファーストのデスクトップファイルマネージャーであり、ローカルフォルダと Google Drive などの対応するサードパーティ製クラウドストレージサービスを並べて閲覧・管理できます。',
      'terms.s2Body2':
        'TerraCommander は、ホスト型クラウドストレージ、バックエンド同期サーバー、またはユーザーアカウントのホスティングを提供しません。',
      'terms.s3Title': '3. サードパーティサービス',
      'terms.s3Body1':
        'Google Drive などの外部ストレージプロバイダーを接続する場合、当該サービスの利用はプロバイダー自身の利用規約、プライバシーポリシー、および API クォータの適用を受けます。',
      'terms.s3Body2':
        '開発者は、いかなるサードパーティサービスの可用性、仕様変更、レート制限、またはポリシーについても責任を負いません。',
      'terms.s4Title': '4. ユーザーの責任',
      'terms.s4Item1':
        'TerraCommander を通じてアクセスするファイルおよびアカウント、ならびに関連するすべての適用法令の遵守については、ユーザーが単独で責任を負います。',
      'terms.s4Item2':
        '項目の上書き、移動、削除などのファイル操作は、ローカルストレージまたは接続されたクラウドドライブに直接反映されます。重要なデータについては独立したバックアップを維持してください。',
      'terms.s4Item3':
        '暗号化されたアカウント認証情報が保存されるローカルコンピューターおよび OS のユーザープロファイルへのアクセス保護は、ユーザーの責任となります。',
      'terms.s5Title': '5. 保証の否認',
      'terms.s5Body':
        'TerraCommander は「現状有姿（AS IS）」および「提供可能な範囲（AS AVAILABLE）」で提供され、明示的、黙示的、法定を問わず、商品性、特定目的への適合性、権利非侵害、または中断のない動作に関する黙示的保証を含むいかなる保証も行いません。',
      'terms.s6Title': '6. 責任の制限',
      'terms.s6Body':
        '適用法で許容される最大限の範囲において、TerraCommander の作成者および貢献者は、本ソフトウェアの使用または使用不能に起因または関連して生じた間接損害、付随的損害、特別損害、結果的損害、懲罰的損害、ならびにデータ、ファイル、収益または利益の損失について、一切の責任を負いません。',
      'terms.s7Title': '7. プライバシー',
      'terms.s7BodyBefore':
        'TerraCommander がローカル設定および Google OAuth 認証情報をどのように取り扱うかの詳細は、',
      'terms.s7PrivacyLink': 'プライバシーポリシー',
      'terms.s7BodyAfter': 'をご参照ください。',
      'terms.s8Title': '8. 規約の変更およびお問い合わせ',
      'terms.s8Body1':
        '本利用規約は随時更新される場合があります。更新後の規約は、改訂された更新日とともに本ページに公開された時点で効力を生じます。',
      'terms.s8ContactBefore': '本規約に関するご質問がある場合は、',
      'terms.s8ContactAfter': ' に Issue を作成してお知らせください。',
      'guide.backHome': 'ホームに戻る',
      'guide.title': 'Google Drive OAuth 設定ガイド',
      'guide.subtitle':
        '約 3 分で自分専用の Google Cloud デスクトップ OAuth クライアント ID とシークレットを作成し、JSON ファイルを TerraCommander へインポートできます。',
      'guide.chipTime': '所要時間 約 3 分',
      'guide.chipFree': '無料 · 請求先アカウント不要',
      'guide.chipLocal': 'ローカルに暗号化して保存',
      'guide.flow1': 'プロジェクト作成',
      'guide.flow2': 'Drive API を有効化',
      'guide.flow3': '同意画面とテストユーザー',
      'guide.flow4': 'デスクトップ OAuth JSON',
      'guide.flow5': 'インポートと認証',
      'guide.s1Title': 'Google Cloud プロジェクトを作成する',
      'guide.s1Action': '新規プロジェクトを開く',
      'guide.s1Item1':
        'Google アカウントで Google Cloud Console にログインします（個人利用は無料で、クレジットカードや請求先アカウントは不要です）。',
      'guide.s1Item2':
        'プロジェクト名に分かりやすい名前（例：TerraCommander）を入力し、組織は既定のまま「作成（Create）」をクリックします。',
      'guide.s1Item3':
        '数秒待って作成が完了したら、画面左上のプロジェクト選択メニューで新しいプロジェクトが選択されていることを確認します。',
      'guide.m1Title': '新しいプロジェクト（New Project）',
      'guide.m1ProjectLabel': 'プロジェクト名（Project name）',
      'guide.m1Create': '作成（Create）',
      'guide.m1Callout': '← 作成をクリックし、このプロジェクトを選択',
      'guide.m1Caption': 'Google Cloud Console で TerraCommander 専用のプロジェクトを作成します。',
      'guide.s2Title': 'Google Drive API を有効にする',
      'guide.s2Action': 'Drive API ページを開く',
      'guide.s2Item1':
        '右のボタンから Google Drive API ページを開きます（または「API とサービス → ライブラリ」から “Google Drive API” を検索）。',
      'guide.s2Item2':
        '上部バーで TerraCommander プロジェクトが選択されていることを確認し、「有効にする（Enable）」をクリックします。',
      'guide.m2Meta': 'Google Enterprise API · drive.googleapis.com',
      'guide.m2Enable': '有効にする（Enable）',
      'guide.m2Callout': '← このプロジェクトで有効化',
      'guide.m2Caption':
        'Google Drive API を有効にすると、OAuth クライアントからファイルの参照や転送が可能になります。',
      'guide.s3Title': '同意画面を設定し、テストユーザーを追加する',
      'guide.s3Action': 'Google Auth Platform を開く',
      'guide.s3Item1':
        '「Google Auth Platform → 概要（Overview）」（旧：API とサービス → OAuth 同意画面）を開き、「開始（Get Started）」をクリックします。',
      'guide.s3Item2':
        'アプリ名（例：TerraCommander）とユーザーサポートメールを入力し、対象（Audience）は「外部（External）」（Google Workspace 組織内のみなら「内部」）を選択します。連絡先情報を入力し、ポリシーに同意して「作成」をクリックします。',
      'guide.s3Item3Before': '左メニューの「対象（Audience）」（または直接 ',
      'guide.s3AudienceLink': '対象ページ',
      'guide.s3Item3After':
        '）を開き、「テストユーザー（Test users）」の「+ Add users」から TerraCommander に接続したい Google アカウントのメールアドレスを追加して保存します。',
      'guide.m3NavOverview': '概要 Overview',
      'guide.m3NavBranding': 'ブランディング Branding',
      'guide.m3NavAudience': '対象 Audience',
      'guide.m3NavClients': 'クライアント Clients',
      'guide.m3Status': 'ステータス：テスト（Testing）',
      'guide.m3Audience': '種類：外部（External）',
      'guide.m3TestUsersTitle': 'テストユーザー（Test users）',
      'guide.m3AddUsers': '+ Add users',
      'guide.m3Callout': '← 必須！自分の Gmail を追加',
      'guide.m3Added': '追加済み',
      'guide.m3Caption':
        'テスト（Testing）ステータスでは、ここに登録したテストユーザーのみサインインできます。',
      'guide.s3Warn':
        'テストユーザーの追加漏れは「Error 403: access_denied」の最も多い原因です。テストモードでは Google の審査は不要ですが、リフレッシュトークンは 7 日間で期限切れになります（ワンクリックで再認証可能。個人利用で長期有効にしたい場合は「対象」から「アプリを公開」を選択することもできます）。',
      'guide.s4Title': 'デスクトップ OAuth クライアントを作成し JSON を保存する',
      'guide.s4Action': 'クライアントページを開く',
      'guide.s4Item1':
        '「Google Auth Platform → クライアント（Clients）」（または「API とサービス → 認証情報」）を開き、「+ クライアントを作成（Create client）」をクリックします。',
      'guide.s4Item2':
        'アプリケーションの種類（Application type）は必ず「デスクトップ アプリ（Desktop app）」を選択してください（ウェブアプリケーションは選ばないでください）。',
      'guide.s4Item3':
        '名前（例：TerraCommander Desktop）を入力して「作成（Create）」をクリックします。',
      'guide.s4Item4':
        '作成完了ダイアログで「JSON をダウンロード（Download JSON）」をクリックしてファイルを保存します（Client ID と Client Secret を直接コピーすることもできます）。',
      'guide.m4LeftTitle': 'OAuth クライアント ID の作成',
      'guide.m4TypeLabel': 'アプリケーションの種類',
      'guide.m4TypeWeb': 'ウェブ アプリケーション（選択不可）',
      'guide.m4TypeDesktop': 'デスクトップ アプリ（Desktop app）',
      'guide.m4NameLabel': '名前（Name）',
      'guide.m4Create': '作成（Create）',
      'guide.m4RightTitle': 'OAuth クライアントを作成しました',
      'guide.m4DownloadJson': 'JSON をダウンロード',
      'guide.m4Callout': '← この .json ファイルを保存',
      'guide.m4Caption':
        '種類は「デスクトップ アプリ（Desktop app）」を選び、生成された JSON ファイルを保存します。',
      'guide.s5Title': 'TerraCommander にインポートして認証する',
      'guide.s5Item1':
        'TerraCommander の「新しい認証情報」ダイアログ（設定 → 認証情報 → 認証情報を追加、またはストレージを追加 → Google Drive）に戻ります。',
      'guide.s5Item2':
        '「ファイルからインポート」をクリックして先ほど保存した JSON ファイルを選択すると、Client ID・Client Secret・認証情報名が自動入力されます。',
      'guide.s5Item3':
        '「作成」をクリックして保存し、Google Drive 接続の追加画面で「ブラウザで認証」をクリックします。',
      'guide.s5Item4':
        'ブラウザに「このアプリは Google で確認されていません」と表示された場合（個人のプライベートプロジェクトでは正常です）、「詳細（Advanced）→ TerraCommander（安全ではないページ）に移動」をクリックし、「続行（Continue）」を押します。',
      'guide.m5WindowTitle': 'TerraCommander · 新しい認証情報',
      'guide.m5ImportBtn': 'ファイルからインポート',
      'guide.m5NameLabel': '認証情報名',
      'guide.m5WarnTitle': 'このアプリは Google で確認されていません',
      'guide.m5WarnBody':
        '自分専用の Google Cloud プロジェクトを認証しているため、この画面が表示されるのは正常です。',
      'guide.m5WarnStep1': '詳細（Advanced）',
      'guide.m5WarnStep2': 'TerraCommander（安全ではないページ）に移動',
      'guide.m5WarnStep3': '続行（Continue）',
      'guide.m5Caption':
        'TerraCommander に JSON をインポートし、ブラウザでアクセスを許可すれば完了です。',
      'guide.faqTitle': 'トラブルシューティング・FAQ',
      'guide.faq1Q': 'サインイン時に Error 403: access_denied が表示される',
      'guide.faq1A':
        'Google Auth Platform → 対象（Audience）を開き、サインインしようとしている Google アカウントのメールアドレスが「テストユーザー（Test users）」に追加されているか確認してください。',
      'guide.faq2Q': 'JSON のインポート時に無効なファイルと表示される',
      'guide.faq2A':
        'OAuth クライアントの種類が「デスクトップ アプリ（Desktop app）」（JSON 内に "installed" セクションがある形式）であることを確認してください。ウェブアプリ用の JSON は使用できません。',
      'guide.faq3Q': 'Google Cloud の利用料金はかかりますか？',
      'guide.faq3A':
        'かかりません。プロジェクト作成、Google Drive API の有効化、個人利用の OAuth 認証は無料で、請求先アカウントの登録も不要です。',
      'guide.faq4Q': '認証情報はどこに保存されますか？',
      'guide.faq4ABefore':
        'Client Secret とリフレッシュトークンは OS の暗号化機能で保護され、お使いのデバイス内にのみ保存されます。詳しくは ',
      'guide.faq4PrivacyLink': 'プライバシーポリシー',
      'guide.faq4AAfter': ' をご覧ください。',
    },
  };

  function normalizeLang(value) {
    if (!value) return null;
    const lower = String(value).toLowerCase();
    if (lower.startsWith('zh')) return 'zh-CN';
    if (lower.startsWith('ja')) return 'ja';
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
    googleDriveSetup: ['meta.guideTitle', 'meta.guideDesc'],
  };

  const langLabels = {
    en: 'English',
    'zh-CN': '简体中文',
    ja: '日本語',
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

    const currentLabels = document.querySelectorAll('.lang-current');
    for (const label of currentLabels) {
      label.textContent = langLabels[lang] || langLabels.en;
    }

    const options = document.querySelectorAll('.lang-option[data-lang]');
    for (const opt of options) {
      const active = opt.getAttribute('data-lang') === lang;
      opt.setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }

  const initialLang = detectInitialLang();
  applyLanguage(initialLang);

  const wraps = document.querySelectorAll('.lang-menu-wrap');
  for (const wrap of wraps) {
    const trigger = wrap.querySelector('.lang-trigger');
    const popover = wrap.querySelector('.lang-popover');
    if (!trigger || !popover) continue;

    const options = Array.from(popover.querySelectorAll('.lang-option[data-lang]'));

    const closeMenu = (restoreFocus) => {
      if (popover.hidden) return;
      popover.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (restoreFocus) trigger.focus();
    };

    const openMenu = () => {
      popover.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      const activeOption = options.find((opt) => opt.getAttribute('aria-selected') === 'true');
      (activeOption || options[0])?.focus();
    };

    trigger.addEventListener('click', (event) => {
      event.stopPropagation();
      if (popover.hidden) {
        openMenu();
      } else {
        closeMenu(false);
      }
    });

    trigger.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        openMenu();
      }
    });

    popover.addEventListener('keydown', (event) => {
      const index = options.indexOf(document.activeElement);
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        options[(index + 1) % options.length]?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        options[(index - 1 + options.length) % options.length]?.focus();
      } else if (event.key === 'Tab') {
        closeMenu(false);
      }
    });

    for (const opt of options) {
      opt.addEventListener('click', () => {
        const selected = normalizeLang(opt.getAttribute('data-lang')) || 'en';
        writeStoredLang(selected);
        applyLanguage(selected);
        closeMenu(true);
      });
    }

    document.addEventListener('click', (event) => {
      if (!wrap.contains(event.target)) {
        closeMenu(false);
      }
    });
  }
})();
