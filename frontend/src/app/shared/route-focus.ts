import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';
@Directive({ selector: '[appRouteFocus]', host: { tabindex: '-1' } })
export class RouteFocus {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  constructor() {
    afterNextRender(() => this.element.nativeElement.focus({ preventScroll: true }));
  }
}
