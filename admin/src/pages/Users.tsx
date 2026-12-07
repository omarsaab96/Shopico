import { confirmAction } from "../utils/confirmation";
import ModalSurface from "../components/ModalSurface";
import { useEffect, useRef, useState } from "react";
import Card from "../components/Card";
import api, { createUser, deleteUser, updateUser, updateUserBranches, updateUserPermissions } from "../api/client";
import type { ApiUser, Currency } from "../types/api";
import { useI18n } from "../context/I18nContext";
import { usePermissions } from "../hooks/usePermissions";
import { useAuth } from "../context/AuthContext";
import { PERMISSION_GROUPS } from "../constants/permissions";
import { useBranch } from "../context/BranchContext";
import { normalizeUserPage } from "../utils/userPagination";

type UserFilters = { q?: string; role?: string };

interface UserDetails {
  user: ApiUser;
  wallet?: { balance: number; balances?: { currency: Currency | string; amount: number }[] };
  walletTx: { amount: number; currency?: Currency | string; type: string; source: string; createdAt: string }[];
  pointTx: { points: number; type: string; createdAt: string }[];
  addresses: { _id: string; label: string; address: string; phone?: string }[];
}

const USER_ABOUT_VIEW_PERMISSIONS = ["users:about:view"] as const;
const USER_BRANCHES_VIEW_PERMISSIONS = ["users:branches:view"] as const;
const USER_PERMISSIONS_VIEW_PERMISSIONS = ["users:permissions:view"] as const;
const PUBLIC_ADMIN_URL = import.meta.env.VITE_PUBLIC_ADMIN_URL || "https://admin.shopico-sy.com";

const EXPORT_FIELDS = ["name", "email", "phone", "role", "membershipLevel", "points", "createdAt"] as const;
type ExportField = typeof EXPORT_FIELDS[number];

const ROLE_ORDER: ApiUser["role"][] = ["customer", "staff", "manager", "driver", "admin"];
const PERMISSION_CONTROLLED_ROLE_ORDER: ApiUser["role"][] = ["customer", "staff", "manager", "driver"];
const CREATE_ROLE_ORDER: ApiUser["role"][] = ["customer", "staff", "manager", "driver"];

const viewRolePermission = (role: ApiUser["role"]) => `users:roles:${role}:view`;
const createRolePermission = (role: ApiUser["role"]) => `users:roles:${role}:create`;

