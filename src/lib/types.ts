export type Kind = "do_photo" | "do_check" | "avoid_photo" | "avoid_discreet";
export type Freq = "daily" | "weekdays" | "weekly";
export type Visibility = "group" | "streak" | "only_me";
export type PhotoSource = "camera" | "gallery";

export type Profile = { id: string; name: string; nickname: string; avatar_path: string | null };
export type Challenge = { id: string; name: string; starts_on: string; ends_on: string; stake: string | null };
export type Group = {
  id: string; name: string; timezone: string; invite_code: string; allow_gallery: boolean;
  challenges: Challenge[];
  group_members: { user_id: string; role: "admin" | "member"; joined_at: string; profile: Profile }[];
};

export type BoardHabit = {
  id: string; name: string; icon: string; kind: Kind; freq: Freq;
  weekdays: number[] | null; per_week: number | null; points: number;
  has_time_target: boolean; min_minutes: number | null; personal: boolean;
  today: string; participating: boolean; visibility: Visibility | null;
  target_time: string | null; next_target_time: string | null; window_state: "early" | "open" | "late" | null;
  due_today: boolean; entry: { id: string; status: "done" | "slip"; created_at: string } | null;
  yesterday_pending: boolean; week_done: number; streak: number; best: number;
};

export type FeedEntry = {
  id: string; user_id: string; day: string; status: "done" | "slip"; kind: Kind;
  body: string | null; photo_path: string | null; photo_source: PhotoSource | null;
  minutes: number | null; streak_days: number | null; created_at: string;
  habit: { name: string; icon: string };
  author: { nickname: string; avatar_path: string | null };
  comments: { id: string; user_id: string; body: string; created_at: string; author: { nickname: string } }[];
  reactions: { user_id: string; emoji: string }[];
};

export type RankRow = { user_id: string; nickname: string; avatar_path: string | null; points: number; done: number };
export type StreakRow = {
  user_id: string; nickname: string; avatar_path: string | null;
  streak: number; best: number; slips_month: number; stale: boolean;
};

export type FriendHabit = { id: string; name: string; icon: string; kind: Kind; freq: Freq; personal: boolean; streak: number; best: number; done: number };
export type PublicProfile = {
  id: string; nickname: string; avatar_path: string | null; since: string; days: number; done: number;
  weeks: { start: string; done: number }[]; habits: FriendHabit[];
  photos: { id: string; photo_path: string; day: string; created_at: string; habit: string }[];
};

export type DayVideo = { id: string; user_id: string; day: string; path: string; created_at: string; author: { nickname: string; avatar_path: string | null } };
export type WeekRecap = {
  from: string; to: string; rows: { user_id: string; nickname: string; points: number }[];
  streak: { nickname: string; habit: string; days: number } | null;
};
