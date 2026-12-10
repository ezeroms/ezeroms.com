/**
 * 本文の YouTube 埋め込み。保存形式は以前からの `[](youtube:ID)`（公開時に埋め込みになる）。
 */
import { parseYoutubeVideoId, youtubeEmbedSrc } from "@/lib/content/clip-meta";

const VIDEO_ID = /^[\w-]{11}$/;

/** `youtube:ID`・各種 YouTube URL・埋め込み URL から動画 ID を取る */
export function youtubeIdFrom(input: string | null | undefined): string | null {
  const value = (input ?? "").trim();
  if (!value) return null;
  if (value.toLowerCase().startsWith("youtube:")) {
    const id = value.slice("youtube:".length);
    return VIDEO_ID.test(id) ? id : null;
  }
  return parseYoutubeVideoId(value);
}

export function isValidYoutubeId(id: unknown): id is string {
  return typeof id === "string" && VIDEO_ID.test(id);
}

export { youtubeEmbedSrc };

export function youtubeThumbnailSrc(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/** 本文 Markdown での書き方 */
export function youtubeShortcode(id: string): string {
  return `[](youtube:${id})`;
}
