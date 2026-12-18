export function useEvents() {
  // Taken here, in the caller's Nuxt context: during server rendering a
  // lookup that runs after an `await` has none left (NUXT_E1001).
  const api = useApiClient();

  const fetchEvents = async (tenantID) => {
    const { data, error } = await api.get(`/api/events/${tenantID}`);

    if (error) {
      throw error;
    }

    return data;
  };
  const fetchEventById = async (tenantID, eventID) => {
    const { data, error } = await api.get(
      `/api/events/${tenantID}/event/${eventID}`,
    );

    if (error) {
      throw error;
    }

    return data;
  };

  return {
    fetchEvents,
    fetchEventById,
  };
}
