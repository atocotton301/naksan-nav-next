-- 낙산 네비 커뮤니티의 저장 구조. Supabase의 SQL Editor에 통째로 붙여 넣고 Run을 누른다. 여러 번 실행해도 글은 그대로다.
--
-- 표는 talk 안에 두고 바깥에 열지 않는다. 브라우저는 맨 아래의 함수 일곱 개로만 읽고 쓴다.
-- 로그인이 없다. 기기마다 만든 무작위 열쇠의 해시를 글에 적어 두고, 같은 열쇠를 가진 기기만 그 글을 지울 수 있다.
-- 운영자가 글을 지울 때는 SQL Editor에서  delete from talk.posts where id = '글의 id';  를 실행한다. 답글과 공감도 함께 지워진다.

create schema if not exists talk;
revoke all on schema talk from public, anon, authenticated;

/* ───────── 표 ───────── */

create table if not exists talk.posts (
  id text primary key,
  owner text not null,
  room text not null,
  kind text not null,
  course text,
  title text not null,
  body text not null,
  road text,
  extra jsonb,
  nick text not null,
  entry smallint not null,
  -- 트랙을 정하지 않은 1학년의 글이면 비어 있다
  track1 text,
  track2 text,
  at timestamptz not null default now()
);
-- 앞서 이 파일을 실행해 둔 서버도 같은 모양으로 맞춘다
alter table talk.posts add column if not exists extra jsonb;
alter table talk.posts alter column track1 drop not null;
create index if not exists posts_room on talk.posts (room, kind, at desc);
create index if not exists posts_owner on talk.posts (owner);

-- 앱에 들어 있는 예시 글(id가 ex:로 시작)에도 답글과 공감을 달 수 있어서 외래 키를 두지 않는다
create table if not exists talk.replies (
  id text primary key,
  owner text not null,
  post text not null,
  body text not null,
  nick text not null,
  entry smallint not null,
  track1 text,
  track2 text,
  at timestamptz not null default now()
);
alter table talk.replies alter column track1 drop not null;
create index if not exists replies_post on talk.replies (post, at);
create index if not exists replies_owner on talk.replies (owner);

create table if not exists talk.likes (
  post text not null,
  owner text not null,
  primary key (post, owner)
);
create index if not exists likes_owner on talk.likes (owner);

-- 도배를 막으려고 센다. 접속 주소는 알아볼 수 없게 바꿔 적고, 한 시간이 지난 것은 다음에 누가 쓸 때 지운다
create table if not exists talk.hits (who text not null, kind text not null, at timestamptz not null default now());
create index if not exists hits_who on talk.hits (who, kind, at);
create index if not exists hits_at on talk.hits (at);
create table if not exists talk.salt (only_one boolean primary key default true check (only_one), value text not null);
insert into talk.salt (value) values (gen_random_uuid()::text || gen_random_uuid()::text) on conflict do nothing;

alter table talk.posts enable row level security;
alter table talk.replies enable row level security;
alter table talk.likes enable row level security;
alter table talk.hits enable row level security;
alter table talk.salt enable row level security;
revoke all on all tables in schema talk from public, anon, authenticated;

/* ───────── 안에서만 쓰는 함수 ───────── */

create or replace function talk.after_post_delete() returns trigger language plpgsql set search_path = '' as $$
begin
  delete from talk.replies where post = old.id;
  delete from talk.likes where post = old.id;
  return null;
end $$;
create or replace trigger posts_deleted after delete on talk.posts for each row execute function talk.after_post_delete();

/** 기기 열쇠의 해시 */
create or replace function talk.owner_of(p_me text) returns text language plpgsql immutable set search_path = '' as $$
begin
  if p_me is null or p_me !~ '^[0-9a-f]{32}$' then raise exception 'TALK_BAD'; end if;
  return encode(sha256(convert_to(p_me, 'UTF8')), 'hex');
end $$;

