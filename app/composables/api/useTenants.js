export function useTenants() {
  const fetchTenants = async () => {
    const api = useApiClient();

    const { data, error } = await api.get("/api/tenants");

    if (error) {
      throw error;
    }

    return data;
  };

  const fetchTenant = async (tenantID) => {
    const api = useApiClient();

    const { data, error } = await api.get(`/api/tenants/${tenantID}`);

    if (error) {
      throw error;
    }

    return data;
  }

  const fetchTenantPaymentProviders = async (tenantID) => {
    const api = useApiClient();

    const { data, error } = await api.get(`/api/tenants/${tenantID}/payment-providers`);

    if (error) {
      throw error;
    }

    return data;
  }

  const fetchTenantUserRoles = async (tenantID, { publicRoles = true } = {}) => {
    const api = useApiClient();

    const { data, error } = await api.get(
      `/api/tenants/${tenantID}/user-roles?public=${publicRoles ? "true" : "false"}`
    );

    if (error) {
      throw error;
    }

    return Array.isArray(data) ? data : [];
  };

  return {
    fetchTenants,
    fetchTenant,
    fetchTenantPaymentProviders,
    fetchTenantUserRoles,
  };
}
