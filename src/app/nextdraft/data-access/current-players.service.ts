import { HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, catchError, combineLatest, map, shareReplay, tap, throwError } from 'rxjs';
import { Player } from 'src/app/shared/player.model';
import { PlayersService } from 'src/app/shared/players.service';
import { LoadingFlagService } from 'src/app/utils/loading-flag.service';


export interface CurrentPlayersData {
  players: Player[];
  label: string;
  version: number;
}

@Injectable({
  providedIn: 'root'
})
export class CurrentPlayersService {

  triggerDataRetrieval$ = new BehaviorSubject<boolean>(true);

  // Reuses the single ratings/current listener managed by PlayersService without re-subscribing to Firestore.
  public currentPlayers$: Observable<CurrentPlayersData> = combineLatest([
    this.triggerDataRetrieval$,
    this.playersService.currentRatingsSnapshot$
  ]).pipe(
    map(([_, snap]) => ({
      players: snap.players ?? [],
      label: snap.label ?? '',
      version: (snap as unknown as Partial<CurrentPlayersData>).version ?? 0
    })),
    tap(() => { this.loadingFlagService.setLoadingFlag(false, "current-player-load"); }),
    catchError(this.handleError),
    shareReplay(1),
  );

  constructor(
    private playersService: PlayersService,
    private loadingFlagService: LoadingFlagService
  ) { }


  private handleError(err: HttpErrorResponse): Observable<never> {
    // in a real world app, we may send the server to some remote logging infrastructure
    // instead of just logging it to the console
    let errorMessage: string;
    if (err.error instanceof ErrorEvent) {
      // A client-side or network error occurred. Handle it accordingly.
      errorMessage = `An error occurred: ${err.error.message}`;
    } else {
      // The backend returned an unsuccessful response code.
      // The response body may contain clues as to what went wrong,
      errorMessage = `Backend returned code ${err.status}: ${err.message}`;
    }
    console.error(err);
    return throwError(() => errorMessage);
  }
}
