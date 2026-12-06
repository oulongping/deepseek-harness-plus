import { createRouter, createWebHistory } from 'vue-router'
import AppLayout from './components/AppLayout.vue'
import { getAccessToken } from './oidc'
import AuditView from './views/AuditView.vue'
import CallbackView from './views/CallbackView.vue'
import InstancesView from './views/InstancesView.vue'
import LoginView from './views/LoginView.vue'
import UsersView from './views/UsersView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: LoginView },
    { path: '/callback', component: CallbackView },
    {
      path: '/',
      component: AppLayout,
      children: [
        { path: '', redirect: '/users' },
        { path: 'users', component: UsersView },
        { path: 'instances', component: InstancesView },
        { path: 'audit', component: AuditView },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/users' },
  ],
})

router.beforeEach(async (to) => {
  if (to.path === '/login' || to.path === '/callback') {
    return true
  }
  const token = await getAccessToken()
  if (!token) {
    return { path: '/login', query: { returnTo: to.fullPath } }
  }
  return true
})

export default router
