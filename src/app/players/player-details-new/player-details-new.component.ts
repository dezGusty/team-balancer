
import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, ElementRef, EventEmitter, OnDestroy, Output, ViewChild, effect, inject, input, model, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Chart, ChartConfiguration, TooltipItem, registerables } from 'chart.js';
import { UserAuthService } from 'src/app/auth/user-auth.service';
import { MatchService } from 'src/app/shared/match.service';
import { Player, RecentEntry, RecentEntryType, getDisplayName } from 'src/app/shared/player.model';
import { PlayersService } from 'src/app/shared/players.service';
import { NotificationService } from 'src/app/utils/notification/notification.service';

Chart.register(...registerables);

interface RatingHistoryPoint {
  label: string;
  date: string;
  rating: number;
  diff: number;
  type?: RecentEntryType;
}

@Component({
    selector: 'app-player-details-new',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './player-details-new.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './player-details-new.component.css'
})
export class PlayerDetailsNewComponent implements AfterViewInit, OnDestroy {
  @Output() onCloseBtnClicked = new EventEmitter<void>();
  @Output() onSaveBtnClicked = new EventEmitter<void>();
  @Output() onMovePlayerToArchiveClicked = new EventEmitter<void>();
  @Output() onMovePlayerToActiveClicked = new EventEmitter<void>();
  @ViewChild('ratingHistoryChart') ratingHistoryChart?: ElementRef<HTMLCanvasElement>;

  private authSvc = inject(UserAuthService);
  private matchSvc = inject(MatchService);
  private notificationSvc = inject(NotificationService);
  private ratingChart?: Chart;
  private viewInitialized = false;

  private readonly maxRecentMatchesForAverage = 10;

  player = model<Player>();
  isNewPlayer = input<boolean>(false);
  playersSvc = inject(PlayersService);

  private readonly chartRenderEffect = effect(() => {
    this.player();
    this.scheduleChartRender();
  });

  ngAfterViewInit(): void {
    this.viewInitialized = true;
    this.scheduleChartRender();
  }

  ngOnDestroy(): void {
    this.destroyChart();
  }

  onSideNavInnerContainerClicked(event: Event) {
    event.stopPropagation();
  }

  onCloseBtnClick() {
    this.onCloseBtnClicked.emit();
  }

  onMovePlayerToArchive() {
    this.onMovePlayerToArchiveClicked.emit();
  }

  onMovePlayerToActive() {
    this.onMovePlayerToActiveClicked.emit();
  }

  public getDuplicateExistingPlayer(): Player | undefined {
    if (!this.isNewPlayer()) {
      return undefined;
    }

    const player = this.player();
    if (!player || player.id === null || player.id === undefined || String(player.id).trim() === '') {
      return undefined;
    }

    const parsedId = Number(player.id);
    if (Number.isNaN(parsedId)) {
      return undefined;
    }

    return this.playersSvc.getPlayerById(parsedId);
  }

  public getDuplicateIdWarningText(): string {
    const duplicate = this.getDuplicateExistingPlayer();
    if (!duplicate) {
      return '';
    }

    return `ID ${duplicate.id} is already in use by ${getDisplayName(duplicate)}.`;
  }

  async onSaveBtnClick() {
    const player = this.player();
    console.log("Save button clicked. Player is: ", player);
    if (player) {
      const rawId = player.id;
      const parsedId = Number(rawId);

      if (this.isNewPlayer()) {
        if (rawId === null || rawId === undefined || String(rawId).trim() === '' || Number.isNaN(parsedId)) {
          this.notificationSvc.show('Please enter a valid numeric player ID.');
          return;
        }

        const existing = this.playersSvc.getPlayerById(parsedId);
        if (existing) {
          this.notificationSvc.show(
            `Cannot create player: ID ${parsedId} is already in use by ${getDisplayName(existing)}.`
          );
          return;
        }

        player.id = parsedId;
        await this.playersSvc.addPlayer(player);
      } else {
        const existing = this.playersSvc.getPlayerById(parsedId);
        if (existing) {
          const oldRating = existing.rating;
          player.id = parsedId;
          this.playersSvc.updatePlayerById(parsedId, player);
          this.playersSvc.addManualRatingEntry(player, oldRating, player.rating);
        } else {
          player.id = parsedId;
          await this.playersSvc.addPlayer(player);
        }
      }
    }

    this.onCloseBtnClicked.emit();
  }

