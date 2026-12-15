import { Injectable } from '@angular/core';

export type AuctionThemeId = 'classic' | 'spotlight' | 'stadium' | 'royal';

export interface AuctionThemeOption {
  id: AuctionThemeId;
  name: string;
  description: string;
  accent: string;
  animation: string;
}

export const AUCTION_THEMES: readonly AuctionThemeOption[] = [
  {
    id: 'classic',
    name: 'Classic Auction',
    description: 'Keep the current gold-and-navy look with a clean player change.',
    accent: '#f7c948',
    animation: 'Classic reveal',
  },
  {
    id: 'spotlight',
    name: 'Player Spotlight',
    description: 'Player details slide in from the left, then bidding details follow.',
    accent: '#48d8e8',
    animation: 'Slide-in spotlight',
  },
  {
    id: 'stadium',
    name: 'Stadium Lights',
    description: 'Emerald accents with a quick spotlight-style player entrance.',
    accent: '#00e676',
    animation: 'Stadium entrance',
  },
  {
    id: 'royal',
    name: 'Royal Finals',
    description: 'Violet and gold accents with a smooth finals-night reveal.',
    accent: '#a78bfa',
    animation: 'Finals reveal',
  },
] as const;

const DEFAULT_THEME: AuctionThemeId = 'classic';
const VALID_THEME_IDS = new Set<string>(AUCTION_THEMES.map((theme) => theme.id));

@Injectable({ providedIn: 'root' })
export class AuctionThemeService {
  getTheme(tournamentId: number): AuctionThemeId {
    const storedTheme = this.readStorage(this.storageKey(tournamentId));
    return storedTheme && VALID_THEME_IDS.has(storedTheme)
      ? storedTheme as AuctionThemeId
      : DEFAULT_THEME;
  }

  setTheme(tournamentId: number, themeId: AuctionThemeId): void {
    if (!VALID_THEME_IDS.has(themeId)) return;
    this.writeStorage(this.storageKey(tournamentId), themeId);
  }

  getThemeOption(themeId: AuctionThemeId): AuctionThemeOption {
    return AUCTION_THEMES.find((theme) => theme.id === themeId) ?? AUCTION_THEMES[0];
  }

  private storageKey(tournamentId: number): string {
    return `bidplayers.auction-theme.${tournamentId}`;
  }

  private readStorage(key: string): string | null {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string): void {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    } catch {
      // Theme selection remains usable for the current page if storage is unavailable.
    }
  }
}
