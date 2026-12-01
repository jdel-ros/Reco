import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes: [
        {
            path: '/admin/login',
            name: 'admin-login',
            component: () => import('@/views/AdminLoginView.vue'),
        },
        {
            path: '/admin',
            name: 'admin',
            component: () => import('@/views/AdminDashboardView.vue'),
            meta: { requiresAuth: true },
        },
        {
            path: '/',
            name: 'home',
            component: () => import('@/views/HomeView.vue'),
            meta: { requiresAuth: false },
        },
        {
            path: '/promo',
            name: 'promo',
            component: () => import('@/views/PromoView.vue'),
        },
    ],
})

router.beforeEach(async (to) => {
    const auth = useAuthStore()
    if (!auth.ready) await auth.init()
    if (to.meta.requiresAuth && !auth.user) return { name: 'admin-login' }
})

export default router
