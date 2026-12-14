export const DEFAULT_GROUPS = ["用餐方式", "菜系", "自定义"] as const;
export type TagGroup = string;
export interface Tag {
  id: string;
  name: string;
  group: TagGroup;
}
export interface Restaurant {
  id: string;
  name: string;
  tagIds: string[];
  price: number | null;
  address: string;
  url: string;
  notes: string;
  favorite: boolean;
  enabled: boolean;
  weight: number;
  createdAt: string;
  updatedAt: string;
}
export interface Meal {
  id: string;
  restaurantId: string;
  name: string;
  eatenAt: string;
  source: "draw" | "manual";
  drawId?: string;
}
export interface Settings {
  weighted: boolean;
  avoidRecent: boolean;
  recentCount: number;
  reducedMotion: boolean;
}
export interface AppData {
  schemaVersion: 2;
  groups: string[];
  restaurants: Restaurant[];
  tags: Tag[];
  history: Meal[];
  settings: Settings;
}
export interface Filters {
  search: string;
  tagIds: string[];
  budget: number | null;
  favorites: boolean;
}
export interface LoadResult {
  data: AppData;
  recovered: boolean;
  dataPath: string;
}
export interface ImportPreview {
  restaurants: number;
  tags: number;
  history: number;
  token: string;
}
export interface DesktopAPI {
  load(): Promise<LoadResult>;
  save(data: AppData): Promise<void>;
  exportBackup(): Promise<boolean>;
  previewImport(): Promise<ImportPreview | null>;
  confirmImport(token: string): Promise<AppData>;
  restoreBackup(): Promise<AppData>;
  openExternal(url: string): Promise<void>;
  version(): Promise<string>;
}
declare global {
  interface Window {
    desktop: DesktopAPI;
  }
}
