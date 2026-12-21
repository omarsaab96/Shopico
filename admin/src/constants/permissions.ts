export const PERMISSION_GROUPS = [
  {
    key: "general",
    labelKey: "perm.group.general",
    permissions: [
      { key: "dashboard:view", labelKey: "perm.dashboard.view" },
      { key: "audit:view", labelKey: "perm.audit.view" },
    ],
  },
  {
    key: "catalog",
    labelKey: "perm.group.catalog",
    permissions: [
      { key: "restocks:create", labelKey: "perm.restocks.create" },
      { key: "restocks:view", labelKey: "perm.restocks.view" },
      { key: "restocks:manage", labelKey: "perm.restocks.manage" },
      { key: "products:view", labelKey: "perm.products.view" },
      { key: "products:manage", labelKey: "perm.products.manage" },
      { key: "products:import", labelKey: "perm.products.import" },
      { key: "categories:view", labelKey: "perm.categories.view" },
      { key: "categories:manage", labelKey: "perm.categories.manage" },
    ],
  },
  {
    key: "orders",
    labelKey: "perm.group.orders",
    permissions: [
      { key: "orders:view", labelKey: "perm.orders.view" },
      { key: "orders:update", labelKey: "perm.orders.update" },
      { key: "cash-settlements:view", labelKey: "perm.cashSettlements.view" },
      { key: "cash-settlements:manage", labelKey: "perm.cashSettlements.manage" },
      { key: "wallet:topups:view", labelKey: "perm.wallet.topups.view" },
      { key: "wallet:topups:create", labelKey: "perm.wallet.topups.create" },
      { key: "wallet:manage", labelKey: "perm.wallet.manage" },
    ],
  },
  {
    key: "marketing",
    labelKey: "perm.group.marketing",
    permissions: [
      { key: "banners:view", labelKey: "perm.banners.view" },
      { key: "banners:manage", labelKey: "perm.banners.manage" },
      { key: "announcements:view", labelKey: "perm.announcements.view" },
      { key: "announcements:manage", labelKey: "perm.announcements.manage" },
      { key: "notifications:send", labelKey: "perm.notifications.send" },
      { key: "coupons:view", labelKey: "perm.coupons.view" },
      { key: "coupons:manage", labelKey: "perm.coupons.manage" },
    ],
  },
  {
    key: "users",
    labelKey: "perm.group.users",
    permissions: [
      { key: "users:view", labelKey: "perm.users.view" },
      { key: "users:create", labelKey: "perm.users.create" },
      { key: "users:roles:manager:view", labelKey: "perm.users.roles.manager.view" },
      { key: "users:roles:staff:view", labelKey: "perm.users.roles.staff.view" },
      { key: "users:roles:driver:view", labelKey: "perm.users.roles.driver.view" },
      { key: "users:roles:customer:view", labelKey: "perm.users.roles.customer.view" },
      { key: "users:roles:manager:create", labelKey: "perm.users.roles.manager.create" },
      { key: "users:roles:staff:create", labelKey: "perm.users.roles.staff.create" },
      { key: "users:roles:driver:create", labelKey: "perm.users.roles.driver.create" },
      { key: "users:roles:customer:create", labelKey: "perm.users.roles.customer.create" },
      { key: "users:about:view", labelKey: "perm.users.about.view" },
      { key: "users:about:manage", labelKey: "perm.users.about.manage" },
      { key: "users:ledger:view", labelKey: "perm.users.ledger.view" },
      // { key: "users:ledger:manage", labelKey: "perm.users.ledger.manage" },
      { key: "users:branches:view", labelKey: "perm.users.branches.view" },
      { key: "users:branches:manage", labelKey: "perm.users.branches.manage" },
      { key: "users:permissions:view", labelKey: "perm.users.permissions.view" },
      { key: "users:permissions:manage", labelKey: "perm.users.permissions.manage" },
    ],
  },
  {
    key: "settings",
    labelKey: "perm.group.settings",
    permissions: [
      { key: "settings:view", labelKey: "perm.settings.view" },
      { key: "settings:manage", labelKey: "perm.settings.manage" },
      { key: "currencies:view", labelKey: "perm.currencies.view" },
      { key: "currencies:manage", labelKey: "perm.currencies.manage" },
    ],
  },
  {
    key: "branches",
    labelKey: "perm.group.branches",
    permissions: [
      { key: "branches:view", labelKey: "perm.branches.view" },
      { key: "branches:manage", labelKey: "perm.branches.manage" },
    ],
  },
] as const;

export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((group) =>
  group.permissions.map((permission) => permission.key)
);
