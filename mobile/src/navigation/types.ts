import type { DiscoverMode } from '../types';

export type BrowseMode =
  | 'trending'
  | 'popular'
  | 'top-rated'
  | 'seasonal'
  | 'upcoming';

export type RootStackParamList = {
  Splash: undefined;
  MainTabs: undefined;
  AnimeDetail: { id: number; title?: string };
  FillerGuide: {
    id: number;
    title: string;
    image?: string;
    malId?: number;
    aliases?: string[];
  };
  FillerLibrary: undefined;
  Tracker: undefined;
  ImportList: undefined;
  CommunityHub: undefined;
  LocalChats: undefined;
  Browse: {
    mode?: BrowseMode;
    genre?: string;
    title?: string;
    search?: string;
  };
  Dubbed: undefined;
  ThreadList: {
    category?: string;
    categoryName?: string;
    animeId?: number;
    animeTitle?: string;
  };
  ThreadDetail: { id: string; title?: string };
  Notifications: undefined;
  EditProfile: undefined;
  ForumCategory: { slug: string; name?: string };
  Settings: undefined;
  Recommendations: undefined;
  TournamentDetail: { id: string; title: string };
  TournamentCreate: undefined;
  Login: undefined;
  FunZone: undefined;
  Quiz: undefined;
  Games: { mode?: 'plot' | 'silhouette' | 'ost' } | undefined;
  Polls: undefined;
  Leaderboard: undefined;
  News: undefined;
  OST: undefined;
  Wallpapers: undefined;
  TVGuide: undefined;
  Reels: undefined;
  WatchParty: undefined;
  WatchPartyRoom: { id: string };
  Manga: undefined;
  Vibe: undefined;
  TasteProfile: undefined;
  LiveDubs: undefined;
  Wordle: undefined;
  DailyDubSchedule: undefined;
  HindiDub: { tab?: 'all' | 'series' | 'movies' | 'schedule' | 'languages' | 'genres' } | undefined;
  Update: undefined;
  Messages: undefined;
  Chat: {
    conversationId?: string;
    userId?: string;
    username?: string;
    avatar?: string;
    /** Prefills the composer for "Say hi" entry points. */
    initialMessage?: string;
  };
  Friends: undefined;
  UserProfile: { username: string };
  DiscoverPeople: undefined;
  FollowList: { userId: string; mode: 'followers' | 'following' };
  Channels: undefined;
  ChannelDetail: { slug: string };
  Stories: undefined;
  Feed: undefined;
  Hub: { kind: string; title?: string };
  Discover: {
    mode: DiscoverMode;
    title?: string;
    query?: string;
    letter?: string;
    tag?: string;
    id?: number;
  };
  AllFeatures: undefined;
  StaticInfo: { page?: string; title?: string };
  /** Anitally-style discovery hub: airing, upcoming, dubs, news and movies. */
  Spotlight: undefined;
  /** One parent page with All Posts / Reels / Text / Community tabs. */
  SocialSpotlight: undefined;
  /** Native anime movie box-office board with India + worldwide collections. */
  MovieBoxOffice: undefined;
  /** Real comic-con / anime event list from the website database. */
  Conventions: undefined;
  ConventionDetail: { id: string; title?: string };
  /** Server-backed clubs: discover, join, posts, reels, polls and members. */
  Clubs: undefined;
  ClubDetail: { id: string; title?: string };
  /** Watch Together + browser-backed voice rooms. */
  Rooms: undefined;
  /** Daily lucky spin backed by the shared economy ledger. */
  Spin: undefined;
  /** Full achievements catalogue and progress. */
  Badges: undefined;
  EpisodePulse: undefined;
  /** WebView is locked to zyverse.in; pass a path, never a third-party URL. */
  Web: { title?: string; path?: string; auth?: boolean };
};

export type TabParamList = {
  Home: undefined;
  FunZone: undefined;
  Tournaments: undefined;
  Search: undefined;
  Schedule: undefined;
  Forum: undefined;
  Profile: undefined;
};
