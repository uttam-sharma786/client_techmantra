/**
 * App-level Data Service — owns the app-shell data bundle.
 * Fetches categories + pages + public catalog once via {@link ApiService} cached streams
 * and exposes one in-flight load + one snapshot for layout/header consumers.
 */

import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, of, forkJoin } from 'rxjs';
import { tap, map, shareReplay, catchError } from 'rxjs/operators';
import { ApiService } from './api.service';
import { Category, PageItem } from '../models';
import { API_CONFIG, STATUS } from '../constants';
import { environment } from '../../../environments/environment';
import { alignPublicCoursesOnly } from '../utils/catalog-scope.util';

/** Snapshot of the shared app-shell bundle. */
export interface AppDataState {
  categories: Category[];
  pages: PageItem[];
  streams: { _id?: string; name?: string; code?: string; order?: number }[];
  publicCourses: PageItem[];
  loaded: boolean;
}

export function emptyAppDataState(loaded = false): AppDataState {
  return {
    categories: [],
    pages: [],
    streams: [],
    publicCourses: [],
    loaded,
  };
}

@Injectable({
  providedIn: 'root',
})
export class AppDataService {
  private readonly api = inject(ApiService);

  private readonly dataState$ = new BehaviorSubject<AppDataState>(emptyAppDataState(false));
  private readonly loading$ = new BehaviorSubject<boolean>(false);
  private loadPromise: Observable<AppDataState> | null = null;

  private isDataLoaded(): boolean {
    return this.dataState$.value.loaded;
  }

  /**
   * Single forkJoin for app shell: categories, pages, public catalog.
   * Uses ApiService's cached GET streams so the header shares one definition.
   */
  fetchAppDataBundle(options?: {
    categoryLimit?: number;
    pageLimit?: number;
  }): Observable<AppDataState> {
    const categoryLimit = options?.categoryLimit ?? API_CONFIG.HEADER_CATEGORIES_LIMIT;
    const pageLimit = options?.pageLimit ?? API_CONFIG.HEADER_MENU_LIMIT;

    return forkJoin({
      categories: this.api.getCachedCategories({ limit: categoryLimit }),
      pages: this.api.getCachedPages({ limit: pageLimit, status: STATUS.ACTIVE }),
      publicCatalog: this.api.getPublicCatalogData().pipe(
        catchError(() => of({ streams: [], courses: [] as PageItem[] }))
      ),
    }).pipe(
      map((data) => ({
        categories: data.categories,
        pages: data.pages,
        streams: data.publicCatalog.streams || [],
        publicCourses: alignPublicCoursesOnly(
          data.publicCatalog.courses || [],
          environment.publicInstituteId
        ),
        loaded: true,
      }))
    );
  }

  loadAppData(force = false): Observable<AppDataState> {
    if (this.isDataLoaded() && !force) {
      return of(this.dataState$.value);
    }
    if (this.loadPromise && !force) {
      return this.loadPromise;
    }

    this.loading$.next(true);

    this.loadPromise = this.fetchAppDataBundle({
      categoryLimit: API_CONFIG.HEADER_CATEGORIES_LIMIT,
      pageLimit: API_CONFIG.HEADER_MENU_LIMIT,
    })
      .pipe(
        tap((data) => {
          this.dataState$.next(data);
          this.loading$.next(false);
          this.loadPromise = null;
        }),
        catchError(() => {
          this.loading$.next(false);
          this.loadPromise = null;
          const empty = emptyAppDataState(false);
          this.dataState$.next(empty);
          return of(empty);
        }),
        shareReplay({ bufferSize: 1, refCount: false })
      );

    return this.loadPromise;
  }
}
