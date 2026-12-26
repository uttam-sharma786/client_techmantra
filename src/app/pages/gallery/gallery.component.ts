

import { Component, OnInit, OnDestroy, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { SeoService } from '../../core/services/seo.service';
import { ApiService } from '../../core/services/api.service';
import { BrandingService } from '../../core/services/branding.service';
import { Subscription } from 'rxjs';
import { API_CONFIG, STATUS, SEO_CONFIG } from '../../core/constants';
import { GalleryItem, GalleryResponse } from '../../core/models';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-gallery',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './gallery.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GalleryComponent implements OnInit, OnDestroy {
  private seoService = inject(SeoService);
  readonly api = inject(ApiService);
  readonly branding = inject(BrandingService);
  readonly ui = UI;
  private subscriptions = new Subscription();

  selectedCategory = signal('All');
  lightboxOpen = signal(false);
  currentIndex = signal(0);
  loading = signal(false);
  errorMessage = signal<string | null>(null);

  categories = signal<string[]>(['All']);
  
  galleryItems = signal<GalleryItem[]>([]);
  filteredItems = signal<GalleryItem[]>([]);

  ngOnInit() {
    this.loadGalleryPage();
    this.loadGalleries();
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
    if (this.lightboxOpen() && typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }

  loadGalleryPage() {
    this.subscriptions.add(
      this.seoService
        .setupPageFromCmsPage('gallery', {
          breadcrumbs: (page) => [{ name: page.title || 'Gallery' }],
          speakable: true,
          fallback: {
            title: SEO_CONFIG.PAGES.GALLERY.TITLE,
            description: SEO_CONFIG.PAGES.GALLERY.DESCRIPTION,
            keywords: SEO_CONFIG.PAGES.GALLERY.KEYWORDS,
            breadcrumbs: [{ name: 'Gallery' }],
            speakable: true,
          },
        })
        .subscribe()
    );
  }

  loadGalleries() {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.subscriptions.add(
      this.api.get<GalleryResponse>('/galleries/public', {
        limit: API_CONFIG.GALLERY_PER_PAGE * 10,
        status: STATUS.ACTIVE
      }).subscribe({
        next: (response: any) => {
          // Handle both direct array and paginated response
          const galleryData = Array.isArray(response) ? response : response.data || [];
          
          // Transform gallery data to match the expected format
          const transformedItems: GalleryItem[] = [];
          
          galleryData.forEach((gallery: any) => {
            // Always create a gallery item even if no images, using a placeholder
            if (gallery.images && gallery.images.length > 0) {
              gallery.images.forEach((image: any, index: number) => {
                // Ensure image is a string
                const imageUrl = typeof image === 'string' ? image : (image?.url || image?.path || '');
                
                transformedItems.push({
                  _id: `${gallery._id}_${index}`,
                  title: gallery.title || 'Untitled',
                  description: gallery.description || '',
                  image: imageUrl,
                  status: gallery.status,
                  createdAt: gallery.createdAt,
                  updatedAt: gallery.updatedAt
                });
              });
            } else {
              // Create a placeholder item for galleries without images
              transformedItems.push({
                _id: gallery._id,
                title: gallery.title || 'Untitled',
                description: gallery.description || '',
                image: '', // Empty string will trigger placeholder
                status: gallery.status,
                createdAt: gallery.createdAt,
                updatedAt: gallery.updatedAt
              });
            }
          });
          
          this.galleryItems.set(transformedItems);
          this.filteredItems.set(transformedItems);
          const derivedCategories: string[] = Array.from(
            new Set(
              galleryData
                .map((g: any) => String(g.category || g.catName || g.type || '').trim())
                .filter(Boolean)
            )
          );
          this.categories.set(['All', ...derivedCategories]);
          this.loading.set(false);

          // Set ImageGallery schema
          if (transformedItems.length > 0) {
            const validImages = transformedItems
              .filter(item => item.image && typeof item.image === 'string')
              .map(item => ({
                url: this.api.getImageUrl(item.image),
                caption: item.title,
                name: item.title
              }));

            if (validImages.length > 0) {
              const site = this.branding.siteName();
              this.seoService.setImageGallerySchema({
                name: `${site} Gallery`,
                description: `Photos from ${site} campus, student projects, events, and workshops.`,
                images: validImages
              });
            }
          }
        },
        error: (error: any) => {
          this.errorMessage.set('Failed to load gallery');
          this.loading.set(false);
        }
      })
    );
  }

  setCategory(category: string) {
    this.selectedCategory.set(category);
    
    if (category === 'All') {
      this.filteredItems.set(this.galleryItems());
    } else {
      this.filteredItems.set(this.galleryItems().filter(item => 
        item.title?.toLowerCase().includes(category.toLowerCase()) ||
        item.description?.toLowerCase().includes(category.toLowerCase())
      ));
    }
  }

  getEmoji(category: string): string {
    if (category === 'All') return 'fas fa-layer-group';
    return 'fas fa-images';
  }

  openLightbox(index: number) {
    this.currentIndex.set(index);
    this.lightboxOpen.set(true);
    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    }
  }

  closeLightbox() {
    this.lightboxOpen.set(false);
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }

  prevImage(event: Event) {
    event.stopPropagation();
    const newIndex = this.currentIndex() - 1;
    this.currentIndex.set(newIndex < 0 ? this.filteredItems().length - 1 : newIndex);
  }

  nextImage(event: Event) {
    event.stopPropagation();
    const newIndex = this.currentIndex() + 1;
    this.currentIndex.set(newIndex >= this.filteredItems().length ? 0 : newIndex);
  }
}
