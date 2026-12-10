"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
  type JSONContent,
} from "@tiptap/react";
import Placeholder from "@tiptap/extension-placeholder";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Film,
  ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  PanelTop,
  Quote,
  SquareCode,
  Strikethrough,
} from "lucide-react";
import { AdminRichTextLinkModal } from "@/components/admin/AdminRichTextLinkModal";
import { EditorImage } from "@/components/admin/AdminRichTextImage";
import { EditorVideo } from "@/components/admin/AdminRichTextVideo";
import { EditorLinkCard } from "@/components/admin/AdminRichTextLinkCard";
import { BlockDragHandle } from "@/components/admin/editor/BlockDragHandle";
import { SlashCommand } from "@/components/admin/editor/SlashCommand";
import { BlockMoveKeymap } from "@/lib/editor/block-move";
import { bodyExtensions } from "@/lib/editor/extensions";
import { normalizeHttpUrl } from "@/lib/editor/link-card";
import {
  insertLinkCardHere,
  insertYoutubeHere,
  pasteUrlAsLinkCard,
} from "@/lib/editor/paste-link-card";
import { isVideoFile } from "@/lib/media/body-video";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  editorHtmlToMarkdown,
  markdownToEditorHtml,
} from "@/lib/admin/rich-text";
import { proseBodyListClass } from "@/lib/site/prose-styles";

/**
 * TipTap ドキュメント上で、画像の直前の空段落だけ削除する。
 * （直後の空段落はカーソル置き場として残す）
 */
function pruneEmptyParagraphsBeforeImages(editor: Editor): number {
  const ranges: { from: number; to: number }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== "paragraph" || node.content.size > 0) return;
    const $pos = editor.state.doc.resolve(pos);
    const index = $pos.index($pos.depth);
    const parent = $pos.node($pos.depth);
    const next =
      index < parent.childCount - 1 ? parent.child(index + 1) : null;
    if (next?.type.name === "image" || next?.type.name === "video") {
      ranges.push({ from: pos, to: pos + node.nodeSize });
    }
  });
  if (!ranges.length) return 0;
  let { tr } = editor.state;
  for (let i = ranges.length - 1; i >= 0; i--) {
    const range = ranges[i]!;
    tr = tr.delete(range.from, range.to);
  }
  editor.view.dispatch(tr);
  return ranges.length;
}

