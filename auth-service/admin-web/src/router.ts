import { createRouter, createWebHistory } from 'vue-router'
import AppLayout from './components/AppLayout.vue'
import { getAccessToken } from './oidc'
import { hasAdminAccess, hasAnyPermission, loadMe } from './session'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: () => import('./views/HomeView.vue'), meta: { public: true } },
    { path: '/login', component: () => import('./views/LoginView.vue'), meta: { public: true } },
    { path: '/callback', component: () => import('./views/CallbackView.vue'), meta: { public: true } },
    {
      path: '/downloads/:target',
      name: 'download-versions',
      component: () => import('./views/DownloadVersionsView.vue'),
      meta: { public: true },
    },
    { path: '/no-access', component: () => import('./views/NoAccessView.vue') },
    {
      path: '/',
      component: AppLayout,
      children: [
        { path: '', redirect: '/overview' },
        { path: 'overview', component: () => import('./views/OverviewView.vue') },
        {
          path: 'usage',
          component: () => import('./views/UsageView.vue'),
          meta: { permission: 'usage.read' },
        },
        {
          path: 'org',
          component: () => import('./views/OrgView.vue'),
          meta: { permission: 'org.read' },
        },
        {
          path: 'users',
          component: () => import('./views/UsersView.vue'),
          meta: { permission: 'org.read' },
        },
        {
          path: 'authorization',
          component: () => import('./views/AuthorizationView.vue'),
          meta: { permission: 'org.read' },
        },
        {
          path: 'roles',
          component: () => import('./views/RolesView.vue'),
          meta: { permission: 'roles.read' },
        },
        {
          path: 'federation',
          component: () => import('./views/FederationView.vue'),
          meta: { permission: 'settings.read' },
        },
        {
          path: 'tokens',
          component: () => import('./views/TokensView.vue'),
          meta: { permission: 'org.read' },
        },
        {
          path: 'audit',
          component: () => import('./views/AuditView.vue'),
          meta: { permission: 'audit.read' },
        },
        {
          path: 'clients',
          component: () => import('./views/ClientsView.vue'),
          meta: { permission: 'clients.read' },
        },
        {
          path: 'diagnostics',
          component: () => import('./views/DiagnosticsView.vue'),
          meta: { permission: 'clients.read' },
        },
        {
          path: 'instances',
          component: () => import('./views/InstancesView.vue'),
          meta: { permission: 'org.read' },
        },
        {
          path: 'updates',
          component: () => import('./views/UpdatesView.vue'),
          meta: { permission: 'updates.read' },
        },
        {
          path: 'plugins',
          component: () => import('./views/PluginsView.vue'),
          meta: { permission: 'plugins.read' },
        },
        {
          path: 'models',
          component: () => import('./views/ModelsView.vue'),
          meta: { permission: 'models.read' },
        },
        {
          path: 'quota',
          component: () => import('./views/QuotaView.vue'),
          meta: { permission: 'quota.read' },
        },
        {
          path: 'quota/ledger',
          component: () => import('./views/QuotaLedgerView.vue'),
          meta: { permission: 'quota.read' },
        },
        {
          path: 'settings',
          component: () => import('./views/SettingsView.vue'),
          meta: { permission: 'settings.read' },
        },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/overview' },
  ],
})

router.beforeEach(async (to) => {
  if (to.meta.public === true) {
    return true
  }
  const token = await getAccessToken()
  if (!token) {
    return { path: '/login', query: { returnTo: to.fullPath } }
  }
  let me
  try {
    me = await loadMe()
  } catch {
    // Sessions rejected with 401 are already redirected by the API client; other failures must
    // not grant console access, so show the no-access screen with an unavailable reason.
    return { path: '/no-access', query: { reason: 'unavailable' } }
  }
  const allowed = hasAdminAccess(me)
  if (to.path === '/no-access') {
    return allowed ? { path: '/overview' } : true
  }
  if (!allowed) {
    return { path: '/no-access' }
  }
  const required = typeof to.meta.permission === 'string' ? [to.meta.permission] : undefined
  if (required && !hasAnyPermission(required)) {
    return { path: '/overview' }
  }
  return true
})

export default router