/** 앱에 있는 트랙인지. 앱은 모르는 트랙의 글을 보이지 않아서, 받아 두면 보이지 않는 글이 창구의 자리를 채운다 (src/data/majors.ts의 id. npm run check:share가 견준다) */
create or replace function talk.is_track(p_id text) returns boolean language sql immutable set search_path = '' as $$
  select p_id = any (array[
    '영미문화콘텐츠트랙', '영미언어정보트랙', '한국어교육트랙', '역사문화큐레이션트랙', '역사콘텐츠트랙', '지식정보문화트랙', '디지털인문정보학트랙', '동양화전공', '서양화전공',
    '한국무용전공', '현대무용전공', '발레전공', '국제무역트랙', '글로벌비즈니스트랙', '기업·경제분석트랙', '경제금융투자트랙', '공공행정트랙', '법&정책트랙', '부동산트랙',
    '스마트도시·교통계획트랙', '기업경영트랙', '비즈니스애널리틱스트랙', '회계·재무경영트랙', '패션마케팅트랙', '패션디자인트랙', '패션크리에이티브디렉션트랙', '미디어디자인트랙',
    '시각디자인트랙', '영상·애니메이션디자인트랙', 'UX/UI디자인트랙', '인테리어디자인트랙', 'VMD·전시디자인트랙', '게임그래픽디자인트랙', '뷰티디자인매니지먼트학과',
    '모바일소프트웨어트랙', '빅데이터트랙', '디지털콘텐츠·가상현실트랙', '웹공학트랙', '전자트랙', '시스템반도체트랙', '기계시스템디자인트랙', 'AI로봇융합트랙', '산업공학트랙',
    '응용산업데이터공학트랙', '상상력인재학부', '문학문화콘텐츠학과', 'AI응용학과', '융합보안학과', '미래모빌리티학과', '창업트랙', '한국언어문화교육학과', '글로벌K비즈니스학과',
    '영상엔터테인먼트학과', '패션뷰티크리에이션학과', 'SW융합학과', '글로벌벤처창업학과', '융합행정학과', '호텔외식경영학과', '뷰티디자인학과', '비즈니스컨설팅학과',
    'ICT융합디자인학과', 'AI·소프트웨어학과', '뷰티매니지먼트학과(계약학과)', '디지털콘텐츠디자인학과(계약학과)', '인테리어디자인학과(계약학과)', '스마트제조혁신컨설팅학과(계약학과)'
  ]);
$$;

/** 10분 동안 쓴 횟수를 센다. 기기, 같은 접속 주소(교실 하나가 같은 주소일 수 있어 넉넉하다), 전체의 순서로 본다 */
create or replace function talk.count_hit(p_owner text, p_kind text) returns void language plpgsql set search_path = '' as $$
declare
  v_head json := nullif(current_setting('request.headers', true), '')::json;
  -- x-forwarded-for의 앞쪽은 보내는 사람이 지어낼 수 있다. 중간 서버가 적는 cf-connecting-ip를 쓰고 없으면 맨 뒤의 것을 쓴다
  v_ip text := trim(coalesce(v_head ->> 'cf-connecting-ip', split_part(v_head ->> 'x-forwarded-for', ',', -1), ''));
  v_net text;
  v_from timestamptz := now() - interval '10 minutes';
  v_one int := case p_kind when 'post' then 5 when 'reply' then 15 else 60 end;
  v_many int := case p_kind when 'like' then 600 else 100 end;
  v_all int := case p_kind when 'like' then 2000 else 400 end;
begin
  select 'n:' || encode(sha256(convert_to(value || v_ip, 'UTF8')), 'hex') into v_net from talk.salt;
  -- 같은 주소에서 한꺼번에 온 것이 서로를 세지 못하고 모두 지나지 않게 차례로 센다
  perform pg_advisory_xact_lock(hashtextextended(v_net, 0));
  delete from talk.hits where at < now() - interval '1 hour';
  if (select count(*) from talk.hits where who = 'd:' || p_owner and kind = p_kind and at > v_from) >= v_one
    or (select count(*) from talk.hits where who = v_net and kind = p_kind and at > v_from) >= v_many
    or (select count(*) from talk.hits where who like 'd:%' and kind = p_kind and at > v_from) >= v_all
  then raise exception 'TALK_BUSY'; end if;
  insert into talk.hits (who, kind) values ('d:' || p_owner, p_kind), (v_net, p_kind);
end $$;

/** 한 칸의 길이와 글자를 본다. 앱이 이미 다듬어 보내므로 어긋나면 앱 밖에서 온 것이다 */
create or replace function talk.check_text(p_text text, p_max int) returns void language plpgsql set search_path = '' as $$
declare
  t text;
