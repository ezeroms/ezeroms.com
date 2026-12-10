"use client";

import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from "@tiptap/react";
import { BodyVideo } from "@/lib/editor/extensions";

function AdminRichTextVideoView({ node }: ReactNodeViewProps) {
  const src = node.attrs.src ?? "";
  return (
    <NodeViewWrapper className="my-3" data-drag-handle>
      <video
        src={src}
        controls
        playsInline
        preload="metadata"
        className="max-h-80 w-full rounded-md bg-black"
      />
    </NodeViewWrapper>
  );
}

/** 動画ブロック（スキーマは共通の BodyVideo）。プレビュー付きのビューを足す。 */
export const EditorVideo = BodyVideo.extend({
  addNodeView() {
    return ReactNodeViewRenderer(AdminRichTextVideoView);
  },
});
