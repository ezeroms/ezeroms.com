import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** 管理画面のホームは日記（タスクや人の管理は ezeroms.studio に移した） */
export default function AdminIndexPage() {
  redirect("/admin/diary/");
}
