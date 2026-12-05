window.Rbac = window.Rbac || {};
(function (Rbac) {
    const { useEffect, useState } = React;
    const { serverMessage } = Rbac;

  function LoginPage({ onLogin, busy, initialError }) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");

    useEffect(() => setError(initialError || ""), [initialError]);

    async function handleSubmit(event) {
      event.preventDefault();
      setError("");
      try {
        await onLogin(email.trim().toLowerCase(), password);
      } catch (loginError) {
        setError(serverMessage(loginError));
      }
    }

    return (
      <main className="login-shell">
        <section className="login-card" aria-labelledby="login-title">
          <div className="brand-mark" aria-hidden="true">R</div>
          <p className="eyebrow">Workspace · RBAC</p>
          <h1 id="login-title">Đăng nhập</h1>
          <p className="login-copy muted">Đăng nhập để quản lý người dùng và phân quyền trong hệ thống.</p>
          {error && <div className="error-box" role="alert">{error}</div>}
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="login-email">Email</label>
              <input id="login-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="ten@example.com" />
            </div>
            <div className="field">
              <label htmlFor="login-password">Mật khẩu</label>
              <input id="login-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Nhập mật khẩu" />
            </div>
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? "Đang đăng nhập…" : "Đăng nhập"}
            </button>
          </form>
        </section>
      </main>
    );
  }

    Rbac.LoginPage = LoginPage;
})(window.Rbac);