  onRatingChanged() {
    this.scheduleChartRender();
  }

  onApplyRecentAverageRatingClick() {
    const player = this.player();
    if (!player) {
      return;
    }

    const result = this.computeRecentActivePlayersAverageRating(this.maxRecentMatchesForAverage);
    if (!result) {
      this.notificationSvc.show('No active players available to compute average rating.');
      return;
    }

    player.rating = result.average;
    this.onRatingChanged();

    const matchInfo = result.matchCount > 0
      ? `from last ${result.matchCount} match${result.matchCount === 1 ? '' : 'es'}`
      : 'from all active players';
    this.notificationSvc.show(
      `Set rating to ${result.average.toFixed(2)} (average of ${result.playerCount} active player${result.playerCount === 1 ? '' : 's'} ${matchInfo}).`
    );
  }

  public computeRecentActivePlayersAverageRating(
    maxMatches: number = this.maxRecentMatchesForAverage
  ): { average: number; playerCount: number; matchCount: number } | null {
    const activePlayers = this.playersSvc
      .getPlayers(false)
      .filter(p => typeof p.rating === 'number' && Number.isFinite(p.rating));

    if (activePlayers.length === 0) {
      return null;
    }

    const cachedRecentMatches = (this.matchSvc.getRecentMatchListCached() ?? []).filter(Boolean);
    let recentMatchDates: string[];

    if (cachedRecentMatches.length > 0) {
      recentMatchDates = [...new Set(cachedRecentMatches)]
        .sort((a, b) => b.localeCompare(a))
        .slice(0, maxMatches);
    } else {
      const playerMatchDates = new Set<string>();
      activePlayers.forEach(p => {
        (p.mostRecentMatches ?? []).forEach(entry => {
          if (!entry.type && entry.date) {
            playerMatchDates.add(entry.date);
          }
        });
      });
      recentMatchDates = [...playerMatchDates]
        .sort((a, b) => b.localeCompare(a))
        .slice(0, maxMatches);
    }
    const recentMatchSet = new Set(recentMatchDates);

    const recentParticipants = recentMatchSet.size > 0
      ? activePlayers.filter(p =>
          (p.mostRecentMatches ?? []).some(entry => !entry.type && recentMatchSet.has(entry.date))
        )
      : [];

    const sourcePlayers = recentParticipants.length > 0 ? recentParticipants : activePlayers;
    const sum = sourcePlayers.reduce((acc, p) => acc + p.rating, 0);
    const average = +(sum / sourcePlayers.length).toFixed(2);

    return {
      average,
      playerCount: sourcePlayers.length,
      matchCount: recentParticipants.length > 0 ? recentMatchDates.length : 0,
    };
  }

  public playerDisplayName(): string {
    const player = this.player();
    if (!player) {
      return '';
    }

    return getDisplayName(player);
  }

  public canEditPlayers(): boolean {
    return this.authSvc.isAuthenticatedAsOrganizer();
  }

  public canArchivePlayer(): boolean {
    let playerToArchive = this.player();
    if (!playerToArchive) {
      return false;
    }
    return this.authSvc.isAuthenticatedAsOrganizer() && (!playerToArchive.isArchived);
  }

  public canUnarchivePlayer(): boolean {
    let playerToArchive = this.player();
    if (!playerToArchive) {
      return false;
    }
    return this.authSvc.isAuthenticatedAsOrganizer() && playerToArchive.isArchived;
  }

  public hasRecentRatingHistory(): boolean {
    return this.getRatingHistoryPoints().length > 0;
  }

  public getRecentHistoryCaption(): string {
    const player = this.player();
    const count = player?.mostRecentMatches?.slice(0, 8).length ?? 0;
    if (count === 0) {
      return 'No recent rating history available yet.';
    }
    if (count === 1) {
      return 'Based on the most recent recorded match or manual edit.';
    }
    return `Based on the last ${count} recorded matches and edits.`;
  }

  public getCurrentRatingText(): string {
    const player = this.player();
    return player ? player.rating.toFixed(3) : '0.000';
  }

  private scheduleChartRender(): void {
    if (!this.viewInitialized) {
      return;
    }

    queueMicrotask(() => this.renderRatingHistoryChart());
  }

