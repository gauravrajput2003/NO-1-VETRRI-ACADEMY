import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function Reveal({ children, className, delay = 0, once = true }) {
  const reducedMotion = useReducedMotion();
  return <motion.div className={className} initial={reducedMotion ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once, amount: 0.12 }} transition={{ duration: reducedMotion ? 0 : 0.55, delay: reducedMotion ? 0 : delay, ease: [0.33, 1, 0.68, 1] }}>{children}</motion.div>;
}

export function Stagger({ children, className, stagger = 0.06 }) {
  const reducedMotion = useReducedMotion();
  return <motion.div className={className} initial={reducedMotion ? false : 'hidden'} whileInView="visible" viewport={{ once: true, amount: 0.12 }} variants={{ hidden: {}, visible: { transition: { staggerChildren: reducedMotion ? 0 : stagger } } }}>{children}</motion.div>;
}

export function StaggerItem({ children, className }) {
  const reducedMotion = useReducedMotion();
  return <motion.div className={className} variants={{ hidden: { opacity: 0, y: 18 }, visible: { opacity: 1, y: 0, transition: { duration: reducedMotion ? 0 : 0.45, ease: [0.33, 1, 0.68, 1] } } }}>{children}</motion.div>;
}

export function CountUp({ value = 0, suffix = '', decimals = 0, duration = 0.7 }) {
  const [display, setDisplay] = useState(0);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    const target = Number(value) || 0;
    if (reducedMotion) { setDisplay(target); return; }
    const object = { value: 0 };
    const tween = gsap.to(object, { value: target, duration, ease: 'power3.out', onUpdate: () => setDisplay(object.value) });
    return () => tween.kill();
  }, [value, duration, reducedMotion]);
  return <>{display.toFixed(decimals)}{suffix}</>;
}

export function PageTransition({ children, className }) {
  const reducedMotion = useReducedMotion();
  return <AnimatePresence mode="wait"><motion.div className={className} initial={reducedMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? undefined : { opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.32, ease: 'easeOut' }}>{children}</motion.div></AnimatePresence>;
}

export function useScrollReveal(selector = '[data-reveal]', scopeRef) {
  useLayoutEffect(() => {
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const context = gsap.context(() => {
        gsap.utils.toArray(selector).forEach((element) => {
          gsap.fromTo(element, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.55, ease: 'power3.out', scrollTrigger: { trigger: element, start: 'top 92%', once: true } });
        });
      }, scopeRef?.current || undefined);
      return () => context.revert();
    });
    return () => media.revert();
  }, [selector, scopeRef]);
}

export function MotionScrollProvider({ children }) {
  const progress = useRef(null);
  useEffect(() => {
    let lenis;
    let tickerCallback;
    const setup = async () => {
      const { default: Lenis } = await import('lenis');
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      lenis = new Lenis({ duration: reducedMotion ? 0 : 1.1, smoothWheel: !reducedMotion, wheelMultiplier: 0.9 });
      lenis.on('scroll', ScrollTrigger.update);
      tickerCallback = (time) => lenis.raf(time * 1000);
      gsap.ticker.add(tickerCallback);
      gsap.ticker.lagSmoothing(0);
      const updateProgress = () => {
        if (progress.current) progress.current.style.transform = `scaleX(${lenis.progress})`;
      };
      lenis.on('scroll', updateProgress);
    };
    setup();
    return () => {
      if (tickerCallback) gsap.ticker.remove(tickerCallback);
      lenis?.destroy();
      ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
    };
  }, []);
  return <><div ref={progress} className="va-scroll-progress" aria-hidden="true" />{children}</>;
}