type Props = {
  id?: string;
  value: string;
  onChange: (markdown: string) => void;
  /**
   * 保存済みの本文 JSON。指定があれば value（Markdown）ではなくこれで開く。
   * value は変更検知用に引き続き使う。
   */
  initialJson?: JSONContent | null;
  /** ブロック編集（「/」メニュー・ドラッグ移動・URL 貼り付けでリンクカード） */
  blocks?: boolean;
  /** エディタを作った直後の Markdown（変更検知の基準をそろえる用） */
  onReady?: (markdown: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  minHeightClassName?: string;
  /** 指定時にツールバー／ペースト／ドロップで本文画像を挿入できる */
  onUploadImage?: (file: File) => Promise<string | null>;
  /** 画像と同じアップロード先に動画も置ける */
  allowVideo?: boolean;
  /**
   * document: ツールバーを上部ヘッダーに固定し、beforeContent と本文を
   * まとめてスクロールする（Docs 集中モード向け）
   */
  variant?: "default" | "document";
  /** ツールバー右端（集中モードの最小化など） */
  toolbarEnd?: ReactNode;
  /** スクロール領域内・本文の直前（タイトルなど） */
  beforeContent?: ReactNode;
  /** variant="document" のスクロール内ラッパー */
  scrollInnerClassName?: string;
};

export type AdminRichTextEditorHandle = {
  getMarkdown: () => string;
  /** エディタの本文 JSON（まだ作られていなければ null） */
  getJSON: () => JSONContent | null;
};

function ToolbarButton({
  onClick,
  active,
  disabled,
  label,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  label: string;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        "h-8 w-8 shrink-0",
        active && "bg-accent text-accent-foreground",
      )}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

type ToolbarState = {
  isBold: boolean;
  isItalic: boolean;
  isStrike: boolean;
  isLink: boolean;
  isCode: boolean;
  isCodeBlock: boolean;
  isH1: boolean;
  isH2: boolean;
  isH3: boolean;
  isBulletList: boolean;
  isOrderedList: boolean;
  isBlockquote: boolean;
  align: "left" | "center" | "right";
  linkHref: string;
};

const emptyToolbar: ToolbarState = {
  isBold: false,
  isItalic: false,
  isStrike: false,
  isLink: false,
  isCode: false,
  isCodeBlock: false,
  isH1: false,
  isH2: false,
  isH3: false,
  isBulletList: false,
  isOrderedList: false,
  isBlockquote: false,
  align: "left",
  linkHref: "",
};

function readToolbarState(editor: Editor | null): ToolbarState {
  if (!editor) return emptyToolbar;
  return {
    isBold: editor.isActive("bold"),
    isItalic: editor.isActive("italic"),
    isStrike: editor.isActive("strike"),
    isLink: editor.isActive("link"),
    isCode: editor.isActive("code"),
    isCodeBlock: editor.isActive("codeBlock"),
    isH1: editor.isActive("heading", { level: 1 }),
    isH2: editor.isActive("heading", { level: 2 }),
    isH3: editor.isActive("heading", { level: 3 }),
    isBulletList: editor.isActive("bulletList"),
    isOrderedList: editor.isActive("orderedList"),
    isBlockquote: editor.isActive("blockquote"),
    align: editor.isActive({ textAlign: "center" })
      ? "center"
      : editor.isActive({ textAlign: "right" })
        ? "right"
        : "left",
    linkHref: (editor.getAttributes("link").href as string | undefined) ?? "",
  };
}

export const AdminRichTextEditor = forwardRef<AdminRichTextEditorHandle, Props>(
  function AdminRichTextEditor(
    {
      id,
      value,
      onChange,
      initialJson,
      blocks = false,
      onReady,
      disabled = false,
      placeholder = "紹介文を入力…",
      className,
      minHeightClassName = "min-h-[180px]",
      onUploadImage,
      allowVideo = false,
      variant = "default",
      toolbarEnd,
      beforeContent,
      scrollInnerClassName,
    },
    ref,
  ) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const blocksContainerRef = useRef<HTMLDivElement>(null);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const [uploadingImage, setUploadingImage] = useState(false);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkModalHref, setLinkModalHref] = useState("");
  const uploadRef = useRef(onUploadImage);
  uploadRef.current = onUploadImage;
  const allowVideoRef = useRef(allowVideo);
  allowVideoRef.current = allowVideo;
  const editorRef = useRef<Editor | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const lastEmittedRef = useRef(value);
  /** setContent 後の prune で onChange が走り外部 value と戦うのを防ぐ */
  const suppressOnChangeRef = useRef(false);

  function emitMarkdown(ed: Editor) {
    const markdown = editorHtmlToMarkdown(ed.getHTML());
    lastEmittedRef.current = markdown;
    onChangeRef.current(markdown);
    return markdown;
  }

  async function insertUploadedImages(files: File[]) {
    const upload = uploadRef.current;
    const ed = editorRef.current;
    if (!upload || !ed || !files.length) return;
    setUploadingImage(true);
    try {
      for (const file of files) {
        const url = await upload(file);
        if (!url) continue;
        if (isVideoFile(file)) {
          ed.chain()
            .focus()
            .insertContent({ type: "video", attrs: { src: url } })
            .run();
        } else {
          ed.chain().focus().setImage({ src: url }).run();
        }
      }
      pruneEmptyParagraphsBeforeImages(ed);
      emitMarkdown(ed);
    } finally {
      setUploadingImage(false);
    }
  }

  const editor = useEditor({
    immediatelyRender: false,
    extensions: bodyExtensions({
      image: EditorImage,
      video: EditorVideo,
      linkCard: EditorLinkCard,
      extra: [
        Placeholder.configure({
          placeholder,
          // カーソル位置以外の空行にも is-empty を付け、余白調整 CSS を効かせる
          showOnlyCurrent: false,
        }),
        ...(blocks
          ? [
              SlashCommand.configure({
                onPickMedia: onUploadImage
                  ? () => imageInputRef.current?.click()
                  : undefined,
                onRequestLinkCard: () => requestLinkCard(),
                onRequestYoutube: () => requestYoutube(),
              }),
              BlockMoveKeymap,
            ]
          : []),
      ],
    }),
    content: initialJson ?? markdownToEditorHtml(value),
    editable: !disabled,
    editorProps: {
      attributes: {
        id: id ?? "",
        // 日本語の文章に Firefox などのスペルチェックが赤い波線を大量に出すので切る
        spellcheck: "false",
        class: cn(
          "prose-body prose prose-sm max-w-none text-sm leading-relaxed text-foreground outline-none",
          variant === "document" ? "px-0 py-1" : "px-3 py-2",
          // ブロックのドラッグハンドルを置く余白
          blocks && "!pl-8",
          // 公開側 .prose-body と同じリスト（UA の 40px インデントを打ち消す）
          proseBodyListClass,
          "[&_ul]:ps-0 [&_ol]:ps-0 [&_ul]:ml-0 [&_ol]:ml-0 [&_ul]:list-none [&_ol]:list-none",
          "[&_li]:relative [&_li]:my-2 [&_li]:pl-[1.25em]",
          // 公開側 notesBody と同じく隣接段落マージン方式（空行の二重余白を避ける）
          "[&_p]:m-0 [&_p+p]:mt-2 [&_blockquote]:my-2",
          "[&_h1]:mb-2 [&_h1]:mt-3 [&_h1]:text-lg [&_h1]:font-semibold",
          "[&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold",
          "[&_h3]:mb-2 [&_h3]:mt-3 [&_h3]:text-sm [&_h3]:font-bold",
          "[&_blockquote]:mx-0 [&_blockquote]:border-0 [&_blockquote]:border-l-[3px] [&_blockquote]:border-solid [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-muted-foreground",
          "[&_hr]:my-4 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-border",
          "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.9em]",
          "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:font-mono [&_pre]:text-xs",
          "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
          "[&_img]:my-3 [&_img]:max-h-80 [&_img]:w-auto [&_img]:rounded-md",
          "[&_figure.rt-figure]:my-3 [&_figure.rt-figure_img]:my-0",
          // ブログ本文と同じ muted 色。下線なし（admin-root a の inherit を打ち消す）
          "[&_a]:!text-muted-foreground [&_a]:!no-underline hover:[&_a]:!text-foreground",
          "[&_p.is-editor-empty:first-child::before]:pointer-events-none [&_p.is-editor-empty:first-child::before]:float-left [&_p.is-editor-empty:first-child::before]:h-0 [&_p.is-editor-empty:first-child::before]:text-muted-foreground [&_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
          minHeightClassName,
        ),
      },
      handlePaste(_view, event) {
        if (!event.clipboardData) return false;
        const ed = editorRef.current;
        if (
          blocksRef.current &&
          ed &&
          !event.clipboardData.files.length &&
          pasteUrlAsLinkCard(ed, event.clipboardData.getData("text/plain"))
        ) {
          event.preventDefault();
          return true;
        }
        if (!uploadRef.current) return false;
        const files = Array.from(event.clipboardData.files).filter(
          (f) =>
            f.type.startsWith("image/") ||
            (allowVideoRef.current && isVideoFile(f)),
        );
        if (!files.length) return false;
        event.preventDefault();
        void insertUploadedImages(files);
        return true;
      },
      handleDrop(_view, event) {
        if (!uploadRef.current || !event.dataTransfer) return false;
        const files = Array.from(event.dataTransfer.files).filter(
          (f) =>
            f.type.startsWith("image/") ||
            (allowVideoRef.current && isVideoFile(f)),
        );
        if (!files.length) return false;
        event.preventDefault();
        void insertUploadedImages(files);
        return true;
      },
    },
    onCreate: ({ editor: ed }) => {
      onReadyRef.current?.(editorHtmlToMarkdown(ed.getHTML()));
    },
    onUpdate: ({ editor: ed }) => {
      if (suppressOnChangeRef.current) return;
      emitMarkdown(ed);
    },
    onBlur: ({ editor: ed }) => {
      if (suppressOnChangeRef.current) return;
      emitMarkdown(ed);
    },
  });

  editorRef.current = editor;

  useImperativeHandle(ref, () => ({
    getMarkdown: () => {
      const ed = editorRef.current;
      if (!ed) return lastEmittedRef.current;
      return editorHtmlToMarkdown(ed.getHTML());
    },
    getJSON: () => editorRef.current?.getJSON() ?? null,
  }));

  const toolbar = useEditorState({
    editor,
    selector: ({ editor: ed }) => readToolbarState(ed),
  }) ?? emptyToolbar;

  useEffect(() => {
    if (!editor) return;
    // 画像アップロード中に false にすると blur し、親の古い value で本文が戻ることがある
    editor.setEditable(!disabled, false);
  }, [disabled, editor]);

  useEffect(() => {
    if (!editor) return;
    suppressOnChangeRef.current = true;
    pruneEmptyParagraphsBeforeImages(editor);
    suppressOnChangeRef.current = false;
  }, [editor]);

  // 親から来た本当の外部更新だけ反映する。
  // isFocused で弾くと、画像挿入後の blur / 保存クリックで古い value に巻き戻る。
  useEffect(() => {
    if (!editor) return;
    if (value === lastEmittedRef.current) return;
    const current = editorHtmlToMarkdown(editor.getHTML());
    if (current === value || current === value.trim()) {
      lastEmittedRef.current = value;
      return;
    }
    // 親の state が追いついていないときは上書きしない
    if (current === lastEmittedRef.current) return;
    editor.commands.setContent(markdownToEditorHtml(value), {
      emitUpdate: false,
    });
    lastEmittedRef.current = value;
    // setContent 後も TipTap が画像前に空段落を差し込むことがある
    suppressOnChangeRef.current = true;
    pruneEmptyParagraphsBeforeImages(editor);
    suppressOnChangeRef.current = false;
  }, [editor, value]);

  useEffect(() => {
    if (!editor) return;
    const el = editor.view.dom;
    const documentMode = variant === "document";
    el.classList.toggle("px-3", !documentMode);
    el.classList.toggle("py-2", !documentMode);
    el.classList.toggle("px-0", documentMode);
    el.classList.toggle("py-1", documentMode);
  }, [editor, variant]);

  function openLinkModal() {
    if (!editor) return;
    setLinkModalHref(toolbar.linkHref);
    setLinkModalOpen(true);
  }

  function applyLink(href: string) {
    if (!editor) return;
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    setLinkModalOpen(false);
  }

  function removeLink() {
    if (!editor) return;
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    setLinkModalOpen(false);
  }

  /** URL を聞いてリンクカードを入れる */
  function requestLinkCard() {
    const ed = editorRef.current;
    if (!ed) return;
    const raw = window.prompt("リンクカードにする URL");
    if (raw == null) return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const url = normalizeHttpUrl(
      /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`,
    );
    if (!url) {
      window.alert("http(s) の URL を入力してください");
      return;
    }
    insertLinkCardHere(ed, url);
  }

  /** YouTube の URL を聞いて埋め込みを入れる */
  function requestYoutube() {
    const ed = editorRef.current;
    if (!ed) return;
    const raw = window.prompt("YouTube の URL");
    if (raw == null || !raw.trim()) return;
    if (!insertYoutubeHere(ed, raw)) {
      window.alert("YouTube の動画の URL を入力してください");
    }
  }

  function toggleCodeBlock() {
    if (!editor) return;
    if (editor.isActive("codeBlock")) {
      editor.chain().focus().toggleCodeBlock().run();
      return;
    }
    const current =
      (editor.getAttributes("codeBlock").language as string | undefined) ?? "";
    const raw = window.prompt(
      "コードの言語（任意: nginx / bash / js / ts / json …）",
      current,
    );
    if (raw === null) return;
    const language = raw.trim().toLowerCase();
    editor
      .chain()
      .focus()
      .toggleCodeBlock(language ? { language } : undefined)
      .run();
  }

  const toolbarDisabled = disabled || !editor || uploadingImage;
  const isDocument = variant === "document";
  const editorBody = blocks ? (
    <div ref={blocksContainerRef} className="admin-rich-text__blocks relative">
      <EditorContent editor={editor} />
      <BlockDragHandle editor={editor} containerRef={blocksContainerRef} />
    </div>
  ) : (
    <EditorContent editor={editor} />
  );

  return (
    <div
      className={cn(
        "admin-rich-text flex h-auto max-h-[min(32rem,55vh)] w-full flex-col items-stretch gap-0 overflow-hidden p-0 text-sm text-foreground shadow-none transition-colors",
        disabled && "opacity-50",
        className,
      )}
    >
      {onUploadImage ? (
        <input
          ref={imageInputRef}
          type="file"
          accept={
            allowVideo
              ? "image/*,.heic,.heif,image/heic,image/heif,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v"
              : "image/*,.heic,.heif,image/heic,image/heif"
          }
          className="sr-only"
          disabled={toolbarDisabled}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void insertUploadedImages(files);
          }}
        />
      ) : null}
      <div
        className={cn(
          "flex shrink-0 items-center gap-1 border-0 bg-card",
          isDocument ? "px-2 py-1 sm:px-3" : "flex-wrap gap-0.5 px-1 py-1",
        )}
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5">
          <ToolbarButton
            label="太字"
            disabled={toolbarDisabled}
            active={toolbar.isBold}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <Bold className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="斜体"
            disabled={toolbarDisabled}
            active={toolbar.isItalic}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <Italic className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="打ち消し"
            disabled={toolbarDisabled}
            active={toolbar.isStrike}
            onClick={() => editor?.chain().focus().toggleStrike().run()}
          >
            <Strikethrough className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="リンク"
            disabled={toolbarDisabled}
            active={toolbar.isLink}
            onClick={openLinkModal}
          >
            <Link2 className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="インラインコード"
            disabled={toolbarDisabled}
            active={toolbar.isCode}
            onClick={() => editor?.chain().focus().toggleCode().run()}
          >
            <Code className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="コードブロック"
            disabled={toolbarDisabled}
            active={toolbar.isCodeBlock}
            onClick={toggleCodeBlock}
          >
            <SquareCode className="h-4 w-4" />
          </ToolbarButton>
          {onUploadImage ? (
            <ToolbarButton
              label={
                uploadingImage
                  ? "アップロード中"
                  : allowVideo
                    ? "画像・動画を挿入"
                    : "画像を挿入"
              }
              disabled={toolbarDisabled}
              onClick={() => imageInputRef.current?.click()}
            >
              {allowVideo ? (
                <Film className="h-4 w-4" />
              ) : (
                <ImageIcon className="h-4 w-4" />
              )}
            </ToolbarButton>
          ) : null}
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          <ToolbarButton
            label="見出し 1"
            disabled={toolbarDisabled}
            active={toolbar.isH1}
            onClick={() =>
              editor?.chain().focus().toggleHeading({ level: 1 }).run()
            }
          >
            <Heading1 className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="見出し 2"
            disabled={toolbarDisabled}
            active={toolbar.isH2}
            onClick={() =>
              editor?.chain().focus().toggleHeading({ level: 2 }).run()
            }
          >
            <Heading2 className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="見出し 3"
            disabled={toolbarDisabled}
            active={toolbar.isH3}
            onClick={() =>
              editor?.chain().focus().toggleHeading({ level: 3 }).run()
            }
          >
            <Heading3 className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="箇条書き"
            disabled={toolbarDisabled}
            active={toolbar.isBulletList}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            <List className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="番号付きリスト"
            disabled={toolbarDisabled}
            active={toolbar.isOrderedList}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered className="h-4 w-4" />
          </ToolbarButton>
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          <ToolbarButton
            label="左揃え"
            disabled={toolbarDisabled}
            active={toolbar.align === "left"}
            onClick={() => editor?.chain().focus().setTextAlign("left").run()}
          >
            <AlignLeft className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="中央揃え"
            disabled={toolbarDisabled}
            active={toolbar.align === "center"}
            onClick={() => editor?.chain().focus().setTextAlign("center").run()}
          >
            <AlignCenter className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="右揃え"
            disabled={toolbarDisabled}
            active={toolbar.align === "right"}
            onClick={() => editor?.chain().focus().setTextAlign("right").run()}
          >
            <AlignRight className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="引用"
            disabled={toolbarDisabled}
            active={toolbar.isBlockquote}
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
          >
            <Quote className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            label="区切り線"
            disabled={toolbarDisabled}
            onClick={() => editor?.chain().focus().setHorizontalRule().run()}
          >
            <Minus className="h-4 w-4" />
          </ToolbarButton>
          {blocks ? (
            <ToolbarButton
              label="リンクカード"
              disabled={toolbarDisabled}
              onClick={requestLinkCard}
            >
              <PanelTop className="h-4 w-4" />
            </ToolbarButton>
          ) : null}
        </div>
        {toolbarEnd ? (
          <div className="ml-auto flex shrink-0 items-center gap-2 pl-2">
            {toolbarEnd}
          </div>
        ) : null}
      </div>
      <div
        className="admin-rich-text__toolbar-rule"
        aria-hidden
      />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {isDocument ? (
          <div className={scrollInnerClassName}>
            {beforeContent}
            {editorBody}
          </div>
        ) : (
          editorBody
        )}
      </div>
      {uploadingImage ? (
        <p className="m-0 shrink-0 border-t border-border px-3 py-1.5 text-xs text-muted-foreground">
          アップロード中…
        </p>
      ) : null}
      <AdminRichTextLinkModal
        open={linkModalOpen}
        initialHref={linkModalHref}
        onClose={() => setLinkModalOpen(false)}
        onApply={applyLink}
        onRemove={removeLink}
      />
    </div>
  );
  },
);
