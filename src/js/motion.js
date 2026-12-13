import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

function headerOffset() {
  const header = document.querySelector('[data-header]');
  return (header ? header.offsetHeight : 0) + 20;
}

function initLenis() {
  const lenis = new Lenis({
    duration: 1.05,
    easing: (t) => Math.min(1, 1.001 - 2 ** (-10 * t)),
    smoothWheel: true,
    touchMultiplier: 1.5,
  });

  window.maLenis = lenis;
  lenis.on('scroll', ScrollTrigger.update);

  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const hash = link.getAttribute('href');
    if (!hash || hash === '#') return;

    const target = document.getElementById(hash.slice(1));
    if (!target) return;

    event.preventDefault();
    lenis.scrollTo(target, { offset: -headerOffset(), duration: 1.1 });
    window.history.pushState(null, '', hash);
    target.focus({ preventScroll: true });
  });

  return lenis;
}

function animateHero() {
  const hero = document.querySelector('[data-hero]');
  if (!hero) return;

  const heading = hero.querySelector('[data-hero-heading]');
  const media = hero.querySelector('[data-hero-media]');
  const picture = media?.querySelector('picture');
  const image = media?.querySelector('img');
  const items = hero.querySelectorAll('[data-hero-item]');
  const chip = hero.querySelector('.hero__chip');

  const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

  if (heading) {
    const split = new SplitText(heading, { type: 'lines', linesClass: 'hero-line', mask: 'lines' });
    gsap.set(heading, { opacity: 1 });
    tl.from(split.lines, {
      yPercent: 115,
      duration: 1.15,
      stagger: 0.11,
      ease: 'power4.out',
    });
  }

  if (items.length) {
    gsap.set(items, { y: 24 });
    tl.to(
      items,
      { opacity: 1, y: 0, duration: 0.85, stagger: 0.08, ease: 'power2.out' },
      0.35
    );
  }

  if (picture) {
    tl.to(picture, { clipPath: 'inset(0 0 0% 0)', duration: 1.5, ease: 'power3.inOut' }, 0);
  }

  if (image) {
    tl.from(image, { scale: 1.14, duration: 1.8, ease: 'power2.out' }, 0);
  }

  if (chip) {
    tl.to(chip, { opacity: 1, duration: 0.6 }, 1.1);
  }

  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}

function revealOnScroll() {
  gsap.utils.toArray('[data-reveal]').forEach((el) => {
    gsap.fromTo(
      el,
      { y: 26, opacity: 0 },
      {
        y: 0,
        opacity: 1,
        duration: 0.95,
        ease: 'power2.out',
        scrollTrigger: { trigger: el, start: 'top 88%', once: true },
      }
    );
  });

  gsap.utils.toArray('[data-reveal-group]').forEach((group) => {
    const children = [...group.children];
    if (!children.length) return;
    gsap.fromTo(
      children,
      { y: 30, opacity: 0 },
      {
        y: 0,
        opacity: 1,
        duration: 0.9,
        stagger: 0.07,
        ease: 'power2.out',
        scrollTrigger: { trigger: group, start: 'top 86%', once: true },
      }
    );
  });
}

function splitHeadings() {
  gsap.utils.toArray('[data-split]').forEach((heading) => {
    const split = new SplitText(heading, { type: 'lines', linesClass: 'split-line', mask: 'lines' });
    gsap.from(split.lines, {
      yPercent: 110,
      duration: 1.1,
      stagger: 0.09,
      ease: 'power4.out',
      scrollTrigger: { trigger: heading, start: 'top 82%', once: true },
    });
  });
}

function parallax() {
  gsap.utils.toArray('[data-parallax]').forEach((frame) => {
    const image = frame.querySelector('img');
    if (!image) return;
    gsap.set(image, { scale: 1.1 });
    gsap.fromTo(
      image,
      { yPercent: -4 },
      {
        yPercent: 4,
        ease: 'none',
        scrollTrigger: { trigger: frame, start: 'top bottom', end: 'bottom top', scrub: true },
      }
    );
  });

  gsap.utils.toArray('[data-parallax-bg]').forEach((frame) => {
    const image = frame.querySelector('img');
    if (!image) return;
    gsap.set(image, { scale: 1.16 });
    gsap.fromTo(
      image,
      { yPercent: -6 },
      {
        yPercent: 6,
        ease: 'none',
        scrollTrigger: { trigger: frame.parentElement || frame, start: 'top bottom', end: 'bottom top', scrub: true },
      }
    );
  });
}

function magneticButtons() {
  if (!finePointer()) return;

  document.querySelectorAll('[data-magnetic]').forEach((button) => {
    const strength = 7;

    button.addEventListener('pointermove', (event) => {
      const rect = button.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width - 0.5) * strength * 2;
      const y = ((event.clientY - rect.top) / rect.height - 0.5) * strength * 2;
      gsap.to(button, { x, y, duration: 0.35, ease: 'power2.out' });
    });

    button.addEventListener('pointerleave', () => {
      gsap.to(button, { x: 0, y: 0, duration: 0.5, ease: 'power3.out' });
    });
  });
}

export function initMotion() {
  const root = document.documentElement;

  if (reduced()) {
    root.classList.remove('has-motion');
    return;
  }

  try {
    gsap.registerPlugin(ScrollTrigger, SplitText);
    gsap.config({ nullTargetWarn: false });

    initLenis();
    revealOnScroll();
    splitHeadings();
    parallax();
    magneticButtons();

    const runHero = () => animateHero();
    if (document.fonts?.ready) {
      Promise.race([
        document.fonts.ready,
        new Promise((resolve) => window.setTimeout(resolve, 900)),
      ]).then(runHero);
    } else {
      runHero();
    }

    window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true });
  } catch (error) {
    // Never leave content hidden because an animation failed.
    root.classList.remove('has-motion');
    console.error('Motion setup skipped:', error);
  }
}
