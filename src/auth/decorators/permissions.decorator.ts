import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';

/**
 * Decorator to specify required permissions for a route or controller
 * @param permissions Array of permission keys required
 */
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/**
 * Common permission constants organized by module
 */
export const PERMISSIONS = {
  // Business management
  BUSINESS: {
    VIEW: 'business.view',
    UPDATE: 'business.update',
    DELETE: 'business.delete',
  },

  // Items management
  ITEMS: {
    VIEW: 'items.view',
    CREATE: 'items.create',
    UPDATE: 'items.update',
    DELETE: 'items.delete',
    READ: 'items.view', // Alias for backward compatibility
  },

  // Inventory management
  INVENTORY: {
    VIEW: 'inventory.view',
    MANAGE: 'inventory.manage',
    ADJUST: 'inventory.adjust',
  },

  // Orders management
  ORDERS: {
    VIEW: 'orders.view',
    CREATE: 'orders.create',
    UPDATE: 'orders.update',
    DELETE: 'orders.delete',
    MANAGE: 'orders.manage',
    READ: 'orders.view', // Alias for backward compatibility
  },

  // Customers management
  CUSTOMERS: {
    VIEW: 'customers.view',
    CREATE: 'customers.create',
    UPDATE: 'customers.update',
    DELETE: 'customers.delete',
  },

  // Invoices management
  INVOICES: {
    VIEW: 'invoices.view',
    CREATE: 'invoices.create',
    UPDATE: 'invoices.update',
    DELETE: 'invoices.delete',
    SEND: 'invoices.send',
    VOID: 'invoices.void',
  },

  // Payments management
  PAYMENTS: {
    VIEW: 'payments.view',
    CREATE: 'payments.create',
    MANAGE: 'payments.manage',
    REFUND: 'payments.refund',
  },

  // Expenses management
  EXPENSES: {
    VIEW: 'expenses.view',
    CREATE: 'expenses.create',
    UPDATE: 'expenses.update',
    DELETE: 'expenses.delete',
    APPROVE: 'expenses.approve',
  },

  // Reports
  REPORTS: {
    VIEW: 'reports.view',
    EXPORT: 'reports.export',
  },

  // Settings
  SETTINGS: {
    VIEW: 'settings.view',
    UPDATE: 'settings.update',
  },

  // Users and roles
  USERS: {
    VIEW: 'users.view',
    INVITE: 'users.invite',
    MANAGE: 'users.manage',
  },

  ROLES: {
    VIEW: 'roles.view',
    MANAGE: 'roles.manage',
  },

  // Audit trail
  AUDIT: {
    VIEW: 'audit.view',
  },
} as const;

/**
 * Flat, de-duplicated list of every permission key the system knows about.
 * This is the catalog seeded into the `permissions` table at boot.
 */
export const ALL_PERMISSIONS: string[] = [
  ...new Set(
    Object.values(PERMISSIONS).flatMap((group) =>
      Object.values(group as Record<string, string>),
    ),
  ),
].sort();

/**
 * System roles created for every business when it is activated.
 * Owners do not need a role: they implicitly hold every permission.
 */
export const DEFAULT_ROLES: Array<{
  name: string;
  description: string;
  permissions: string[];
}> = [
  {
    name: 'Manager',
    description: 'Runs day-to-day operations. Everything except roles.',
    permissions: ALL_PERMISSIONS.filter(
      (p) => !p.startsWith('roles.') && p !== PERMISSIONS.BUSINESS.DELETE,
    ),
  },
  {
    name: 'Cashier',
    description: 'Takes orders and records payments at the counter.',
    permissions: [
      PERMISSIONS.ITEMS.VIEW,
      PERMISSIONS.INVENTORY.VIEW,
      PERMISSIONS.ORDERS.VIEW,
      PERMISSIONS.ORDERS.CREATE,
      PERMISSIONS.CUSTOMERS.VIEW,
      PERMISSIONS.CUSTOMERS.CREATE,
      PERMISSIONS.INVOICES.VIEW,
      PERMISSIONS.INVOICES.SEND,
      PERMISSIONS.PAYMENTS.VIEW,
      PERMISSIONS.PAYMENTS.CREATE,
    ],
  },
  {
    name: 'Storekeeper',
    description: 'Manages items, stock and reservations.',
    permissions: [
      PERMISSIONS.ITEMS.VIEW,
      PERMISSIONS.ITEMS.CREATE,
      PERMISSIONS.ITEMS.UPDATE,
      PERMISSIONS.INVENTORY.VIEW,
      PERMISSIONS.INVENTORY.MANAGE,
      PERMISSIONS.INVENTORY.ADJUST,
      PERMISSIONS.ORDERS.VIEW,
      PERMISSIONS.ORDERS.UPDATE,
    ],
  },
  {
    name: 'Accountant',
    description: 'Handles invoices, payments, expenses and reports.',
    permissions: [
      PERMISSIONS.ORDERS.VIEW,
      PERMISSIONS.CUSTOMERS.VIEW,
      ...Object.values(PERMISSIONS.INVOICES),
      ...Object.values(PERMISSIONS.PAYMENTS),
      ...Object.values(PERMISSIONS.EXPENSES),
      ...Object.values(PERMISSIONS.REPORTS),
      PERMISSIONS.AUDIT.VIEW,
    ],
  },
];

/**
 * Map a permission key ("orders.create") to its catalog category ("orders").
 */
export function permissionCategoryOf(key: string): string {
  return key.split('.')[0];
}