begin
  -- 이모지를 잇거나 꾸미는 글자는 받지만 그것만 있으면 빈 것이다 (앱의 lib/text)
  if p_text is null or regexp_replace(p_text, '[\s\u034f\u200d\u20e3\ufe00-\ufe0f\U000e0000-\U000e0fff]', '', 'g') = '' or char_length(p_text) > p_max
    or p_text ~ '[\u0001-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0]'
  then raise exception 'TALK_BAD'; end if;
  -- 이메일, 전화번호, 학번처럼 보이는 글자. 앱의 lib/talk privateText와 같은 규칙이고 까닭도 거기에 적혀 있다. 하나를 고치면 다른 것도 고친다
  t := regexp_replace(normalize(p_text, NFKC), '[\u034f\u200d\u20e3\ufe00-\ufe0f\U000e0000-\U000e0fff]', '', 'g');
  t := regexp_replace(t, '[\u1173\u2010-\u2015\u2212\u2500\u30fc]', '-', 'g');
  t := regexp_replace(t, '[\u00b7\u119e\u2022\u2219\u22c5\u30fb]', '.', 'g');
  if t ~ '[A-Za-z0-9_.+-]+@[A-Za-z0-9_-]+|[A-Za-z0-9_.+-]+\s*@\s*[A-Za-z0-9_-]+\.[A-Za-z]'
    or t ~ '(^|[^0-9])(02|0[1-9][0-9]|050[0-9]|\+82[\s.,()/_-]*(0[\s.,()/_-]*)?[0-9]{1,2})[\s.,()/_-]*[0-9]{3,4}[\s.,/_-]*[0-9]{4}(?![0-9])'
    or t ~ '(^|[^0-9])(?!2000-[0-9][0-9]00(?![0-9]))(?!20[0-5][05]-2[0-4][0-5][05](?![0-9]))20[0-9][0-9][\s./_-]+(?!(19|20)[0-9][0-9])[0-9]{4}(?![0-9]|\s*[만천]\s*원|[원명팀호자점쪽개건])'
    or t ~ '(^|[^0-9])(?!(19|20)[0-9][0-9]-(19|20)[0-9][0-9])(?![0-9]{1,2}00-[0-9][0-9]00(?![0-9]))(?!([01]?[0-9]|2[0-4])[0-5][05]-([01][0-9]|2[0-4])[0-5][05](?![0-9]))[0-9]{3,4}-[0-9]{4}(?![0-9]|\s*[만천]\s*원|[원명팀호자점쪽개건])'
    or t ~ '[0-9]{7,}(?![0-9]*\s?원(?![하해한할]))'
  then raise exception 'TALK_PRIVATE'; end if;
end $$;

/** 링크. 앱이 다듬은 https 주소만 받는다. 안내 쪽의 주소에는 긴 번호와 날짜가 흔해서 이메일과 휴대전화 번호만 본다 (앱의 privateLink) */
create or replace function talk.check_link(p_link text) returns void language plpgsql set search_path = '' as $$
begin
  if p_link is null or char_length(p_link) > 200
    or p_link !~ '^https://[a-z0-9_-]+(\.[a-z0-9_-]+)*\.[a-z0-9-]{2,}(:[0-9]{1,5})?/[!-~]*$' or p_link ~ '["<>]'
  then raise exception 'TALK_BAD'; end if;
  if p_link ~ '[A-Za-z0-9_.+-]+@[A-Za-z0-9_-]+' or p_link ~ '(^|[^0-9])01[016789][-.]?[0-9]{3,4}[-.]?[0-9]{4}(?![0-9])' then raise exception 'TALK_PRIVATE'; end if;
end $$;

/** 종류마다 붙는 것. 팀원 모집은 앱의 lib/talk Team, 포트폴리오는 lib/folio FolioCard의 모양이다. 모르는 칸이 하나라도 있으면 거절한다 */
create or replace function talk.check_extra(p_kind text, p_extra jsonb) returns void language plpgsql set search_path = '' as $$
declare
  -- 한 줄이나 여러 줄로 적는 칸과 그 길이
  v_text jsonb := case p_kind when 'team' then '{"contest": 40}'::jsonb else '{"title": 40, "award": 30, "org": 30, "role": 30, "body": 500}'::jsonb end;
  v_list text := case p_kind when 'team' then 'roles' else 'tags' end;
  v_need text[] := case p_kind when 'team' then array['contest', 'need', 'roles'] else array['kind', 'title', 'tags'] end;
  v_key text;
  v jsonb;
  t text;
  v_item jsonb;
