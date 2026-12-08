import { useAuthStore } from "~~/stores/auth";
import { useInstanceStore } from "~~/stores/instance";
import { silentSsoCheckDue } from "~/utils/silentSsoCheck";

export default defineNuxtPlugin(async () => {
    const runtimeConfig = useRuntimeConfig();
    const authStore = useAuthStore();
    const instanceStore = useInstanceStore();
    const route = useRoute();
    const authType = useCookie("auth-type");
    const silentCheckDone = useCookie("sso-silent-checked", {
        maxAge: 60 * 5,
        default: () => false,
    });

    const due = silentSsoCheckDue({
        path: route.path,
        enabled: !!runtimeConfig.public.silentSsoEnabled,
        loggedIn: authStore.isLoggedIn,
        authType: authType.value,
        instanceSsoEnabled: !!instanceStore.ssoEnabled,
        alreadyChecked: !!silentCheckDone.value,
    });
    if (!due) return;
    silentCheckDone.value = true;

    // On /login the target is the page itself with its `?redirect=`: the form
    // without a session, the return target with one (see pages/login.vue).
    window.location.href = `/api/auth/sso/silent-check?redirect=${encodeURIComponent(route.fullPath)}`;
});
