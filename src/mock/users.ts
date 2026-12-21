/** モックで操作できるユーザー。表示名は Slack の代わりにこの一覧から返す。 */

export interface MockUser {
  id: string;
  name: string;
  dummy: boolean;
}

/** 画面で切り替えて操作する、決めておいたユーザー。 */
export const FIXED_USERS: readonly MockUser[] = [
  { id: "U_AOI", name: "あおい", dummy: false },
  { id: "U_HARU", name: "はる", dummy: false },
  { id: "U_KAI", name: "かい", dummy: false },
  { id: "U_MIO", name: "みお", dummy: false },
  { id: "U_SORA", name: "そら", dummy: false },
];

const DUMMY_PREFIX = "U_DUMMY_";

export const dummyId = (n: number): string => {
  return `${DUMMY_PREFIX}${String(n).padStart(2, "0")}`;
};

export const isDummy = (userId: string): boolean => {
  return userId.startsWith(DUMMY_PREFIX);
};

export const mockUserName = (userId: string): string => {
  const fixed = FIXED_USERS.find((u) => u.id === userId);
  if (fixed) return fixed.name;
  if (isDummy(userId)) return `ダミー${Number(userId.slice(DUMMY_PREFIX.length))}`;
  return userId;
};
