window.Rbac = window.Rbac || {};
(function (Rbac) {
  const { useCallback, useEffect, useMemo, useState } = React;
  const { api, hasPermission, roleIsOutsideActorScope, serverMessage } = Rbac;

  function RoleEditor({ role, permissions, me, onClose, onSaved }) {
    const [form, setForm] = useState({
      code: role?.code || "",
      name: role?.name || "",
      description: role?.description || "",
      permissions: role?.permissions || [],
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const canUpdate = hasPermission(me, "roles:update");
    const actorPermissionSet = new Set(me?.permissions || []);
    const grouped = useMemo(() => permissions.reduce((groups, permission) => {
      (groups[permission.resource] ||= []).push(permission);
      return groups;
    }, {}), [permissions]);

    function togglePermission(code) {
      setForm((current) => ({
        ...current,
        permissions: current.permissions.includes(code)
          ? current.permissions.filter((item) => item !== code)
          : [...current.permissions, code],
      }));
    }

    async function submit(event) {
      event.preventDefault();
      setSaving(true);
      setError("");
      try {
        if (!role) {
          await api.post("/roles", {
            code: form.code.trim().toLowerCase(),
            name: form.name.trim(),
            description: form.description.trim() || null,
            permissions: form.permissions,
          });
        } else {
          const changed = {};
          if (form.name.trim() !== role.name) changed.name = form.name.trim();
          if ((form.description.trim() || "") !== (role.description || "")) changed.description = form.description.trim() || null;
          if (Object.keys(changed).length) await api.patch(`/roles/${role.id}`, changed);

          const nextPermissions = [...new Set(form.permissions)].sort();
          const oldPermissions = [...new Set(role.permissions || [])].sort();
          if (nextPermissions.join("\0") !== oldPermissions.join("\0")) {
            await api.put(`/roles/${role.id}/permissions`, { permissions: nextPermissions });
          }
        }
        onSaved();
      } catch (requestError) {
        setError(serverMessage(requestError));
      } finally {
        setSaving(false);
      }
    }

    return (
      <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
        <section className="modal-card wide" role="dialog" aria-modal="true" aria-labelledby="role-editor-title">
          <header className="modal-header">
            <h2 id="role-editor-title">{role ? "Chỉnh sửa vai trò" : "Tạo vai trò"}</h2>
            <button className="icon-button" type="button" aria-label="Đóng" onClick={onClose}>×</button>
          </header>
          <form className="modal-body" onSubmit={submit}>
            {error && <p className="error-box" role="alert">{error}</p>}
            {!role && <div className="field">
              <label htmlFor="role-code">Mã vai trò</label>
              <input id="role-code" required minLength="3" maxLength="50" pattern="[a-z][a-z0-9-]{2,49}" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} placeholder="vd: content-editor" />
              <small className="field-hint">3–50 ký tự, bắt đầu bằng chữ thường; chỉ dùng chữ thường, số và dấu gạch ngang.</small>
            </div>}
            <div className="field">
              <label htmlFor="role-name">Tên vai trò</label>
              <input id="role-name" required minLength="2" maxLength="100" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="role-description">Mô tả</label>
              <textarea id="role-description" rows="2" maxLength="500" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
            </div>
            <section className="permission-editor" aria-labelledby="role-permissions-title">
              <div className="section-heading">
                <h3 id="role-permissions-title">Quyền được cấp</h3>
                <p>Chỉ có thể cấp quyền mà tài khoản của bạn đang sở hữu.</p>
              </div>
              {Object.entries(grouped).map(([resource, items]) => (
                <fieldset className="permission-group" key={resource}>
                  <legend>{resource}</legend>
                  {items.map((permission) => {
                    const checked = form.permissions.includes(permission.code);
                    const canChange = actorPermissionSet.has(permission.code);
                    return <label className={`permission-option ${!canChange ? "disabled" : ""}`} key={permission.code}>
                      <input type="checkbox" checked={checked} disabled={!canChange || (Boolean(role) && !canUpdate)} onChange={() => togglePermission(permission.code)} />
                      <span><strong>{permission.code}</strong><small>{permission.description || `${permission.resource}: ${permission.action}`}</small></span>
                    </label>;
                  })}
                </fieldset>
              ))}
            </section>
            {role && roleIsOutsideActorScope(role, me) && <p className="inline-note">Vai trò đang có quyền ngoài phạm vi của bạn. Các quyền đó được giữ nguyên và không thể thay đổi.</p>}
            {role?.isSystem && <p className="inline-note">Đây là vai trò hệ thống. Không thể chỉnh sửa thông tin hoặc bộ quyền.</p>}
            <div className="modal-actions">
              <button className="secondary-button" type="button" onClick={onClose}>Hủy</button>
              <button className="primary-button" type="submit" disabled={saving || (role?.isSystem) || (role && !canUpdate)}>{saving ? "Đang lưu…" : "Lưu thay đổi"}</button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  function PermissionCatalog({ permissions }) {
    const grouped = useMemo(() => permissions.reduce((groups, permission) => {
      (groups[permission.resource] ||= []).push(permission);
      return groups;
    }, {}), [permissions]);
    return <div className="permission-catalog">
      {Object.entries(grouped).map(([resource, items]) => <section className="permission-catalog-group" key={resource}>
        <h3>{resource}</h3>
        <div className="table-scroll"><table className="users-table">
          <thead><tr><th>Mã quyền</th><th>Hành động</th><th>Mô tả</th></tr></thead>
          <tbody>{items.map((item) => <tr key={item.code}><td><code>{item.code}</code></td><td>{item.action}</td><td>{item.description || "—"}</td></tr>)}</tbody>
        </table></div>
      </section>)}
      {!permissions.length && <p className="table-empty">Danh mục quyền chưa có dữ liệu.</p>}
    </div>;
  }

  function RolesPage({ me, notify }) {
    const [roles, setRoles] = useState([]);
    const [permissions, setPermissions] = useState([]);
    const [meta, setMeta] = useState({ page: 1, totalPages: 1, totalItems: 0, limit: 10 });
    const [page, setPage] = useState(1);
    const [query, setQuery] = useState("");
    const [committedQuery, setCommittedQuery] = useState("");
    const [view, setView] = useState("roles");
    const [editing, setEditing] = useState(undefined);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const canCreate = hasPermission(me, "roles:create");
    const canUpdate = hasPermission(me, "roles:update");
    const canDelete = hasPermission(me, "roles:delete");
    const canReadPermissions = hasPermission(me, "permissions:read");

    useEffect(() => {
      const timer = window.setTimeout(() => { setCommittedQuery(query.trim()); setPage(1); }, 300);
      return () => window.clearTimeout(timer);
    }, [query]);

    const refreshRoles = useCallback(async () => {
      setLoading(true);
      setError("");
      try {
        const response = await api.get("/roles", { params: { q: committedQuery || undefined, page, limit: 10, sort: "name" } });
        setRoles(response.data.data);
        setMeta(response.data.meta);
      } catch (requestError) {
        setError(serverMessage(requestError));
      } finally {
        setLoading(false);
      }
    }, [committedQuery, page]);

    useEffect(() => { refreshRoles(); }, [refreshRoles]);

    useEffect(() => {
      if (!canReadPermissions) return;
      api.get("/permissions").then((response) => setPermissions(response.data.data))
        .catch((requestError) => notify(serverMessage(requestError), "error"));
    }, [canReadPermissions, notify]);

    async function deleteRole(role) {
      if (!window.confirm(`Xóa vai trò “${role.name}”? Hành động này không thể hoàn tác.`)) return;
      try {
        await api.delete(`/roles/${role.id}`);
        notify("Đã xóa vai trò.");
        refreshRoles();
      } catch (requestError) {
        notify(serverMessage(requestError), "error");
      }
    }

    function saved() {
      setEditing(undefined);
      notify(editing ? "Đã cập nhật vai trò." : "Đã tạo vai trò.");
      refreshRoles();
    }

    return <section aria-labelledby="roles-title">
      <div className="section-heading">
        <h2 id="roles-title">Vai trò và quyền</h2>
        <p>Quản lý các vai trò RBAC và xem danh mục quyền được khai báo trong hệ thống.</p>
      </div>
      <div className="subtab-bar" role="tablist" aria-label="Nội dung vai trò">
        <button className={`tab-button ${view === "roles" ? "active" : ""}`} type="button" role="tab" aria-selected={view === "roles"} onClick={() => setView("roles")}>Vai trò</button>
        {canReadPermissions && <button className={`tab-button ${view === "permissions" ? "active" : ""}`} type="button" role="tab" aria-selected={view === "permissions"} onClick={() => setView("permissions")}>Danh mục quyền ({permissions.length})</button>}
      </div>
      {view === "roles" ? <>
        <div className="users-toolbar">
          <input className="search-input" type="search" aria-label="Tìm vai trò" placeholder="Tìm theo tên hoặc mã vai trò…" value={query} onChange={(event) => setQuery(event.target.value)} />
          {canCreate && <button className="primary-button compact" type="button" onClick={() => setEditing(null)}>+ Tạo vai trò</button>}
        </div>
        {error && <p className="error-box" role="alert">{error}</p>}
        <div className="table-scroll"><table className="users-table">
          <thead><tr><th>Vai trò</th><th>Mã</th><th>Phạm vi</th><th>Số quyền</th><th>Người dùng</th><th>Thao tác</th></tr></thead>
          <tbody>
            {loading ? <tr><td className="table-empty" colSpan="6">Đang tải vai trò…</td></tr> : roles.length === 0 ? <tr><td className="table-empty" colSpan="6">Không tìm thấy vai trò phù hợp.</td></tr> : roles.map((role) => <tr key={role.id}>
              <td className="name-cell">{role.name}<small className="role-description">{role.description || "Chưa có mô tả"}</small></td>
              <td><code>{role.code}</code></td>
              <td><span className={`badge ${role.isSystem ? "system" : ""}`}>{role.isSystem ? "Hệ thống" : "Tùy chỉnh"}</span></td>
              <td>{role.permissions.length}</td>
              <td>{role.userCount}</td>
              <td><div className="table-actions">
                {canUpdate && !role.isSystem && <button className="action-button" type="button" onClick={() => setEditing(role)}>Sửa</button>}
                {canDelete && <button className="action-button danger" type="button" onClick={() => deleteRole(role)} disabled={role.isSystem || role.userCount > 0} title={role.isSystem ? "Không thể xóa role hệ thống" : role.userCount ? "Vai trò đang được gán cho người dùng" : "Xóa vai trò"}>Xóa</button>}
                {!canUpdate && !canDelete && <span className="muted">Chỉ xem</span>}
              </div></td>
            </tr>)}
          </tbody>
        </table></div>
        <div className="pagination-bar">
          <span>{meta.totalItems} vai trò</span>
          <div className="pagination-controls">
            <button className="secondary-button" type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))}>Trước</button>
            <span className="page-label">Trang {meta.page} / {meta.totalPages}</span>
            <button className="secondary-button" type="button" disabled={page >= meta.totalPages || loading} onClick={() => setPage((value) => Math.min(meta.totalPages, value + 1))}>Sau</button>
          </div>
        </div>
      </> : <PermissionCatalog permissions={permissions} />}
      {editing !== undefined && <RoleEditor key={editing?.id || "new-role"} role={editing} permissions={permissions} me={me} onClose={() => setEditing(undefined)} onSaved={saved} />}
    </section>;
  }

  Rbac.RolesPage = RolesPage;
})(window.Rbac);