const UsersPage = () => {
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFields, setExportFields] = useState<ExportField[]>(["name", "email", "phone", "role"]);
  const [exportRoles, setExportRoles] = useState<ApiUser["role"][]>([]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [selected, setSelected] = useState<UserDetails | null>(null);
  const [activeDetailTab, setActiveDetailTab] = useState<"about" | "ledger" | "branches" | "permissions">("about");
  const [activeCreateTab, setActiveCreateTab] = useState<"about" | "branches" | "permissions">("about");
  const [loading, setLoading] = useState("");
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState(false);
  const [page, setPage] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [appliedFilters, setAppliedFilters] = useState<UserFilters>({});
  const listRequest = useRef(0);
  const pageSize = 25;
  const totalPages = Math.max(1, Math.ceil(totalUsers / pageSize));
  const [permissionsDraft, setPermissionsDraft] = useState<string[]>([]);
  const [permissionsSaving, setPermissionsSaving] = useState(false);
  const [permissionsError, setPermissionsError] = useState("");
  const [permissionsSuccess, setPermissionsSuccess] = useState("");
  const [branchDraft, setBranchDraft] = useState<string[]>([]);
  const [branchSaving, setBranchSaving] = useState(false);
  const [branchError, setBranchError] = useState("");
  const [branchSuccess, setBranchSuccess] = useState("");
  const [editDraft, setEditDraft] = useState<{ name: string; email: string; phone: string; role: ApiUser["role"] }>({
    name: "",
    email: "",
    phone: "",
    role: "staff",
  });
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [assignableBranches, setAssignableBranches] = useState<typeof branches>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createDraft, setCreateDraft] = useState({
    name: "",
    email: "",
    role: "staff",
    phone: "",
    permissions: [] as string[],
    branchIds: [] as string[],
  });
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createdSetupLink, setCreatedSetupLink] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const { t, lang } = useI18n();
  const { can, canAny } = usePermissions();
  const { user: currentUser, refreshProfile } = useAuth();
  const { selectedBranchId, branches } = useBranch();
  const canViewUsersPage = can("users:view");
  const canViewUserAbout = canAny(...USER_ABOUT_VIEW_PERMISSIONS);
  const canManageUserAbout = canViewUserAbout && can("users:about:manage");
  const canViewUserLedger = can("users:ledger:view");
  const canViewUserBranches = canAny(...USER_BRANCHES_VIEW_PERMISSIONS);
  const canManageUserBranches = canViewUserBranches && can("users:branches:manage");
  const canViewUserPermissions = canAny(...USER_PERMISSIONS_VIEW_PERMISSIONS);
  const canManageUserPermissions = canViewUserPermissions && can("users:permissions:manage");
  const canCreateUsers = can("users:create");
  const canOpenUserDetails = canViewUserAbout || canViewUserLedger || canViewUserBranches || canViewUserPermissions;
  const canEditAuditPermission = editDraft.role === "admin";
  const canCreateAuditPermission = createDraft.role === "admin";
  const selectedSupportsPermissions = selected?.user?.role !== "customer" && selected?.user?.role !== "driver";
  const createRoleSupportsPermissions = createDraft.role !== "customer" && createDraft.role !== "driver";
  const visibleRoleOptions = [
    ...PERMISSION_CONTROLLED_ROLE_ORDER.filter((role) => can(viewRolePermission(role))),
    ...(currentUser?.role === "admin" ? (["admin"] as ApiUser["role"][]) : []),
  ];
  const filterRoleOptions = visibleRoleOptions;
  const exportRoleOptions = visibleRoleOptions.filter((role) => role !== "admin");
  const createRoleOptions = CREATE_ROLE_ORDER.filter((role) => can(createRolePermission(role)));
  const editRoleOptions = ROLE_ORDER.filter((role) => role === selected?.user?.role || createRoleOptions.includes(role));
  const defaultCreateRole = createRoleOptions[0] || "customer";
  const canOpenCreateUser = canCreateUsers && createRoleOptions.length > 0;

  const closeExportModal = () => {
    if (!exporting) setShowExportModal(false);
  };

  const downloadUsers = async () => {
    if (exporting || !exportFields.length || !exportRoles.length) return;
    setExporting(true);
    setExportError("");
    try {
      const response = await api.post("/users/export", {
        fields: exportFields, roles: exportRoles, lang, q: searchTerm.trim() || undefined,
      }, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${t("titles.users")}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setShowExportModal(false);
    } catch {
      setExportError(t("usersExport.error"));
    } finally {
      setExporting(false);
    }
  };

  const getCurrencySymbol = (currency?: Currency | string) => {
    if (!currency || typeof currency === "string") return "SYP";
    const en = currency.symbol.en;
    const localized = currency.symbol[lang] || "";
    if (lang === "ar" && (!localized || localized.toLowerCase() === en.toLowerCase())) {
      const key = `currencySymbol.${en.toUpperCase()}`;
      const translated = t(key);
      if (translated !== key) return translated;
    }
    return localized || en;
  };

  const formatMoney = (amount: number, currency?: Currency | string) => `${Number(amount || 0).toLocaleString()} ${getCurrencySymbol(currency)}`;

  const getDefaultDetailTab = (): "about" | "ledger" | "branches" | "permissions" => {
    if (canViewUserAbout) return "about";
    if (canViewUserLedger) return "ledger";
    if (canViewUserBranches) return "branches";
    return "permissions";
  };

  const getDefaultCreateTab = (): "about" | "branches" | "permissions" => {
    if (canCreateUsers) return "about";
    if (canViewUserBranches) return "branches";
    return "permissions";
  };

  const getFilterParams = () => ({
    q: searchTerm.trim() || undefined,
    role: roleFilter || undefined,
  });

  const loadUsers = async (targetPage = page, filters = appliedFilters) => {
    const requestId = ++listRequest.current;
    setListLoading(true);
    setListError(false);
    try {
      const res = await api.get<{ data: unknown }>("/users", {
        params: { ...filters, page: targetPage, limit: pageSize },
      });
      if (requestId !== listRequest.current) return;
      const data = normalizeUserPage(res.data.data, targetPage, pageSize);
      setUsers(data.users);
      setTotalUsers(data.total);
      setPage(data.page);
      setAppliedFilters(filters);
    } catch {
      if (requestId === listRequest.current) setListError(true);
    } finally {
      if (requestId === listRequest.current) setListLoading(false);
    }
  };

  useEffect(() => {
    setUsers([]);
    setTotalUsers(0);
    setPage(1);
    if (selectedBranchId && canViewUsersPage) loadUsers(1);
    return () => { ++listRequest.current; };
  }, [selectedBranchId, canViewUsersPage]);

  useEffect(() => {
    setAssignableBranches(branches);
  }, [branches]);

  useEffect(() => {
    setPermissionsDraft(selected?.user?.permissions || []);
    setPermissionsError("");
    setPermissionsSuccess("");
    setPermissionsSaving(false);
    setBranchDraft(selected?.user?.branchIds || []);
    setBranchError("");
    setBranchSuccess("");
    setBranchSaving(false);
    setEditDraft({
      name: selected?.user?.name || "",
      email: selected?.user?.email || "",
      phone: selected?.user?.phone ? `${selected.user.phoneCountryCode || ""}${selected.user.phone}` : "",
      role: selected?.user?.role || "staff",
    });
    setEditError("");
    setEditSaving(false);
    setDeleteSaving(false);
    setActiveDetailTab(getDefaultDetailTab());
  }, [selected?.user?._id]);

  useEffect(() => {
    if (editDraft.role === "admin") return;
    setPermissionsDraft((prev) => prev.filter((permission) => permission !== "audit:view"));
  }, [editDraft.role]);

  useEffect(() => {
    if (createDraft.role === "customer") {
      setCreateDraft((prev) => ({
        ...prev,
        permissions: [],
      }));
      return;
    }
    if (createDraft.role === "admin") return;
    setCreateDraft((prev) => ({
      ...prev,
      permissions: prev.permissions.filter((permission) => permission !== "audit:view"),
    }));
  }, [createDraft.role]);

  useEffect(() => {
    if (activeDetailTab !== "permissions") return;
    if (selectedSupportsPermissions) return;
    setActiveDetailTab(getDefaultDetailTab());
  }, [activeDetailTab, selectedSupportsPermissions]);

  useEffect(() => {
    if (activeCreateTab === "permissions" && !createRoleSupportsPermissions) {
      setActiveCreateTab(canViewUserBranches ? "branches" : "about");
      return;
    }
    if (activeCreateTab === "branches" && !canViewUserBranches) {
      setActiveCreateTab("about");
    }
  }, [activeCreateTab, createRoleSupportsPermissions, canViewUserBranches]);

  const fetchUserDetails = async (id: string) => {
    const res = await api.get<{ data: UserDetails }>(`/users/${id}`);
    return res.data.data;
  };

  const loadDetails = async (id: string) => {
    setLoading(id)
    const data = await fetchUserDetails(id);
    setSelected(data);
    setLoading("")
  };

  const closeDetails = () => {
    setSelected(null);
  };

  const openCreateModal = () => {
    if (!canOpenCreateUser) return;
    setCreateDraft({
      name: "",
      email: "",
      role: defaultCreateRole,
      phone: "",
      permissions: [],
      branchIds: selectedBranchId ? [selectedBranchId] : [],
    });
    setCreateError("");
    setCreatedSetupLink("");
    setCreateSaving(false);
    setActiveCreateTab(getDefaultCreateTab());
    setShowCreateModal(true);
  };

  const closeCreateModal = () => {
    if (createSaving) return;
    setCreatedSetupLink("");
    setShowCreateModal(false);
  };

  const toggleCreatePermission = (permission: string) => {
    if (permission === "audit:view" && !canCreateAuditPermission) return;
    setCreateDraft((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(permission)
        ? prev.permissions.filter((item) => item !== permission)
        : [...prev.permissions, permission],
    }));
  };

  const toggleCreateBranch = (branchId: string) => {
    setCreateDraft((prev) => ({
      ...prev,
      branchIds: prev.branchIds.includes(branchId)
        ? prev.branchIds.filter((item) => item !== branchId)
        : [...prev.branchIds, branchId],
    }));
  };

  const submitCreateUser = async () => {
    if (!canOpenCreateUser) return;
    if (!createDraft.name.trim() || !createDraft.email.trim()) {
      setCreateError(t("invalidForm"));
      return;
    }
    setCreateSaving(true);
    setCreateError("");
    try {
      const created = await createUser({
        name: createDraft.name.trim(),
        email: createDraft.email.trim(),
        role: createDraft.role,
        phone: createDraft.phone.trim() || undefined,
        permissions: createDraft.permissions,
        branchIds: createDraft.branchIds.length ? createDraft.branchIds : undefined,
      });
      if (created.setupToken) {
        const opensInApp = created.role === "driver" || created.role === "customer";
        const url = opensInApp
          ? new URL("/app-setup.html", PUBLIC_ADMIN_URL)
          : new URL("/login", PUBLIC_ADMIN_URL);
        url.searchParams.set("email", created.email);
        url.searchParams.set("setupToken", created.setupToken);
        setCreatedSetupLink(url.toString());
        setCreateError("");
      } else {
        setShowCreateModal(false);
      }
      loadUsers();
    } catch (err: any) {
      const message = err?.response?.data?.message || "Failed to create user";
      setCreateError(message);
    } finally {
      setCreateSaving(false);
    }
  };


  const togglePermission = (permission: string) => {
    if (permission === "audit:view" && !canEditAuditPermission) return;
    setPermissionsDraft((prev) =>
      prev.includes(permission) ? prev.filter((item) => item !== permission) : [...prev, permission]
    );
  };

  const savePermissions = async () => {
    if (!selected || !canManageUserPermissions) return;
    setPermissionsSaving(true);
    setPermissionsError("");
    setPermissionsSuccess("");
    try {
      const updatedUser = await updateUserPermissions(selected.user._id, permissionsDraft);
      setSelected((prev) => (prev ? { ...prev, user: updatedUser } : prev));
      setPermissionsSuccess(t("permissionsUpdated"));
      if (updatedUser._id === currentUser?._id) {
        await refreshProfile();
      }
    } catch (err: any) {
      const message = err?.response?.data?.message || "Failed to update permissions";
      setPermissionsError(message);
    } finally {
      setPermissionsSaving(false);
    }
  };

  const saveBranches = async () => {
    if (!selected || !canManageUserBranches) return;
    setBranchSaving(true);
    setBranchError("");
    setBranchSuccess("");
    try {
      const updatedUser = await updateUserBranches(selected.user._id, branchDraft);
      setSelected((prev) => (prev ? { ...prev, user: updatedUser } : prev));
      setBranchSuccess(t("branchesUpdated") || "Branches updated");
      if (updatedUser._id === currentUser?._id) {
        await refreshProfile();
      }
    } catch (err: any) {
      const message = err?.response?.data?.message || "Failed to update branches";
      setBranchError(message);
    } finally {
      setBranchSaving(false);
    }
  };

  const saveUserDetails = async () => {
    if (!selected || !canManageUserAbout) return;
    if (!editDraft.name.trim() || !editDraft.email.trim()) {
      setEditError(t("invalidForm"));
      return;
    }
    setEditSaving(true);
    setEditError("");
    try {
      const payload: Partial<ApiUser> = {
        name: editDraft.name.trim(),
        email: editDraft.email.trim(),
        phone: editDraft.phone.trim() || undefined,
      };
      if (editDraft.role !== selected.user.role) {
        payload.role = editDraft.role;
      }
      const updated = await updateUser(selected.user._id, {
        ...payload,
      });
      setSelected((prev) => (prev ? { ...prev, user: updated } : prev));
      loadUsers();
    } catch (err: any) {
      const message = err?.response?.data?.message || "Failed to update user";
      setEditError(message);
    } finally {
      setEditSaving(false);
    }
  };

  const removeUser = async () => {
    if (!selected || !canManageUserAbout) return;
    const ok = (await confirmAction({ danger: true, title: t("delete"), message: t("confirmDeleteUser") ?? "Delete this user?", confirmLabel: t("delete"), cancelLabel: t("cancel") }));
    if (!ok) return;
    setDeleteSaving(true);
    try {
      await deleteUser(selected.user._id);
      setSelected(null);
      loadUsers();
    } catch (err: any) {
      const message = err?.response?.data?.message || "Failed to delete user";
      setEditError(message);
    } finally {
      setDeleteSaving(false);
    }
  };

  const formatDateTime = (dateTime: string): string => {
    if (!dateTime) return "";

    const date = new Date(dateTime);
    if (isNaN(date.getTime())) return "";

    const pad = (n: number) => String(n).padStart(2, "0");

    return (
      `${pad(date.getDate())}-` +
      `${pad(date.getMonth() + 1)}-` +
      `${date.getFullYear()} ` +
      `${pad(date.getHours())}:` +
      `${pad(date.getMinutes())}:` +
      `${pad(date.getSeconds())}`
    );
  };

  return (
    <div className="grid">
      <Card title={t("titles.users")} subTitle={`(${totalUsers.toLocaleString(lang)})`}>
        <div className="page-header" style={{ padding: 0, marginBottom: 12 }}>
          <form
            className="filters"
            onSubmit={(e) => {
              e.preventDefault();
              loadUsers(1, getFilterParams());
            }}
          >
            <input
              className="filter-input"
              placeholder={t("searchNameEmail")}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <select className="filter-select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="">{t("role")}</option>
              {filterRoleOptions.map((role) => (
                <option value={role} key={role}>{t(`role.${role}`) || role}</option>
              ))}
            </select>
            <button className="primary" type="submit">
              {t("filter")}
            </button>
            <button
              className="ghost-btn"
              type="button"
              onClick={() => {
                setSearchTerm("");
                setRoleFilter("");
                loadUsers(1, {});
              }}
            >
              {t("clear")}
            </button>
          </form>
          <div style={{ display: "flex", gap: 10 }}>
            {canViewUsersPage && (
              <button className="ghost-btn" type="button" disabled={!exportRoleOptions.length} onClick={() => {
                setExportRoles(roleFilter ? exportRoleOptions.filter((role) => role === roleFilter) : exportRoleOptions);
                setExportError("");
                setShowExportModal(true);
              }}>
                {t("usersExport.title")}
              </button>
            )}
            {canOpenCreateUser && (
              <button className="primary" type="button" onClick={openCreateModal}>
                {t("addUser")}
              </button>
            )}
          </div>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>{t("name")}</th>
              <th>{t("email")}</th>
              <th>{t("role")}</th>
              <th>{t("membership")}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {listLoading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={`skeleton-${idx}`} className="productRow">
                  <td><span className="skeleton-line w-140" /></td>
                  <td><span className="skeleton-line w-180" /></td>
                  <td><span className="skeleton-line w-100" /></td>
                  <td><span className="skeleton-line w-80" /></td>
                  <td><span className="skeleton-line w-80" /></td>
                </tr>
              ))
            ) : users.map((u) => (
              <tr key={u._id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{t(`role.${u.role}`) || u.role}</td>
                <td>{u.membershipLevel}</td>
                <td>
                  {canOpenUserDetails ? (
                    <button className="primary" onClick={() => loadDetails(u._id)} disabled={loading == u._id}>
                      {loading == u._id ?
                        <div className="spinner small"></div>
                        : t("view")}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
            {!listLoading && !listError && users.length === 0 && (
              <tr><td colSpan={5} className="muted">{t("noResults")}</td></tr>
            )}
          </tbody>
        </table>
        {listError && <p role="alert" className="error">{t("usersPagination.error")} <button className="ghost-btn" type="button" onClick={() => loadUsers()}>{t("usersPagination.retry")}</button></p>}
        <nav className="users-pagination" aria-label={t("usersPagination.label")}>
          <span className="muted" aria-live="polite">
            {t("usersPagination.summary")
              .replace("{from}", (totalUsers ? (page - 1) * pageSize + 1 : 0).toLocaleString(lang))
              .replace("{to}", Math.min(page * pageSize, totalUsers).toLocaleString(lang))
              .replace("{total}", totalUsers.toLocaleString(lang))}
          </span>
          <div className="users-pagination-controls">
            <button className="ghost-btn" type="button" disabled={listLoading || page <= 1} onClick={() => loadUsers(page - 1)}>{t("usersPagination.previous")}</button>
            <span>{page.toLocaleString(lang)} / {totalPages.toLocaleString(lang)}</span>
            <button className="ghost-btn" type="button" disabled={listLoading || page >= totalPages} onClick={() => loadUsers(page + 1)}>{t("next")}</button>
          </div>
        </nav>
      </Card>
      {showExportModal && (
        <div className="modal-backdrop" onClick={closeExportModal}>
          <ModalSurface className="modal users-export-modal" style={{ width: 600 }} dir={lang === "ar" ? "rtl" : "ltr"} aria-labelledby="users-export-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") closeExportModal(); }}>
            <div className="modal-header">
              <h3 id="users-export-title">{t("usersExport.title")}</h3>
              <button className="ghost-btn" type="button" disabled={exporting} onClick={closeExportModal}>{t("close")}</button>
            </div>
            <div className="users-export-body">
              <p className="muted users-export-hint">{t("usersExport.hint")}</p>
              <fieldset className="users-export-section" disabled={exporting}>
                <legend>{t("usersExport.fields")}</legend>
                <div className="users-export-options">
                  {EXPORT_FIELDS.map((field) => (
                    <label key={field} className="users-export-option">
                      <input type="checkbox" checked={exportFields.includes(field)} onChange={(event) => setExportFields((previous) => event.target.checked ? [...previous, field] : previous.filter((item) => item !== field))} />
                      {t(field === "createdAt" ? "usersExport.createdAt" : field)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="users-export-section" disabled={exporting}>
                <legend>{t("usersExport.roles")}</legend>
                <div className="users-export-options">
                  {exportRoleOptions.map((role) => (
                    <label key={role} className="users-export-option">
                      <input type="checkbox" checked={exportRoles.includes(role)} onChange={(event) => setExportRoles((previous) => event.target.checked ? [...previous, role] : previous.filter((item) => item !== role))} />
                      {t(`role.${role}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
              {exportError && <p role="alert" className="error">{exportError}</p>}
            </div>
            <div className="modal-actions">
              <button className="ghost-btn" type="button" disabled={exporting} onClick={closeExportModal}>{t("cancel")}</button>
              <button className="primary" type="button" disabled={exporting || !exportFields.length || !exportRoles.length} onClick={downloadUsers}>
                {t(exporting ? "usersExport.generating" : "usersExport.download")}
              </button>
            </div>
          </ModalSurface>
        </div>
      )}
      {selected && (
        <div className="modal-backdrop" onClick={closeDetails}>
          <ModalSurface className="modal user-details-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header" style={{ paddingBottom: 0 }}>
              <div className="modal-title">
                {t("titles.userDetail")}
              </div>
              <button className="ghost-btn" type="button" onClick={closeDetails}>
                {t("close")}
              </button>
            </div>

            <div className="tab-row">
              {canViewUserAbout && (
                <button
                  className={`tab-btn ${activeDetailTab === "about" ? "active" : ""}`}
                  type="button"
                  onClick={() => setActiveDetailTab("about")}
                >
                  {t("about")}
                </button>
              )}
              {canViewUserLedger && (
                <button
                  className={`tab-btn ${activeDetailTab === "ledger" ? "active" : ""}`}
                  type="button"
                  onClick={() => setActiveDetailTab("ledger")}
                >
                  {t("ledger")}
                </button>
              )}
              {canViewUserBranches && (
                <button
                  className={`tab-btn ${activeDetailTab === "branches" ? "active" : ""}`}
                  type="button"
                  onClick={() => setActiveDetailTab("branches")}
                >
                  {t("branches")}
                </button>
              )}
              {canViewUserPermissions && selectedSupportsPermissions && (
                <button
                  className={`tab-btn ${activeDetailTab === "permissions" ? "active" : ""}`}
                  type="button"
                  onClick={() => setActiveDetailTab("permissions")}
                >
                  {t("permissions")}
                </button>
              )}
            </div>

            <div className="user-details-tab-panel">
              {canViewUserAbout && activeDetailTab === "about" && (
                <>
                  <div className="detailsTable form">
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("id")}</div>
                      <div className="detailsValue">
                        <span className="muted">
                          {selected.user._id}
                        </span>
                      </div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("name")}</div>
                      <div className="detailsValue">
                        {canManageUserAbout ? (
                          <input
                            value={editDraft.name}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, name: e.target.value }))}
                          />
                        ) : (
                          selected.user.name
                        )}
                      </div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("email")}</div>
                      <div className="detailsValue">
                        {canManageUserAbout ? (
                          <input
                            value={editDraft.email}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, email: e.target.value }))}
                          />
                        ) : (
                          selected.user.email
                        )}
                      </div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("phone")}</div>
                      <div className="detailsValue">
                        {canManageUserAbout ? (
                          <input
                            value={editDraft.phone}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, phone: e.target.value }))}
                          />
                        ) : selected.user.phone ? (
                          `${selected.user.phoneCountryCode || ""}${selected.user.phone}`
                        ) : (
                          <div className="muted">{t("noPhone")}</div>
                        )}
                      </div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("role")}</div>
                      <div className="detailsValue">
                        {canManageUserAbout ? (
                          <select
                            value={editDraft.role}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, role: e.target.value as ApiUser["role"] }))}
                          >
                            {editRoleOptions.map((role) => (
                              <option value={role} key={role}>{t(`role.${role}`) || role}</option>
                            ))}
                          </select>
                        ) : (
                          selected.user.role
                        )}
                      </div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("membershipLevel")}</div>
                      <div className="detailsValue">{selected.user.membershipLevel}</div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("walletBalance")}</div>
                      <div className="detailsValue">
                        {selected.wallet?.balances?.length ? (
                          selected.wallet.balances.map((item, idx) => (
                            <div key={idx}>{formatMoney(item.amount, item.currency)}</div>
                          ))
                        ) : (
                          formatMoney(selected.wallet?.balance || 0)
                        )}
                      </div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("points")}</div>
                      <div className="detailsValue">{selected.user.points || 0}</div>
                    </div>
                    <div className="detailsRow">
                      <div className="detailsLabel">{t("addresses")} ({selected.addresses?.length})</div>
                      <div className="detailsValue">
                        {selected.addresses?.length ? (
                          <ul className="addressList">
                            {selected.addresses.map((addr) => (
                              <li key={addr._id}>
                                {addr.label}: {addr.address}
                                {addr.phone ? ` (${addr.phone})` : ""}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="muted">{t("noAddresses")}</div>
                        )}
                      </div>
                    </div>
                  </div>
                  {editError && <div className="error">{editError}</div>}
                </>
              )}

              {canViewUserLedger && activeDetailTab === "ledger" && (
                <div className="two-col">
                  <div className="ledger-group">
                    <h4>{t("walletLedger")}</h4>
                    {selected.walletTx.length > 0 ? (
                      <ul className="list">
                        {selected.walletTx?.map((tx, idx) => (
                          <li key={idx} className="listCenterItems">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>

                              {tx.type === "CREDIT" ? (
                                <svg fill="#009933" xmlns="http://www.w3.org/2000/svg"
                                  width="14" height="14" viewBox="0 0 52 52" enable-background="new 0 0 52 52">
                                  <path d="M9.6,31c-0.8,0.8-0.8,1.9,0,2.7l15,14.7c0.8,0.8,2,0.8,2.8,0l15.1-14.7c0.8-0.8,0.8-1.9,0-2.7l-2.8-2.7
	c-0.8-0.8-2-0.8-2.8,0l-4.7,4.6C31.4,33.7,30,33.2,30,32V5c0-1-0.9-2-2-2h-4c-1.1,0-2,1.1-2,2v27c0,1.2-1.4,1.7-2.2,0.9l-4.7-4.6
	c-0.8-0.8-2-0.8-2.8,0L9.6,31z"/>
                                </svg>
                              ) : (
                                <svg fill="#ff0000" xmlns="http://www.w3.org/2000/svg"
                                  width="14" height="14" viewBox="0 0 52 52" enable-background="new 0 0 52 52">
                                  <path d="M41.4,21c0.8-0.8,0.8-1.9,0-2.7l-15-14.7c-0.8-0.8-2-0.8-2.8,0L8.6,18.3c-0.8,0.8-0.8,1.9,0,2.7l2.8,2.7
	c0.8,0.8,2,0.8,2.8,0l4.7-4.6c0.8-0.8,2.2-0.2,2.2,0.9v27c0,1,0.9,2,2,2h4c1.1,0,2-1.1,2-2V20c0-1.2,1.4-1.7,2.2-0.9l4.7,4.6
	c0.8,0.8,2,0.8,2.8,0L41.4,21z"/>
                                </svg>
                              )}
                              <span>{formatDateTime(tx.createdAt)}</span>
                            </div>
                            {formatMoney(tx.amount, tx.currency)} - {tx.source}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="muted">{t("noTransactions")}</div>
                    )}
                  </div>

                  <div className="ledger-group">
                    <h4>{t("pointsLedger")}</h4>
                    {selected.pointTx.length > 0 ? (
                      <ul className="list">
                        {selected.pointTx?.map((tx, idx) => (
                          <li key={idx} className="listCenterItems">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                              {tx.type === "EARN" ? (
                                <svg fill="#009933" width="14" height="14" viewBox="-3 0 19 19" xmlns="http://www.w3.org/2000/svg"><path d="M12.711 9.182a1.03 1.03 0 0 1-1.03 1.03H7.53v4.152a1.03 1.03 0 0 1-2.058 0v-4.152H1.318a1.03 1.03 0 1 1 0-2.059h4.153V4.001a1.03 1.03 0 0 1 2.058 0v4.152h4.153a1.03 1.03 0 0 1 1.029 1.03z" /></svg>
                              ) : (
                                <svg fill="#ff0000" width="14" height="14" viewBox="0 0 24 24" version="1.2" baseProfile="tiny" xmlns="http://www.w3.org/2000/svg"><path d="M18 11h-12c-1.104 0-2 .896-2 2s.896 2 2 2h12c1.104 0 2-.896 2-2s-.896-2-2-2z" /></svg>
                              )}
                              <span>{formatDateTime(tx.createdAt)}</span>
                            </div>
                            {tx.points} pts
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="muted">{t("noPoints")}</div>
                    )}
                  </div>
                </div>
              )}

              {canViewUserBranches && activeDetailTab === "branches" && (
                <div>
                  <div className="permissions-grid">
                    {assignableBranches.length === 0 ? (
                      <div className="muted">{t("noBranches")}</div>
                    ) : (
                      assignableBranches.map((branch) => (
                        <label className="permission-item" key={branch._id}>
                          <input
                            type="checkbox"
                            checked={branchDraft.includes(branch._id)}
                            onChange={() =>
                              setBranchDraft((prev) =>
                                prev.includes(branch._id)
                                  ? prev.filter((item) => item !== branch._id)
                                  : [...prev, branch._id]
                              )
                            }
                            disabled={!canManageUserBranches}
                          />
                          <span>{branch.name}</span>
                        </label>
                      ))
                    )}
                  </div>
                  {branchError && <div className="error">{branchError}</div>}
                  {branchSuccess && <div className="success">{branchSuccess}</div>}
                </div>
              )}

              {canViewUserPermissions && selectedSupportsPermissions && activeDetailTab === "permissions" && (
                <div>
                  <div className="permissions-grid gridcol">
                    {PERMISSION_GROUPS.map((group) => (
                      <div className="permissions-group" key={group.key}>
                        <div className="permissions-title">{t(group.labelKey)}</div>
                        {group.permissions.map((permission) => (
                          <label className="permission-item" key={permission.key}>
                            <input
                              type="checkbox"
                              checked={permissionsDraft.includes(permission.key)}
                              onChange={() => togglePermission(permission.key)}
                              disabled={!canManageUserPermissions || (permission.key === "audit:view" && !canEditAuditPermission)}
                            />
                            <span>{t(permission.labelKey)}</span>
                          </label>
                        ))}
                      </div>
                    ))}
                  </div>
                  {permissionsError && <div className="error">{permissionsError}</div>}
                  {permissionsSuccess && <div className="success">{permissionsSuccess}</div>}
                </div>
              )}
            </div>

            {canViewUserAbout && canManageUserAbout && activeDetailTab === "about" && (
              <div className="modal-actions">
                <button className="primary" type="button" onClick={saveUserDetails} disabled={editSaving}>
                  {editSaving ? t("saving") : t("saveUser") ?? "Save user"}
                </button>
                <button className="ghost-btn danger" type="button" onClick={removeUser} disabled={deleteSaving}>
                  {deleteSaving ? t("deleting") : t("deleteUser") ?? "Delete user"}
                </button>
              </div>
            )}

            {canViewUserBranches && canManageUserBranches && activeDetailTab === "branches" && (
              <div className="modal-actions">
                <button
                  className="primary"
                  type="button"
                  onClick={saveBranches}
                  disabled={branchSaving}
                >
                  {branchSaving ? t("saving") : (t("saveBranches") || "Save branches")}
                </button>
              </div>
            )}

            {canViewUserPermissions && selectedSupportsPermissions && activeDetailTab === "permissions" && canManageUserPermissions && (
              <div className="modal-actions">
                <button
                  className="primary"
                  type="button"
                  onClick={savePermissions}
                  disabled={permissionsSaving}
                >
                  {permissionsSaving ? t("saving") : t("savePermissions")}
                </button>
              </div>
            )}

          </ModalSurface>
        </div>
      )}

      {showCreateModal && canOpenCreateUser && (
        <div className="modal-backdrop" onClick={closeCreateModal}>
          <ModalSurface className="modal user-details-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header" style={{ paddingBottom: 0 }}>
              <div className="modal-title">{t("newUser")}</div>
              <button className="ghost-btn" type="button" onClick={closeCreateModal}>
                {t("close")}
              </button>
            </div>

            <div className="tab-row">
              <button
                className={`tab-btn ${activeCreateTab === "about" ? "active" : ""}`}
                type="button"
                onClick={() => setActiveCreateTab("about")}
              >
                {t("about")}
              </button>
              {canViewUserBranches && (
                <button
                  className={`tab-btn ${activeCreateTab === "branches" ? "active" : ""}`}
                  type="button"
                  onClick={() => setActiveCreateTab("branches")}
                >
                  {t("branches")}
                </button>
              )}
              {canViewUserPermissions && createRoleSupportsPermissions && (
                <button
                  className={`tab-btn ${activeCreateTab === "permissions" ? "active" : ""}`}
                  type="button"
                  onClick={() => setActiveCreateTab("permissions")}
                >
                  {t("permissions")}
                </button>
              )}
            </div>

            {!createdSetupLink && <div className="user-details-tab-panel">
              {activeCreateTab === "about" && (
                <div className="form">
                  <label>
                    {t("name")}
                    <input value={createDraft.name} onChange={(e) => setCreateDraft({ ...createDraft, name: e.target.value })} />
                  </label>
                  <label>
                    {t("email")}
                    <input
                      type="email"
                      value={createDraft.email}
                      onChange={(e) => setCreateDraft({ ...createDraft, email: e.target.value })}
                    />
                  </label>

                  <label>
                    {t("phone")}
                    <input
                      value={createDraft.phone}
                      onChange={(e) => setCreateDraft({ ...createDraft, phone: e.target.value })}
                    />
                  </label>
                  <label>
                    {t("role")}
                    <select value={createDraft.role} onChange={(e) => setCreateDraft({ ...createDraft, role: e.target.value })}>
                      {createRoleOptions.map((role) => (
                        <option value={role} key={role}>{t(`role.${role}`) || role}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {t("passwordSetupHint") ?? "The user will set a password on first login."}
                    </div>
                  </label>
                </div>
              )}

              {canViewUserBranches && activeCreateTab === "branches" && (
                <>
                  <h4>{t("branches")}</h4>
                  <div className="permissions-grid">
                    {assignableBranches.length === 0 ? (
                      <div className="muted">{t("noBranches")}</div>
                    ) : (
                      assignableBranches.map((branch) => (
                        <label className="permission-item" key={branch._id}>
                          <input
                            type="checkbox"
                            checked={createDraft.branchIds.includes(branch._id)}
                            onChange={() => toggleCreateBranch(branch._id)}
                            disabled={!canManageUserBranches}
                          />
                          <span>{branch.name}</span>
                        </label>
                      ))
                    )}
                  </div>
                </>
              )}

              {canViewUserPermissions && createRoleSupportsPermissions && activeCreateTab === "permissions" && (
                <>
                  <h4>{t("permissions")}</h4>
                  <div className="permissions-grid gridcol">
                    {PERMISSION_GROUPS.map((group) => (
                      <div className="permissions-group" key={group.key}>
                        <div className="permissions-title">{t(group.labelKey)}</div>
                        {group.permissions.map((permission) => (
                          <label className="permission-item" key={permission.key}>
                            <input
                              type="checkbox"
                              checked={createDraft.permissions.includes(permission.key)}
                              onChange={() => toggleCreatePermission(permission.key)}
                              disabled={!canManageUserPermissions || (permission.key === "audit:view" && !canCreateAuditPermission)}
                            />
                            <span>{t(permission.labelKey)}</span>
                          </label>
                        ))}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>}

            {createError && <div className="error">{createError}</div>}

            {createdSetupLink && (
              <div className="ledger-group" style={{ margin: 12 }}>
                <h4>{t("passwordSetupLink")}</h4>
                <div className="muted" style={{ marginBottom: 8 }}>
                  {t("passwordSetupLinkHint") || "Send this one-time link to the user. It expires in 7 days."}
                </div>
                <input className="filter-input" style={{width:'100%'}} value={createdSetupLink} readOnly />
                <div className="modal-actions">
                  <button
                    className="ghost-btn"
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(createdSetupLink)}
                  >
                    {t("copy") || "Copy"}
                  </button>
                </div>
              </div>
            )}

            <div className="modal-actions">
              <button className="ghost-btn" type="button" onClick={closeCreateModal} disabled={createSaving}>
                {createdSetupLink ? t("close") : t("cancel")}
              </button>
              {!createdSetupLink && (
                <button className="primary" type="button" onClick={submitCreateUser} disabled={createSaving}>
                  {createSaving ? t("saving") : t("createUser")}
                </button>
              )}
            </div>
          </ModalSurface>
        </div>
      )}
    </div>
  );
};

export default UsersPage;
