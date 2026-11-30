-- Workspace（タスク・ノート・人・イベント・カレンダー連携）を ezeroms.studio に移したので、このサイトの DB から消す。
-- ezeroms.studio の D1 が正本（2026-11-30 に移行・照合済み）。公開サイトのテーブルには触らない。
-- 実行前に Supabase のバックアップがあることを確かめる。取り消せない。
begin;

drop table if exists public.activity_calendar_links cascade;
drop table if exists public.activity_contacts cascade;
drop table if exists public.activities cascade;
drop table if exists public.contact_addresses cascade;
drop table if exists public.contact_employments cascade;
drop table if exists public.contact_links cascade;
drop table if exists public.contact_phones cascade;
drop table if exists public.contacts cascade;
drop table if exists public.item_links cascade;
drop table if exists public.calendar_links cascade;
drop table if exists public.task_work_blocks cascade;
drop table if exists public.tasks cascade;
drop table if exists public.docs cascade;
drop table if exists public.projects cascade;
drop table if exists public.workspace_tags cascade;
drop table if exists public.workspace_tag_groups cascade;
drop table if exists public.activity_log cascade;
drop table if exists public.calendar_preferences cascade;
-- Google カレンダーの OAuth トークン（リフレッシュトークンを含む）
drop table if exists public.google_oauth_tokens cascade;

commit;
