import "server-only";
import { unstable_cache, updateTag } from "next/cache";
import {
  countDirectory,
  getPublicProfile,
  getPublishedStory,
  getSiteContent,
  latestStories,
  listDirectory,
  type DirectoryFilters,
} from "./queries";
import { FIELD_CATEGORIES } from "./constants";

/**
 * 公開頁面的資料快取（Vercel Data Cache，所有函式實例共用）。
 * 大量訪客同時進站時，首頁、系友園地、系友個人頁不必每次都查資料庫。
 *
 * - 最多 60 秒更新一次；過期時先回舊資料、背景更新
 * - 系友改資料、管理員下架故事等動作要呼叫 refreshPublicData()，讓變更（尤其是「不公開」）立刻生效
 * - 只放公開資料與「登入後可見」兩種版本，用 loggedIn 區分快取；不放任何個人登入狀態
 */
const TAG = "public-data";
const options = { tags: [TAG], revalidate: 60 };

/** 只能在 Server Action 裡呼叫 */
export const refreshPublicData = () => updateTag(TAG);

export const cachedSiteContent = unstable_cache(() => getSiteContent(), ["site-content"], options);
export const cachedLatestStories = unstable_cache((limit: number) => latestStories(limit), ["latest-stories"], options);
export const cachedDirectoryCount = unstable_cache(() => countDirectory(), ["directory-count"], options);

const directory = unstable_cache((f: DirectoryFilters, loggedIn: boolean) => listDirectory(f, loggedIn), ["directory"], options);

/** 關鍵字搜尋與不存在的領域不進快取，避免任意字串塞滿快取 */
export async function cachedDirectory(f: DirectoryFilters, loggedIn: boolean | Promise<boolean>) {
  if (f.q || (f.field && !(FIELD_CATEGORIES as readonly string[]).includes(f.field))) return listDirectory(f, loggedIn);
  return directory(f, await loggedIn);
}

const profile = unstable_cache((id: string, loggedIn: boolean) => getPublicProfile(id, loggedIn), ["public-profile"], options);
const story = unstable_cache((id: string) => getPublishedStory(id), ["published-story"], options);
const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export async function cachedProfile(id: string, loggedIn: boolean) {
  return isId(id) ? profile(id.toLowerCase(), loggedIn) : null;
}

/** 注意：經過快取後 updated_at 是字串，使用時要包 new Date() */
export async function cachedStory(id: string) {
  return isId(id) ? story(id.toLowerCase()) : null;
}
