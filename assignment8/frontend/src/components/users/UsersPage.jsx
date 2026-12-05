window.Rbac = window.Rbac || {};
(function (Rbac) {
    const { useEffect, useRef, useState } = React;
    const { api, serverMessage, hasPermission, roleIsOutsideActorScope, sameId } = Rbac;

  function ModalFrame({ title, onClose, children, wide = false }) {
    useEffect(() => {
      function handleKeyDown(event) {
        if (event.key === "Escape") onClose();
      }
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }, [onClose]);

    return (
      <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
        <section className={`modal-card ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
          <header className="modal-header">
            <h2>{title}</h2>
            <button className="icon-button" type="button" aria-label="Đóng hộp thoại" onClick={onClose}>×</button>
          </header>
          {children}
        </section>
      </div>
    );
  }

  function FieldError({ children }) {
    return children ? <p className="field-error" role="alert">{children}</p> : null;
  }

  function UserModal({ user, roles, me, notify, onClose, onSaved }) {
    const isNew = !user;
    const [form, setForm] = useState({
      email: user?.email || "",
      fullName: user?.fullName || "",
      phone: user?.phone || "",
      password: "",
      roleIds: [],
    });
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);
    const canChooseRoles = isNew && hasPermission(me, "roles:assign") && hasPermission(me, "roles:read");

    function updateField(field, value) {
      setForm((current) => ({ ...current, [field]: value }));
      setErrors((current) => ({ ...current, [field]: "" }));
    }

    function toggleRole(roleId) {
      setForm((current) => ({
        ...current,
        roleIds: current.roleIds.includes(roleId)
          ? current.roleIds.filter((id) => id !== roleId)
          : [...current.roleIds, roleId],
      }));
    }

    function validate() {
      const nextErrors = {};
      const email = form.email.trim();
      const fullName = form.fullName.trim();
      const phone = form.phone.trim();
      if (!/^\S+@\S+\.\S+$/.test(email)) nextErrors.email = "Email không đúng định dạng.";
      if (fullName.length < 2 || fullName.length > 100) nextErrors.fullName = "Họ tên phải từ 2 đến 100 ký tự.";
      if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) nextErrors.phone = "Số điện thoại cần theo định dạng quốc tế, ví dụ +84912345678.";
      if (isNew && !/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(form.password)) {
        nextErrors.password = "Mật khẩu cần ít nhất 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt.";
      }
      setErrors(nextErrors);
      return Object.keys(nextErrors).length === 0;
    }

    async function handleSubmit(event) {
      event.preventDefault();
      if (!validate()) return;
      setSaving(true);
      setErrors({});
      const clean = {
        email: form.email.trim().toLowerCase(),
        fullName: form.fullName.trim(),
        phone: form.phone.trim() || null,
      };

      try {
        if (isNew) {
          const payload = { ...clean, password: form.password };
          if (canChooseRoles && form.roleIds.length) payload.roleIds = form.roleIds;
          await api.post("/users", payload);
          notify("Tạo người dùng thành công.");
        } else {
          const changed = Object.fromEntries(
            Object.entries(clean).filter(([key, value]) => value !== (user[key] ?? null)),
          );
          if (!Object.keys(changed).length) {
            notify("Thông tin chưa có thay đổi.");
            onClose();
            return;
          }
          await api.patch(`/users/${user.id}`, changed);
          notify("Cập nhật người dùng thành công.");
        }
        onSaved();
      } catch (error) {
        const apiError = error.response?.data?.error;
        const nextErrors = {};
        for (const item of apiError?.details || []) {
          if (item.field) nextErrors[item.field] = item.message;
        }
        if (apiError?.code === "EMAIL_ALREADY_EXISTS") nextErrors.email = apiError.message;
        if (Object.keys(nextErrors).length) setErrors(nextErrors);
        else notify(serverMessage(error), "error");
      } finally {
        setSaving(false);
      }
    }

    return (
      <ModalFrame title={isNew ? "Thêm người dùng" : "Sửa người dùng"} onClose={onClose}>
        <form className="modal-body" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="user-email">Email *</label>
            <input id="user-email" type="email" autoComplete="off" required value={form.email} onChange={(event) => updateField("email", event.target.value)} />
            <FieldError>{errors.email}</FieldError>
          </div>
          <div className="field">
            <label htmlFor="user-full-name">Họ tên *</label>
            <input id="user-full-name" type="text" maxLength="100" required value={form.fullName} onChange={(event) => updateField("fullName", event.target.value)} />
            <FieldError>{errors.fullName}</FieldError>
          </div>
          <div className="field">
            <label htmlFor="user-phone">Số điện thoại</label>
            <input id="user-phone" type="tel" placeholder="+84912345678" value={form.phone} onChange={(event) => updateField("phone", event.target.value)} />
            <FieldError>{errors.phone}</FieldError>
          </div>
          {isNew && <div className="field">
            <label htmlFor="user-password">Mật khẩu *</label>
            <input id="user-password" type="password" autoComplete="new-password" required value={form.password} onChange={(event) => updateField("password", event.target.value)} />
            <p className="field-hint">Ít nhất 8 ký tự, gồm chữ hoa, chữ số và ký tự đặc biệt.</p>
            <FieldError>{errors.password}</FieldError>
          </div>}

          {canChooseRoles && <div className="checkbox-section">
            <h3>Vai trò ban đầu</h3>
            <p className="field-hint">Để trống để tự động gán vai trò Thành viên.</p>
            <div className="role-choice-list">
              {roles.map((role) => {
                const outsideScope = roleIsOutsideActorScope(role, me);
                return <div className={`role-choice ${outsideScope ? "disabled" : ""}`} key={role.id}>
                  <input id={`new-user-role-${role.id}`} type="checkbox" checked={form.roleIds.includes(role.id)} disabled={outsideScope || saving} onChange={() => toggleRole(role.id)} />
                  <label htmlFor={`new-user-role-${role.id}`}>
                    <strong>{role.name} <span className="muted">({role.code})</span></strong>
                    <small>{outsideScope ? "Vượt phạm vi quyền hiện tại của bạn." : `${role.permissions?.length || 0} quyền${role.isSystem ? " · hệ thống" : ""}`}</small>
                  </label>
                </div>;
              })}
            </div>
          </div>}

          <div className="modal-actions">
            <button className="secondary-button" type="button" disabled={saving} onClick={onClose}>Hủy</button>
            <button className="primary-button" type="submit" disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</button>
          </div>
        </form>
      </ModalFrame>
    );
  }

  function RoleAssignModal({ user, roles, me, notify, onClose, onSaved }) {
    const originalRoleIds = (user.roles || []).map((role) => String(role.id));
    const [selected, setSelected] = useState(originalRoleIds);
    const [saving, setSaving] = useState(false);
    const isSelf = sameId(user.id, me.id);

    function toggle(roleId) {
      setSelected((current) => current.includes(roleId)
        ? current.filter((id) => id !== roleId)
        : [...current, roleId]);
    }

    async function handleSave() {
      const toAdd = selected.filter((id) => !originalRoleIds.includes(id));
      const toRemove = originalRoleIds.filter((id) => !selected.includes(id));
      if (!toAdd.length && !toRemove.length) {
        notify("Vai trò chưa có thay đổi.");
        onClose();
        return;
      }

      const operations = [
        ...toAdd.map((id) => ({ id, action: "gán", run: () => api.put(`/users/${user.id}/roles/${id}`) })),
        ...toRemove.map((id) => ({ id, action: "gỡ", run: () => api.delete(`/users/${user.id}/roles/${id}`) })),
      ];
      setSaving(true);
      const results = await Promise.allSettled(operations.map((operation) => operation.run()));
      const failures = results.flatMap((result, index) => result.status === "rejected"
        ? [`${operations[index].action} ${roles.find((role) => role.id === operations[index].id)?.name || "vai trò"}: ${serverMessage(result.reason)}`]
        : []);
      const successes = results.some((result) => result.status === "fulfilled");
      setSaving(false);

      if (failures.length) {
        notify(`Một số thay đổi chưa thành công: ${failures.join("; ")}`, "error");
        if (successes) onSaved();
        return;
      }
      notify("Cập nhật vai trò thành công.");
      onSaved();
    }

    return (
      <ModalFrame title={`Vai trò của ${user.fullName}`} onClose={onClose} wide>
        <div className="modal-body">
          <p className="field-hint">Thay đổi được gửi riêng cho từng vai trò. Nếu một thao tác lỗi, các thao tác thành công khác vẫn được giữ.</p>
          <div className="role-choice-list">
            {roles.map((role) => {
              const checked = selected.includes(role.id);
              const outsideScope = roleIsOutsideActorScope(role, me);
              const lockedForSelf = isSelf && checked;
              const disabled = saving || outsideScope || lockedForSelf;
              return <div className={`role-choice ${disabled ? "disabled" : ""}`} key={role.id}>
                <input id={`assign-role-${role.id}`} type="checkbox" checked={checked} disabled={disabled} onChange={() => toggle(role.id)} />
                <label htmlFor={`assign-role-${role.id}`}>
                  <strong>{role.name} <span className="muted">({role.code})</span></strong>
                  <small>{outsideScope ? "Vượt phạm vi quyền của bạn." : lockedForSelf ? "Không thể tự gỡ vai trò của chính mình." : `${role.permissions?.length || 0} quyền${role.isSystem ? " · hệ thống" : " · tùy chỉnh"}`}</small>
                </label>
              </div>;
            })}
          </div>
          <div className="modal-actions">
            <button className="secondary-button" type="button" disabled={saving} onClick={onClose}>Hủy</button>
            <button className="primary-button" type="button" disabled={saving} onClick={handleSave}>{saving ? "Đang lưu…" : "Lưu vai trò"}</button>
          </div>
        </div>
      </ModalFrame>
    );
  }

  function UserTable({ users, me, offset, loading, onEdit, onAssign, onToggleLock, onDelete }) {
    const canEdit = hasPermission(me, "users:update");
    const canAssign = hasPermission(me, "roles:assign") && hasPermission(me, "roles:read");
    const canDelete = hasPermission(me, "users:delete");
    return (
      <div className="table-scroll">
        <table className="users-table">
          <thead><tr><th>STT</th><th>Họ tên</th><th>Email</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
          <tbody>
            {loading && users.length === 0 && <tr><td className="table-empty" colSpan="6"><span className="spinner" />Đang tải người dùng…</td></tr>}
            {!loading && users.length === 0 && <tr><td className="table-empty" colSpan="6">Không tìm thấy người dùng phù hợp.</td></tr>}
            {users.map((user, index) => {
              const isSelf = sameId(user.id, me.id);
              return <tr key={user.id}>
                <td>{offset + index + 1}</td>
                <td className="name-cell">{user.fullName}{isSelf && <span className="muted"> (bạn)</span>}</td>
                <td className="email-cell">{user.email}</td>
                <td><div className="badge-list">{user.roles?.length ? user.roles.map((role) => <span className="badge" key={role.id}>{role.name}</span>) : <span className="muted">—</span>}</div></td>
                <td><span className={`badge ${user.status}`}>{user.status === "locked" ? "Đã khóa" : "Hoạt động"}</span></td>
                <td className="action-cell"><div className="table-actions">
                  {canEdit && <button className="action-button" type="button" onClick={() => onEdit(user)}>Sửa</button>}
                  {canAssign && <button className="action-button" type="button" onClick={() => onAssign(user)}>Vai trò</button>}
                  {canEdit && <button className="action-button" type="button" disabled={isSelf} onClick={() => onToggleLock(user)}>{user.status === "locked" ? "Mở khóa" : "Khóa"}</button>}
                  {canDelete && <button className="action-button danger" type="button" disabled={isSelf} onClick={() => onDelete(user)}>Xóa</button>}
                  {!canEdit && !canAssign && !canDelete && <span className="muted">Chỉ xem</span>}
                </div></td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    );
  }

  function Pagination({ meta, onPageChange, onLimitChange }) {
    const currentPage = meta?.page || 1;
    const totalPages = Math.max(1, meta?.totalPages || 1);
    return (
      <div className="pagination-bar">
        <span>Hiển thị <strong>{meta?.limit || 5}</strong> dòng/trang · Tổng <strong>{meta?.totalItems || 0}</strong> người dùng</span>
        <div className="pagination-controls">
          <label className="muted" htmlFor="users-page-size">Số dòng</label>
          <select id="users-page-size" value={meta?.limit || 5} onChange={(event) => onLimitChange(Number(event.target.value))}>
            {[5, 10, 20].map((size) => <option value={size} key={size}>{size}</option>)}
          </select>
          <button className="secondary-button" type="button" disabled={currentPage <= 1} onClick={() => onPageChange(currentPage - 1)}>Prev</button>
          <span className="page-label">Trang {currentPage}/{totalPages}</span>
          <button className="secondary-button" type="button" disabled={currentPage >= totalPages} onClick={() => onPageChange(currentPage + 1)}>Next</button>
        </div>
      </div>
    );
  }

  function UsersPage({ me, notify, reloadMe }) {
    const [users, setUsers] = useState([]);
    const [meta, setMeta] = useState({ page: 1, limit: 5, totalItems: 0, totalPages: 1 });
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(5);
    const [searchInput, setSearchInput] = useState("");
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState("");
    const [roleId, setRoleId] = useState("");
    const [roles, setRoles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshKey, setRefreshKey] = useState(0);
    const [editing, setEditing] = useState(undefined);
    const [assigning, setAssigning] = useState(null);
    const requestCounter = useRef(0);
    const canReadRoles = hasPermission(me, "roles:read");

    useEffect(() => {
      function refreshAfterMissingUser(event) {
        if (event.detail?.source?.startsWith("/users/")) setRefreshKey((value) => value + 1);
      }
      window.addEventListener("rbac:not-found", refreshAfterMissingUser);
      return () => window.removeEventListener("rbac:not-found", refreshAfterMissingUser);
    }, []);

    useEffect(() => {
      const timer = window.setTimeout(() => {
        const nextQuery = searchInput.trim().length >= 2 ? searchInput.trim() : "";
        setPage(1);
        setQuery(nextQuery);
      }, 400);
      return () => window.clearTimeout(timer);
    }, [searchInput]);

    useEffect(() => {
      let cancelled = false;
      const requestId = ++requestCounter.current;
      async function loadUsers() {
        setLoading(true);
        const params = { page, limit, sort: "-createdAt" };
        if (query.length >= 2) params.q = query;
        if (status) params.status = status;
        if (roleId && canReadRoles) params.roleId = roleId;
        try {
          const response = await api.get("/users", { params });
          if (cancelled || requestId !== requestCounter.current) return;
          const result = response.data;
          if (page > result.meta.totalPages) {
            setPage(Math.max(1, result.meta.totalPages));
            return;
          }
          setUsers(result.data);
          setMeta(result.meta);
        } catch (error) {
          if (!cancelled) {
            if (error.response?.status !== 401 && error.response?.status !== 403) notify(serverMessage(error), "error");
            setUsers([]);
          }
        } finally {
          if (!cancelled && requestId === requestCounter.current) setLoading(false);
        }
      }
      loadUsers();
      return () => { cancelled = true; };
    }, [page, limit, query, status, roleId, canReadRoles, refreshKey, notify]);

    useEffect(() => {
      let cancelled = false;
      async function loadRoles() {
        if (!canReadRoles) {
          setRoles([]);
          setRoleId("");
          return;
        }
        try {
          const response = await api.get("/roles", { params: { page: 1, limit: 100, sort: "name" } });
          if (!cancelled) setRoles(response.data.data);
        } catch (error) {
          if (!cancelled && error.response?.status !== 401 && error.response?.status !== 403) notify(serverMessage(error), "error");
        }
      }
      loadRoles();
      return () => { cancelled = true; };
    }, [canReadRoles, refreshKey, notify]);

    function refreshUsers() {
      setRefreshKey((value) => value + 1);
    }

    async function toggleLock(user) {
      const nextStatus = user.status === "locked" ? "active" : "locked";
      try {
        await api.patch(`/users/${user.id}`, { status: nextStatus });
        notify(nextStatus === "locked" ? "Đã khóa tài khoản." : "Đã mở khóa tài khoản.");
        refreshUsers();
      } catch (error) {
        if (![401, 403].includes(error.response?.status)) notify(serverMessage(error), "error");
      }
    }

    async function deleteUser(user) {
      if (!window.confirm(`Bạn có chắc muốn xóa người dùng “${user.fullName}”?`)) return;
      try {
        await api.delete(`/users/${user.id}`);
        notify("Đã xóa người dùng.");
        refreshUsers();
      } catch (error) {
        if (![401, 403].includes(error.response?.status)) notify(serverMessage(error), "error");
      }
    }

    const canCreate = hasPermission(me, "users:create");
    return (
      <section aria-labelledby="users-title">
        <div className="section-heading">
          <h2 id="users-title">Người dùng</h2>
          <p>Tìm kiếm, lọc và quản lý tài khoản theo quyền được cấp.</p>
        </div>
        <div className="users-toolbar">
          <input className="search-input" type="search" aria-label="Tìm người dùng" placeholder="Tìm theo họ tên, email (tối thiểu 2 ký tự)…" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
          <select className="toolbar-select" aria-label="Lọc theo trạng thái" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
            <option value="">Mọi trạng thái</option>
            <option value="active">Hoạt động</option>
            <option value="locked">Đã khóa</option>
          </select>
          {canReadRoles && <select className="toolbar-select" aria-label="Lọc theo vai trò" value={roleId} onChange={(event) => { setRoleId(event.target.value); setPage(1); }}>
            <option value="">Mọi vai trò</option>
            {roles.map((role) => <option value={role.id} key={role.id}>{role.name}</option>)}
          </select>}
          {canCreate && <button className="primary-button compact" type="button" onClick={() => setEditing(null)}>+ Thêm người dùng</button>}
        </div>
        <UserTable users={users} me={me} offset={(meta.page - 1) * meta.limit} loading={loading} onEdit={setEditing} onAssign={setAssigning} onToggleLock={toggleLock} onDelete={deleteUser} />
        <Pagination meta={meta} onPageChange={setPage} onLimitChange={(value) => { setLimit(value); setPage(1); }} />
        {editing !== undefined && <UserModal key={editing?.id || "new-user"} user={editing} roles={roles} me={me} notify={notify} onClose={() => setEditing(undefined)} onSaved={() => { const editedSelf = editing && sameId(editing.id, me.id); setEditing(undefined); refreshUsers(); if (editedSelf) reloadMe().catch(() => {}); }} />}
        {assigning && <RoleAssignModal key={assigning.id} user={assigning} roles={roles} me={me} notify={notify} onClose={() => setAssigning(null)} onSaved={() => { const assignedSelf = sameId(assigning.id, me.id); setAssigning(null); refreshUsers(); if (assignedSelf) reloadMe().catch(() => {}); }} />}
      </section>
    );
  }

    Rbac.UsersPage = UsersPage;
})(window.Rbac);
