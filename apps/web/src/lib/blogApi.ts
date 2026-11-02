import type { BlogPost } from "@leaklens/shared";

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:3001").replace(/\/+$/, "");

export interface GetBlogWeeksResponse {
  weeks: {
    weekStart: string;
    formattedWeek: string;
    postCount: number;
  }[];
}

export interface GetBlogWeekResponse {
  weekStart: string;
  formattedWeek: string;
  posts: BlogPost[];
}

export interface GetBlogPostResponse {
  post: BlogPost;
}

export async function fetchBlogWeeks(): Promise<GetBlogWeeksResponse> {
  const res = await fetch(`${API_BASE}/api/blog/weeks`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Failed to load blog archives (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchBlogWeek(weekStart: string): Promise<GetBlogWeekResponse> {
  const res = await fetch(`${API_BASE}/api/blog/weeks/${encodeURIComponent(weekStart)}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Failed to load posts for week ${weekStart} (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchBlogPost(slug: string): Promise<GetBlogPostResponse> {
  const res = await fetch(`${API_BASE}/api/blog/posts/${encodeURIComponent(slug)}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Blog post not found (HTTP ${res.status})`);
  }
  return res.json();
}

export function formatSourceDate(dateInput: Date | string | number | null | undefined): string {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

