import { MatchService } from './match.service';
import { MatchStatus } from '../matchesnew/match-status';
import { Subject } from 'rxjs';

describe('MatchService – status pruning', () => {
  let service: MatchService;

  beforeEach(() => {
    const mockAuthSvc = {
      isAuthenticated: () => false,
      onSignInOut$: new Subject<string>(),
    };

    service = new MatchService(
      {} as any,
      mockAuthSvc as any,
      { show: jasmine.createSpy('show') } as any,
      {} as any,
      { getMaxStoredRecentMatchesCount: () => 8 } as any
    );
  });

  it('should retain only statuses matching current items and drop obsolete keys', () => {
    const items = ['2026-12-15', '2026-12-17_20:00', '2026-12-22'];
    const statuses: Record<string, MatchStatus> = {
      '2025-01-10': MatchStatus.Valid,
      '2026-11-01': MatchStatus.Unbalanced,
      '2026-12-15': MatchStatus.Valid,
      '2026-12-17': MatchStatus.NotPlayed,
      '2026-12-22': MatchStatus.Unknown,
    };

    const pruned = service.buildPrunedStatuses(items, statuses);

    expect(pruned).toEqual({
      '2026-12-15': MatchStatus.Valid,
      '2026-12-17': MatchStatus.NotPlayed,
      '2026-12-22': MatchStatus.Unknown,
    });
  });

  it('should return an empty map when items is empty', () => {
    const pruned = service.buildPrunedStatuses([], {
      '2026-12-15': MatchStatus.Valid,
    });

    expect(pruned).toEqual({});
  });
});
