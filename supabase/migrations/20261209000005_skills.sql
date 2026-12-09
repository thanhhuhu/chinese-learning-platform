-- Phase 3: skills. Writing practice (stroke-order quizzes), practice attempts
-- for the tone drill, dictation, pronunciation and listening, and listening
-- lessons. Same pattern as before: user rows carry user_id, RLS is owner-only,
-- and references to the user's own words use composite foreign keys.

create type public.writing_mode as enum ('trace', 'guided', 'memory', 'dictation');

-- ---------------------------------------------------------------------------
-- Writing practice: one row per character written in a quiz
-- ---------------------------------------------------------------------------
create table public.writing_practice (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  hanzi               text not null check (char_length(hanzi) = 1),
  mode                public.writing_mode not null,
  vocabulary_id       uuid,
  stroke_count        smallint not null check (stroke_count between 1 and 64),
  mistakes            smallint not null default 0 check (mistakes >= 0),
  mistakes_per_stroke smallint[] not null,
  score               smallint not null check (score between 0 and 100),
  duration_ms         integer not null default 0 check (duration_ms between 0 and 600000),
  created_at          timestamptz not null default now(),
  check (cardinality(mistakes_per_stroke) = stroke_count),
  foreign key (vocabulary_id, user_id) references public.vocabulary (id, user_id) on delete set null (vocabulary_id)
);
create index writing_practice_user_created on public.writing_practice (user_id, created_at desc);
create index writing_practice_user_hanzi on public.writing_practice (user_id, hanzi, created_at desc);

-- Per-character progress for the signed-in user.
create or replace function public.writing_progress(p_chars text[] default null)
returns table (hanzi text, attempts integer, best_score integer, last_score integer, recent_average integer, last_practiced_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with ranked as (
    select w.hanzi, w.score, w.created_at,
           row_number() over (partition by w.hanzi order by w.created_at desc) as rn
    from public.writing_practice w
    where w.user_id = (select auth.uid())
      and (p_chars is null or w.hanzi = any (p_chars))
  )
  select r.hanzi,
         count(*)::integer,
         max(r.score)::integer,
         (max(r.score) filter (where r.rn = 1))::integer,
         round(avg(r.score) filter (where r.rn <= 5))::integer,
         max(r.created_at)
  from ranked r
  group by r.hanzi
$$;

-- ---------------------------------------------------------------------------
-- Listening lessons. Rows with user_id null ship with the app (source 'app')
-- and are readable by every signed-in user; the rest belong to one user.
-- ---------------------------------------------------------------------------
create table public.listening_materials (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid default auth.uid() references auth.users (id) on delete cascade,
  slug         text unique check (slug ~ '^[a-z0-9-]{1,60}$'),
  title        text not null check (char_length(title) between 1 and 120),
  title_vi     text check (char_length(title_vi) <= 120),
  title_en     text check (char_length(title_en) <= 120),
  description  text check (char_length(description) <= 1000),
  hsk_level    smallint check (hsk_level between 1 and 9),
  source       text not null default 'user' check (source in ('app', 'user')),
  -- [{ speaker, simplified, traditional, pinyin, vi, en }]
  lines        jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 200),
  audio_path   text check (char_length(audio_path) <= 300),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((source = 'app') = (user_id is null))
);
create index listening_materials_user on public.listening_materials (user_id, created_at desc);
create trigger listening_materials_updated_at before update on public.listening_materials for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Practice attempts: tone drill, dictation, pronunciation, listening
-- ---------------------------------------------------------------------------
create table public.practice_attempts (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind           text not null check (kind in ('tone', 'dictation', 'pronunciation', 'listening')),
  item           text not null check (char_length(item) between 1 and 500),
  vocabulary_id  uuid,
  material_id    uuid references public.listening_materials (id) on delete set null,
  correct        boolean,
  score          smallint check (score between 0 and 100),
  expected       text check (char_length(expected) <= 500),
  answer         text check (char_length(answer) <= 500),
  duration_ms    integer not null default 0 check (duration_ms between 0 and 600000),
  created_at     timestamptz not null default now(),
  foreign key (vocabulary_id, user_id) references public.vocabulary (id, user_id) on delete set null (vocabulary_id)
);
create index practice_attempts_user_created on public.practice_attempts (user_id, created_at desc);
create index practice_attempts_user_material on public.practice_attempts (user_id, material_id) where material_id is not null;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.writing_practice enable row level security;
alter table public.practice_attempts enable row level security;
alter table public.listening_materials enable row level security;