  private renderRatingHistoryChart(): void {
    const canvas = this.ratingHistoryChart?.nativeElement;
    const historyPoints = this.getRatingHistoryPoints();

    if (!canvas || historyPoints.length === 0) {
      this.destroyChart();
      return;
    }

    const docStyle = getComputedStyle(document.documentElement);
    const textColor = this.getCssColor(docStyle, '--gus-primary-text-color', '#dfe6ea');
    const gridColor = this.getCssColor(docStyle, '--gus-secondary-bck-color', 'rgba(120, 120, 120, 0.25)');
    const borderColor = this.getCssColor(docStyle, '--gus-impact-text-color', '#2bb7e2');
    const fillColor = `${borderColor}22`;

    this.destroyChart();

    const config: ChartConfiguration<'line'> = {
      type: 'line',
      data: {
        labels: historyPoints.map(point => point.label),
        datasets: [{
          data: historyPoints.map(point => point.rating),
          borderColor,
          backgroundColor: fillColor,
          fill: true,
          tension: 0.25,
          borderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBackgroundColor: historyPoints.map(point => this.getPointColor(docStyle, point)),
          pointBorderColor: historyPoints.map(point => this.getPointColor(docStyle, point)),
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items: TooltipItem<'line'>[]) => {
                const point = historyPoints[items[0].dataIndex];
                return point.date;
              },
              label: (item: TooltipItem<'line'>) => {
                const point = historyPoints[item.dataIndex];
                return `Rating: ${point.rating.toFixed(3)}`;
              },
              afterLabel: (item: TooltipItem<'line'>) => {
                const point = historyPoints[item.dataIndex];
                if (point.diff === 0) {
                  return point.type ? `Change: 0.000 (${point.type})` : 'Change: 0.000';
                }

                const sign = point.diff > 0 ? '+' : '';
                const suffix = point.type ? ` (${point.type})` : '';
                return `Change: ${sign}${point.diff.toFixed(3)}${suffix}`;
              }
            }
          }
        },
        scales: {
          x: {
            ticks: {
              color: textColor,
              maxRotation: 0,
              autoSkip: true,
            },
            grid: {
              color: gridColor,
            }
          },
          y: {
            ticks: {
              color: textColor,
            },
            grid: {
              color: gridColor,
            }
          }
        }
      }
    };

    this.ratingChart = new Chart(canvas, config);
  }

  private destroyChart(): void {
    this.ratingChart?.destroy();
    this.ratingChart = undefined;
  }

  private getRatingHistoryPoints(): RatingHistoryPoint[] {
    const player = this.player();
    if (!player) {
      return [];
    }

    const entries = [...(player.mostRecentMatches ?? [])].slice(0, 8).reverse();
    if (entries.length === 0) {
      return [];
    }

    let runningRating = player.rating - entries.reduce((sum, entry) => sum + entry.diff, 0);
    const points: RatingHistoryPoint[] = [{
      label: 'Start',
      date: 'Before the shown history window',
      rating: +runningRating.toFixed(3),
      diff: 0,
    }];

    entries.forEach((entry, index) => {
      runningRating += entry.diff;
      points.push({
        label: this.getEntryLabel(entry, index, entries.length),
        date: entry.date,
        rating: +runningRating.toFixed(3),
        diff: entry.diff,
        type: entry.type,
      });
    });

    return points;
  }

  private getEntryLabel(entry: RecentEntry, index: number, totalCount: number): string {
    const shortDate = entry.date.length >= 10 ? entry.date.slice(5) : entry.date;
    if (index === totalCount - 1) {
      return `${shortDate} now`;
    }
    return shortDate;
  }

  private getPointColor(style: CSSStyleDeclaration, point: RatingHistoryPoint): string {
    if (point.label === 'Start') {
      return this.getCssColor(style, '--gus-secondary-text-color', '#9aa4b0');
    }

    switch (point.type) {
      case RecentEntryType.ManualEdit:
        return '#d8a31a';
      case RecentEntryType.Ignored:
      case RecentEntryType.NotPlayed:
        return this.getCssColor(style, '--gus-secondary-text-color', '#8a8f98');
      default:
        if (point.diff > 0) {
          return '#2ea043';
        }
        if (point.diff < 0) {
          return '#d73a49';
        }
        return this.getCssColor(style, '--gus-secondary-text-color', '#8a8f98');
    }
  }

  private getCssColor(style: CSSStyleDeclaration, variableName: string, fallback: string): string {
    return style.getPropertyValue(variableName).trim() || fallback;
  }
}
