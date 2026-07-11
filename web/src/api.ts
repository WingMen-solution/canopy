const TOKEN_KEY = "canopy_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? res.statusText);
  return data as T;
}

// --- shared response shapes ---

export interface UserLite {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface Me extends UserLite {
  email: string;
  inviteCode: string;
  pointsBalance: number;
  parent: UserLite | null;
  children: UserLite[];
}

export interface TreeNode extends UserLite {
  pointsFlowedToMe: number;
  children: TreeNode[];
}

export interface Post {
  id: string;
  body: string;
  likes: number;
  createdAt: string;
  author: UserLite;
  likedByMe: boolean;
  commentCount: number;
  featured: boolean;
}

export interface Comment {
  id: string;
  body: string;
  createdAt: string;
  author: UserLite;
}

export interface Badges {
  connections: number;
  switches: number;
}

export interface SwitchReq {
  id: string;
  status: string;
  myRole: "child" | "current_parent" | "new_parent";
  child: UserLite;
  currentParent: UserLite | null;
  newParent: UserLite;
  createdAt: string;
}

export interface LedgerTx {
  id: string;
  pointsEarned: number;
  depthFromSource: number;
  createdAt: string;
  action: { label: string; actionKey: string } | null;
  source: { id: string; name: string } | null;
}

export interface StoreItem {
  id: string;
  name: string;
  description: string;
  pointCost: number;
  itemType: string;
  stock: number | null;
}
