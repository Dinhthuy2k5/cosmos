window.Rbac = window.Rbac || {};
(function (Rbac) {
    const { useCallback, useEffect, useMemo, useState } = React;
    const { api, getToken, setToken, serverMessage, LoginPage, AppHeader, MyProfile, UsersPage, RolesPage, Toast } = Rbac;

  function App() {
    const [me, setMe] = useState(null);
    const [activeTab, setActiveTab] = useState("profile");
    const [busy, setBusy] = useState(false);
    const [loadingSession, setLoadingSession] = useState(Boolean(getToken()));
    const [toast, setToast] = useState(null);
    const [loginError, setLoginError] = useState("");
    const permissions = useMemo(() => new Set(me?.permissions || []), [me]);

    const notify = useCallback((message, type = "success") => {
      setToast({ message, type, id: Date.now() });
    }, []);
    const dismissToast = useCallback(() => setToast(null), []);

    const loadMe = useCallback(async () => {
      const response = await api.get("/me");
      setMe(response.data);
      return response.data;
    }, []);

    const clearSession = useCallback(() => {
      setToken(null);
      setMe(null);
      setActiveTab("profile");
    }, []);

    const handleLogin = useCallback(async (email, password) => {
      setBusy(true);
      setLoginError("");
      try {
        const tokenResponse = await api.post("/auth/tokens", { grantType: "password", email, password });
        setToken(tokenResponse.data.accessToken);
        await loadMe();
        setActiveTab("profile");
        notify("Đăng nhập thành công.");
      } catch (error) {
        setToken(null);
        setMe(null);
        setLoginError(serverMessage(error));
        throw error;
      } finally {
        setBusy(false);
      }
    }, [loadMe, notify]);

    useEffect(() => {
      let mounted = true;
      async function restoreSession() {
        if (!getToken()) {
          setLoadingSession(false);
          return;
        }
        try {
          const response = await api.get("/me");
          if (mounted) setMe(response.data);
        } catch (error) {
          if (mounted && error.response?.status !== 401) {
            setLoginError(serverMessage(error));
            setToken(null);
          }
        } finally {
          if (mounted) setLoadingSession(false);
        }
      }
      restoreSession();
      return () => { mounted = false; };
    }, []);

    useEffect(() => {
      function onSessionExpired() {
        clearSession();
        notify("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", "error");
      }
      async function onForbidden(event) {
        notify(event.detail?.message || "Bạn không có quyền thực hiện thao tác này.", "error");
        if (event.detail?.code === "ACCOUNT_LOCKED") {
          clearSession();
          return;
        }
        if (getToken() && event.detail?.source !== "/me") {
          try { await loadMe(); } catch { /* Axios interceptor xử lý phiên không còn hiệu lực. */ }
        }
      }
      function onNotFound(event) {
        notify(event.detail?.message || "Không tìm thấy tài nguyên.", "error");
      }
      window.addEventListener("rbac:session-expired", onSessionExpired);
      window.addEventListener("rbac:forbidden", onForbidden);
      window.addEventListener("rbac:not-found", onNotFound);
      return () => {
        window.removeEventListener("rbac:session-expired", onSessionExpired);
        window.removeEventListener("rbac:forbidden", onForbidden);
        window.removeEventListener("rbac:not-found", onNotFound);
      };
    }, [clearSession, loadMe, notify]);

    useEffect(() => {
      if (activeTab === "users" && !permissions.has("users:read")) setActiveTab("profile");
      if (activeTab === "roles" && !permissions.has("roles:read")) setActiveTab("profile");
    }, [activeTab, permissions]);

    function handleLogout() {
      clearSession();
      setLoginError("");
      notify("Bạn đã đăng xuất.");
    }

    if (loadingSession) {
      return <main className="loading"><div><div className="spinner" /><span>Đang khôi phục phiên đăng nhập…</span></div></main>;
    }

    if (!me) {
      return <><LoginPage onLogin={handleLogin} busy={busy} initialError={loginError} /><Toast toast={toast} onDismiss={dismissToast} /></>;
    }

    const tabs = [
      ...(permissions.has("users:read") ? [{ id: "users", label: "Người dùng" }] : []),
      ...(permissions.has("roles:read") ? [{ id: "roles", label: "Vai trò" }] : []),
      { id: "profile", label: "Hồ sơ của tôi" },
    ];

    return (
      <main className="page-shell">
        <AppHeader me={me} onLogout={handleLogout} />
        <nav className="tab-bar" aria-label="Các khu vực quản lý">
          {tabs.map((tab) => (
            <button key={tab.id} className={`tab-button ${activeTab === tab.id ? "active" : ""}`} type="button" aria-current={activeTab === tab.id ? "page" : undefined} onClick={() => setActiveTab(tab.id)}>
              {tab.label}
            </button>
          ))}
        </nav>
        <div className="content-card">
          {activeTab === "users" && permissions.has("users:read") && <UsersPage me={me} notify={notify} reloadMe={loadMe} />}
          {activeTab === "roles" && permissions.has("roles:read") && <RolesPage me={me} notify={notify} />}
          {activeTab === "profile" && <MyProfile me={me} />}
        </div>
        <Toast toast={toast} onDismiss={dismissToast} />
      </main>
    );
  }

  ReactDOM.createRoot(document.getElementById("root")).render(<App />);
})(window.Rbac);