create policy writing_practice_owner on public.writing_practice for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy practice_attempts_owner on public.practice_attempts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Built-in lessons are readable by everyone signed in; users manage only their own.
create policy listening_materials_read on public.listening_materials for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));
create policy listening_materials_insert on public.listening_materials for insert to authenticated
  with check (user_id = (select auth.uid()) and source = 'user');
create policy listening_materials_update on public.listening_materials for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and source = 'user');
create policy listening_materials_delete on public.listening_materials for delete to authenticated
  using (user_id = (select auth.uid()));

-- A practice attempt may point only at a lesson the user can see.
create or replace function public.practice_attempts_check_material()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.material_id is not null and not exists (
    select 1 from public.listening_materials m
    where m.id = new.material_id and (m.user_id is null or m.user_id = new.user_id)
  ) then
    raise exception 'listening material not found' using errcode = 'foreign_key_violation';
  end if;
  return new;
end
$$;
create trigger practice_attempts_material before insert or update of material_id on public.practice_attempts
  for each row execute function public.practice_attempts_check_material();

-- ---------------------------------------------------------------------------
-- Built-in listening lessons. Short original beginner texts written for this
-- app (not taken from any textbook), HSK 1 to 2 vocabulary. Pinyin shows the
-- tone changes of 一 and 不 as spoken.
-- ---------------------------------------------------------------------------
insert into public.listening_materials (user_id, slug, source, title, title_vi, title_en, description, hsk_level, lines) values
(null, 'greetings', 'app', '认识新朋友', 'Làm quen bạn mới', 'Meeting a new friend',
 'Chào hỏi, hỏi tên và quốc tịch.', 1, $json$[
  {"speaker":"A","simplified":"你好！","traditional":"你好！","pinyin":"Nǐ hǎo!","vi":"Xin chào!","en":"Hello!"},
  {"speaker":"B","simplified":"你好！你叫什么名字？","traditional":"你好！你叫什麼名字？","pinyin":"Nǐ hǎo! Nǐ jiào shénme míngzi?","vi":"Chào bạn! Bạn tên là gì?","en":"Hi! What's your name?"},
  {"speaker":"A","simplified":"我叫李明。你呢？","traditional":"我叫李明。你呢？","pinyin":"Wǒ jiào Lǐ Míng. Nǐ ne?","vi":"Mình tên là Lý Minh. Còn bạn?","en":"I'm Li Ming. And you?"},
  {"speaker":"B","simplified":"我叫阮兰，我是越南人。","traditional":"我叫阮蘭，我是越南人。","pinyin":"Wǒ jiào Ruǎn Lán, wǒ shì Yuènán rén.","vi":"Mình tên là Nguyễn Lan, mình là người Việt Nam.","en":"I'm Nguyen Lan. I'm Vietnamese."},
  {"speaker":"A","simplified":"认识你很高兴。","traditional":"認識你很高興。","pinyin":"Rènshi nǐ hěn gāoxìng.","vi":"Rất vui được làm quen với bạn.","en":"Nice to meet you."},
  {"speaker":"B","simplified":"我也很高兴认识你。","traditional":"我也很高興認識你。","pinyin":"Wǒ yě hěn gāoxìng rènshi nǐ.","vi":"Mình cũng rất vui được làm quen với bạn.","en":"Nice to meet you too."}
 ]$json$::jsonb),
(null, 'buying-fruit', 'app', '买水果', 'Mua hoa quả', 'Buying fruit',
 'Hỏi giá và mặc cả. 斤 (jīn) là đơn vị cân của Trung Quốc, bằng 500 g.', 1, $json$[
  {"speaker":"A","simplified":"老板，苹果多少钱一斤？","traditional":"老闆，蘋果多少錢一斤？","pinyin":"Lǎobǎn, píngguǒ duōshao qián yì jīn?","vi":"Ông chủ ơi, táo bao nhiêu tiền một cân?","en":"Excuse me, how much are the apples per jin?"},
  {"speaker":"B","simplified":"八块钱一斤。","traditional":"八塊錢一斤。","pinyin":"Bā kuài qián yì jīn.","vi":"Tám tệ một cân.","en":"Eight yuan a jin."},
  {"speaker":"A","simplified":"太贵了！便宜一点儿吧。","traditional":"太貴了！便宜一點兒吧。","pinyin":"Tài guì le! Piányi yìdiǎnr ba.","vi":"Đắt quá! Rẻ hơn một chút đi.","en":"That's too expensive! Make it a bit cheaper."},
  {"speaker":"B","simplified":"七块吧。你要几斤？","traditional":"七塊吧。你要幾斤？","pinyin":"Qī kuài ba. Nǐ yào jǐ jīn?","vi":"Thôi bảy tệ vậy. Bạn lấy mấy cân?","en":"Seven, then. How many jin do you want?"},
  {"speaker":"A","simplified":"我要两斤。","traditional":"我要兩斤。","pinyin":"Wǒ yào liǎng jīn.","vi":"Tôi lấy hai cân.","en":"Two jin, please."},
  {"speaker":"B","simplified":"一共十四块。","traditional":"一共十四塊。","pinyin":"Yígòng shísì kuài.","vi":"Tổng cộng mười bốn tệ.","en":"That's fourteen yuan altogether."}
 ]$json$::jsonb),
