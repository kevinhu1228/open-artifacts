/**
 * A component preview under reduced motion: SVG animations that never end are
 * let go of the element they animate, so the drawing shows as it is drawn. A
 * drawing where one of them is what keeps an element visible (fading it in
 * from nothing, growing it from no size) is left as it is. It follows the
 * setting as it changes, and drawings added later.
 */

/** Runs inside the preview document; it uses nothing from outside, as it is sent there as text. */
export function followReducedMotion(doc: Document): void {
  const view = doc.defaultView;
  if (!view) return;
  const query = view.matchMedia('(prefers-reduced-motion: reduce)');
  const WAS = 'data-href-when-moving';
  const NOWHERE = '#motion-off';
  const endless = (animation: Element): boolean => animation.getAttribute('repeatCount') === 'indefinite' || animation.getAttribute('repeatDur') === 'indefinite';
  const targetOf = (animation: Element): Element | null => {
    const href = animation.hasAttribute(WAS) ? animation.getAttribute(WAS) : (animation.getAttribute('href') ?? animation.getAttribute('xlink:href'));
    if (!href) return animation.parentElement;
    return href.startsWith('#') ? (animation.ownerDocument.getElementById(href.slice(1)) ?? null) : null;
  };
  const zero = (value: string): boolean => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:px|em|rem|%)?$/i.test(value) && parseFloat(value) === 0;
  const sizes: Record<string, string[]> = { r: ['circle'], rx: ['ellipse'], ry: ['ellipse'], width: ['rect', 'image'], height: ['rect', 'image'] };
  const outlines: Record<string, string[]> = { d: ['path'], points: ['polyline', 'polygon'] };
  const hiddenWithout = (animation: Element, target: Element): boolean => {
    const attribute = animation.localName === 'animateTransform' ? 'transform' : (animation.getAttribute('attributeName') ?? '');
    const style = (target as Element & { style?: CSSStyleDeclaration }).style;
    const drawn = ((style?.getPropertyValue(attribute) || target.getAttribute(attribute)) ?? '').trim().toLowerCase();
    const sized = sizes[attribute];
    if (sized) return sized.includes(target.localName) && (drawn === '' || zero(drawn));
    const outlined = outlines[attribute];
    if (outlined) return outlined.includes(target.localName) && drawn === '';
    switch (attribute) {
      case 'visibility':
        return drawn === 'hidden' || drawn === 'collapse';
      case 'display':
        return drawn === 'none';
      case 'transform':
        return animation.getAttribute('type') === 'scale' && [...drawn.matchAll(/scale\s*\(([^)]*)\)/g)].some((found) => (found[1] ?? '').split(/[\s,]+/).filter(Boolean).some(zero));
      default:
        return attribute.endsWith('opacity') && drawn !== '' && parseFloat(drawn) <= 0;
    }
  };
  const letGo = (animation: Element): void => {
    if (animation.hasAttribute(WAS)) return;
    animation.setAttribute(WAS, animation.getAttribute('href') ?? '');
    animation.setAttribute('href', NOWHERE);
  };
  const putBack = (animation: Element): void => {
    if (!animation.hasAttribute(WAS)) return;
    const was = animation.getAttribute(WAS);
    animation.removeAttribute(WAS);
    if (was) animation.setAttribute('href', was);
    else animation.removeAttribute('href');
  };
  const apply = (): void => {
    for (const drawing of doc.querySelectorAll('svg')) {
      const moving = [...drawing.querySelectorAll('animate, animateTransform, animateMotion, animateColor')].filter((animation) => animation.closest('svg') === drawing && endless(animation));
      const still = query.matches && !moving.some((animation) => {
        const target = targetOf(animation);
        return target !== null && hiddenWithout(animation, target);
      });
      for (const animation of moving) (still ? letGo : putBack)(animation);
    }
  };
  query.addEventListener('change', apply);
  const start = (): void => {
    apply();
    new view.MutationObserver(apply).observe(doc.documentElement, { childList: true, subtree: true });
  };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
  else start();
}

/** The preview's script that runs `followReducedMotion`. */
export const PREVIEW_STILL_DRAWINGS = `<script>(${followReducedMotion.toString()})(document);</script>`;
