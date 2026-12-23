import { useLayoutEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import gsap from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { Flip } from 'gsap/Flip';
import { Physics2DPlugin } from 'gsap/Physics2DPlugin';
import { SplitText } from 'gsap/SplitText';
import './snapfamily-celebration.css';

gsap.registerPlugin(CustomEase, DrawSVGPlugin, Flip, Physics2DPlugin, SplitText);
CustomEase.create('sf-out', 'M0,0 C0.16,1 0.3,1 1,1');
CustomEase.create('sf-thread', 'M0,0 C0.65,0 0.35,1 1,1');
CustomEase.create('sf-land', 'M0,0 C0.3,0 0.2,1.12 0.62,1.03 0.8,1 0.9,1 1,1');

export interface SnapFamilyCelebrationApp {
  id: string;
  name: string;
  line: string;
  icon: string;
  /** Null for the app the customer is already in. */
  href: string | null;
  linkLabel: string;
  highlighted?: boolean;
}

export interface SnapFamilyCelebrationProps {
  lang: string;
  planId: 'pulse' | 'core' | 'orbit';
  planName: string;
  copy: {
    title: string;
    intro: string;
    terms: string;
    primary: string;
    secondary?: string;
    close: string;
  };
  apps: SnapFamilyCelebrationApp[];
  /** Where the main button goes. Without it, the button closes the dialog. */
  primaryHref?: string;
  onSecondary?: () => void;
  onClose: () => void;
}

const EXIT_MS = 240;
/** Longest wait for web fonts, so icon positions are measured on the final layout. */
const FONT_WAIT_MS = 600;
const CONFETTI_COLORS = ['var(--sf-tier)', '#faf7f2', '#ff6b6b', '#ffd166', '#7ddcb5', '#8ab6ff'];

function throwConfetti(layer: HTMLElement, from: DOMRect, count: number): void {
  const pieces = Array.from({ length: count }, (_, index) => {
    const piece = document.createElement('span');
    const ribbon = index % 3 === 0;
    piece.style.left = `${from.left + from.width * gsap.utils.random(0.2, 0.8)}px`;
    piece.style.top = `${from.top + from.height * 0.5}px`;
    piece.style.width = ribbon ? '5px' : '9px';
    piece.style.height = ribbon ? '18px' : '9px';
    piece.style.borderRadius = index % 4 === 1 ? '50%' : '2px';
    piece.style.background = CONFETTI_COLORS[index % CONFETTI_COLORS.length];
    layer.appendChild(piece);
    return piece;
  });
  gsap.to(pieces, {
    duration: () => gsap.utils.random(1.7, 2.6),
    physics2D: {
      velocity: () => gsap.utils.random(380, 860),
      angle: () => gsap.utils.random(-150, -30),
      gravity: 1050,
    },
    rotation: () => gsap.utils.random(-540, 540),
    rotationX: () => gsap.utils.random(-720, 720),
    ease: 'none',
    onComplete: () => pieces.forEach((piece) => piece.remove()),
  });
  gsap.to(pieces, { opacity: 0, duration: 0.5, delay: 1.5 });
}

/**
 * Shown once after the server reports a paid or trialing plan. The caller decides
 * when; this component never reads or changes billing state.
 */
export default function SnapFamilyCelebration({
  lang,
  planId,
  planName,
  copy,
  apps,
  primaryHref,
  onSecondary,
  onClose,
}: SnapFamilyCelebrationProps) {
  const [open, setOpen] = useState(true);
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const confettiRef = useRef<HTMLDivElement>(null);

  function close() {
    setOpen(false);
    window.setTimeout(onClose, EXIT_MS);
  }

  useLayoutEffect(() => {
    if (!panel) return;
    let live = true;
    const fonts = document.fonts?.ready ?? Promise.resolve();
    const timeout = new Promise((resolve) => window.setTimeout(resolve, FONT_WAIT_MS));
    void Promise.race([fonts, timeout]).then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [panel]);

  useLayoutEffect(() => {
    if (!panel || !ready) return;
    const confetti = confettiRef.current;
    const $ = gsap.utils.selector(panel);
    const mm = gsap.matchMedia();

    mm.add(
      {
        sheet: '(max-width: 767px)',
        dialog: '(min-width: 768px)',
        reduce: '(prefers-reduced-motion: reduce)',
      },
      (context) => {
        const { sheet, reduce } = context.conditions as { sheet: boolean; reduce: boolean };
        if (reduce) {
          // fromTo: an app-wide reduced-motion transition can still report the hidden start value here.
          gsap.fromTo(panel, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'none' });
          return;
        }

        const icons = $('.sf-icon');
        const slots = $('.sf-slot');
        const tier = SplitText.create($('.sf-tier'), { type: 'chars', mask: 'chars', aria: 'none' });
        const title = SplitText.create($('.sf-title'), { type: 'words', mask: 'words' });

        // Start each icon as a bead on the thread, then let it fall into its card.
        icons.forEach((icon, index) => Flip.fit(icon, slots[index], { scale: true }));

        const tl = gsap.timeline({ defaults: { ease: 'sf-out' } });
        tl.from(panel, sheet ? { yPercent: 100, duration: 0.6 } : { y: 36, scale: 0.96, opacity: 0, duration: 0.5 }, 0)
          .from($('.sf-thread path'), { drawSVG: '0%', duration: 1.05, ease: 'sf-thread' }, 0.25)
          .from(icons, { opacity: 0, duration: 0.18, stagger: 0.2, ease: 'none' }, 0.4)
          .from($('.sf-icon img'), { scale: 0.2, rotation: -24, duration: 0.6, stagger: 0.2, ease: 'back.out(2.2)' }, 0.4)
          .from(tier.chars, { yPercent: 110, duration: 0.8, stagger: 0.05 }, 0.45)
          .from(title.words, { yPercent: 110, duration: 0.7, stagger: 0.07 }, 0.75)
          .from($('.sf-lead p:not(.sf-tier)'), { y: 14, opacity: 0, duration: 0.5, stagger: 0.07 }, 0.95)
          .from($('.sf-actions'), { opacity: 0, duration: 0.4 }, 0.9)
          .addLabel('drop', 1.5)
          .to(icons, { x: 0, y: 0, scaleX: 1, scaleY: 1, duration: 0.85, stagger: 0.09, ease: 'sf-land' }, 'drop')
          .from($('.sf-card-bg'), { opacity: 0, scale: 0.94, duration: 0.5, stagger: 0.09 }, 'drop+=0.15')
          .from($('.sf-card-text'), { opacity: 0, x: -8, duration: 0.45, stagger: 0.09 }, 'drop+=0.4')
          .from($('.sf-bead'), { scale: 0, transformOrigin: '50% 50%', duration: 0.4, stagger: 0.09, ease: 'back.out(3)' }, 'drop+=0.1')
          .add(() => {
            if (confetti) throwConfetti(confetti, $('.sf-knot')[0].getBoundingClientRect(), sheet ? 40 : 72);
          }, 'drop')
          .add(() => {
            tier.revert();
            title.revert();
          });

        return () => {
          tier.revert();
          title.revert();
          confetti?.replaceChildren();
        };
      },
    );

    return () => mm.revert();
  }, [panel, ready]);

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="sf-overlay">
          <Dialog.Content
            ref={setPanel}
            lang={lang}
            style={ready ? undefined : { opacity: 0 }}
            className={`sf-panel sf-${planId}`}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              (event.currentTarget as HTMLElement | null)?.focus();
            }}
          >
            <div className="sf-lead">
              <div className="sf-knot" aria-hidden="true">
                <svg className="sf-thread" viewBox="0 0 400 200" fill="none">
                  <path d="M-24 128C6 84 26 48 62 48C116 48 98 168 154 168C214 168 196 32 256 32C312 32 290 154 340 154C376 154 398 118 424 84" />
                  <circle className="sf-bead" cx="62" cy="48" r="5" />
                  <circle className="sf-bead" cx="154" cy="168" r="5" />
                  <circle className="sf-bead" cx="256" cy="32" r="5" />
                  <circle className="sf-bead" cx="340" cy="154" r="5" />
                </svg>
                <span className="sf-slot" style={{ left: '15.5%', top: '24%' }} />
                <span className="sf-slot" style={{ left: '38.5%', top: '84%' }} />
                <span className="sf-slot" style={{ left: '64%', top: '16%' }} />
                <span className="sf-slot" style={{ left: '85%', top: '77%' }} />
                <p className="sf-tier">{planName}</p>
              </div>
              <Dialog.Title className="sf-title">{copy.title}</Dialog.Title>
              <Dialog.Description className="sf-intro">{copy.intro}</Dialog.Description>
              <p className="sf-terms">{copy.terms}</p>
            </div>

            <div className="sf-family">
              <ul className="sf-apps">
                {apps.map((app) => {
                  const body = (
                    <>
                      <span className="sf-card-bg" />
                      <span className="sf-icon">
                        <img src={app.icon} alt="" width={44} height={44} />
                      </span>
                      <span className="sf-card-text">
                        <span className="sf-name">{app.name}</span>
                        <span className="sf-line">{app.line}</span>
                        <span className="sf-link">{app.linkLabel}</span>
                      </span>
                    </>
                  );
                  const className = `sf-card${app.highlighted ? ' sf-card--origin' : ''}`;
                  return (
                    <li key={app.id}>
                      {app.href ? (
                        <a className={className} href={app.href} target="_blank" rel="noopener noreferrer">
                          {body}
                        </a>
                      ) : (
                        <div className={className}>{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="sf-actions">
              {primaryHref ? (
                <a className="sf-primary" href={primaryHref}>
                  {copy.primary}
                </a>
              ) : (
                <button type="button" className="sf-primary" onClick={close}>
                  {copy.primary}
                </button>
              )}
              {copy.secondary && (
                <button
                  type="button"
                  className="sf-secondary"
                  onClick={() => {
                    onSecondary?.();
                    close();
                  }}
                >
                  {copy.secondary}
                </button>
              )}
            </div>

            <Dialog.Close className="sf-close" aria-label={copy.close}>
              <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
                <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
              </svg>
            </Dialog.Close>
          </Dialog.Content>
          <div ref={confettiRef} className="sf-confetti" aria-hidden="true" />
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
