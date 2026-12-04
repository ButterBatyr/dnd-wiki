export type Role = 'dm' | 'player';
export type Status = 'released' | 'unreleased' | 'shared';
export type Visibility = 'all' | 'selected' | 'private';
export type ReqStatus = 'new' | 'approved' | 'rejected';
export type ReqKind = 'new' | 'edit';

export interface Profile {
  id: string;
  email: string;
  display_name: string | null;
  role: Role;
  created_at: string;
  contact_email: string | null;
  avatar_path: string | null;
  bio: string | null;
  login_email: string | null;
}
export interface BadgePreset {
  label: string;
  color: string;
}
export interface Category {
  id: string;
  name: string;
  parent_id: string | null;
  position: number;
  icon: string | null;
  color: string | null;
  description: string | null;
  statuses: BadgePreset[];
}
// Область обрезки в процентах от картинки
export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Entry {
  id: string;
  title: string;
  summary: string;
  body: string;
  image_path: string | null;
  image_crop: Crop | null;
  badge: string | null;
  category_id: string | null;
  tags: string[];
  status: Status;
  viewer_ids: string[];
  created_at: string;
  updated_at: string;
  released_at: string | null;
}
export interface Request {
  id: string;
  player_id: string;
  kind: ReqKind;
  title: string;
  comment: string | null;
  proposed_title: string | null;
  proposed_body: string | null;
  status: ReqStatus;
  visibility: Visibility;
  share_with: string[];
  entry_id: string | null;
  created_at: string;
  profiles?: { email: string; display_name: string | null } | null;
  entries?: { id: string; title: string; body?: string; status: Status } | null;
}
export interface Message {
  id: string;
  user_id: string;
  author_name: string;
  is_dm: boolean;
  body: string;
  image_path: string | null;
  created_at: string;
  chat_id: string;
  kind: 'text' | 'roll';
}

export interface LinkedEntry {
  id: string;
  title: string;
  badge: string | null;
  category_id: string | null;
  status: Status;
}
export interface EntryLink {
  id: string;
  from_entry_id: string;
  to_entry_id: string;
  label: string | null;
  reverse_label: string | null;
  from_e: LinkedEntry | null;
  to_e: LinkedEntry | null;
}

export interface Player {
  id: string;
  display_name: string | null;
  avatar_path: string | null;
  role: Role;
  created_at: string;
}
export interface Item {
  id: string;
  owner_id: string | null;
  created_by: string | null;
  name: string;
  description: string;
  icon: string | null;
  qty: number;
  importance: 'key' | 'ordinary';
  condition: string | null;
  status: string | null;
  visibility: Visibility;
  viewer_ids: string[];
  locked: boolean;
  created_at: string;
}
export interface Strike {
  id: string;
  player_id: string;
  reason: string;
  created_at: string;
}
export interface TradeItem {
  id: string;
  trade_id: string;
  item_id: string;
  qty: number;
  side: 'give' | 'want';
  inventory_items?: { name: string; icon: string | null } | null;
}
export interface Trade {
  id: string;
  from_id: string;
  to_id: string;
  message: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  created_at: string;
  trade_items?: TradeItem[];
}
export interface Goal {
  id: string;
  owner_id: string | null;
  kind: 'main' | 'side';
  title: string;
  body: string;
  status: 'active' | 'done' | 'failed';
  visibility: 'all' | 'private';
  created_by: string | null;
  created_at: string;
}
export interface JournalEntry {
  id: string;
  number: number | null;
  title: string;
  played_on: string | null;
  body: string;
  status: 'released' | 'unreleased';
  released_at: string | null;
  created_at: string;
}
export interface MapRow {
  id: string;
  title: string;
  image_path: string;
  status: 'released' | 'unreleased';
}
export interface Pin {
  id: string;
  map_id: string;
  x: number;
  y: number;
  label: string;
  note: string | null;
  entry_id: string | null;
  status: 'released' | 'unreleased';
}
export interface Announcement {
  id: string;
  title: string | null;
  body: string;
  target_all: boolean;
  target_ids: string[];
  created_by: string | null;
  created_at: string;
}
export interface Chat {
  id: string;
  kind: 'public' | 'group';
  title: string;
  created_by: string | null;
}
export interface ProfileLink {
  id: string;
  user_id: string;
  entry_id: string;
  label: string | null;
  entries?: { id: string; title: string; badge: string | null; category_id: string | null } | null;
}
