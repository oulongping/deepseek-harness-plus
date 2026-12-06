/** Interactive demo shell: view switching, navigation, tabs, modals, and demo actions. */
(function () {
  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  const adminLabels = {
    overview: '概览', usage: '使用分析', org: '组织与成员', roles: '角色与权限', audit: '审计日志',
    clients: '客户端管理', updates: '更新推送', plugins: '插件市场', models: '模型配置', quota: '额度与计费', settings: '系统设置'
  };
  const clientLabels = {
    workspace: '新会话', session: '会话', plugins: '插件', automation: '自动化任务',
    settings: '设置', login: '登录'
  };

  function refreshCharts() {
    if (typeof window.__resizeCharts === 'function') window.__resizeCharts();
  }

  function setMode(mode) {
    document.body.dataset.mode = mode;
    $$('.mode-btn').forEach((button) => {
      const active = button.dataset.modeBtn === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    $$('.view').forEach((view) => view.classList.toggle('active', view.id === 'view-' + mode));
    closeMoreMenu();
    window.scrollTo(0, 0);
    refreshCharts();
  }

  function setAdminPage(page) {
    $$('.admin-page').forEach((section) => section.classList.toggle('active', section.id === 'admin-' + page));
    $$('.nav-item[data-admin]').forEach((button) => button.classList.toggle('active', button.dataset.admin === page));
    const crumb = $('#adminCrumb');
    if (crumb) crumb.textContent = adminLabels[page] || page;
    refreshCharts();
  }

  function setClientScreen(screen) {
    $$('.client-screen').forEach((section) => section.classList.toggle('active', section.id === 'client-' + screen));
    $$('.client-nav-item[data-client]').forEach((button) => button.classList.toggle('active', button.dataset.client === screen));
    const crumb = $('#clientCrumb');
    if (crumb) crumb.textContent = clientLabels[screen] || screen;
    closeMoreMenu();
    closeSessionMenu();
    refreshCharts();
  }

  function activateClientTab(name) {
    const button = document.querySelector('[data-client-tab="' + name + '"]');
    if (button) setClientTab(button);
  }

  function closeMoreMenu() {
    const menu = $('#clientMoreMenu');
    const button = $('#clientMoreBtn');
    if (menu) menu.classList.remove('open');
    if (button) button.setAttribute('aria-expanded', 'false');
  }

  function toggleMoreMenu() {
    const menu = $('#clientMoreMenu');
    const button = $('#clientMoreBtn');
    if (!menu || !button) return;
    const open = menu.classList.toggle('open');
    button.setAttribute('aria-expanded', String(open));
  }

  function closeAddMenu() {
    const menu = $('#pluginAddMenu');
    if (menu) menu.classList.remove('open');
  }

  function closeSessionMenu() {
    const menu = $('#sessionMoreMenu');
    const button = $('#sessionMoreBtn');
    if (menu) menu.classList.remove('open');
    if (button) button.setAttribute('aria-expanded', 'false');
  }

  function toggleSessionMenu() {
    const menu = $('#sessionMoreMenu');
    const button = $('#sessionMoreBtn');
    if (!menu || !button) return;
    const open = menu.classList.toggle('open');
    button.setAttribute('aria-expanded', String(open));
  }

  function setTab(button, scope) {
    const group = button.dataset.tab;
    const container = scope || button.closest('.admin-page') || document;
    $$('[data-tab]', container).forEach((item) => item.classList.toggle('active', item === button));
    $$('[data-tab-pane]', container).forEach((pane) => pane.classList.toggle('active', pane.dataset.tabPane === group));
    refreshCharts();
  }

  function setClientTab(button) {
    const group = button.dataset.clientTab;
    const screen = button.closest('.client-screen') || document;
    $$('[data-client-tab]', screen).forEach((item) => item.classList.toggle('active', item === button));
    $$('[data-client-tab-pane]', screen).forEach((pane) => pane.classList.toggle('active', pane.dataset.clientTabPane === group));
    refreshCharts();
  }

  let toastTimer;
  function showToast(message) {
    const toast = $('#toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
  }

  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.add('open');
    const focusable = modal.querySelector('button, input, select');
    if (focusable) setTimeout(() => focusable.focus(), 40);
  }

  function closeModal(modal) {
    if (modal) modal.classList.remove('open');
  }

  function closeAllModals() {
    $$('.modal-backdrop.open').forEach(closeModal);
  }

  function simulateUpdate() {
    openModal('modal-update-client');
    const modal = document.getElementById('modal-update-client');
    if (!modal) return;
    const bar = modal.querySelector('.client-quota-bar > span');
    const status = modal.querySelector('.row-between .small:last-child');
    const title = modal.querySelector('.modal-title');
    if (bar) bar.style.width = '64%';
    if (status) status.textContent = '64%';
    setTimeout(() => {
      if (bar) bar.style.width = '100%';
      if (status) status.textContent = '100%';
      if (title) title.textContent = '更新完成，正在重启…';
    }, 1600);
    setTimeout(() => {
      closeModal(modal);
      showToast('已更新到 0.2.4（演示）');
    }, 2600);
  }

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const modeButton = target.closest('.mode-btn');
    if (modeButton) { setMode(modeButton.dataset.modeBtn); return; }

    const adminButton = target.closest('.nav-item[data-admin]');
    if (adminButton) { setAdminPage(adminButton.dataset.admin); return; }

    const moreButton = target.closest('#clientMoreBtn');
    if (moreButton) { toggleMoreMenu(); return; }

    const sessionMoreButton = target.closest('#sessionMoreBtn');
    if (sessionMoreButton) { toggleSessionMenu(); return; }

    const createPlugin = target.closest('[data-create-plugin]');
    if (createPlugin) {
      setClientScreen('workspace');
      const textarea = document.querySelector('#client-workspace textarea');
      if (textarea) {
        textarea.value = '帮我创建一个企业私有插件，用于……';
        textarea.focus();
      }
      closeMoreMenu();
      closeAddMenu();
      closeAllModals();
      showToast('已创建插件草稿，请审阅后发送');
      return;
    }

    const sessionButton = target.closest('[data-session-title]');
    if (sessionButton) {
      setClientScreen('session');
      const title = document.getElementById('sessionTitle');
      if (title) title.textContent = sessionButton.dataset.sessionTitle || '会话';
      $$('.client-session').forEach((button) => button.classList.toggle('active', button === sessionButton));
      return;
    }

    const rightbarToggle = target.closest('[data-rightbar-toggle]');
    if (rightbarToggle) {
      const shell = document.getElementById('sessionShell');
      if (shell) shell.classList.toggle('rightbar-open');
      return;
    }

    const rightbarTab = target.closest('[data-rightbar-tab]');
    if (rightbarTab) {
      const shell = rightbarTab.closest('.dsh-session') || document;
      $$('[data-rightbar-tab]', shell).forEach((button) => button.classList.toggle('active', button === rightbarTab));
      $$('[data-rightbar-pane]', shell).forEach((pane) => pane.classList.toggle('active', pane.dataset.rightbarPane === rightbarTab.dataset.rightbarTab));
      return;
    }

    const viewTab = target.closest('[data-view-tab]');
    if (viewTab) {
      const shell = viewTab.closest('.dsh-session') || document;
      $$('[data-view-tab]', shell).forEach((button) => button.classList.toggle('active', button === viewTab));
      $$('[data-view-pane]', shell).forEach((pane) => pane.classList.toggle('active', pane.dataset.viewPane === viewTab.dataset.viewTab));
      return;
    }

    const clientButton = target.closest('[data-client]');
    if (clientButton) {
      setClientScreen(clientButton.dataset.client);
      if (clientButton.dataset.client === 'workspace') {
        $$('.client-session').forEach((button, index) => button.classList.toggle('active', index === 0));
      }
      if (clientButton.dataset.pluginTab) activateClientTab(clientButton.dataset.pluginTab);
      if (clientButton.dataset.settingsTab) activateClientTab(clientButton.dataset.settingsTab);
      if (clientButton.dataset.scrollTo) {
        const section = document.getElementById(clientButton.dataset.scrollTo);
        if (section) setTimeout(() => section.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
      }
      closeMoreMenu();
      return;
    }

    const addMenuToggle = target.closest('[data-toggle-add-menu]');
    if (addMenuToggle) {
      const menu = document.getElementById('pluginAddMenu');
      if (menu) menu.classList.toggle('open');
      return;
    }

    const tabButton = target.closest('[data-tab]');
    if (tabButton) { setTab(tabButton); return; }

    const clientTab = target.closest('[data-client-tab]');
    if (clientTab) { setClientTab(clientTab); return; }

    const openButton = target.closest('[data-open-modal]');
    if (openButton) { closeAddMenu(); openModal(openButton.dataset.openModal); return; }

    const closeButton = target.closest('[data-close-modal]');
    if (closeButton) { closeModal(closeButton.closest('.modal-backdrop')); return; }

    const backdrop = target.classList.contains('modal-backdrop') ? target : null;
    if (backdrop) { closeModal(backdrop); return; }

    const switchButton = target.closest('[data-switch]');
    if (switchButton) { switchButton.classList.toggle('on'); return; }

    const pluginToggle = target.closest('[data-toggle-plugin]');
    if (pluginToggle) {
      if (!pluginToggle.classList.contains('locked')) pluginToggle.classList.toggle('on');
      return;
    }

    const pluginDetail = target.closest('[data-plugin-detail]');
    if (pluginDetail) {
      const name = pluginDetail.dataset.name || '插件详情';
      const version = pluginDetail.dataset.version || '';
      const source = pluginDetail.dataset.source || '';
      const description = pluginDetail.dataset.desc || '';
      const nameElement = document.getElementById('plugin-detail-name');
      const metaElement = document.getElementById('plugin-detail-meta');
      const descElement = document.getElementById('plugin-detail-desc');
      if (nameElement) nameElement.textContent = name;
      if (metaElement) metaElement.textContent = [version, source].filter(Boolean).join(' · ');
      if (descElement) descElement.textContent = description;
      openModal('modal-plugin-detail');
      return;
    }

    const action = target.closest('[data-action]');
    if (!action) return;
    const kind = action.dataset.action;
    if (kind === 'toast') { showToast(action.dataset.msg || '操作已完成（演示）'); return; }
    if (kind === 'login') { setClientScreen('workspace'); showToast('登录成功，已应用企业策略'); return; }
    if (kind === 'update') { simulateUpdate(); return; }
    if (kind === 'sync') {
      const original = action.innerHTML;
      action.disabled = true;
      action.textContent = '同步中…';
      setTimeout(() => {
        action.disabled = false;
        action.innerHTML = original;
        showToast('用量已同步，最近记录 2 分钟前');
      }, 1200);
      return;
    }
  });

  function appendInstalledPlugin(name, version) {
    const body = document.getElementById('plugin-installed-body');
    if (!body || !name) return;
    if (Array.from(body.querySelectorAll('[data-plugin]')).some(row => row.dataset.plugin === name)) return;
    const row = document.createElement('div');
    row.className = 'plugin-row';
    row.dataset.plugin = name;
    row.innerHTML = '<div class="plugin-row-icon" style="background:#eef2f7;color:#2563eb">企</div><div class="plugin-row-main"><div class="plugin-row-title"><button data-plugin-detail></button><span class="plugin-tag">企业市场</span></div><div class="plugin-row-desc"></div></div><div class="plugin-row-side"><button class="client-btn ghost" data-action="toast">配置</button><button class="client-switch on" data-toggle-plugin aria-label="启用插件"></button></div>';
    const nameCell = row.querySelector('[data-plugin-detail]');
    if (nameCell) {
      nameCell.textContent = name;
      nameCell.dataset.name = name;
      nameCell.dataset.version = version || '';
      nameCell.dataset.source = '企业市场';
      nameCell.dataset.desc = '从企业私有市场安装的插件。';
    }
    const desc = row.querySelector('.plugin-row-desc');
    if (desc) desc.textContent = '从企业私有市场安装的插件。' + (version ? ' · v' + version : '') + ' · 最近使用 刚刚';
    const config = row.querySelector('[data-action="toast"]');
    if (config) config.dataset.msg = '已打开 ' + name + ' 配置';
    body.appendChild(row);
    const count = document.getElementById('plugin-installed-count');
    if (count) count.textContent = body.querySelectorAll('[data-plugin]').length + ' 个';
  }

  // Install buttons also carry data-install-plugin but no data-action; bind directly.
  $$('[data-install-plugin]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      const name = button.dataset.pluginName || '插件';
      const version = button.dataset.pluginVersion;
      button.disabled = true;
      button.textContent = '安装中…';
      setTimeout(() => {
        button.textContent = '已安装';
        button.classList.remove('primary');
        appendInstalledPlugin(name, version);
        showToast(name + ' 已从企业市场安装');
      }, 1000);
    });
  });

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('#clientMoreBtn')) return;
    closeMoreMenu();
    if (!event.target.closest('.plugins-add')) closeAddMenu();
    if (!event.target.closest('.dsh-session-more')) closeSessionMenu();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { closeAllModals(); closeAddMenu(); closeSessionMenu(); }
  });

  window.addEventListener('resize', refreshCharts);
  refreshCharts();
  setTimeout(refreshCharts, 120);
})();
