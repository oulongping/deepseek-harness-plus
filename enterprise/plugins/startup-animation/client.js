window.__ModuleLoader__.load({
  id: '@local/startup-animation',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'startup-animation';
    const dictionaries = {
      zh: {
        appName: 'DeepSeek Harness Plus',
        tagline: '正在启动',
        skip: '跳过',
      },
      en: {
        appName: 'DeepSeek Harness Plus',
        tagline: 'Starting up',
        skip: 'Skip',
      },
    };
    let played = false;

    function makeRandom(seed) {
      return function random() {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };
    }

    const stars = (() => {
      const random = makeRandom(20261218);
      const list = [];
      for (let i = 0; i < 36; i += 1) {
        const left = `${(random() * 100).toFixed(2)}%`;
        const top = `${(random() * 100).toFixed(2)}%`;
        const size = `${(0.8 + random() * 1.8).toFixed(2)}px`;
        list.push({
          left,
          top,
          width: size,
          height: size,
          animationDuration: `${(5 + random() * 7).toFixed(2)}s`,
          animationDelay: `${(-random() * 9).toFixed(2)}s`,
        });
      }
      return list;
    })();

    const streaks = (() => {
      const random = makeRandom(77123);
      const list = [];
      const count = 12;
      for (let i = 0; i < count; i += 1) {
        list.push({
          '--angle': `${(i * (360 / count) + (random() * 10 - 5)).toFixed(1)}deg`,
          '--len': `${(18 + random() * 16).toFixed(1)}vmax`,
          '--delay': `${(random() * 160).toFixed(0)}ms`,
        });
      }
      return list;
    })();

    const sparks = (() => {
      const random = makeRandom(445566);
      const list = [];
      const colors = ['a', 'b', 'c'];
      for (let i = 0; i < 20; i += 1) {
        list.push({
          color: colors[i % colors.length],
          style: {
            '--angle': `${(random() * 360).toFixed(1)}deg`,
            '--radius': `${(70 + random() * 120).toFixed(0)}px`,
            '--size': `${(2 + random() * 2.4).toFixed(1)}px`,
            '--dur': `${(760 + random() * 420).toFixed(0)}ms`,
            '--delay': `${(380 + random() * 160).toFixed(0)}ms`,
          },
        });
      }
      return list;
    })();

    const css = `
.dsh-startup-splash {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding-bottom: 6vh;
  overflow: hidden;
  --dsh-sp-wash-1: rgba(77, 107, 254, 0.18);
  --dsh-sp-wash-2: rgba(139, 92, 246, 0.14);
  --dsh-sp-wash-3: rgba(34, 211, 238, 0.14);
  --dsh-sp-blob-1: rgba(77, 107, 254, 0.30);
  --dsh-sp-blob-2: rgba(139, 92, 246, 0.22);
  --dsh-sp-blob-3: rgba(34, 211, 238, 0.26);
  --dsh-sp-blob-opacity: 0.5;
  --dsh-sp-ray: rgba(90, 130, 255, 0.14);
  --dsh-sp-ray-opacity: 0.25;
  --dsh-sp-grid-line: rgba(70, 110, 255, 0.24);
  --dsh-sp-grid-opacity: 0.6;
  --dsh-sp-streak: rgba(52, 84, 255, 0.6);
  --dsh-sp-streak-tip: #4d7dff;
  --dsh-sp-star: rgba(70, 100, 190, 0.5);
  --dsh-sp-horizon: rgba(100, 140, 255, 0.18);
  --dsh-sp-ripple: rgba(77, 107, 254, 0.32);
  --dsh-sp-flash-core: rgba(214, 235, 255, 0.95);
  --dsh-sp-flash-glow: rgba(77, 107, 254, 0.4);
  --dsh-sp-shock: rgba(77, 107, 254, 0.5);
  --dsh-sp-orb-glass-a: rgba(255, 255, 255, 0.85);
  --dsh-sp-orb-glass-b: rgba(255, 255, 255, 0.25);
  --dsh-sp-orb-stroke: rgba(30, 50, 120, 0.16);
  --dsh-sp-orb-glow: rgba(77, 107, 254, 0.35);
  --dsh-sp-orb-inner-shadow: rgba(60, 90, 160, 0.12);
  --dsh-sp-spark-a: #38bdf8;
  --dsh-sp-spark-b: #8b5cf6;
  --dsh-sp-spark-c: #4d6bfe;
  --dsh-sp-cyan: #0ea5c6;
  --dsh-sp-progress-head: #334cff;
  --dsh-sp-title-shine: #2f5cff;
  --dsh-sp-gyro-dot: #334cff;
  --dsh-sp-grain-opacity: 0.035;
  --dsh-sp-backdrop: linear-gradient(
    180deg,
    rgba(251, 252, 255, 0.92) 0%,
    rgba(241, 245, 255, 0.92) 60%,
    rgba(233, 239, 255, 0.92) 100%
  );
  --dsh-sp-accent: var(--dsw-alias-state-business-primary, var(--dsw-static-deepseek-450, #5686fe));
  background:
    radial-gradient(120% 85% at 50% -10%, var(--dsh-sp-wash-1), transparent 58%),
    radial-gradient(100% 80% at 100% 105%, var(--dsh-sp-wash-2), transparent 60%),
    radial-gradient(90% 70% at 0% 95%, var(--dsh-sp-wash-3), transparent 60%),
    var(--dsh-sp-backdrop),
    var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  font-family: inherit;
  opacity: 1;
  transition: opacity 500ms cubic-bezier(0.4, 0, 0.2, 1);
}
[data-ds-dark-theme] .dsh-startup-splash {
  --dsh-sp-wash-1: rgba(77, 107, 254, 0.30);
  --dsh-sp-wash-2: rgba(139, 92, 246, 0.24);
  --dsh-sp-wash-3: rgba(34, 211, 238, 0.16);
  --dsh-sp-blob-1: rgba(77, 107, 254, 0.55);
  --dsh-sp-blob-2: rgba(139, 92, 246, 0.42);
  --dsh-sp-blob-3: rgba(34, 211, 238, 0.28);
  --dsh-sp-blob-opacity: 0.55;
  --dsh-sp-ray: rgba(130, 160, 255, 0.22);
  --dsh-sp-ray-opacity: 0.22;
  --dsh-sp-grid-line: rgba(130, 170, 255, 0.34);
  --dsh-sp-grid-opacity: 0.75;
  --dsh-sp-streak: rgba(180, 205, 255, 0.85);
  --dsh-sp-streak-tip: #ffffff;
  --dsh-sp-star: rgba(255, 255, 255, 0.85);
  --dsh-sp-horizon: rgba(110, 150, 255, 0.30);
  --dsh-sp-ripple: rgba(140, 165, 255, 0.42);
  --dsh-sp-flash-core: rgba(235, 242, 255, 0.95);
  --dsh-sp-flash-glow: rgba(86, 134, 254, 0.55);
  --dsh-sp-shock: rgba(150, 180, 255, 0.8);
  --dsh-sp-orb-glass-a: rgba(255, 255, 255, 0.16);
  --dsh-sp-orb-glass-b: rgba(255, 255, 255, 0.03);
  --dsh-sp-orb-stroke: rgba(255, 255, 255, 0.20);
  --dsh-sp-orb-glow: rgba(86, 134, 254, 0.50);
  --dsh-sp-orb-inner-shadow: rgba(4, 8, 24, 0.35);
  --dsh-sp-spark-a: #7dd3fc;
  --dsh-sp-spark-b: #a78bfa;
  --dsh-sp-spark-c: #ffffff;
  --dsh-sp-cyan: #38d9f5;
  --dsh-sp-progress-head: #e6f7ff;
  --dsh-sp-title-shine: #38d9f5;
  --dsh-sp-gyro-dot: #e6f8ff;
  --dsh-sp-grain-opacity: 0.05;
  --dsh-sp-backdrop: linear-gradient(
    180deg,
    rgba(7, 11, 24, 0.9) 0%,
    rgba(5, 7, 15, 0.9) 55%,
    rgba(3, 5, 11, 0.9) 100%
  );
}
.dsh-startup-splash::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  opacity: var(--dsh-sp-grain-opacity);
  mix-blend-mode: overlay;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}
.dsh-startup-splash__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
}
.dsh-startup-splash__blob {
  position: absolute;
  border-radius: 50%;
  opacity: var(--dsh-sp-blob-opacity);
  will-change: transform;
}
.dsh-startup-splash__blob--a {
  width: 58vmax;
  height: 58vmax;
  left: -16vmax;
  top: -22vmax;
  background: radial-gradient(circle at 50% 50%, var(--dsh-sp-blob-1), transparent 65%);
  animation: dsh-startup-drift-a 15s ease-in-out infinite alternate;
}
.dsh-startup-splash__blob--b {
  width: 62vmax;
  height: 62vmax;
  right: -18vmax;
  bottom: -24vmax;
  background: radial-gradient(circle at 50% 50%, var(--dsh-sp-blob-2), transparent 65%);
  animation: dsh-startup-drift-b 18s ease-in-out infinite alternate;
}
.dsh-startup-splash__blob--c {
  width: 42vmax;
  height: 42vmax;
  left: 30%;
  top: 52%;
  background: radial-gradient(circle at 50% 50%, var(--dsh-sp-blob-3), transparent 65%);
  animation: dsh-startup-drift-c 13s ease-in-out infinite alternate;
}
.dsh-startup-splash__horizon {
  position: absolute;
  left: 50%;
  bottom: -32vmin;
  width: 150vmax;
  height: 62vmin;
  transform: translateX(-50%);
  pointer-events: none;
  background: radial-gradient(50% 50% at 50% 50%, var(--dsh-sp-horizon), transparent 70%);
}
.dsh-startup-splash__grid {
  position: absolute;
  left: -30%;
  right: -30%;
  bottom: -8vh;
  height: 50vh;
  background-image:
    linear-gradient(var(--dsh-sp-grid-line) 1px, transparent 1px),
    linear-gradient(90deg, var(--dsh-sp-grid-line) 1px, transparent 1px);
  background-size: 52px 44px;
  transform: perspective(520px) rotateX(58deg) translateY(0);
  transform-origin: 50% 100%;
  -webkit-mask-image: linear-gradient(to top, #000 0%, rgba(0, 0, 0, 0.65) 40%, transparent 95%);
  mask-image: linear-gradient(to top, #000 0%, rgba(0, 0, 0, 0.65) 40%, transparent 95%);
  opacity: var(--dsh-sp-grid-opacity);
  animation: dsh-startup-grid-slide 2.6s linear infinite;
  pointer-events: none;
}
.dsh-startup-splash__stars {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.dsh-startup-splash__star {
  position: absolute;
  display: block;
  border-radius: 50%;
  background: var(--dsh-sp-star);
  box-shadow: 0 0 6px var(--dsh-sp-star);
  opacity: 0;
  animation: dsh-startup-star 6s ease-in-out 0s infinite;
}
.dsh-startup-splash__streaks {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.dsh-startup-splash__streak {
  position: absolute;
  left: 50%;
  top: 50%;
  display: block;
  width: var(--len, 26vmax);
  height: 1.5px;
  border-radius: 999px;
  transform-origin: 0 50%;
  background: linear-gradient(90deg, transparent, var(--dsh-sp-streak) 72%, var(--dsh-sp-streak-tip));
  opacity: 0;
  animation: dsh-startup-streak 860ms cubic-bezier(0.2, 0.7, 0.2, 1) var(--delay, 0ms) both;
}
.dsh-startup-splash__content {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0 24px;
  text-align: center;
  transition:
    transform 500ms cubic-bezier(0.4, 0, 0.2, 1),
    filter 500ms ease;
}
.dsh-startup-splash[data-leaving='true'] .dsh-startup-splash__content {
  transform: scale(1.06) translateY(-8px);
  filter: blur(6px);
}
.dsh-startup-splash__stage {
  position: relative;
  width: clamp(260px, 50vmin, 460px);
  aspect-ratio: 1 / 1;
  display: grid;
  place-items: center;
  animation: dsh-startup-stage-in 900ms cubic-bezier(0.16, 0.84, 0.24, 1) both;
}
.dsh-startup-splash__rays {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 170vmax;
  height: 170vmax;
  transform: translate(-50%, -50%);
  background: repeating-conic-gradient(
    from 0deg at 50% 50%,
    transparent 0deg,
    var(--dsh-sp-ray) 4deg,
    transparent 9deg,
    transparent 22deg
  );
  -webkit-mask-image: radial-gradient(circle at 50% 50%, transparent 0%, #000 16%, transparent 46%);
  mask-image: radial-gradient(circle at 50% 50%, transparent 0%, #000 16%, transparent 46%);
  opacity: var(--dsh-sp-ray-opacity);
  animation: dsh-startup-rays-spin 80s linear infinite;
  pointer-events: none;
  z-index: 0;
}
.dsh-startup-splash__ripples {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
  z-index: 0;
}
.dsh-startup-splash__ripples i {
  position: absolute;
  width: 42%;
  aspect-ratio: 1 / 1;
  border-radius: 50%;
  border: 1px solid var(--dsh-sp-ripple);
  opacity: 0;
  animation: dsh-startup-ripple 2.7s cubic-bezier(0.2, 0.6, 0.3, 1) infinite;
}
.dsh-startup-splash__ripples i:nth-child(2) {
  animation-delay: 0.9s;
}
.dsh-startup-splash__ripples i:nth-child(3) {
  animation-delay: 1.8s;
}
.dsh-startup-splash__gyro {
  position: absolute;
  inset: 0;
  perspective: 900px;
  pointer-events: none;
  z-index: 1;
  animation: dsh-startup-fade-in 800ms 140ms ease both;
}
.dsh-startup-splash__gyro-inner {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  animation: dsh-startup-gyro-in 1100ms 180ms cubic-bezier(0.16, 0.84, 0.24, 1) both;
}
.dsh-startup-splash__gyro-tilt {
  position: absolute;
  left: 50%;
  top: 50%;
  aspect-ratio: 1 / 1;
  transform: translate(-50%, -50%) rotateX(72deg) rotateZ(var(--tilt, 0deg));
}
.dsh-startup-splash__gyro-tilt--a {
  width: 100%;
  --tilt: 0deg;
}
.dsh-startup-splash__gyro-tilt--b {
  width: 84%;
  --tilt: 60deg;
}
.dsh-startup-splash__gyro-tilt--c {
  width: 68%;
  --tilt: -60deg;
}
.dsh-startup-splash__gyro-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(
    from 0deg,
    transparent 0 38%,
    var(--dsh-sp-cyan) 52%,
    var(--dsw-static-deepseek-450, #5686fe) 68%,
    transparent 82% 100%
  );
  -webkit-mask: radial-gradient(circle farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px));
  mask: radial-gradient(circle farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px));
  filter: drop-shadow(0 0 8px rgba(77, 107, 254, 0.6));
  opacity: 0.9;
  animation: dsh-startup-spin 6s linear infinite;
}
.dsh-startup-splash__gyro-tilt--b .dsh-startup-splash__gyro-ring {
  animation-duration: 7.5s;
  animation-direction: reverse;
}
.dsh-startup-splash__gyro-tilt--c .dsh-startup-splash__gyro-ring {
  animation-duration: 9s;
  opacity: 0.75;
}
.dsh-startup-splash__gyro-ring i {
  position: absolute;
  left: 50%;
  top: -3px;
  width: 6px;
  height: 6px;
  margin-left: -3px;
  border-radius: 50%;
  background: var(--dsh-sp-gyro-dot);
  box-shadow: 0 0 10px #7dd3fc, 0 0 20px var(--dsh-sp-cyan);
}
.dsh-startup-splash__flash {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 160vmax;
  height: 160vmax;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: radial-gradient(
    circle,
    var(--dsh-sp-flash-core) 0%,
    var(--dsh-sp-flash-glow) 11%,
    transparent 42%
  );
  opacity: 0;
  pointer-events: none;
  z-index: 1;
  animation: dsh-startup-flash 820ms 360ms ease-out both;
}
.dsh-startup-splash__shock {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
  z-index: 1;
}
.dsh-startup-splash__shock i {
  position: absolute;
  width: 38%;
  aspect-ratio: 1 / 1;
  border-radius: 50%;
  border: 2px solid var(--dsh-sp-shock);
  opacity: 0;
  animation: dsh-startup-shock 1000ms cubic-bezier(0.16, 0.7, 0.3, 1) both;
}
.dsh-startup-splash__shock i:nth-child(1) {
  animation-delay: 380ms;
}
.dsh-startup-splash__shock i:nth-child(2) {
  animation-delay: 520ms;
  border-width: 1px;
}
.dsh-startup-splash__orb-wrap {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 42%;
  aspect-ratio: 1 / 1;
  transform: translate(-50%, -50%);
  z-index: 2;
  animation: dsh-startup-orb-in 950ms 100ms cubic-bezier(0.16, 0.84, 0.24, 1) both;
}
.dsh-startup-splash__orb-glow {
  position: absolute;
  inset: -90%;
  border-radius: 50%;
  background: radial-gradient(circle, var(--dsh-sp-orb-glow) 0%, transparent 65%);
  filter: blur(18px);
  opacity: 0.85;
  animation: dsh-startup-orb-glow 3.4s ease-in-out infinite alternate;
  pointer-events: none;
}
.dsh-startup-splash__orb {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
  overflow: hidden;
  background:
    radial-gradient(circle at 32% 26%, var(--dsh-sp-orb-glass-a), transparent 55%),
    linear-gradient(160deg, var(--dsh-sp-orb-glass-a), var(--dsh-sp-orb-glass-b) 60%, transparent);
  border: 1px solid var(--dsh-sp-orb-stroke);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.35),
    inset 0 -18px 30px var(--dsh-sp-orb-inner-shadow),
    0 0 44px var(--dsh-sp-orb-glow);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}
.dsh-startup-splash__orb-sheen {
  position: absolute;
  top: -30%;
  left: -45%;
  width: 45%;
  height: 170%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.6), transparent);
  transform: rotate(22deg) translateX(-60%);
  opacity: 0;
  animation: dsh-startup-sheen 1200ms 420ms cubic-bezier(0.3, 0, 0.2, 1) both;
  pointer-events: none;
}
.dsh-startup-splash__mark {
  display: block;
  width: 62%;
  height: auto;
  overflow: visible;
  filter: drop-shadow(0 0 14px rgba(77, 107, 254, 0.65));
  animation: dsh-startup-core-float 3.2s ease-in-out infinite alternate;
}
.dsh-startup-splash__orb-ring {
  position: absolute;
  inset: -13%;
  border-radius: 50%;
  background: conic-gradient(
    from 0deg,
    transparent 0 58%,
    var(--dsh-sp-cyan) 72%,
    var(--dsh-sp-accent) 86%,
    transparent 100%
  );
  -webkit-mask: radial-gradient(circle farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px));
  mask: radial-gradient(circle farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px));
  filter: drop-shadow(0 0 8px rgba(86, 134, 254, 0.75));
  opacity: 0.9;
  animation: dsh-startup-spin 5s linear infinite;
  pointer-events: none;
}
.dsh-startup-splash__burst {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 3;
}
.dsh-startup-splash__spark {
  position: absolute;
  left: 50%;
  top: 50%;
  display: block;
  width: var(--size, 3px);
  height: var(--size, 3px);
  margin: calc(var(--size, 3px) / -2);
  border-radius: 50%;
  background: var(--spark, var(--dsh-sp-spark-a));
  box-shadow: 0 0 8px var(--spark, var(--dsh-sp-spark-a));
  opacity: 0;
  animation: dsh-startup-spark var(--dur, 900ms) cubic-bezier(0.15, 0.7, 0.25, 1) var(--delay, 400ms) both;
}
.dsh-startup-splash__spark--a {
  --spark: var(--dsh-sp-spark-a);
}
.dsh-startup-splash__spark--b {
  --spark: var(--dsh-sp-spark-b);
}
.dsh-startup-splash__spark--c {
  --spark: var(--dsh-sp-spark-c);
}
.dsh-startup-splash__title {
  margin: 4px 0 0;
  font-size: clamp(26px, 7vw, 46px);
  font-weight: 660;
  line-height: 1.12;
  letter-spacing: -0.01em;
  background-image:
    linear-gradient(100deg, transparent 42%, var(--dsh-sp-title-shine) 50%, transparent 58%),
    linear-gradient(
      180deg,
      var(--dsw-alias-label-primary),
      color-mix(in srgb, var(--dsw-alias-label-primary) 62%, var(--dsw-static-deepseek-450, #5686fe))
    );
  background-size: 250% 100%, 100% 100%;
  background-position: 0 0, 0 0;
  background-repeat: no-repeat;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
  animation:
    dsh-startup-title-in 800ms 260ms cubic-bezier(0.16, 0.84, 0.24, 1) both,
    dsh-startup-title-sheen 2200ms 600ms ease-in-out both;
}
.dsh-startup-splash__tagline {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  margin: 16px 0 0;
  font-size: 12px;
  line-height: 1.4;
  letter-spacing: 0.28em;
  color: var(--dsw-alias-label-secondary);
  animation: dsh-startup-fade-up 700ms 540ms cubic-bezier(0.16, 0.84, 0.24, 1) both;
}
.dsh-startup-splash__dots {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.dsh-startup-splash__dots i {
  display: block;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--dsh-sp-accent);
  animation: dsh-startup-dot 1.2s ease-in-out infinite;
}
.dsh-startup-splash__dots i:nth-child(2) {
  animation-delay: 0.16s;
}
.dsh-startup-splash__dots i:nth-child(3) {
  animation-delay: 0.32s;
}
.dsh-startup-splash__progress {
  position: relative;
  width: clamp(170px, 18vw, 220px);
  height: 3px;
  margin-top: 22px;
  border-radius: 999px;
  overflow: clip;
  overflow-clip-margin: 14px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  animation: dsh-startup-fade-up 600ms 660ms cubic-bezier(0.16, 0.84, 0.24, 1) both;
}
.dsh-startup-splash__progress i {
  position: absolute;
  top: 0;
  left: 0;
  width: 40%;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(
    90deg,
    transparent,
    var(--dsh-sp-accent) 28%,
    var(--dsh-sp-cyan) 68%,
    var(--dsh-sp-progress-head)
  );
  box-shadow: 0 0 16px rgba(77, 107, 254, 0.75);
  animation: dsh-startup-progress 1.4s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}
.dsh-startup-splash__progress i::after {
  content: '';
  position: absolute;
  top: 50%;
  right: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsh-sp-progress-head);
  box-shadow: 0 0 10px var(--dsh-sp-cyan), 0 0 20px var(--dsw-static-deepseek-450, #5686fe);
  transform: translate(50%, -50%);
}
.dsh-startup-splash__skip {
  position: absolute;
  z-index: 4;
  right: max(22px, env(safe-area-inset-right));
  bottom: max(22px, env(safe-area-inset-bottom));
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 7px 14px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 72%, transparent);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.4;
  cursor: pointer;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  transition: background 180ms ease, color 180ms ease, border-color 180ms ease;
}
.dsh-startup-splash__skip:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-startup-splash__skip:focus-visible {
  outline: 2px solid var(--dsw-static-deepseek-450, #5686fe);
  outline-offset: 3px;
}
.dsh-startup-splash__skip kbd {
  padding: 1px 5px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 5px;
  font: inherit;
  font-size: 10.5px;
  letter-spacing: 0.04em;
  opacity: 0.8;
}
@keyframes dsh-startup-stage-in {
  from { opacity: 0; transform: scale(0.78) translateY(12px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}
@keyframes dsh-startup-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes dsh-startup-gyro-in {
  from { opacity: 0; transform: scale(0.55); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes dsh-startup-orb-in {
  from { opacity: 0; transform: translate(-50%, -50%) scale(0.4); filter: blur(8px); }
  to { opacity: 1; transform: translate(-50%, -50%) scale(1); filter: blur(0); }
}
@keyframes dsh-startup-orb-glow {
  from { opacity: 0.65; transform: scale(0.94); }
  to { opacity: 1; transform: scale(1.06); }
}
@keyframes dsh-startup-flash {
  0% { opacity: 0; transform: translate(-50%, -50%) scale(0.5); }
  12% { opacity: 1; transform: translate(-50%, -50%) scale(0.9); }
  38% { opacity: 0.55; transform: translate(-50%, -50%) scale(1.05); }
  100% { opacity: 0; transform: translate(-50%, -50%) scale(1.2); }
}
@keyframes dsh-startup-shock {
  0% { transform: scale(0.4); opacity: 0; }
  12% { opacity: 0.9; }
  100% { transform: scale(4.6); opacity: 0; }
}
@keyframes dsh-startup-spark {
  0% { transform: rotate(var(--angle, 0deg)) translateY(0) scale(1); opacity: 0; }
  10% { opacity: 1; }
  100% { transform: rotate(var(--angle, 0deg)) translateY(calc(var(--radius, 120px) * -1)) scale(0.3); opacity: 0; }
}
@keyframes dsh-startup-sheen {
  0% { opacity: 0; transform: rotate(22deg) translateX(-60%); }
  20% { opacity: 1; }
  100% { opacity: 0; transform: rotate(22deg) translateX(420%); }
}
@keyframes dsh-startup-core-float {
  from { transform: translateY(2px) scale(0.985); }
  to { transform: translateY(-3px) scale(1.03); }
}
@keyframes dsh-startup-title-in {
  from { opacity: 0; transform: translateY(14px); filter: blur(6px); }
  to { opacity: 1; transform: translateY(0); filter: blur(0); }
}
@keyframes dsh-startup-title-sheen {
  0% { background-position: 150% 0, 0 0; }
  100% { background-position: -90% 0, 0 0; }
}
@keyframes dsh-startup-fade-up {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes dsh-startup-spin {
  to { transform: rotate(360deg); }
}
@keyframes dsh-startup-rays-spin {
  from { transform: translate(-50%, -50%) rotate(0deg); }
  to { transform: translate(-50%, -50%) rotate(360deg); }
}
@keyframes dsh-startup-ripple {
  0% { transform: scale(0.78); opacity: 0; }
  16% { opacity: 0.6; }
  100% { transform: scale(2.35); opacity: 0; }
}
@keyframes dsh-startup-dot {
  0%, 70%, 100% { opacity: 0.25; transform: translateY(0); }
  35% { opacity: 1; transform: translateY(-2px); }
}
@keyframes dsh-startup-progress {
  0% { transform: translateX(-130%); }
  100% { transform: translateX(340%); }
}
@keyframes dsh-startup-star {
  0% { transform: translateY(10px) scale(0.6); opacity: 0; }
  35% { opacity: 0.75; }
  70% { opacity: 0.6; }
  100% { transform: translateY(-40px) scale(1); opacity: 0; }
}
@keyframes dsh-startup-streak {
  0% { transform: rotate(var(--angle, 0deg)) translateX(48vmax) scaleX(0.4); opacity: 0; }
  18% { opacity: 1; }
  70% { opacity: 0.9; }
  100% { transform: rotate(var(--angle, 0deg)) translateX(4vmax) scaleX(0.08); opacity: 0; }
}
@keyframes dsh-startup-grid-slide {
  from { transform: perspective(520px) rotateX(58deg) translateY(0); }
  to { transform: perspective(520px) rotateX(58deg) translateY(44px); }
}
@keyframes dsh-startup-drift-a {
  from { transform: translate3d(-2vmin, -2vmin, 0) scale(0.94); }
  to { transform: translate3d(3vmin, 2vmin, 0) scale(1.06); }
}
@keyframes dsh-startup-drift-b {
  from { transform: translate3d(2vmin, 2vmin, 0) scale(1.04); }
  to { transform: translate3d(-3vmin, -2vmin, 0) scale(0.93); }
}
@keyframes dsh-startup-drift-c {
  from { transform: translate3d(-2vmin, 1vmin, 0) scale(0.96); }
  to { transform: translate3d(2vmin, -2vmin, 0) scale(1.05); }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-startup-splash,
  .dsh-startup-splash * {
    animation: none !important;
    transition: none !important;
  }
  .dsh-startup-splash__rays,
  .dsh-startup-splash__grid,
  .dsh-startup-splash__streaks,
  .dsh-startup-splash__stars,
  .dsh-startup-splash__gyro,
  .dsh-startup-splash__shock,
  .dsh-startup-splash__burst,
  .dsh-startup-splash__flash,
  .dsh-startup-splash__progress,
  .dsh-startup-splash__ripples,
  .dsh-startup-splash__orb-ring,
  .dsh-startup-splash__orb-sheen {
    display: none;
  }
}
@media (max-width: 520px) {
  .dsh-startup-splash__tagline {
    letter-spacing: 0.2em;
  }
}
`;

    function prefersReducedMotion() {
      return typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function StartupAnimation({ t }) {
      const [leaving, setLeaving] = React.useState(false);
      const [done, setDone] = React.useState(() => played);
      const skipRef = React.useRef(null);
      const splashRef = React.useRef(null);
      const previousFocusRef = React.useRef(null);
      const outsideFocusRef = React.useRef(null);

      const restoreFocus = () => {
        const previous = previousFocusRef.current;
        const outside = outsideFocusRef.current;
        previousFocusRef.current = null;
        outsideFocusRef.current = null;
        const target = previous instanceof HTMLElement
          && previous !== document.body
          && previous.isConnected
          ? previous
          : (outside instanceof HTMLElement
            && outside !== document.body
            && outside.isConnected
            ? outside
            : null);
        if (target !== null) target.focus({ preventScroll: true });
      };

      React.useEffect(() => {
        if (done) return undefined;
        played = true;
        const reduced = prefersReducedMotion();
        const delay = leaving
          ? (reduced ? 0 : 500)
          : (reduced ? 900 : 2500);
        const timer = window.setTimeout(() => {
          if (leaving) setDone(true);
          else setLeaving(true);
        }, delay);
        return () => window.clearTimeout(timer);
      }, [leaving, done]);

      React.useEffect(() => {
        if (done) return undefined;
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setLeaving(true);
          }
          if (event.key === 'Tab') {
            event.preventDefault();
            event.stopPropagation();
            skipRef.current?.focus({ preventScroll: true });
          }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
      }, [done]);

      React.useEffect(() => {
        if (done) return undefined;
        previousFocusRef.current = document.activeElement;
        const splash = splashRef.current;
        const focusSkip = () => skipRef.current?.focus({ preventScroll: true });
        focusSkip();
        const onFocusIn = (event) => {
          const target = event.target;
          if (splash !== null && target instanceof Node && splash.contains(target)) return;
          if (target instanceof HTMLElement) outsideFocusRef.current = target;
          focusSkip();
        };
        const onWindowFocus = () => {
          const active = document.activeElement;
          if (splash !== null && active instanceof Node && splash.contains(active)) return;
          if (active instanceof HTMLElement) outsideFocusRef.current = active;
          focusSkip();
        };
        document.addEventListener('focusin', onFocusIn, true);
        window.addEventListener('focus', onWindowFocus);
        return () => {
          document.removeEventListener('focusin', onFocusIn, true);
          window.removeEventListener('focus', onWindowFocus);
          restoreFocus();
        };
      }, [done]);

      if (done) return null;

      const skip = () => setLeaving(true);
      return h(React.Fragment, null,
        h('style', null, css),
        h('div', {
          ref: splashRef,
          className: 'dsh-startup-splash',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': 'dsh-startup-splash-title',
          'aria-describedby': 'dsh-startup-splash-tagline',
          'data-leaving': leaving ? 'true' : undefined,
          style: { opacity: leaving ? 0 : 1 },
          onClick: skip,
        },
          h('div', {
            className: 'dsh-startup-splash__bg',
            'aria-hidden': true,
          },
            h('div', { className: 'dsh-startup-splash__blob dsh-startup-splash__blob--a' }),
            h('div', { className: 'dsh-startup-splash__blob dsh-startup-splash__blob--b' }),
            h('div', { className: 'dsh-startup-splash__blob dsh-startup-splash__blob--c' }),
            h('div', { className: 'dsh-startup-splash__horizon' }),
            h('div', { className: 'dsh-startup-splash__grid' }),
            h('div', { className: 'dsh-startup-splash__stars' },
              stars.map((star, index) => h('span', {
                key: index,
                className: 'dsh-startup-splash__star',
                style: star,
              }))
            ),
            h('div', { className: 'dsh-startup-splash__streaks' },
              streaks.map((streak, index) => h('i', {
                key: index,
                className: 'dsh-startup-splash__streak',
                style: streak,
              }))
            )
          ),
          h('div', { className: 'dsh-startup-splash__content' },
            h('div', {
              className: 'dsh-startup-splash__stage',
              'aria-hidden': true,
            },
              h('div', { className: 'dsh-startup-splash__rays' }),
              h('div', { className: 'dsh-startup-splash__ripples' },
                h('i'),
                h('i'),
                h('i')
              ),
              h('div', { className: 'dsh-startup-splash__gyro' },
                h('div', { className: 'dsh-startup-splash__gyro-inner' },
                  ['a', 'b', 'c'].map((key) => h('div', {
                    key,
                    className: `dsh-startup-splash__gyro-tilt dsh-startup-splash__gyro-tilt--${key}`,
                  },
                    h('div', { className: 'dsh-startup-splash__gyro-ring' }, h('i'))
                  ))
                )
              ),
              h('div', { className: 'dsh-startup-splash__flash' }),
              h('div', { className: 'dsh-startup-splash__shock' },
                h('i'),
                h('i')
              ),
              h('div', { className: 'dsh-startup-splash__orb-wrap' },
                h('div', { className: 'dsh-startup-splash__orb-glow' }),
                h('div', { className: 'dsh-startup-splash__orb' },
                  h('div', { className: 'dsh-startup-splash__orb-sheen' }),
                  h('svg', {
                    className: 'dsh-startup-splash__mark',
                    viewBox: '0 0 120 120',
                    width: 120,
                    height: 120,
                    focusable: 'false',
                  },
                    h('defs', null,
                      h('linearGradient', {
                        id: 'dsh-startup-core-grad',
                        x1: '0',
                        y1: '0',
                        x2: '1',
                        y2: '1',
                      },
                        h('stop', {
                          offset: '0%',
                          stopColor: 'var(--dsw-static-deepseek-300, #b7c8fe)',
                        }),
                        h('stop', {
                          offset: '45%',
                          stopColor: 'var(--dsw-static-deepseek-450, #5686fe)',
                        }),
                        h('stop', {
                          offset: '100%',
                          stopColor: '#8b5cf6',
                        })
                      ),
                      h('mask', {
                        id: 'dsh-startup-core-mask',
                        maskUnits: 'userSpaceOnUse',
                        x: '0',
                        y: '0',
                        width: '120',
                        height: '120',
                      },
                        h('rect', {
                          x: '46.5',
                          y: '46.5',
                          width: '27',
                          height: '27',
                          rx: '7.5',
                          transform: 'rotate(45 60 60)',
                          fill: '#ffffff',
                        }),
                        h('circle', {
                          cx: '60',
                          cy: '60',
                          r: '6',
                          fill: '#000000',
                        })
                      )
                    ),
                    h('rect', {
                      x: '0',
                      y: '0',
                      width: '120',
                      height: '120',
                      fill: 'url(#dsh-startup-core-grad)',
                      mask: 'url(#dsh-startup-core-mask)',
                    })
                  )
                ),
                h('div', { className: 'dsh-startup-splash__orb-ring' })
              ),
              h('div', { className: 'dsh-startup-splash__burst' },
                sparks.map((spark, index) => h('i', {
                  key: index,
                  className: `dsh-startup-splash__spark dsh-startup-splash__spark--${spark.color}`,
                  style: spark.style,
                }))
              )
            ),
            h('div', {
              id: 'dsh-startup-splash-title',
              className: 'dsh-startup-splash__title',
            }, t('appName')),
            h('div', {
              id: 'dsh-startup-splash-tagline',
              className: 'dsh-startup-splash__tagline',
            },
              h('span', null, t('tagline')),
              h('span', { className: 'dsh-startup-splash__dots', 'aria-hidden': true },
                h('i'),
                h('i'),
                h('i')
              )
            ),
            h('div', {
              className: 'dsh-startup-splash__progress',
              'aria-hidden': true,
            }, h('i'))
          ),
          h('button', {
            ref: skipRef,
            type: 'button',
            className: 'dsh-startup-splash__skip',
            onClick: (event) => {
              event.stopPropagation();
              skip();
            },
          },
            t('skip'),
            h('kbd', { 'aria-hidden': true }, 'Esc')
          )
        )
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, dictionaries),
          'startup-animation: dictionaries'
        );
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'startup-animation',
          order: 1000,
          locale: NS,
        }, StartupAnimation));
      },
    };
  },
});
