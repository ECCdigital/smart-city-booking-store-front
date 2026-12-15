export function useBookings() {
  const fetchBookings = async () => {
    const api = useApiClient();

    const { data, error } = await api.get(`/api/bookings/`);

    if (error) {
      return [];
    }

    return data;
  };

  const getBookingReceipt = async (tenantID, bookingId, receiptTitle) => {
    const api = useApiClient();

    const { data, error } = await api.get(
      `/api/bookings/${tenantID}/${bookingId}/receipt/${receiptTitle}`,
      {},
    );

    if (error) {
      throw error;
    }

    return data;
  };

  const getBookingInvoice = async (tenantID, bookingId, invoiceTitle) => {
    const api = useApiClient();

    const { data, error } = await api.get(
      `/api/bookings/${tenantID}/${bookingId}/invoice/${invoiceTitle}`,
      {},
    );

    if (error) {
      throw error;
    }

    return data;
  };

  const getBookingCancellationReceipt = async (
    tenantID,
    bookingId,
    receiptName,
  ) => {
    const api = useApiClient();

    const { data, error } = await api.get(
      `/api/bookings/${tenantID}/${bookingId}/cancellation-receipt/${receiptName}`,
      {},
    );

    if (error) {
      throw error;
    }

    return data;
  };

  const getBookingWithdrawalReceipt = async (
    tenantID,
    bookingId,
    receiptName,
  ) => {
    const api = useApiClient();

    const { data, error } = await api.get(
      `/api/bookings/${tenantID}/${bookingId}/withdrawal-receipt/${receiptName}`,
      {},
    );

    if (error) {
      throw error;
    }

    return data;
  };

  const getStatus = async (tenantID, bookingId) => {
    const api = useApiClient();
    const { data, error } = await api.get(`/api/bookings/${tenantID}/${bookingId}/status`);
    if (error) {
      throw error;
    }
    return data;
  }

  /**
   * The refund the backend would grant if the owner cancelled now. Throws
   * the BFF error; the dialog shows the cancellation without a preview then.
   */
  const getCancellationRefundPreview = async (tenantID, bookingId) => {
    const api = useApiClient();
    const { data, error } = await api.get(
      `/api/bookings/${tenantID}/${bookingId}/cancellation-refund-preview`,
    );
    if (error) {
      throw error;
    }
    return data;
  };

  /**
   * The direct cancellation of the owner's booking (ECCdigital/tickets#222).
   * Throws the BFF error: 400 `reason_required`, 404, 403
   * `booking_user_cancellation_disabled` (policy), 409 (no longer live).
   */
  const cancelBooking = async (
    tenantID,
    bookingId,
    { reason, bankDetails } = {},
  ) => {
    const api = useApiClient();
    const { data, error } = await api.post(
      `/api/bookings/${tenantID}/${bookingId}/cancel`,
      { reason, bankDetails },
    );
    if (error) {
      throw error;
    }
    return data;
  };

  /** The BFF route of the cancellation page, for view and request. */
  const cancellationRequestPath = (tenantID, bookingId) =>
    `/api/bookings/${encodeURIComponent(tenantID)}/${encodeURIComponent(bookingId)}/cancellation-request`;

  /**
   * What the cancellation page shows, for whoever holds the token of the
   * mail's link; `readCancellationView` reads it. Throws the BFF error: 404
   * for a link that does not count.
   */
  const getCancellationView = async (tenantID, bookingId, token) => {
    const api = useApiClient();
    const { data, error } = await api.get(
      cancellationRequestPath(tenantID, bookingId),
      token ? { query: { token } } : {},
    );
    if (error) {
      throw error;
    }
    return data?.data;
  };

  /**
   * Sends the cancellation request: the token with the form's content
   * (`cancellationBodyOf`). Throws the BFF error;
   * `resolveCancellationRequestFailure` reads it.
   */
  const requestCancellation = async (tenantID, bookingId, body) => {
    const api = useApiClient();
    const { error } = await api.post(
      cancellationRequestPath(tenantID, bookingId),
      body,
    );
    if (error) {
      throw error;
    }
  };

  /** The BFF route of „Stornierung bestätigen“, for preview and click. */
  const cancellationConfirmationPath = (tenantID, bookingId) =>
    `/api/bookings/${encodeURIComponent(tenantID)}/${encodeURIComponent(bookingId)}/cancellation-confirmation`;

  /**
   * What a cancellation request would cancel now, for whoever holds the link
   * of the second mail; `readCancellationConfirmation` reads it. Throws the
   * BFF error: 404 for a link that no longer counts.
   */
  const getCancellationConfirmation = async (tenantID, bookingId, hookId) => {
    const api = useApiClient();
    const { data, error } = await api.get(
      cancellationConfirmationPath(tenantID, bookingId),
      { query: { hookId } },
    );
    if (error) {
      throw error;
    }
    return data?.data;
  };

  /**
   * Confirms the cancellation request: this cancels. `isCancellationDone`
   * reads the answer, `resolveCancellationConfirmationFailure` the BFF error
   * it throws.
   */
  const confirmCancellation = async (tenantID, bookingId, hookId) => {
    const api = useApiClient();
    const { data, error } = await api.post(
      cancellationConfirmationPath(tenantID, bookingId),
      { hookId },
    );
    if (error) {
      throw error;
    }
    return data?.data;
  };

  /**
   * Asks for a new cancellation link, mailed to the address of the booking.
   * Resolves whether there is such a booking or not. Throws the BFF error;
   * `rateLimitWait` reads a 429.
   */
  const requestCancellationLink = async (tenantID, bookingId) => {
    const api = useApiClient();
    const { error } = await api.post(
      `/api/bookings/${encodeURIComponent(tenantID)}/${encodeURIComponent(bookingId)}/cancellation-link`,
    );
    if (error) {
      throw error;
    }
  };

  /**
   * The withdrawal form of a booking, for a guest
   * with the token from the mail or for the signed-in owner without one.
   * Throws the BFF error: 401, 403 or 404 for a wrong link.
   */
  const getWithdrawalForm = async (tenantID, bookingId, token) => {
    const api = useApiClient();
    const { data, error } = await api.get(
      `/api/bookings/${tenantID}/${bookingId}/withdrawal-request`,
      token ? { query: { token } } : {},
    );
    if (error) {
      throw error;
    }
    // The BFF answers `{ success, data }`; the form reads the booking's view.
    return data?.data;
  };

  /**
   * Sends the withdrawal request (`withdrawalRequestBodyOf`). Throws the BFF
   * error; `resolveWithdrawalFailure` reads it.
   */
  const requestWithdrawal = async (tenantID, bookingId, body) => {
    const api = useApiClient();
    const { data, error } = await api.post(
      `/api/bookings/${tenantID}/${bookingId}/withdrawal-request`,
      body,
    );
    if (error) {
      throw error;
    }
    return data?.data;
  };

  return {
    fetchBookings,
    getWithdrawalForm,
    requestWithdrawal,
    getBookingReceipt,
    getBookingInvoice,
    getBookingCancellationReceipt,
    getBookingWithdrawalReceipt,
    getStatus,
    getCancellationRefundPreview,
    cancelBooking,
    getCancellationView,
    requestCancellation,
    getCancellationConfirmation,
    confirmCancellation,
    requestCancellationLink,
  };
}
