import { createRouter, createWebHistory } from 'vue-router'
import AppLayout from './components/AppLayout.vue'
import { getAccessToken } from './oidc'
import AuditView from './views/AuditView.vue'
import AuthorizationView from './views/AuthorizationView.vue'
import CallbackView from './views/CallbackView.vue'
import ClientsView from './views/ClientsView.vue'
import DiagnosticsView from './views/DiagnosticsView.vue'
import FederationView from './views/FederationView.vue'
import HomeView from './views/HomeView.vue'
import InstancesView from './views/InstancesView.vue'
import LoginView from './views/LoginView.vue'
import ModelsView from './views/ModelsView.vue'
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
    { path: '/', component: HomeView },
    { path: '/login', component: LoginView },
    { path: '/callback', component: CallbackView },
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

router.beforeEach(async (to) => {
  if (to.path === '/' || to.path === '/login' || to.path === '/callback') {
    return true
  }
  const token = await getAccessToken()
  if (!token) {
    return { path: '/login', query: { returnTo: to.fullPath } }
  }
  return true
})

export default router
