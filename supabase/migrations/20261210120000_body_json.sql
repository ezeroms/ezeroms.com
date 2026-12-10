-- 本文エディタの正本を Tiptap の JSON にする。
-- body_html（公開用）は保存時に JSON から作る。body_md は互換のため当面残す。
alter table public.diary
  add column if not exists body_json jsonb;

alter table public."column"
  add column if not exists body_json jsonb;

comment on column public.diary.body_json is 'Editor source (Tiptap JSON). body_html is rendered from it on save.';
comment on column public."column".body_json is 'Editor source (Tiptap JSON). body_html is rendered from it on save.';