begin
  if p_kind not in ('team', 'work') then
    if p_extra is not null then raise exception 'TALK_BAD'; end if;
    return;
  end if;
  if p_extra is null or jsonb_typeof(p_extra) <> 'object' or char_length(p_extra::text) > 3000 or not p_extra ?& v_need then raise exception 'TALK_BAD'; end if;
  for v_key, v in select * from jsonb_each(p_extra) loop
    t := v #>> '{}';
    if v_text ? v_key and jsonb_typeof(v) = 'string' then
      perform talk.check_text(t, (v_text ->> v_key)::int);
    elsif v_key = 'link' and jsonb_typeof(v) = 'string' then
      perform talk.check_link(t);
    elsif v_key = v_list and jsonb_typeof(v) = 'array' and jsonb_array_length(v) <= 5 then
      for v_item in select * from jsonb_array_elements(v) loop
        if jsonb_typeof(v_item) <> 'string' then raise exception 'TALK_BAD'; end if;
        perform talk.check_text(v_item #>> '{}', 12);
      end loop;
    elsif p_kind = 'team' and v_key = 'due' and jsonb_typeof(v) = 'string' and t ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then
      -- 달력에 없는 날이면 오류가 난다
      begin
        perform t::date;
      exception when others then raise exception 'TALK_BAD';
      end;
    elsif p_kind = 'team' and v_key = 'need' and jsonb_typeof(v) = 'number' and t ~ '^[1-9]$' then null;
    elsif p_kind = 'team' and v_key = 'closed' and jsonb_typeof(v) = 'boolean' then null;
    elsif p_kind = 'work' and v_key = 'kind' and v in ('"award"', '"project"', '"cert"', '"activity"') then null;
    elsif p_kind = 'work' and v_key = 'when' and jsonb_typeof(v) = 'string' and t ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then null;
    else raise exception 'TALK_BAD';
    end if;
  end loop;
end $$;

/** 글쓴이로 적는 것. 별명, 입학년도 두 자리, 앱에 있는 트랙. 트랙을 정하지 않은 1학년이면 트랙이 둘 다 비어 있다 */
create or replace function talk.check_writer(p_nick text, p_entry int, p_track1 text, p_track2 text) returns void language plpgsql set search_path = '' as $$
begin
  perform talk.check_text(p_nick, 12);
  if p_entry is null or p_entry not between 0 and 99
    or (p_track1 is null and p_track2 is not null)
    or (p_track1 is not null and not talk.is_track(p_track1))
    or (p_track2 is not null and (not talk.is_track(p_track2) or p_track2 = p_track1))
  then raise exception 'TALK_BAD'; end if;
end $$;

/** 답글과 공감을 달 수 있는 글인지. 예시 글은 서버에 없어서 id의 모양만 본다 (src/data/talkSamples.ts가 붙이는 r0, q3, rx1 꼴이고, 함께 쓰는 창구는 t0과 w0 꼴) */
create or replace function talk.check_target(p_post text) returns void language plpgsql set search_path = '' as $$
begin
  if p_post ~ '^ex:([^:<>"\s]{1,81}:[rq]x?|all:[tw])[0-9]$' then return; end if;
  if p_post is null or not exists (select 1 from talk.posts where id = p_post) then raise exception 'TALK_GONE'; end if;
end $$;

/* ───────── 브라우저가 부르는 함수 일곱 개 ───────── */

/** 창구의 글. 트랙 창구마다 새것부터 100개, 함께 쓰는 창구(all)는 종류마다 100개, 답글은 글마다 200개이고 모두 2,000개까지 준다. 누가 썼는지는 내 것인지만 알려 준다 */
create or replace function public.talk_list(p_rooms text[], p_me text default null) returns json language plpgsql stable security definer set search_path = '' as $$
declare
  v_me text := case when p_me is null then '' else talk.owner_of(p_me) end;
begin
  if p_rooms is null or cardinality(p_rooms) not between 1 and 4 then raise exception 'TALK_BAD'; end if;
  return (
    with shown as (
      select p.* from (select distinct unnest(p_rooms) as room) r
      cross join (values (array['review', 'ask']), (array['team']), (array['work'])) k (kinds)
      cross join lateral (select * from talk.posts x where x.room = r.room and x.kind = any (k.kinds) order by x.at desc limit 100) p
    ), answers as (
      select * from (
        select x.*, row_number() over (partition by x.post order by x.at) as nth from talk.replies x
        where x.post in (select id from shown) or (x.post like 'ex:%' and split_part(x.post, ':', 2) = any (p_rooms))
      ) y where nth <= 200 order by at desc limit 2000
    ), hearts as (
      select post, count(*) as n, bool_or(owner = v_me) as mine from talk.likes
      where post in (select id from shown) or (post like 'ex:%' and split_part(post, ':', 2) = any (p_rooms))
      group by post
    )
    select json_build_object(
      'posts', coalesce((select json_agg(json_build_object(
        'id', id, 'room', room, 'kind', kind, 'course', course, 'title', title, 'body', body, 'road', road,
        'team', case kind when 'team' then extra end, 'work', case kind when 'work' then extra end, 'nick', nick, 'entry', entry,
        'tracks', json_build_array(track1, track2), 'at', floor(extract(epoch from at) * 1000), 'mine', owner = v_me) order by at desc) from shown), '[]'::json),
      'replies', coalesce((select json_agg(json_build_object(
        'id', id, 'post', post, 'body', body, 'nick', nick, 'entry', entry,
        'tracks', json_build_array(track1, track2), 'at', floor(extract(epoch from at) * 1000), 'mine', owner = v_me) order by at) from answers), '[]'::json),
      'likes', coalesce((select json_agg(json_build_object('post', post, 'n', n, 'mine', mine)) from hearts), '[]'::json)
    )
  );
end $$;

-- 인수가 열둘이던 옛 함수가 남으면 같은 이름이 둘이 되어 부를 때 가리지 못한다
drop function if exists public.talk_post(text, text, text, text, text, text, text, int, text, text, text, text);

/** 글 올리기. 같은 id로 다시 보내면 새로 만들지 않는다 (답을 받지 못해 다시 눌러도 두 번 올라가지 않는다). 올린 때를 돌려준다 */
create or replace function public.talk_post(
  p_me text, p_id text, p_room text, p_kind text, p_title text, p_body text, p_nick text, p_entry int, p_track1 text,
  p_track2 text default null, p_course text default null, p_road text default null, p_extra jsonb default null
) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_me text := talk.owner_of(p_me);
  v_at timestamptz;
  -- 올릴 수 있는 창구. 후기와 질문은 글쓴이의 트랙 창구 셋, 팀원 모집과 포트폴리오는 함께 쓰는 창구 하나다 (앱의 lib/talk readPost와 같은 규칙)
  -- 트랙을 정하지 않은 학생은 어느 트랙 창구에나 질문만 올린다
  v_rooms text[] := case
    when p_kind in ('team', 'work') then array['all']
    when p_track1 is null then case when p_kind = 'ask' and talk.is_track(p_room) then array[p_room] end
    when p_kind in ('review', 'ask') then array[p_track1, p_track2, case when p_track1 collate "C" < p_track2 collate "C" then p_track1 || '+' || p_track2 else p_track2 || '+' || p_track1 end]
  end;
begin
  select at into v_at from talk.posts where id = p_id and owner = v_me;
  if not found then
    perform talk.check_writer(p_nick, p_entry, p_track1, p_track2);
    perform talk.check_text(p_title, 40);
    perform talk.check_text(p_body, case p_kind when 'work' then 200 else 600 end);
    if p_course is not null then perform talk.check_text(p_course, 60); end if;
    if p_id is null or p_id !~ '^t[a-z0-9]{8,40}$' or (p_room = any (v_rooms)) is not true
      or (p_course is not null and p_kind <> 'review')
      or (p_road is not null and (p_road !~ '^[A-Za-z0-9_-]+$' or char_length(p_road) > 6000))
    then raise exception 'TALK_BAD'; end if;
    perform talk.check_extra(p_kind, p_extra);
    perform talk.count_hit(v_me, 'post');
    if (select count(*) from talk.posts) >= 20000 then raise exception 'TALK_FULL'; end if;
    begin
      insert into talk.posts (id, owner, room, kind, course, title, body, road, extra, nick, entry, track1, track2)
      values (p_id, v_me, p_room, p_kind, p_course, p_title, p_body, p_road, p_extra, p_nick, p_entry, p_track1, p_track2) returning at into v_at;
    exception when unique_violation then
      select at into v_at from talk.posts where id = p_id and owner = v_me;
      if not found then raise exception 'TALK_BAD'; end if;
    end;
  end if;
  return json_build_object('at', floor(extract(epoch from v_at) * 1000));
end $$;

/** 답글 올리기 */
create or replace function public.talk_reply(p_me text, p_id text, p_post text, p_body text, p_nick text, p_entry int, p_track1 text, p_track2 text default null) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_me text := talk.owner_of(p_me);
  v_at timestamptz;
begin
  select at into v_at from talk.replies where id = p_id and owner = v_me;
  if not found then
    perform talk.check_writer(p_nick, p_entry, p_track1, p_track2);
    perform talk.check_text(p_body, 300);
    if p_id is null or p_id !~ '^t[a-z0-9]{8,40}$' then raise exception 'TALK_BAD'; end if;
    perform talk.check_target(p_post);
    perform talk.count_hit(v_me, 'reply');
    if (select count(*) from talk.replies) >= 60000 or (select count(*) from talk.replies where post = p_post) >= 200 then raise exception 'TALK_FULL'; end if;
    begin
      insert into talk.replies (id, owner, post, body, nick, entry, track1, track2)
      values (p_id, v_me, p_post, p_body, p_nick, p_entry, p_track1, p_track2) returning at into v_at;
    exception when unique_violation then
      select at into v_at from talk.replies where id = p_id and owner = v_me;
      if not found then raise exception 'TALK_BAD'; end if;
    end;
  end if;
  return json_build_object('at', floor(extract(epoch from v_at) * 1000));
end $$;

/** 공감하기와 거두기. 한 기기에 한 번이고, 바뀐 뒤의 수를 돌려준다 */
create or replace function public.talk_like(p_me text, p_post text, p_on boolean) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_me text := talk.owner_of(p_me);
begin
  if p_on is null then raise exception 'TALK_BAD'; end if;
  if p_on then
    perform talk.check_target(p_post);
    perform talk.count_hit(v_me, 'like');
    if (select count(*) from talk.likes) >= 200000 then raise exception 'TALK_FULL'; end if;
    insert into talk.likes (post, owner) values (p_post, v_me) on conflict do nothing;
  else
    delete from talk.likes where post = p_post and owner = v_me;
  end if;
  return json_build_object('n', (select count(*) from talk.likes where post = p_post), 'mine', p_on);
end $$;

/** 내 팀원 모집을 마감하거나 다시 연다. 남의 것이면 거절한다 */
create or replace function public.talk_close(p_me text, p_id text, p_closed boolean) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me text := talk.owner_of(p_me);
begin
  if p_closed is null then raise exception 'TALK_BAD'; end if;
  if not exists (select 1 from talk.posts where id = p_id) then raise exception 'TALK_GONE'; end if;
  if not exists (select 1 from talk.posts where id = p_id and owner = v_me and kind = 'team') then raise exception 'TALK_BAD'; end if;
  perform talk.count_hit(v_me, 'close');
  update talk.posts set extra = extra || jsonb_build_object('closed', p_closed) where id = p_id and owner = v_me and kind = 'team';
end $$;

/** 내 글이나 답글 지우기. 이미 없으면 지운 것과 같다. 남의 것이면 거절한다 */
create or replace function public.talk_remove(p_me text, p_id text) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me text := talk.owner_of(p_me);
begin
  -- 내 것부터 지운다. 남이 내 글의 id로 답글을 올려 두어도 내 글은 지울 수 있어야 한다
  delete from talk.posts where id = p_id and owner = v_me;
  if found then return; end if;
  delete from talk.replies where id = p_id and owner = v_me;
  if found then return; end if;
  if exists (select 1 from talk.posts where id = p_id) or exists (select 1 from talk.replies where id = p_id) then raise exception 'TALK_BAD'; end if;
end $$;

/** 이 기기로 올린 글, 답글, 공감을 모두 지운다 (내 정보의 「자료 지우기」) */
create or replace function public.talk_wipe(p_me text) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me text := talk.owner_of(p_me);
begin
  delete from talk.posts where owner = v_me;
  delete from talk.replies where owner = v_me;
  delete from talk.likes where owner = v_me;
  delete from talk.hits where who = 'd:' || v_me;
end $$;

/* ───────── 권한: 위의 일곱 개만 연다 ───────── */

revoke all on all functions in schema talk from public, anon, authenticated;
revoke all on function public.talk_list, public.talk_post, public.talk_reply, public.talk_like, public.talk_close, public.talk_remove, public.talk_wipe from public, anon, authenticated;
grant execute on function public.talk_list, public.talk_post, public.talk_reply, public.talk_like, public.talk_close, public.talk_remove, public.talk_wipe to anon;
notify pgrst, 'reload schema';
