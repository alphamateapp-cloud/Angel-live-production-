import React, { useEffect } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ANGEL_LOGO_URL } from '../data/angelCatalog';

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      onComplete();
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090612] overflow-hidden px-6"
    >
      {/* Royal radial ambient backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(155,92,255,0.26),rgba(245,196,81,0.09)_38%,transparent_70%)]"
      />

      {/* Lightweight ambient drifting feathers */}
      {!prefersReducedMotion &&
        [
          { left: '16%', top: '26%', delay: 0 },
          { left: '80%', top: '22%', delay: 0.55 },
          { left: '24%', top: '72%', delay: 1.05 },
          { left: '76%', top: '68%', delay: 1.4 },
        ].map((pos, i) => (
          <motion.div
            key={i}
            aria-hidden="true"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: [0, 0.7, 0], y: -48 }}
            transition={{ duration: 2.6, delay: pos.delay, repeat: Infinity, ease: 'easeInOut' }}
            style={{ left: pos.left, top: pos.top }}
            className="pointer-events-none absolute w-3 h-7 rounded-full bg-gradient-to-b from-white via-[#C084FC] to-transparent blur-[0.5px]"
          />
        ))}

      {/* True 3D horizontal Y-axis 360-degree logo rotation stage */}
      <div className="relative flex flex-col items-center">
        <div
          style={{ perspective: '1100px' }}
          className="relative w-52 h-52 sm:w-64 sm:h-64 flex items-center justify-center"
        >
          {/* Soft golden-amethyst 3D aura pulse synchronized with the sideways turn */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0.25, scale: 0.85 }}
            animate={
              prefersReducedMotion
                ? { opacity: 0.55, scale: 1 }
                : { opacity: [0.25, 0.72, 0.45, 0.6], scale: [0.85, 1.08, 0.96, 1] }
            }
            transition={{ duration: 1.65, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-4 rounded-full bg-gradient-to-tr from-[#9B5CFF]/35 via-[#F5C451]/30 to-[#9B5CFF]/35 blur-2xl"
          />

          {/* Vertically upright 3D object flipping horizontally around Y-axis only */}
          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 0, scale: 0.96 }
                : { opacity: 0, scale: 0.82, rotateY: 0 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1, scale: 1 }
                : {
                    opacity: [0, 1, 1, 1],
                    scale: [0.82, 1.06, 1.02, 1],
                    rotateY: [0, 180, 360],
                  }
            }
            transition={{
              duration: 1.65,
              times: [0, 0.48, 1],
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{
              transformStyle: 'preserve-3d',
              willChange: 'transform, opacity',
            }}
            className="relative z-10 w-full h-full flex items-center justify-center"
          >
            {/* Front face */}
            <img
              src={ANGEL_LOGO_URL}
              alt="Angel Live"
              referrerPolicy="no-referrer"
              style={{
                backfaceVisibility: 'hidden',
                transform: 'translateZ(4px)',
              }}
              className="absolute inset-0 w-full h-full object-contain drop-shadow-[0_16px_38px_rgba(245,196,81,0.34)]"
            />
            {/* Back face (visible cleanly during the 90°-270° sideways spin for true 3D coin/emblem realism) */}
            <img
              src={ANGEL_LOGO_URL}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              style={{
                backfaceVisibility: 'hidden',
                transform: 'rotateY(180deg) translateZ(4px)',
                filter: 'brightness(1.06) saturate(1.12)',
              }}
              className="absolute inset-0 w-full h-full object-contain drop-shadow-[0_16px_38px_rgba(155,92,255,0.42)]"
            />
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.05, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="mt-5 text-center space-y-2"
        >
          <p className="text-xs tracking-[0.22em] text-[#F5C451] font-semibold">
            Welcome to Angel Live
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Videos · Live · Party · Chat
          </h1>
          <p className="text-sm text-[#B8AED1]">
            Discover creators, go live in 1v1 PK, and join royal party rooms
          </p>
        </motion.div>

        <motion.button
          type="button"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.4, duration: 0.3 }}
          onClick={onComplete}
          className="mt-7 min-h-[44px] px-7 py-2.5 rounded-xl bg-gradient-to-r from-[#D99B26] via-[#F5C451] to-[#D99B26] text-[#140D04] font-semibold text-sm shadow-[0_8px_28px_rgba(245,196,81,0.32)] hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
        >
          Enter Angel Live
        </motion.button>
      </div>
    </motion.div>
  );
};
