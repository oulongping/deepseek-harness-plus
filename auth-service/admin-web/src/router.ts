import { createRouter, createWebHistory } from 'vue-router'
import AppLayout from './components/AppLayout.vue'
import { fetchMe } from './api'
import { getAccessToken } from './oidc'
import AuditView from './views/AuditView.vue'
import AuthorizationView from './views/AuthorizationView.vue'
import CallbackView from './views/CallbackView.vue'
import ClientsView from './views/ClientsView.vue'
import DiagnosticsView from './views/DiagnosticsView.vue'
import DownloadVersionsView from './views/DownloadVersionsView.vue'
import FederationView from './views/FederationView.vue'
import HomeView from './views/HomeView.vue'
import InstancesView from './views/InstancesView.vue'
import LoginView from './views/LoginView.vue'
import ModelsView from './views/ModelsView.vue'
import NoAccessView from './views/NoAccessView.vue'
import OrgView from './views/OrgView.vue'
import OverviewView from './views/OverviewView.vue'
import PluginsView from './views/PluginsView.vue'
import QuotaView from './views/QuotaView.vue'
import QuotaLedgerView from './views/QuotaLedgerView.vue'
import RolesView from './views/RolesView.vue'
import SettingsView from './views/SettingsView.vue'
import TokensView from './views/TokensView.vue'
import UpdatesView from './views/UpdatesView.vue'
import UsageView from './views/UsageView.vue'
import UsersView from './views/UsersView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: HomeView, meta: { public: true } },
    { path: '/login', component: LoginView, meta: { public: true } },
    { path: '/callback', component: CallbackView, meta: { public: true } },
    {
      path: '/downloads/:target',
      name: 'download-versions',
      component: DownloadVersionsView,
      meta: { public: true },
    },
    { path: '/no-access', component: NoAccessView },
    {
      path: '/',
      component: AppLayout,
      children: [
        { path: '', redirect: '/overview' },
        { path: 'overview', component: OverviewView },
        { path: 'usage', component: UsageView },
        { path: 'org', component: OrgView },
        { path: 'users', component: UsersView },
        { path: 'authorization', component: AuthorizationView },
        { path: 'roles', component: RolesView },
        { path: 'federation', component: FederationView },
        { path: 'tokens', component: TokensView },
        { path: 'audit', component: AuditView },
        { path: 'clients', component: ClientsView },
        { path: 'diagnostics', component: DiagnosticsView },
        { path: 'instances', component: InstancesView },
        { path: 'updates', component: UpdatesView },
        { path: 'plugins', component: PluginsView },
        { path: 'models', component: ModelsView },
        { path: 'quota', component: QuotaView },
        { path: 'quota/ledger', component: QuotaLedgerView },
        { path: 'settings', component: SettingsView },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/overview' },
  ],
})

let adminAccessPromise: Promise<boolean> | null = null

async function hasAdminAccess(): Promise<boolean> {
  if (!adminAccessPromise) {
    adminAccessPromise = fetchMe()
      .then((me) => me.roles.includes('ADMIN') || me.permissions.length > 0)
      .catch((failure) => {
        adminAccessPromise = null
        throw failure
      })
  }
  return adminAccessPromise
}

router.beforeEach(async (to) => {
  if (to.meta.public === true) {
    return true
  }
  const token = await getAccessToken()
  if (!token) {
    return { path: '/login', query: { returnTo: to.fullPath } }
  }
  let allowed = true
  try {
    allowed = await hasAdminAccess()
  } catch {
    // Expired sessions are redirected by the API client; other failures fall through to the
    // console, whose views report their own loading errors.
  }
  if (to.path === '/no-access') {
    return allowed ? { path: '/overview' } : true
  }
  return allowed ? true : { path: '/no-access' }
})

export default router