(null, 'asking-the-way', 'app', '问路', 'Hỏi đường', 'Asking the way',
 'Hỏi đường đến ga tàu điện ngầm.', 2, $json$[
  {"speaker":"A","simplified":"请问，地铁站在哪儿？","traditional":"請問，地鐵站在哪兒？","pinyin":"Qǐngwèn, dìtiězhàn zài nǎr?","vi":"Xin hỏi, ga tàu điện ngầm ở đâu?","en":"Excuse me, where is the subway station?"},
  {"speaker":"B","simplified":"一直往前走，到路口往右拐。","traditional":"一直往前走，到路口往右拐。","pinyin":"Yìzhí wǎng qián zǒu, dào lùkǒu wǎng yòu guǎi.","vi":"Cứ đi thẳng, đến ngã tư thì rẽ phải.","en":"Go straight ahead and turn right at the intersection."},
  {"speaker":"A","simplified":"远不远？","traditional":"遠不遠？","pinyin":"Yuǎn bu yuǎn?","vi":"Có xa không?","en":"Is it far?"},
  {"speaker":"B","simplified":"不远，走路五分钟就到了。","traditional":"不遠，走路五分鐘就到了。","pinyin":"Bù yuǎn, zǒulù wǔ fēnzhōng jiù dào le.","vi":"Không xa, đi bộ năm phút là tới.","en":"Not far, it's a five-minute walk."},
  {"speaker":"A","simplified":"谢谢你！","traditional":"謝謝你！","pinyin":"Xièxie nǐ!","vi":"Cảm ơn bạn!","en":"Thank you!"},
  {"speaker":"B","simplified":"不客气。","traditional":"不客氣。","pinyin":"Bú kèqi.","vi":"Không có gì.","en":"You're welcome."}
 ]$json$::jsonb),
(null, 'my-day', 'app', '我的一天', 'Một ngày của tôi', 'My day',
 'Kể về sinh hoạt hằng ngày, giờ giấc.', 2, $json$[
  {"simplified":"我每天早上七点起床。","traditional":"我每天早上七點起床。","pinyin":"Wǒ měitiān zǎoshang qī diǎn qǐchuáng.","vi":"Mỗi sáng tôi dậy lúc bảy giờ.","en":"I get up at seven every morning."},
  {"simplified":"吃完早饭以后，我坐公共汽车去学校。","traditional":"吃完早飯以後，我坐公共汽車去學校。","pinyin":"Chī wán zǎofàn yǐhòu, wǒ zuò gōnggòng qìchē qù xuéxiào.","vi":"Ăn sáng xong, tôi đi xe buýt đến trường.","en":"After breakfast I take the bus to school."},
  {"simplified":"上午我们有四节课。","traditional":"上午我們有四節課。","pinyin":"Shàngwǔ wǒmen yǒu sì jié kè.","vi":"Buổi sáng chúng tôi có bốn tiết học.","en":"We have four classes in the morning."},
  {"simplified":"中午我和朋友一起在食堂吃饭。","traditional":"中午我和朋友一起在食堂吃飯。","pinyin":"Zhōngwǔ wǒ hé péngyou yìqǐ zài shítáng chīfàn.","vi":"Buổi trưa tôi ăn cơm cùng bạn ở nhà ăn.","en":"At noon I eat in the canteen with my friends."},
  {"simplified":"晚上我在家学习汉语。","traditional":"晚上我在家學習漢語。","pinyin":"Wǎnshang wǒ zài jiā xuéxí Hànyǔ.","vi":"Buổi tối tôi học tiếng Trung ở nhà.","en":"In the evening I study Chinese at home."},
  {"simplified":"我十一点睡觉。","traditional":"我十一點睡覺。","pinyin":"Wǒ shíyī diǎn shuìjiào.","vi":"Tôi đi ngủ lúc mười một giờ.","en":"I go to bed at eleven."}
 ]$json$::jsonb),
