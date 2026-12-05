window.Rbac = window.Rbac || {};
(function (Rbac) {
    const { useEffect } = React;

  function AppHeader({ me, onLogout }) {
    return (
      <header className="app-header">
        <div>
          <h1 className="app-title">Quản lý Người dùng &amp; Phân quyền</h1>
          <div className="identity">
            <strong>{me.fullName}</strong>
            <span className="identity-separator">·</span>
            <span>{me.email}</span>
            <span className="identity-separator">·</span>
            <span className="role-pills">
              {me.roles?.length ? me.roles.map((role) => <span className="badge" key={role.id}>{role.name}</span>) : <span className="muted">Chưa gán vai trò</span>}
            </span>
          </div>
        </div>
        <button className="logout-button" type="button" onClick={onLogout}>Đăng xuất</button>
      </header>
    );
  }

  function MyProfile({ me }) {
    const profileFields = [
      ["Họ và tên", me.fullName || "—"],
      ["Email", me.email || "—"],
      ["Số điện thoại", me.phone || "Chưa cập nhật"],
      ["Trạng thái", me.status === "active" ? "Đang hoạt động" : me.status || "—"],
    ];

    return (
      <section aria-labelledby="profile-title">
        <div className="section-heading">
          <h2 id="profile-title">Hồ sơ của tôi</h2>
          <p>Thông tin tài khoản, vai trò và quyền hiệu lực hiện tại.</p>
        </div>
        <dl className="profile-grid">
          {profileFields.map(([label, value]) => (
            <div className="profile-item" key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="subsection">
          <h3>Vai trò</h3>
          <div className="badge-list">
            {me.roles?.length ? me.roles.map((role) => <span className="badge" key={role.id}>{role.name} <span className="muted">({role.code})</span></span>) : <span className="muted">Tài khoản chưa có vai trò.</span>}
          </div>
        </div>
        <div className="subsection">
          <h3>Quyền hiệu lực</h3>
          {me.permissions?.length ? (
            <div className="permission-list">
              {me.permissions.map((permission) => <span className="badge" key={permission}>{permission}</span>)}
            </div>
          ) : <p className="empty-permissions">Tài khoản hiện chưa có quyền quản trị.</p>}
        </div>
      </section>
    );
  }

  function Toast({ toast, onDismiss }) {
    useEffect(() => {
      if (!toast) return undefined;
      const timer = window.setTimeout(onDismiss, 4000);
      return () => window.clearTimeout(timer);
    }, [toast, onDismiss]);

    if (!toast) return null;
    return <div className={`toast ${toast.type}`} role={toast.type === "error" ? "alert" : "status"}>{toast.message}</div>;
  }

    Object.assign(Rbac, { AppHeader, MyProfile, Toast });
})(window.Rbac);
