window.Rbac = window.Rbac || {};
(function (Rbac) {
  // Chỉ cần đổi giá trị này để trỏ giao diện tới backend hoặc mock server.
  const localHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const API_BASE = window.RBAC_API_BASE || (localHost
    ? "http://localhost:3001/api/v1"
    : `${window.location.origin}/api/v1`);
  const TOKEN_KEY = "rbac_token";
  const api = axios.create({ baseURL: API_BASE, timeout: 10000 });

  const getToken = () => sessionStorage.getItem(TOKEN_KEY);
  const setToken = (token) => {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  };

  function serverMessage(error) {
    if (error?.response?.data?.error?.message) return error.response.data.error.message;
    if (!error?.response || error.code === "ERR_NETWORK" || error.code === "ECONNABORTED") {
      return "Không kết nối được máy chủ. Kiểm tra API, địa chỉ API và cấu hình CORS.";
    }
    return error?.message || "Đã xảy ra lỗi. Vui lòng thử lại.";
  }

  api.interceptors.request.use((config) => {
    const token = getToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  });

  api.interceptors.response.use(
    (response) => response,
    (error) => {
      const status = error.response?.status;
      const requestUrl = error.config?.url || "";
      const message = serverMessage(error);

      if (status === 401 && !requestUrl.includes("/auth/tokens")) {
        setToken(null);
        window.dispatchEvent(new CustomEvent("rbac:session-expired"));
      }
      if (status === 403) {
        window.dispatchEvent(new CustomEvent("rbac:forbidden", {
          detail: { message, code: error.response?.data?.error?.code, source: requestUrl },
        }));
      }
      if (status === 404) {
        window.dispatchEvent(new CustomEvent("rbac:not-found", { detail: { message, source: requestUrl } }));
      }
      if (!error.response) error.message = message;
      return Promise.reject(error);
    },
  );

    const hasPermission = (me, permission) => (me?.permissions || []).includes(permission);
    const roleIsOutsideActorScope = (role, me) => {
      const actorPermissions = new Set(me?.permissions || []);
      return (role?.permissions || []).some((permission) => !actorPermissions.has(permission));
    };
    const sameId = (left, right) => String(left) === String(right);

    Object.assign(Rbac, { api, getToken, setToken, serverMessage, hasPermission, roleIsOutsideActorScope, sameId });
})(window.Rbac);
