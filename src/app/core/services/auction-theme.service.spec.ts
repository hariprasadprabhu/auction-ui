import { AuctionThemeService } from './auction-theme.service';

describe('AuctionThemeService', () => {
  let service: AuctionThemeService;

  beforeEach(() => {
    localStorage.clear();
    service = new AuctionThemeService();
  });

  it('uses the existing classic theme by default', () => {
    expect(service.getTheme(12)).toBe('classic');
  });

  it('persists a selected theme per tournament', () => {
    service.setTheme(12, 'spotlight');
    service.setTheme(34, 'royal');

    expect(service.getTheme(12)).toBe('spotlight');
    expect(service.getTheme(34)).toBe('royal');
    expect(service.getTheme(56)).toBe('classic');
  });

  it('falls back to classic for an unrecognized stored value', () => {
    localStorage.setItem('bidplayers.auction-theme.12', 'unknown-theme');

    expect(service.getTheme(12)).toBe('classic');
  });
});
