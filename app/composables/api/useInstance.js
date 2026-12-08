export function useInstance() {
  const fetchInstance = async () => {
    const api = useApiClient();

    const { data, error } = await api.get("/api/instance");

    if (error) {
      throw error;
    }

    return data;
  };

  return {
    fetchInstance,
  };
}
