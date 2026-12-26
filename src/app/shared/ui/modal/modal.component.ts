import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  Renderer2,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';

/**
 * Reusable modal/dialog primitive.
 *
 * Features:
 * - Centralized animation, backdrop, scroll-lock and ESC handling.
 * - Single source of truth for modal styling across the app.
 * - Slot-based body via `<ng-content>`, plus optional title/subtitle/icon inputs.
 *
 * Usage:
 *   <app-modal
 *     [isOpen]="open()"
 *     title="Apply"
 *     subtitle="Tell us a bit about yourself"
 *     icon="fa-paper-plane"
 *     (closed)="open.set(false)">
 *     <p>Body content</p>
 *   </app-modal>
 */
@Component({
  selector: 'app-modal',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './modal.component.html',
})
export class ModalComponent {
  readonly isOpen = input(false);
  readonly title = input<string>('');
  readonly subtitle = input<string>('');
  readonly icon = input<string>('');
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');

  readonly closed = output<void>();

  private readonly renderer = inject(Renderer2);
  private readonly el = inject(ElementRef);
  private readonly previousBodyOverflow = signal<string>('');

  constructor() {
    effect((onCleanup) => {
      if (typeof document === 'undefined') return;
      if (this.isOpen()) {
        this.previousBodyOverflow.set(document.body.style.overflow);
        this.renderer.setStyle(document.body, 'overflow', 'hidden');
        onCleanup(() => {
          this.renderer.setStyle(document.body, 'overflow', this.previousBodyOverflow() || '');
        });
      } else {
        this.renderer.setStyle(document.body, 'overflow', this.previousBodyOverflow() || '');
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.isOpen()) this.close();
  }

  close(): void {
    this.closed.emit();
  }
}