(null, 'at-the-restaurant', 'app', '在饭馆', 'Ở nhà hàng', 'At the restaurant',
 'Gọi món và thanh toán. A là nhân viên phục vụ, B là khách.', 2, $json$[
  {"speaker":"A","simplified":"你们好，几位？","traditional":"你們好，幾位？","pinyin":"Nǐmen hǎo, jǐ wèi?","vi":"Chào anh chị, mấy người ạ?","en":"Hello, how many of you?"},
  {"speaker":"B","simplified":"两位。有菜单吗？","traditional":"兩位。有菜單嗎？","pinyin":"Liǎng wèi. Yǒu càidān ma?","vi":"Hai người. Có thực đơn không?","en":"Two. Do you have a menu?"},
  {"speaker":"A","simplified":"有，给您。想喝点儿什么？","traditional":"有，給您。想喝點兒什麼？","pinyin":"Yǒu, gěi nín. Xiǎng hē diǎnr shénme?","vi":"Có ạ, gửi anh. Anh chị muốn uống gì?","en":"Yes, here you are. What would you like to drink?"},
  {"speaker":"B","simplified":"来两杯茶。我们还要一个宫保鸡丁和两碗米饭。","traditional":"來兩杯茶。我們還要一個宮保雞丁和兩碗米飯。","pinyin":"Lái liǎng bēi chá. Wǒmen hái yào yí ge gōngbǎo jīdīng hé liǎng wǎn mǐfàn.","vi":"Cho hai ly trà. Chúng tôi lấy thêm một đĩa gà Cung Bảo và hai bát cơm.","en":"Two cups of tea. We'd also like a Kung Pao chicken and two bowls of rice."},
  {"speaker":"A","simplified":"好的，请稍等。","traditional":"好的，請稍等。","pinyin":"Hǎo de, qǐng shāo děng.","vi":"Vâng, xin chờ một lát.","en":"Sure, just a moment."},
  {"speaker":"B","simplified":"服务员，买单！","traditional":"服務員，買單！","pinyin":"Fúwùyuán, mǎidān!","vi":"Em ơi, tính tiền!","en":"Waiter, the bill please!"}
 ]$json$::jsonb),
(null, 'weather', 'app', '天气', 'Thời tiết', 'The weather',
 'Hỏi và nói về thời tiết hôm nay, ngày mai.', 2, $json$[
  {"speaker":"A","simplified":"今天天气怎么样？","traditional":"今天天氣怎麼樣？","pinyin":"Jīntiān tiānqì zěnmeyàng?","vi":"Hôm nay thời tiết thế nào?","en":"What's the weather like today?"},
  {"speaker":"B","simplified":"今天很热，三十五度。","traditional":"今天很熱，三十五度。","pinyin":"Jīntiān hěn rè, sānshíwǔ dù.","vi":"Hôm nay rất nóng, ba mươi lăm độ.","en":"It's very hot today, thirty-five degrees."},
  {"speaker":"A","simplified":"明天会下雨吗？","traditional":"明天會下雨嗎？","pinyin":"Míngtiān huì xià yǔ ma?","vi":"Ngày mai có mưa không?","en":"Will it rain tomorrow?"},
  {"speaker":"B","simplified":"听说明天下午有大雨，别忘了带伞。","traditional":"聽說明天下午有大雨，別忘了帶傘。","pinyin":"Tīngshuō míngtiān xiàwǔ yǒu dà yǔ, bié wàng le dài sǎn.","vi":"Nghe nói chiều mai có mưa to, đừng quên mang ô.","en":"I heard there'll be heavy rain tomorrow afternoon. Don't forget your umbrella."},
  {"speaker":"A","simplified":"好的，谢谢你提醒我。","traditional":"好的，謝謝你提醒我。","pinyin":"Hǎo de, xièxie nǐ tíxǐng wǒ.","vi":"Được, cảm ơn bạn đã nhắc mình.","en":"OK, thanks for reminding me."}
 ]$json$::jsonb);
