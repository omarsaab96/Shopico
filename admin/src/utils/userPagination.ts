import type { ApiUser } from "../types/api";

export interface UserListPage {
  users: ApiUser[];
  total: number;
  page: number;
  limit: number;
}

export function normalizeUserPage(data: unknown, requestedPage: number, limit: number): UserListPage {
  // Older API deployments return all matching users as an array.
  if (Array.isArray(data)) {
    const total = data.length;
    const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / limit)));
    return { users: data.slice((page - 1) * limit, page * limit), total, page, limit };
  }
  if (data && typeof data === "object") {
    const result = data as UserListPage;
    if (Array.isArray(result.users)
      && Number.isSafeInteger(result.total) && result.total >= 0
      && Number.isSafeInteger(result.page) && result.page >= 1
      && result.limit === limit) {
      return result;
    }
  }
  throw new Error("Invalid users pagination response");
}
