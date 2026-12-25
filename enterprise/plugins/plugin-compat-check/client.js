window.__ModuleLoader__.load({
  id: '@local/plugin-compat-check',
  factory(require) {
    const React = require('react');
    const { useCallback, useEffect, useMemo, useRef, useState } = React;
    const h = React.createElement;
    const NS = 'plugin-compat-check';
    const PANEL_ID = 'plugin-compat-check';
    const TASK_TITLE = '插件兼容检查';

    const ZH = {
      'panel.label': '插件兼容检查',
      'title': '插件兼容检查',
      'subtitle': '每天检查 DSH 新版本，按官方升级指引逐个评估非官方插件与自研插件。',
      'action.run': '立即运行检查',
      'action.running': '检查进行中…',
      'action.triggering': '正在触发…',
      'action.tasks': '自动化任务',
      'loading.task': '正在读取自动化任务…',
      'task.title': '插件兼容检查',
      'task.description': '每天 10:00 自动检查 DSH 是否有新版本；发现更新后，先读该版本的升级指引，再逐个评估插件是否需要修改。',
      'task.missing': '当前自动化任务中没有名为「插件兼容检查」的任务。请在自动化任务页创建或恢复它。',
      'task.loadError': '无法读取自动化任务',
      'task.loadErrorHint': '暂时无法从 DSH 读取任务状态，请稍后重试。',
      'task.stale': '刷新任务状态失败，以下显示的可能不是最新信息。',
      'task.inactiveHint': '任务当前未启用，恢复后才会按计划自动检查。',
      'task.cooldownHint': '投递冷却中，{time} 后可再次运行检查。',
      'status.active': '已启用',
      'status.paused': '已暂停',
      'status.ended': '已结束',
      'status.missing': '未找到任务',
      'status.checking': '检查进行中',
      'stats.nextRun': '下次运行',
      'stats.nextRun.paused': '已暂停',
      'stats.nextRun.ended': '已结束',
      'stats.nextRun.unavailable': '—',
      'stats.frequency': '运行频率',
      'stats.frequency.custom': '自定义规则',
      'frequency.dailyAt': '每天 {time}',
      'stats.destination': '运行方式',
      'stats.destination.reuse': '检查专用会话',
      'stats.destination.reuseDetail': '首次运行创建，之后复用同一会话',
      'stats.destination.newEach': '每次新建会话',
      'stats.destination.newEachDetail': '每次运行单独创建一个会话',
      'stats.destination.session': '已关联会话',
      'stats.destination.sessionDetail': '审计结果发送到指定会话',
      'delivery.never': '尚未触发检查',
      'delivery.neverHint': '首次检查运行后，这里会显示触发记录和会话入口。',
      'delivery.last': '上次触发：{time}',
      'delivery.active': '检查已排队或正在运行',
      'delivery.ack': '触发记录只表示请求已送达检查会话，审计结果以会话中的回复为准。',
      'delivery.open': '打开检查会话',
      'delivery.openFailed': '无法打开检查会话，它可能已被归档或尚不可用。',
      'action.success': '检查请求已送达检查会话',
      'action.errorPending': '已有一次检查正在运行或刚刚触发，请稍后再试',
      'action.errorMissing': '找不到这个自动化任务，请刷新后重试',
      'action.errorGeneric': '未能启动检查，请稍后重试',
      'scope.title': '检查范围',
      'scope.count': '{count} 个',
      'scope.subtitle': '当前 profile 中已安装的非官方与自研插件，包含已停用的插件。',
      'scope.refresh': '刷新',
      'scope.loading': '正在读取已安装插件…',
      'scope.errorTitle': '无法读取已安装插件',
      'scope.errorHint': '暂时无法从插件管理器读取清单，请稍后重试。',
      'scope.stale': '刷新插件清单失败，当前显示的可能不是最新范围。',
      'scope.empty': '当前没有需要跟踪的非官方或自研插件。',
      'scope.self.title': '自研 / 本地',
      'scope.self.hint': '通过 link:、file:、@local 或工作区包从本地源码加载',
      'scope.third.title': '第三方非官方',
      'scope.third.hint': '通过注册表、制品地址或配置安装',
      'scope.enabled': '已启用',
      'scope.disabled': '已停用',
      'scope.errorStatus': '加载异常',
      'scope.openLabel': '查看 {name} 的插件详情',
      'scope.version': 'v{version}',
      'common.retry': '重试',
      'methods.title': '有新版本时如何检查',
      'methods.subtitle': '只有发现比正在运行版本更新的 DSH 版本，才执行以下只读审计。',
      'method.version.title': '确认版本',
      'method.version.desc': '读取正在运行的 DSH 版本，并核对官方发布渠道；无法确认时不会当作没有更新。',
      'method.guide.title': '阅读指引',
      'method.guide.desc': '先读新版本的发布说明、破坏性变更和完整升级指引；缺少指引会明确标注。',
      'method.audit.title': '逐个评估',
      'method.audit.desc': '核对每个插件的兼容声明与实际用到的 API，列出要改的文件、符号和具体改法。',
      'methods.note': '只读审计：不会升级 DSH、启用或停用插件，也不会修改代码。没有新版本时只回报一行结论。',
    };

    const EN = {
      'panel.label': 'Plugin compatibility check',
      'title': 'Plugin compatibility check',
      'subtitle': 'Check for new DSH releases daily, then assess each non-official and self-made plugin against the official upgrade guide.',
      'action.run': 'Run check now',
      'action.running': 'Check in progress…',
      'action.triggering': 'Starting…',
      'action.tasks': 'Automation tasks',
      'loading.task': 'Loading automation task…',
      'task.title': 'Plugin compatibility check',
      'task.description': 'Checks daily at 10:00 for a new DSH release. When one ships, it reads that release’s upgrade guide and assesses every plugin in scope.',
      'task.missing': 'No automation task named “插件兼容检查” was found. Create or restore it on the Automation tasks page.',
      'task.loadError': 'Could not read the automation task',
      'task.loadErrorHint': 'DSH task status is temporarily unavailable. Try again in a moment.',
      'task.stale': 'Refreshing task status failed. The information below may be out of date.',
      'task.inactiveHint': 'This task is not enabled. Resume it before it can run on schedule.',
      'task.cooldownHint': 'Delivery cooldown is active. You can run the check again at {time}.',
      'status.active': 'Enabled',
      'status.paused': 'Paused',
      'status.ended': 'Ended',
      'status.missing': 'Task not found',
      'status.checking': 'Check in progress',
      'stats.nextRun': 'Next run',
      'stats.nextRun.paused': 'Paused',
      'stats.nextRun.ended': 'Ended',
      'stats.nextRun.unavailable': '—',
      'stats.frequency': 'Schedule',
      'stats.frequency.custom': 'Custom rule',
      'frequency.dailyAt': 'Daily at {time}',
      'stats.destination': 'Destination',
      'stats.destination.reuse': 'Dedicated check session',
      'stats.destination.reuseDetail': 'Created on the first run, then reused',
      'stats.destination.newEach': 'New session per run',
      'stats.destination.newEachDetail': 'Each run starts a separate session',
      'stats.destination.session': 'Linked session',
      'stats.destination.sessionDetail': 'Audit results go to the linked session',
      'delivery.never': 'No check triggered yet',
      'delivery.neverHint': 'After the first run, its trigger record and session link will appear here.',
      'delivery.last': 'Last triggered: {time}',
      'delivery.active': 'Check queued or running',
      'delivery.ack': 'A trigger record confirms delivery to the check session. The reply in that session is the audit result.',
      'delivery.open': 'Open check session',
      'delivery.openFailed': 'Could not open the check session. It may be archived or not available yet.',
      'action.success': 'Check request delivered to the check session',
      'action.errorPending': 'A check is already running or was just triggered. Try again later',
      'action.errorMissing': 'This automation task could not be found. Refresh and try again',
      'action.errorGeneric': 'Could not start the check. Try again later',
      'scope.title': 'Plugins in scope',
      'scope.count': '{count} total',
      'scope.subtitle': 'Installed non-official and self-made plugins in the current profile, including disabled plugins.',
      'scope.refresh': 'Refresh',
      'scope.loading': 'Loading installed plugins…',
      'scope.errorTitle': 'Could not read installed plugins',
      'scope.errorHint': 'The plugin manager inventory is temporarily unavailable. Try again in a moment.',
      'scope.stale': 'Refreshing the plugin list failed. The scope below may be out of date.',
      'scope.empty': 'There are no non-official or self-made plugins to track right now.',
      'scope.self.title': 'Self-made / local',
      'scope.self.hint': 'Local source loaded through link:, file:, @local or a workspace package',
      'scope.third.title': 'Third-party, non-official',
      'scope.third.hint': 'Installed from a registry, artifact URL or configuration',
      'scope.enabled': 'Enabled',
      'scope.disabled': 'Disabled',
      'scope.errorStatus': 'Load error',
      'scope.openLabel': 'Open plugin details for {name}',
      'scope.version': 'v{version}',
      'common.retry': 'Retry',
      'methods.title': 'How a new release is audited',
      'methods.subtitle': 'The read-only audit below runs only when a DSH release newer than the running version is available.',
      'method.version.title': 'Confirm the release',
      'method.version.desc': 'Read the running DSH version and check the official release channels. An unverified result is never treated as “no update”.',
      'method.guide.title': 'Read the upgrade guide',
      'method.guide.desc': 'Start with the release notes, breaking changes and complete upgrade guide. A missing guide is called out explicitly.',
      'method.audit.title': 'Assess every plugin',
      'method.audit.desc': 'Check declared compatibility and the APIs each plugin actually uses, then list the files, symbols and concrete fixes.',
      'methods.note': 'Read-only audit: DSH is never upgraded, plugins are never toggled, and code is never edited. With no new release, only a one-line result is reported.',
    };

    const DICTS = { zh: ZH, en: EN };

    const ICONS = {
      'shield-check': [
        ['path', { d: 'M12 3.25 5.25 6v5.1c0 3.95 2.61 7.38 6.75 9.25 4.14-1.87 6.75-5.3 6.75-9.25V6L12 3.25Z' }],
        ['path', { d: 'm8.65 11.9 2.25 2.25 4.45-4.6' }],
      ],
      'clock': [
        ['circle', { cx: 12, cy: 12, r: 8.25 }],
        ['path', { d: 'M12 7.4V12l3 1.9' }],
      ],
      'play': [
        ['path', { d: 'M8 5.6v12.8a.9.9 0 0 0 1.38.77l10.1-6.4a.9.9 0 0 0 0-1.54L9.38 4.83A.9.9 0 0 0 8 5.6Z', fill: 'currentColor', stroke: 'none' }],
      ],
      'refresh': [
        ['path', { d: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8' }],
        ['path', { d: 'M21 3v5h-5' }],
      ],
      'arrow-up-right': [
        ['path', { d: 'M7 17 17 7' }],
        ['path', { d: 'M8.75 7H17v8.25' }],
      ],
      'chevron-right': [
        ['path', { d: 'm9.5 6 6 6-6 6' }],
      ],
      'cube': [
        ['path', { d: 'M12 3 4.5 7.2v9.6L12 21l7.5-4.2V7.2L12 3Z' }],
        ['path', { d: 'M4.8 7.3 12 11.5l7.2-4.2' }],
        ['path', { d: 'M12 11.5V21' }],
      ],
      'code': [
        ['path', { d: 'm8.5 7-5 5 5 5' }],
        ['path', { d: 'm15.5 7 5 5-5 5' }],
        ['path', { d: 'm13.5 4.75-3 14.5' }],
      ],
      'check-circle': [
        ['circle', { cx: 12, cy: 12, r: 8.5 }],
        ['path', { d: 'm8.25 12.1 2.45 2.45 5.05-5.35' }],
      ],
      'alert-triangle': [
        ['path', { d: 'M12 4.25 21.1 19.6H2.9L12 4.25Z' }],
        ['path', { d: 'M12 9.5v4.2' }],
        ['circle', { cx: 12, cy: 16.55, r: 0.65, fill: 'currentColor', stroke: 'none' }],
      ],
    };

    const CSS = `
.pcc-page {
  --pcc-accent-ink: color-mix(in srgb, var(--dsw-alias-state-business-primary) 76%, var(--dsw-alias-label-primary));
  display: flex;
  flex: 1 1 auto;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.6;
  text-align: left;
}
.pcc-page *,
.pcc-page *::before,
.pcc-page *::after { box-sizing: border-box; }
.pcc-page button { font-family: inherit; }
.pcc-page svg { display: block; flex: none; }
.pcc-scroll {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
}
.pcc-content {
  width: 100%;
  max-width: calc(960px + 2 * clamp(24px, 4vw, 48px));
  min-height: 100%;
  margin: 0 auto;
  padding: 0 clamp(24px, 4vw, 48px) 48px;
}
.pcc-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px 24px;
  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
  margin-bottom: 24px;
}
.pcc-heading { flex: 1 1 320px; min-width: 0; }
.pcc-head h1 {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 20px;
  line-height: 28px;
  font-weight: 500;
  letter-spacing: 0;
}
.pcc-subtitle {
  max-width: 64ch;
  margin: 4px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 21px;
}
.pcc-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.pcc-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: var(--dsw-radius-md);
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 140ms ease, opacity 140ms ease;
}
.pcc-btn:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.pcc-btn:disabled { cursor: not-allowed; opacity: 0.45; }
.pcc-btn-primary { color: var(--dsw-alias-label-primary-foreground); background: var(--dsw-alias-label-primary); }
.pcc-btn-secondary {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  border-color: var(--dsw-alias-border-l2);
}
.pcc-btn-sm { height: 28px; padding: 0 10px; border-radius: var(--dsw-radius-sm); font-size: 12px; }
.pcc-spin {
  flex: none;
  width: 14px;
  height: 14px;
  border: 1.5px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: pcc-rotate 800ms linear infinite;
}
.pcc-spin-sm { width: 12px; height: 12px; }
@keyframes pcc-rotate { to { transform: rotate(360deg); } }

.pcc-hero {
  position: relative;
  padding: 24px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-business-primary) 18%, var(--dsw-alias-border-l2));
  border-radius: var(--dsw-radius-lg);
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--dsw-alias-state-business-primary) 7%, var(--dsw-alias-bg-layer-1)) 0%,
    var(--dsw-alias-bg-layer-1) 58%
  );
}
.pcc-hero-top { display: flex; align-items: flex-start; gap: 14px; }
.pcc-hero-icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: var(--dsw-radius-md);
  color: var(--pcc-accent-ink);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
}
.pcc-hero-main { flex: 1 1 auto; min-width: 0; }
.pcc-hero-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; min-height: 24px; }
.pcc-hero h2 { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; }
.pcc-hero-desc {
  max-width: 66ch;
  margin: 3px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 21px;
}
.pcc-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 9px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  color: var(--dsw-alias-label-secondary);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 74%, transparent);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  white-space: nowrap;
}
.pcc-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-label-caption); }
.pcc-badge[data-tone="active"] .pcc-dot { background: var(--dsw-alias-state-success-primary); }
.pcc-badge[data-tone="paused"] .pcc-dot { background: var(--dsw-alias-state-warn-primary); }
.pcc-badge[data-tone="error"] .pcc-dot { background: var(--dsw-alias-state-error-primary); }
.pcc-badge[data-tone="busy"] { color: var(--dsw-alias-label-primary); }
.pcc-badge[data-tone="busy"] .pcc-spin { color: var(--dsw-alias-state-business-primary); }

.pcc-hero-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 20px 0 0 58px;
  padding-top: 18px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.pcc-stat { min-width: 0; padding: 0 18px; }
.pcc-stat:first-child { padding-left: 0; }
.pcc-stat + .pcc-stat { border-left: 1px solid var(--dsw-alias-border-l1); }
.pcc-stat-label { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.pcc-stat-value { margin: 3px 0 0; color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 22px; font-weight: 500; overflow-wrap: anywhere; }
.pcc-stat-detail { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.pcc-delivery {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin: 18px 0 0 58px;
  padding-top: 16px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.pcc-delivery-glyph { color: var(--dsw-alias-label-tertiary); margin-top: 3px; align-self: flex-start; }
.pcc-delivery-glyph[data-busy="true"] { color: var(--dsw-alias-state-business-primary); }
.pcc-delivery-copy { flex: 1 1 260px; min-width: 0; }
.pcc-delivery-title { margin: 0; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 21px; font-weight: 500; overflow-wrap: anywhere; }
.pcc-delivery-sub { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.pcc-linkbtn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  margin-left: -8px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  color: var(--pcc-accent-ink);
  background: transparent;
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}
.pcc-linkbtn:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }

.pcc-notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 16px 0 0 58px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
  font-size: 13px;
  line-height: 20px;
}
.pcc-notice[data-tone="success"] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 24%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 9%, var(--dsw-alias-bg-layer-1));
}
.pcc-notice[data-tone="warning"] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 26%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, var(--dsw-alias-bg-layer-1));
}
.pcc-notice[data-tone="error"] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 24%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, var(--dsw-alias-bg-layer-1));
}
.pcc-notice-icon { flex: none; margin-top: 2px; color: var(--dsw-alias-label-secondary); }
.pcc-notice[data-tone="success"] .pcc-notice-icon { color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 68%, var(--dsw-alias-label-primary)); }
.pcc-notice[data-tone="warning"] .pcc-notice-icon { color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 70%, var(--dsw-alias-label-primary)); }
.pcc-notice[data-tone="error"] .pcc-notice-icon { color: var(--dsw-alias-state-error-primary); }
.pcc-notice-copy { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.pcc-notice-action { flex: none; display: inline-flex; align-items: center; }

.pcc-hero-loading { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 156px; color: var(--dsw-alias-label-secondary); }
.pcc-hero-error { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 14px; }
.pcc-state-icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--dsw-radius-sm);
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent);
}
.pcc-state-copy { flex: 1 1 260px; min-width: 0; }
.pcc-state-title { margin: 0; font-size: 14px; line-height: 22px; font-weight: 500; }
.pcc-state-text { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 21px; }

.pcc-section { margin-top: 26px; }
.pcc-section-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px 16px; margin-bottom: 14px; }
.pcc-section-heading { flex: 1 1 320px; min-width: 0; }
.pcc-section-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.pcc-section h2 { margin: 0; color: var(--dsw-alias-label-primary); font-size: 15px; line-height: 24px; font-weight: 500; }
.pcc-count {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-interactive-bg-active);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  white-space: nowrap;
}
.pcc-section-desc { margin: 3px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 21px; }
.pcc-section-actions { display: flex; align-items: center; }

.pcc-group + .pcc-group { margin-top: 18px; }
.pcc-group-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 8px; margin: 0 0 8px; padding: 0 2px; }
.pcc-group-title { margin: 0; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; font-weight: 500; }
.pcc-group-count { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.pcc-group-hint { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.pcc-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
}
.pcc-plugin {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-width: 0;
  padding: 9px 10px 9px 12px;
  border: 0;
  border-radius: var(--dsw-radius-md);
  color: inherit;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease;
}
.pcc-plugin:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.pcc-plugin-icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--dsw-radius-sm);
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.pcc-plugin[data-kind="self"] .pcc-plugin-icon {
  color: var(--pcc-accent-ink);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
}
.pcc-plugin-main { flex: 1 1 auto; min-width: 0; }
.pcc-plugin-name { display: block; overflow: hidden; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.pcc-plugin-meta { display: flex; align-items: center; min-width: 0; margin-top: 1px; overflow: hidden; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; white-space: nowrap; }
.pcc-plugin-package { min-width: 0; overflow: hidden; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; text-overflow: ellipsis; }
.pcc-plugin-meta > span { flex: none; }
.pcc-plugin-meta > .pcc-plugin-package { flex: 0 1 auto; }
.pcc-plugin-sep { color: var(--dsw-alias-label-caption); margin: 0 5px; }
.pcc-plugin-status { display: inline-flex; flex: none; align-items: center; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; white-space: nowrap; }
.pcc-plugin-status[data-tone="enabled"] .pcc-dot { background: var(--dsw-alias-state-success-primary); }
.pcc-plugin-status[data-tone="disabled"] .pcc-dot { border: 1px solid var(--dsw-alias-border-l4); background: transparent; }
.pcc-plugin-status[data-tone="error"] .pcc-dot { background: var(--dsw-alias-state-error-primary); }
.pcc-plugin-chevron { flex: none; margin-left: -5px; color: var(--dsw-alias-label-caption); }

.pcc-skeleton-row { display: flex; align-items: center; gap: 12px; padding: 10px 12px; }
.pcc-skeleton { display: block; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-interactive-bg-hover); animation: pcc-pulse 1500ms ease-in-out infinite; }
.pcc-skeleton-icon { flex: none; width: 32px; height: 32px; }
.pcc-skeleton-lines { display: flex; flex: 1 1 auto; flex-direction: column; gap: 6px; }
.pcc-skeleton-line { height: 9px; }
.pcc-skeleton-line-primary { width: 34%; }
.pcc-skeleton-line-secondary { width: 52%; opacity: 0.7; }
.pcc-skeleton-pill { flex: none; width: 54px; height: 16px; border-radius: 999px; }
@keyframes pcc-pulse { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
.pcc-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }

.pcc-panel-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 14px;
  padding: 18px 20px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
}
.pcc-panel-error .pcc-btn { margin-left: auto; }
.pcc-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px 20px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-1);
  text-align: center;
}
.pcc-section > .pcc-notice { margin-left: 0; }

.pcc-methods {
  padding: 20px 24px 22px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
}
.pcc-methods .pcc-section-desc { margin-top: 3px; }
.pcc-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px; margin-top: 18px; }
.pcc-step { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
.pcc-step-num {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  color: var(--pcc-accent-ink);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
  font-size: 12px;
  line-height: 1;
  font-weight: 500;
}
.pcc-step-body { min-width: 0; }
.pcc-step h3 { margin: 0; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 24px; font-weight: 500; }
.pcc-step p { margin: 3px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 21px; }
.pcc-readonly { display: flex; align-items: flex-start; gap: 8px; margin-top: 18px; padding-top: 15px; border-top: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 19px; }
.pcc-readonly-icon { margin-top: 2px; color: var(--pcc-accent-ink); }

@media (max-width: 680px) {
  .pcc-hero { padding: 20px 18px; }
  .pcc-hero-stats { grid-template-columns: minmax(0, 1fr); margin-left: 0; padding-top: 16px; row-gap: 12px; }
  .pcc-stat { padding: 0; }
  .pcc-stat + .pcc-stat { padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1); border-left: 0; }
  .pcc-delivery { margin-left: 0; }
  .pcc-notice { margin-left: 0; }
  .pcc-steps { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .pcc-methods { padding: 18px; }
}
@media (hover: hover) {
  .pcc-btn-primary:not(:disabled):hover {
    background: color-mix(in srgb, var(--dsw-alias-label-primary) 86%, var(--dsw-alias-label-primary-foreground));
  }
  .pcc-btn-secondary:not(:disabled):hover { background: var(--dsw-alias-interactive-bg-hover); }
  .pcc-linkbtn:hover { background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent); }
  .pcc-plugin:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
@media (max-width: 520px) {
  .pcc-content { padding-inline: 20px; }
  .pcc-head { margin-bottom: 20px; }
  .pcc-actions { width: 100%; }
  .pcc-hero-top { gap: 12px; }
  .pcc-hero-icon { width: 38px; height: 38px; }
  .pcc-group-hint { flex-basis: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .pcc-btn, .pcc-plugin { transition: none; }
  .pcc-spin { animation-duration: 2400ms; }
  .pcc-skeleton { animation: none; opacity: 0.75; }
}
`;

    function cx() {
      const out = [];
      for (let i = 0; i < arguments.length; i += 1) if (arguments[i]) out.push(arguments[i]);
      return out.join(' ');
    }

    function Icon({ name, size = 16 }) {
      const shapes = ICONS[name] || [];
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block', flex: 'none' },
      }, shapes.map(([tag, attributes], index) => h(tag, { key: index, ...attributes })));
    }

    function SidebarIcon({ size }) {
      return h(Icon, { name: 'shield-check', size: size || 18 });
    }

    async function readRemote(call) {
      try {
        const result = await call();
        if (result && result.ok === true) return { ok: true, value: result.value };
        return { ok: false, value: undefined };
      } catch (_error) {
        // A rejected Remote call has the same UI outcome as an explicit refusal: keep prior data and report it.
        return { ok: false, value: undefined };
      }
    }

    function isSelfMade(bundle) {
      const name = typeof bundle.name === 'string' ? bundle.name : '';
      const source = typeof bundle.source === 'string' ? bundle.source : '';
      return name.startsWith('@local/')
        || name.startsWith('@deepseek-ai/')
        || source.startsWith('link:')
        || source.startsWith('file:');
    }

    function localizedText(value) {
      if (typeof value === 'string') return value;
      if (!value || typeof value !== 'object') return '';
      const language = localeTag().toLowerCase().replace(/_/g, '-');
      const candidates = [language, language.split('-')[0], 'en', 'zh'];
      for (const candidate of candidates) {
        const key = Object.keys(value).find(name => name.toLowerCase() === candidate);
        if (key && typeof value[key] === 'string' && value[key].trim() !== '') return value[key];
      }
      for (const candidate of Object.values(value)) {
        if (typeof candidate === 'string' && candidate.trim() !== '') return candidate;
      }
      return '';
    }

    function bundleTitle(bundle) {
      const title = bundle.meta ? localizedText(bundle.meta.title).trim() : '';
      if (title !== '') return title;
      return typeof bundle.name === 'string' ? bundle.name : '';
    }

    function sortBundles(bundles) {
      return [...bundles].sort((a, b) => {
        const enabledDelta = Number(b.enabled !== true) - Number(a.enabled !== true);
        if (enabledDelta !== 0) return enabledDelta;
        return bundleTitle(a).localeCompare(bundleTitle(b), undefined, { sensitivity: 'base' });
      });
    }

    function zoneOf(task) {
      if (!task) return '';
      if (task.kind === 'rrule') {
        const match = /TZID=([^:;]+)/.exec(typeof task.rrule === 'string' ? task.rrule : '');
        return match ? match[1] : '';
      }
      return typeof task.timeZone === 'string' ? task.timeZone : '';
    }

    function localeTag() {
      const lang = typeof document !== 'undefined' ? document.documentElement.lang : '';
      return typeof lang === 'string' && lang.trim() !== '' ? lang : 'zh-CN';
    }

    function formatDateTime(iso, timeZone) {
      if (typeof iso !== 'string' || iso === '') return '—';
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return iso;
      try {
        return new Intl.DateTimeFormat(localeTag(), {
          timeZone: timeZone || 'Asia/Shanghai',
          month: 'short',
          day: 'numeric',
          weekday: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(date).replace(/([日号])(周|星期)/u, '$1 $2');
      } catch (_error) {
        // An unknown stored zone falls back to the browser's local formatting instead of hiding the record.
        return date.toLocaleString();
      }
    }

    function describeFrequency(task, t) {
      if (!task) return t('stats.nextRun.unavailable');
      if (task.kind === 'daily' && typeof task.time === 'string') {
        return t('frequency.dailyAt', { time: task.time.slice(0, 5) });
      }
      if (task.kind === 'rrule' && typeof task.rrule === 'string') {
        const lines = task.rrule.split(/\r?\n/);
        const start = lines.find(line => line.startsWith('DTSTART'));
        const rule = lines.find(line => line.startsWith('RRULE:'));
        const startTime = start ? /T(\d{2})(\d{2})/.exec(start) : null;
        if (rule && startTime && /^RRULE:FREQ=DAILY(?:;INTERVAL=1)?$/i.test(rule.trim())) {
          return t('frequency.dailyAt', { time: startTime[1] + ':' + startTime[2] });
        }
      }
      if (task.kind === 'cron' && typeof task.expression === 'string') {
        const fields = task.expression.trim().split(/\s+/);
        if (fields.length === 5 && /^\d+$/.test(fields[0]) && /^\d+$/.test(fields[1]) && fields.slice(2).every(value => value === '*')) {
          const minutes = fields[0].padStart(2, '0');
          const hours = fields[1].padStart(2, '0');
          return t('frequency.dailyAt', { time: hours + ':' + minutes });
        }
      }
      return t('stats.frequency.custom');
    }

    function describeDestination(target, t) {
      const kind = target && target.kind;
      if (kind === 'new_once') return { value: t('stats.destination.reuse'), detail: t('stats.destination.reuseDetail') };
      if (kind === 'new') return { value: t('stats.destination.newEach'), detail: t('stats.destination.newEachDetail') };
      if (kind === 'session') return { value: t('stats.destination.session'), detail: t('stats.destination.sessionDetail') };
      return { value: t('stats.nextRun.unavailable'), detail: '' };
    }

    function Notice({ tone = 'info', icon = 'alert-triangle', children, action }) {
      return h('div', {
        className: 'pcc-notice',
        'data-tone': tone,
        role: tone === 'error' ? 'alert' : 'status',
      },
      h('span', { className: 'pcc-notice-icon', 'aria-hidden': 'true' }, h(Icon, { name: icon, size: 16 })),
      h('div', { className: 'pcc-notice-copy' }, children),
      action ? h('div', { className: 'pcc-notice-action' }, action) : null);
    }

    function StatusBadge({ tone, label, busy }) {
      return h('span', { className: 'pcc-badge', 'data-tone': tone },
        busy ? h('span', { className: 'pcc-spin pcc-spin-sm', 'aria-hidden': 'true' }) : h('span', { className: 'pcc-dot', 'aria-hidden': 'true' }),
        label);
    }

    function HeroAutomation({
      t, task, scheduleState, action, runBusy, refreshing, openError, coolingDown, onRetry, onOpenTasks, onOpenSession,
    }) {
      if (scheduleState.loading && !task) {
        return h('section', { className: 'pcc-hero pcc-hero-loading', 'aria-busy': 'true' },
          h('span', { className: 'pcc-spin', 'aria-hidden': 'true' }),
          h('span', null, t('loading.task')));
      }
      if (scheduleState.error && !task) {
        return h('section', { className: 'pcc-hero pcc-hero-error', 'aria-label': t('task.loadError') },
          h('span', { className: 'pcc-state-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'alert-triangle', size: 18 })),
          h('div', { className: 'pcc-state-copy' },
            h('h2', { className: 'pcc-state-title' }, t('task.loadError')),
            h('p', { className: 'pcc-state-text' }, t('task.loadErrorHint'))),
          h('button', { type: 'button', className: 'pcc-btn pcc-btn-secondary', disabled: refreshing, onClick: onRetry },
            refreshing ? h('span', { className: 'pcc-spin', 'aria-hidden': 'true' }) : h(Icon, { name: 'refresh', size: 14 }),
            t('common.retry')));
      }

      if (!task) {
        return h('section', { className: 'pcc-hero', 'aria-labelledby': 'pcc-task-heading' },
          h('div', { className: 'pcc-hero-top' },
            h('span', { className: 'pcc-hero-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'shield-check', size: 24 })),
            h('div', { className: 'pcc-hero-main' },
              h('div', { className: 'pcc-hero-title-row' },
                h('h2', { id: 'pcc-task-heading' }, t('task.title')),
                h(StatusBadge, { tone: 'error', label: t('status.missing') })),
              h('p', { className: 'pcc-hero-desc' }, t('task.missing')))),
          scheduleState.error ? h(Notice, {
            tone: 'error',
            icon: 'alert-triangle',
            action: h('button', { type: 'button', className: 'pcc-btn pcc-btn-secondary pcc-btn-sm', disabled: refreshing, onClick: onRetry }, t('common.retry')),
          }, t('task.stale')) : null);
      }

      const checking = Boolean(task.executionActive) || runBusy;
      const tone = checking ? 'busy' : task.status === 'active' ? 'active' : task.status === 'paused' ? 'paused' : 'idle';
      const statusLabel = checking ? t('status.checking') : t('status.' + task.status);
      const zone = zoneOf(task);
      const scheduledMs = Date.parse(task.scheduledAt);
      const floorMs = task.deliveryFloorEndsAt ? Date.parse(task.deliveryFloorEndsAt) : NaN;
      const effectiveNextMs = coolingDown && Number.isFinite(floorMs) && Number.isFinite(scheduledMs)
        ? Math.max(scheduledMs, floorMs)
        : scheduledMs;
      const nextValue = task.status === 'active'
        ? Number.isFinite(effectiveNextMs) ? formatDateTime(new Date(effectiveNextMs).toISOString(), zone) : task.scheduledAt
        : task.status === 'paused' ? t('stats.nextRun.paused') : t('stats.nextRun.ended');
      const destination = describeDestination(task.target, t);
      const stats = [
        { label: t('stats.nextRun'), value: nextValue, detail: task.status === 'active' && zone ? zone : '' },
        { label: t('stats.frequency'), value: describeFrequency(task, t), detail: '' },
        { label: t('stats.destination'), value: destination.value, detail: destination.detail },
      ];
      const last = task.lastDelivery;
      const activeRun = Boolean(task.executionActive);
      const sessionId = last && last.targetSessionId
        ? last.targetSessionId
        : task.target && task.target.kind === 'session' ? task.target.sessionId : null;
      const showSession = Boolean(sessionId) && (Boolean(last) || activeRun);
      const deliveryTitle = activeRun
        ? t('delivery.active')
        : last ? t('delivery.last', { time: formatDateTime(last.deliveredAt, zone) }) : t('delivery.never');
      const deliveryHint = last || activeRun ? t('delivery.ack') : t('delivery.neverHint');
      const retry = scheduleState.error ? h('button', {
        type: 'button', className: 'pcc-btn pcc-btn-secondary pcc-btn-sm', disabled: refreshing, onClick: onRetry,
      }, refreshing ? h('span', { className: 'pcc-spin pcc-spin-sm', 'aria-hidden': 'true' }) : null, t('common.retry')) : null;

      return h('section', { className: 'pcc-hero', 'aria-labelledby': 'pcc-task-heading' },
        h('div', { className: 'pcc-hero-top' },
          h('span', { className: 'pcc-hero-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'shield-check', size: 24 })),
          h('div', { className: 'pcc-hero-main' },
            h('div', { className: 'pcc-hero-title-row' },
              h('h2', { id: 'pcc-task-heading' }, task.title),
              h(StatusBadge, { tone, label: statusLabel, busy: checking })),
            h('p', { className: 'pcc-hero-desc' }, t('task.description')))),
        h('div', { className: 'pcc-hero-stats' }, stats.map(stat => h('div', { className: 'pcc-stat', key: stat.label },
          h('p', { className: 'pcc-stat-label' }, stat.label),
          h('p', { className: 'pcc-stat-value' }, stat.value),
          stat.detail ? h('p', { className: 'pcc-stat-detail' }, stat.detail) : null))),
        scheduleState.error ? h(Notice, { tone: 'error', icon: 'alert-triangle', action: retry }, t('task.stale')) : null,
        task.status !== 'active' ? h(Notice, { tone: 'warning', icon: 'alert-triangle' }, t('task.inactiveHint')) : null,
        coolingDown && task.status === 'active' ? h(Notice, {
          tone: 'warning', icon: 'clock',
        }, t('task.cooldownHint', { time: formatDateTime(task.deliveryFloorEndsAt, zone) })) : null,
        action ? h(Notice, {
          tone: action.kind === 'success' ? 'success' : 'error',
          icon: action.kind === 'success' ? 'check-circle' : 'alert-triangle',
        }, t(action.code)) : null,
        openError ? h(Notice, { tone: 'error', icon: 'alert-triangle' }, t('delivery.openFailed')) : null,
        h('div', { className: 'pcc-delivery' },
          h('span', { className: 'pcc-delivery-glyph', 'data-busy': activeRun ? 'true' : 'false', 'aria-hidden': 'true' },
            activeRun ? h('span', { className: 'pcc-spin' }) : h(Icon, { name: 'clock', size: 16 })),
          h('div', { className: 'pcc-delivery-copy' },
            h('p', { className: 'pcc-delivery-title' }, deliveryTitle),
            h('p', { className: 'pcc-delivery-sub' }, deliveryHint)),
          showSession ? h('button', {
            type: 'button', className: 'pcc-linkbtn', onClick: () => onOpenSession(sessionId),
          }, t('delivery.open'), h(Icon, { name: 'arrow-up-right', size: 14 })) : null));
    }

    function PluginRow({ bundle, kind, t, onOpenBundle }) {
      const name = typeof bundle.name === 'string' ? bundle.name : '';
      const displayName = bundleTitle(bundle) || name;
      const distinctTitle = displayName.toLowerCase() !== name.toLowerCase();
      const failed = Boolean(bundle.error) || bundle.availability === 'missing';
      const enabled = bundle.enabled === true;
      const statusTone = failed ? 'error' : enabled ? 'enabled' : 'disabled';
      const statusLabel = failed ? t('scope.errorStatus') : enabled ? t('scope.enabled') : t('scope.disabled');
      const meta = [];
      if (distinctTitle) meta.push(h('span', { className: 'pcc-plugin-package', key: 'package' }, name));
      if (bundle.version) meta.push(h('span', { key: 'version' }, t('scope.version', { version: bundle.version })));
      const metaNodes = [];
      meta.forEach((node, index) => {
        if (index > 0) metaNodes.push(h('span', { className: 'pcc-plugin-sep', key: 'sep' + index, 'aria-hidden': 'true' }, '·'));
        metaNodes.push(node);
      });

      return h('button', {
        type: 'button',
        className: 'pcc-plugin',
        'data-kind': kind,
        'aria-label': t('scope.openLabel', { name: displayName }),
        onClick: () => onOpenBundle(name),
      },
      h('span', { className: 'pcc-plugin-icon', 'aria-hidden': 'true' }, h(Icon, { name: kind === 'self' ? 'code' : 'cube', size: 16 })),
      h('span', { className: 'pcc-plugin-main' },
        h('span', { className: 'pcc-plugin-name' }, displayName),
        metaNodes.length ? h('span', { className: 'pcc-plugin-meta' }, metaNodes) : null),
      h('span', { className: 'pcc-plugin-status', 'data-tone': statusTone },
        h('span', { className: 'pcc-dot', 'aria-hidden': 'true' }),
        statusLabel),
      h('span', { className: 'pcc-plugin-chevron', 'aria-hidden': 'true' }, h(Icon, { name: 'chevron-right', size: 14 })));
    }

    function PluginGroup({ title, hint, items, kind, t, onOpenBundle }) {
      if (items.length === 0) return null;
      return h('div', { className: 'pcc-group' },
        h('div', { className: 'pcc-group-head' },
          h('h3', { className: 'pcc-group-title' }, title),
          h('span', { className: 'pcc-group-count' }, items.length),
          h('span', { className: 'pcc-group-hint' }, hint)),
        h('div', { className: 'pcc-list' }, items.map(bundle => h(PluginRow, {
          key: bundle.name, bundle, kind, t, onOpenBundle,
        }))));
    }

    function ScopeSection({ t, bundleState, selfBundles, thirdPartyBundles, refreshing, onRefresh, onOpenBundle }) {
      const all = [...selfBundles, ...thirdPartyBundles];
      const loading = bundleState.loading && bundleState.items.length === 0;
      const fatal = bundleState.error && bundleState.items.length === 0;
      const retryButton = h('button', { type: 'button', className: 'pcc-btn pcc-btn-secondary pcc-btn-sm', disabled: refreshing, onClick: onRefresh },
        refreshing ? h('span', { className: 'pcc-spin pcc-spin-sm', 'aria-hidden': 'true' }) : h(Icon, { name: 'refresh', size: 13 }),
        t('common.retry'));

      let body;
      if (loading) {
        body = h('div', { className: 'pcc-list', role: 'status', 'aria-busy': 'true' },
          h('span', { className: 'pcc-sr' }, t('scope.loading')),
          [0, 1, 2].map(index => h('div', { className: 'pcc-skeleton-row', key: index, 'aria-hidden': 'true' },
            h('span', { className: 'pcc-skeleton pcc-skeleton-icon' }),
            h('span', { className: 'pcc-skeleton-lines' },
              h('span', { className: 'pcc-skeleton pcc-skeleton-line pcc-skeleton-line-primary' }),
              h('span', { className: 'pcc-skeleton pcc-skeleton-line pcc-skeleton-line-secondary' })),
            h('span', { className: 'pcc-skeleton pcc-skeleton-pill' }))));
      } else if (fatal) {
        body = h('div', { className: 'pcc-panel-error', role: 'alert' },
          h('span', { className: 'pcc-state-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'alert-triangle', size: 18 })),
          h('div', { className: 'pcc-state-copy' },
            h('p', { className: 'pcc-state-title' }, t('scope.errorTitle')),
            h('p', { className: 'pcc-state-text' }, t('scope.errorHint'))),
          retryButton);
      } else if (all.length === 0) {
        body = h('div', { className: 'pcc-empty' }, h(Icon, { name: 'cube', size: 16 }), h('span', null, t('scope.empty')));
      } else {
        body = h(React.Fragment, null,
          bundleState.error ? h(Notice, { tone: 'error', icon: 'alert-triangle', action: refreshing
            ? h('span', { className: 'pcc-spin pcc-spin-sm', 'aria-hidden': 'true' })
            : h('button', { type: 'button', className: 'pcc-linkbtn', onClick: onRefresh }, t('common.retry')) }, t('scope.stale')) : null,
          h(PluginGroup, { title: t('scope.self.title'), hint: t('scope.self.hint'), items: selfBundles, kind: 'self', t, onOpenBundle }),
          h(PluginGroup, { title: t('scope.third.title'), hint: t('scope.third.hint'), items: thirdPartyBundles, kind: 'third', t, onOpenBundle }));
      }

      return h('section', { className: 'pcc-section', 'aria-labelledby': 'pcc-scope-heading' },
        h('div', { className: 'pcc-section-head' },
          h('div', { className: 'pcc-section-heading' },
            h('div', { className: 'pcc-section-title-row' },
              h('h2', { id: 'pcc-scope-heading' }, t('scope.title')),
              all.length > 0 ? h('span', { className: 'pcc-count' }, t('scope.count', { count: all.length })) : null),
            h('p', { className: 'pcc-section-desc' }, t('scope.subtitle'))),
          h('div', { className: 'pcc-section-actions' },
            h('button', {
              type: 'button', className: 'pcc-btn pcc-btn-secondary pcc-btn-sm',
              disabled: refreshing || loading, onClick: onRefresh, 'aria-label': t('scope.refresh'),
            }, h('span', { className: refreshing ? 'pcc-spin pcc-spin-sm' : '', 'aria-hidden': 'true' },
              refreshing ? null : h(Icon, { name: 'refresh', size: 13 })),
            t('scope.refresh')))),
        body);
    }

    function Methods({ t }) {
      const steps = [
        ['method.version.title', 'method.version.desc'],
        ['method.guide.title', 'method.guide.desc'],
        ['method.audit.title', 'method.audit.desc'],
      ];
      return h('section', { className: 'pcc-section', 'aria-labelledby': 'pcc-methods-heading' },
        h('div', { className: 'pcc-methods' },
          h('h2', { id: 'pcc-methods-heading' }, t('methods.title')),
          h('p', { className: 'pcc-section-desc' }, t('methods.subtitle')),
          h('div', { className: 'pcc-steps' }, steps.map(([titleKey, descKey], index) => h('div', { className: 'pcc-step', key: titleKey },
            h('span', { className: 'pcc-step-num', 'aria-hidden': 'true' }, String(index + 1)),
            h('div', { className: 'pcc-step-body' },
              h('h3', null, t(titleKey)),
              h('p', null, t(descKey)))))),
          h('div', { className: 'pcc-readonly' },
            h('span', { className: 'pcc-readonly-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'shield-check', size: 15 })),
            h('span', null, t('methods.note')))));
    }

    function CompatPage({ t, ops }) {
      const [scheduleState, setScheduleState] = useState({ loading: true, error: false, items: [] });
      const [bundleState, setBundleState] = useState({ loading: true, error: false, items: [] });
      const [refreshing, setRefreshing] = useState(false);
      const [runBusy, setRunBusy] = useState(false);
      const [action, setAction] = useState(null);
      const [openError, setOpenError] = useState(false);
      const [, bumpClock] = useState(0);
      const alive = useRef(true);
      const requestSeq = useRef(0);

      const load = useCallback(async (mode) => {
        const seq = requestSeq.current + 1;
        requestSeq.current = seq;
        if (mode === 'manual') setRefreshing(true);
        const [tasks, bundles] = await Promise.all([
          readRemote(() => ops.readTasks()),
          readRemote(() => ops.readBundles()),
        ]);
        if (!alive.current || seq !== requestSeq.current) return;
        if (tasks.ok && Array.isArray(tasks.value)) {
          setScheduleState({ loading: false, error: false, items: tasks.value });
        } else {
          setScheduleState(previous => ({ ...previous, loading: false, error: true }));
        }
        if (bundles.ok && Array.isArray(bundles.value)) {
          setBundleState({ loading: false, error: false, items: bundles.value });
        } else {
          setBundleState(previous => ({ ...previous, loading: false, error: true }));
        }
        setRefreshing(false);
      }, [ops]);

      useEffect(() => {
        alive.current = true;
        void load('initial');
        return () => {
          alive.current = false;
        };
      }, [load]);

      useEffect(() => {
        let dispose;
        try {
          dispose = ops.subscribe(() => {
            void load('silent');
          });
        } catch (_error) {
          // Schedule notifications are optional; the page still refreshes on demand and when reopened.
          dispose = undefined;
        }
        return () => {
          try {
            if (typeof dispose === 'function') dispose();
            else if (dispose && typeof dispose.dispose === 'function') dispose.dispose();
          } catch (_error) {
            // A subscription already removed with its Remote service needs no further cleanup.
          }
        };
      }, [ops, load]);

      const task = useMemo(() => {
        const matches = scheduleState.items.filter(item => item && item.title === TASK_TITLE);
        return matches.find(item => item.status === 'active') || matches[0] || null;
      }, [scheduleState.items]);

      const { selfBundles, thirdPartyBundles } = useMemo(() => {
        const tracked = bundleState.items.filter(bundle => bundle && bundle.installed === true && bundle.official !== true);
        const self = [];
        const third = [];
        for (const bundle of tracked) {
          if (isSelfMade(bundle)) self.push(bundle);
          else third.push(bundle);
        }
        return { selfBundles: sortBundles(self), thirdPartyBundles: sortBundles(third) };
      }, [bundleState.items]);

      const floorEndsAt = task && typeof task.deliveryFloorEndsAt === 'string' ? task.deliveryFloorEndsAt : null;
      useEffect(() => {
        if (!floorEndsAt) return undefined;
        const remaining = Date.parse(floorEndsAt) - Date.now();
        if (!(remaining > 0)) return undefined;
        const timer = window.setTimeout(() => bumpClock(value => value + 1), remaining + 50);
        return () => window.clearTimeout(timer);
      }, [floorEndsAt]);
      const coolingDown = Boolean(task && floorEndsAt && Date.parse(floorEndsAt) > Date.now());
      const checking = Boolean(task && task.executionActive) || runBusy;
      const canRun = Boolean(task && task.status === 'active' && !task.executionActive && !coolingDown && !runBusy);

      const runNow = useCallback(async () => {
        if (!canRun || !task) return;
        setRunBusy(true);
        setAction(null);
        setOpenError(false);
        try {
          const result = await ops.runTask(task.id);
          if (!alive.current) return;
          if (!result || result.ok !== true) {
            setAction({ kind: 'error', code: 'action.errorGeneric' });
          } else {
            const value = result.value;
            if (value && value.code === 'schedule_execution_pending') {
              setAction({ kind: 'error', code: 'action.errorPending' });
            } else if (value && value.code === 'schedule_not_found') {
              setAction({ kind: 'error', code: 'action.errorMissing' });
            } else {
              setAction({ kind: 'success', code: 'action.success' });
            }
            await load('silent');
          }
        } catch (_error) {
          // A rejected run request leaves delivery unconfirmed; keep the task visible and report the failure inline.
          if (alive.current) setAction({ kind: 'error', code: 'action.errorGeneric' });
        } finally {
          if (alive.current) setRunBusy(false);
        }
      }, [canRun, task, ops, load]);

      const refresh = useCallback(() => {
        if (refreshing) return;
        setOpenError(false);
        void load('manual');
      }, [refreshing, load]);

      const openTasks = useCallback(() => {
        setOpenError(false);
        ops.openTasks();
      }, [ops]);

      const openSession = useCallback((sessionId) => {
        const opened = ops.openSession(sessionId);
        setOpenError(!opened);
      }, [ops]);

      const openBundle = useCallback((name) => {
        ops.openBundle(name);
      }, [ops]);

      const runLabel = runBusy ? t('action.triggering') : checking ? t('action.running') : t('action.run');

      return h('div', { className: 'pcc-page' },
        h('style', null, CSS),
        h('div', { className: 'pcc-scroll' },
          h('div', { className: 'pcc-content' },
            h('header', { className: 'pcc-head' },
              h('div', { className: 'pcc-heading' },
                h('h1', { tabIndex: -1 }, t('title')),
                h('p', { className: 'pcc-subtitle' }, t('subtitle'))),
              h('div', { className: 'pcc-actions' },
                h('button', { type: 'button', className: 'pcc-btn pcc-btn-secondary', onClick: openTasks },
                  h(Icon, { name: 'clock', size: 14 }), t('action.tasks')),
                h('button', {
                  type: 'button', className: 'pcc-btn pcc-btn-primary', disabled: !canRun, onClick: runNow,
                  'aria-busy': runBusy ? 'true' : undefined,
                }, checking ? h('span', { className: 'pcc-spin', 'aria-hidden': 'true' }) : h(Icon, { name: 'play', size: 13 }), runLabel))),
            h(HeroAutomation, {
              t, task, scheduleState, action, runBusy, refreshing, openError, coolingDown,
              onRetry: refresh, onOpenTasks: openTasks, onOpenSession: openSession,
            }),
            h(ScopeSection, {
              t, bundleState, selfBundles, thirdPartyBundles, refreshing,
              onRefresh: refresh, onOpenBundle: openBundle,
            }),
            h(Methods, { t }))));
    }

    return {
      inject: ['slots', 'locale', 'layout', 'uiWorkspace', 'remote', 'remote:schedule', 'remote:pluginManager'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTS), 'plugin-compat-check: dictionaries');
        const t = ctx.locale.bind(NS);

        const openTasks = () => {
          try {
            if (ctx.layout && typeof ctx.layout.selectPanel === 'function') {
              ctx.layout.selectPanel('schedules');
              return true;
            }
          } catch (_error) {
            // Navigation is reported to the caller as unavailable; page data stays intact.
          }
          return false;
        };

        const openSession = (sessionId) => {
          try {
            const workspace = ctx.uiWorkspace || (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined);
            if (sessionId && workspace && typeof workspace.openSession === 'function') {
              workspace.openSession(sessionId);
              return true;
            }
          } catch (_error) {
            // A missing or archived session leaves the page open and shows the localized error inline.
          }
          return false;
        };

        const openBundle = (name) => {
          try {
            const navigation = typeof ctx.get === 'function' ? ctx.get('pluginNavigation') : ctx.pluginNavigation;
            if (navigation && typeof navigation.openBundle === 'function') {
              navigation.openBundle(name);
              return;
            }
            if (ctx.layout && typeof ctx.layout.selectPanel === 'function') ctx.layout.selectPanel('plugins');
          } catch (_error) {
            // The Plugins page may be unavailable in this composition; the scope list remains usable.
          }
        };

        const ops = {
          readTasks: () => ctx.remote.schedule.catalog(),
          readBundles: () => ctx.remote.pluginManager.listBundles({}),
          runTask: id => ctx.remote.schedule.run({ id }),
          subscribe: listener => ctx.remote.$on('schedule/changed', listener),
          openTasks,
          openSession,
          openBundle,
        };

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 35,
          locale: NS,
          label: () => t('panel.label'),
        }, SidebarIcon));

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ ops }),
        }, CompatPage));
      },
    };
  },
});
