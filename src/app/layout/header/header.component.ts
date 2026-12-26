
import { Component, HostListener, signal, inject, OnInit, OnDestroy, computed, effect, ChangeDetectionStrategy, Renderer2, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Router, NavigationEnd, RouterLink, RouterLinkActive } from '@angular/router';
import { Subscription } from 'rxjs';
import { BrandingService } from '../../core/services/branding.service';
import { ApiService } from '../../core/services/api.service';
import { AppDataService } from '../../core/services/app-data.service';
import { ThemeService } from '../../core/services/theme.service';
import { 
  Category, PageItem, NavItem,
  findCategoryBySlugOrName, getItemsByCategoryId
} from '../../core/models';
import { CATEGORY_SLUGS, API_CONFIG, ROUTES, NAV_ICONS } from '../../core/constants';
@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './header.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeaderComponent implements OnInit, OnDestroy {
  // ============================================================================
  // DEPENDENCIES & SERVICES
  // ============================================================================
  private readonly api = inject(ApiService);
  readonly branding = inject(BrandingService);
  private readonly appData = inject(AppDataService);
  readonly themeService = inject(ThemeService);
  readonly router = inject(Router);
  readonly theme = this.themeService.theme;
  private readonly subscriptions = new Subscription();
  private readonly renderer = inject(Renderer2);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  toggleTheme(): void {
    this.themeService.toggle();
  }

  private readonly mobileMenuLock = effect(() => {
    if (!this.isBrowser) return;
    const open = this.mobileMenuOpen();
    if (open) {
      this.renderer.setStyle(document.body, 'overflow', 'hidden');
    } else {
      this.renderer.setStyle(document.body, 'overflow', '');
    }
  });

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeDropdowns();
  }

  // ============================================================================
  // UI STATE SIGNALS
  // ============================================================================
  readonly isScrolled = signal(false);
  readonly mobileMenuOpen = signal(false);
  readonly activeDesktopMenu = signal<string | null>(null);
  readonly openSubmenu = signal<string | null>(null);


  /** Courses mega: active category (left column); right panel shows its sub-courses */
  readonly activeCoursesMegaCategory = signal<NavItem | null>(null);

  // ============================================================================
  // CONTACT DISPLAY — digits come from BrandingService (single source of truth)
  // ============================================================================
  /** Display phone — normalized digits from BrandingService, spaced country code for readability. */
  readonly phone = computed(() => {
    const raw = (this.branding.primaryPhone() || '').toString().trim();
    if (!raw) return '';
    return raw.startsWith('+91') ? `+91 ${raw.slice(3)}` : raw;
  });
  /** Social URLs: DB branding first, then `environment.social` fallbacks. */
  readonly social = this.branding.social;
  
  // ============================================================================
  // DATA SIGNALS (PRIVATE)
  // ============================================================================
  private readonly categoriesData = signal<Category[]>([]);
  private readonly pagesData = signal<PageItem[]>([]);
  /** Streams + catalog courses for stream-wise mega menu */
  private readonly streamsNavData = signal<{ _id?: string; name?: string; code?: string; order?: number }[]>([]);
  private readonly coursesNavData = signal<PageItem[]>([]);
  private readonly servicesNavData = signal<PageItem[]>([]);


  // ============================================================================
  // COMPUTED NAVIGATION STRUCTURE
  // ============================================================================
  readonly navItems = computed<NavItem[]>(() => [
    { label: 'Home', path: ROUTES.HOME, icon: NAV_ICONS.HOME },
    {
      label: 'Courses',
      path: ROUTES.COURSES,
      icon: NAV_ICONS.COURSES,
      children: this.buildCourseNavItems(),
      hasSubmenu: true,
    },
    {
      label: 'Services',
      path: ROUTES.SERVICES,
      icon: NAV_ICONS.SERVICES,
      children: this.buildServiceNavItems(),
      hasSubmenu: true,
    },
    { label: 'Workshops', path: ROUTES.WORKSHOPS, icon: NAV_ICONS.WORKSHOPS },
    { label: 'Contact', path: ROUTES.CONTACT, icon: NAV_ICONS.CONTACT },
  ]);

  // ============================================================================
  // COMPUTED DATA PROPERTIES
  // ============================================================================
  readonly categoryMap = computed(() => this.api.createCategoryMap(this.categoriesData()));

  // ============================================================================
  // LIFECYCLE HOOKS
  // ============================================================================
  
  ngOnInit(): void {
    this.loadData();
    this.subscriptions.add(
      this.router.events.subscribe((event) => {
        if (event instanceof NavigationEnd) {
          this.closeDropdowns();
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    if (this.leaveTimer) {
      clearTimeout(this.leaveTimer);
      this.leaveTimer = null;
    }
    if (this.isBrowser) {
      this.renderer.setStyle(document.body, 'overflow', '');
    }
  }

  // ============================================================================
  // DATA LOADING
  // ============================================================================

  /**
   * Load all categories and pages from API
   * Fetches both in parallel for performance
   */
  private loadData(): void {
    this.subscriptions.add(
      this.appData.loadAppData().subscribe({
        next: (appData) => {
          const { categories, pages, streams, publicCourses } = appData;
          this.categoriesData.set(categories);
          this.pagesData.set(pages);
          this.streamsNavData.set(streams || []);
          this.coursesNavData.set(publicCourses || []);
        },
        error: () => {
          this.categoriesData.set([]);
          this.pagesData.set([]);
          this.streamsNavData.set([]);
          this.coursesNavData.set([]);
        }
      })
    );

    this.subscriptions.add(
      this.api.getPagesByCategorySlug(CATEGORY_SLUGS.SERVICES, { status: 'published', live: true }).subscribe({
        next: (services) => {
          this.servicesNavData.set(services || []);
        },
        error: () => {
          this.servicesNavData.set([]);
        }
      })
    );
  }

  // ============================================================================
  // NAVIGATION BUILDERS
  // ============================================================================

  /**
   * Build hierarchical navigation for Courses
   * Creates submenu with subcategories and their items
   */
  private buildCourseNavItems(): NavItem[] {
    const streams = [...this.streamsNavData()].sort(
      (a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)
    );
    const courses = this.coursesNavData();
    if (!streams.length && courses.length) {
      const limited = courses.slice(0, API_CONFIG.HEADER_MAX_SERVICES);
      const children: NavItem[] = limited.map(item => ({
        label: item.title,
        path: `/courses/${item.slug}`,
        icon: item.icon,
      }));
      children.push(
        this.createViewAllItem(
          courses,
          'Courses',
          ROUTES.COURSES,
          undefined,
          API_CONFIG.HEADER_MAX_SERVICES
        )
      );
      return [
        {
          label: 'Programs',
          path: ROUTES.COURSES,
          icon: NAV_ICONS.COURSES,
          children,
          hasSubmenu: true,
        },
        {
          label: 'View All Courses',
          path: ROUTES.COURSES,
          icon: NAV_ICONS.COURSES,
          highlight: true,
        },
      ];
    }
    if (!streams.length || !courses.length) {
      return [
        {
          label: 'View All Courses',
          path: ROUTES.COURSES,
          icon: NAV_ICONS.COURSES,
          highlight: true,
        },
      ];
    }

    const navItems: NavItem[] = streams.map(stream => {
      const sid = String((stream as { _id?: string; id?: string })._id ?? (stream as { id?: string }).id ?? '');
      const streamCourses = courses.filter(c => {
        const id = this.api.extractId((c as { streamId?: string | { _id?: string } }).streamId);
        return sid !== '' && id != null && String(id) === sid;
      });
      const limited = streamCourses.slice(0, API_CONFIG.HEADER_MAX_SUBCATEGORY_ITEMS);
      const children: NavItem[] = limited.map(item => ({
        label: item.title,
        path: `/courses/${item.slug}`,
        icon: item.icon,
      }));
      if (streamCourses.length > 0) {
        children.push(
          this.createViewAllItem(
            streamCourses,
            stream.name || 'Courses',
            ROUTES.COURSES,
            stream.code ? { stream: stream.code } : undefined,
            API_CONFIG.HEADER_MAX_SUBCATEGORY_ITEMS
          )
        );
      }
      return {
        label: stream.name || 'Stream',
        path: ROUTES.COURSES,
        queryParams: stream.code ? { stream: stream.code } : undefined,
        icon: NAV_ICONS.COURSES,
        children: children.length > 0 ? children : undefined,
        hasSubmenu: children.length > 0,
      };
    });

    navItems.push({
      label: 'View All Courses',
      path: ROUTES.COURSES,
      icon: NAV_ICONS.COURSES,
      highlight: true,
    });
    return navItems;
  }

  /**
   * Build flat navigation for Services
   * Direct list of services without subcategories
   */
  private buildServiceNavItems(): NavItem[] {
    const services = this.servicesNavData();
    let sourceItems: PageItem[] = services;

    if (!sourceItems.length) {
      const category = findCategoryBySlugOrName(this.categoriesData(), CATEGORY_SLUGS.SERVICES);
      if (category?._id) {
        sourceItems = getItemsByCategoryId(this.pagesData(), category._id);
      }
    }

    if (!sourceItems.length) {
      return [];
    }

    const uniqueServices = sourceItems.filter((service, index, self) =>
      index === self.findIndex((s) => (s.title || '').trim().toLowerCase() === (service.title || '').trim().toLowerCase() || (s.slug && s.slug === service.slug))
    );

    const limitedItems = uniqueServices.slice(0, API_CONFIG.HEADER_MAX_SERVICES);

    const navItems: NavItem[] = limitedItems.map(item => ({
      label: item.title,
      path: `/services/${item.slug}`,
      icon: item.icon || 'fa-concierge-bell'
    }));

    // Add "View All" at the end
    navItems.push(this.createViewAllItem(
      uniqueServices,
      'Services',
      ROUTES.SERVICES,
      undefined,
      API_CONFIG.HEADER_MAX_SERVICES
    ));

    return navItems;
  }

  // ============================================================================
  // UTILITY METHODS
  // ============================================================================

  /**
   * Create a standardized "View All" navigation item
   * Consolidates duplicate logic for both hierarchical and flat navigation
   */
  private createViewAllItem(
    allItems: PageItem[],
    label: string,
    path: string,
    queryParams?: Record<string, string>,
    maxDisplayItems?: number
  ): NavItem {
    const excedsLimit = maxDisplayItems && allItems.length > maxDisplayItems;
    return {
      label: excedsLimit 
        ? `View All ${allItems.length} ${label}` 
        : `View All ${label}`,
      path,
      queryParams,
      icon: NAV_ICONS.VIEW_ALL,
      highlight: true
    };
  }

  /**
   * Get the correct detail path based on item category
   * Routes directly to the specific detail pages for each category
   */
  private getDetailPath(item: PageItem): string {
    const catRef = this.api.getPageCategoryRef(item);
    const categorySlug = this.api.getCategorySlug(catRef, this.categoryMap());
    
    switch (categorySlug) {
      case CATEGORY_SLUGS.BLOG:
        return `/blog/${item.slug}`;
      case CATEGORY_SLUGS.SERVICES:
        return `/services/${item.slug}`;
      case CATEGORY_SLUGS.COURSES:
        return `/courses/${item.slug}`;
      default:
        return `/services/${item.slug}`;
    }
  }

  @HostListener('window:scroll')
  onWindowScroll(): void {
    this.isScrolled.set(window.scrollY > 50);
  }

  // ============================================================================
  // DROPDOWN & MOBILE MENU CONTROLS
  // ============================================================================
  private leaveTimer: any = null;

  openDesktopDropdown(label: string, item?: NavItem): void {
    if (this.leaveTimer) {
      clearTimeout(this.leaveTimer);
      this.leaveTimer = null;
    }
    this.activeDesktopMenu.set(label);
    if (item && item.label === 'Courses') {
      this.primeCoursesMega(item);
    }
  }

  closeDesktopDropdown(label?: string): void {
    if (this.leaveTimer) {
      clearTimeout(this.leaveTimer);
    }
    this.leaveTimer = setTimeout(() => {
      if (!label || this.activeDesktopMenu() === label) {
        this.activeDesktopMenu.set(null);
      }
      this.leaveTimer = null;
    }, 200);
  }

  closeDropdowns(): void {
    if (this.leaveTimer) {
      clearTimeout(this.leaveTimer);
      this.leaveTimer = null;
    }
    this.activeDesktopMenu.set(null);
    if (this.mobileMenuOpen()) {
      this.closeMobileMenu();
    }
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update(v => !v);
    if (!this.mobileMenuOpen()) {
      this.resetMenuState();
    }
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
    this.resetMenuState();
  }

  toggleSubmenu(path: string): void {
    this.openSubmenu.update(current => current === path ? null : path);
  }

  private resetMenuState(): void {
    this.openSubmenu.set(null);
  }

  /** Left column of Courses mega — excludes footer “View all” rows */
  coursesMegaCategories(item: NavItem): NavItem[] {
    return (item.children ?? []).filter((c) => !c.highlight);
  }

  /** When the Courses dropdown opens, default the right panel to the first category with links */
  primeCoursesMega(item: NavItem): void {
    if (item.label !== 'Courses') return;
    const cats = this.coursesMegaCategories(item);
    const pick =
      cats.find((c) => (c.children?.length ?? 0) > 0) ?? cats[0] ?? null;
    this.activeCoursesMegaCategory.set(pick);
  }

  selectCoursesMegaCategory(cat: NavItem): void {
    this.activeCoursesMegaCategory.set(cat);
  }

  /** Prime courses mega as soon as “Courses” is hovered so the right panel is never empty */
  onCoursesNavEnter(item: NavItem): void {
    if (item.label === 'Courses') this.primeCoursesMega(item);
  }
}
