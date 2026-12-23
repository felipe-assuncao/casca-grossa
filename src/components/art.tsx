import { APP_NAME } from "@/lib/config";
import { STAGES } from "@/lib/journey";

/** Barra de bolas, o halter dos antigos homens fortes de circo. */
export function GlobeBar({ width = 96 }: { width?: number }) {
  return (
    <svg aria-hidden width={width} viewBox="0 0 96 28" fill="currentColor">
      <rect x="18" y="11.500" width="60" height="5" /><circle cx="14" cy="14" r="14" /><circle cx="82" cy="14" r="14" />
      <path d="M6 9.500a9 9 0 016-4.500M74 9.500a9 9 0 016-4.500" fill="none" stroke="var(--bg)" strokeWidth="2.500" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="inline-flex flex-col items-center gap-3 text-ink">
      <GlobeBar />
      <span className="font-display text-6xl">{APP_NAME}</span>
    </span>
  );
}

/** Lutador de braços erguidos. Pés em (20, 60); ocupa 40 x 60. */
function Fighter({ x, y, scale = 1, body, gloves }: { x: number; y: number; scale?: number; body: string; gloves: string }) {
  return (
    <g transform={`translate(${x - 20 * scale} ${y - 60 * scale}) scale(${scale})`}>
      <g stroke={body} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M13 23L5.500 17 6.500 7M27 23l7.500-6-1-10" strokeWidth="5" />
        <path d="M16.500 46L14.500 57.500M23.500 46l2 11.500" strokeWidth="5" />
      </g>
      <g fill={body}>
        <circle cx="20" cy="13.500" r="5" /><path d="M17.500 16h5v5h-5z" />
        <path d="M10.500 21.500Q20 17.500 29.500 21.500L25.500 41h-11z" />
      </g>
      <path d="M14 39h12l1.800 10h-6.300L20 45.500 18.500 49h-6.300z" fill={gloves} />
      <circle cx="6.500" cy="5" r="4.600" fill={gloves} /><circle cx="33.500" cy="5" r="4.600" fill={gloves} />
    </g>
  );
}

const steps = (n: number, w: number, h: number, left: number, bottom: number, right: number) => {
  let d = `M${left} ${bottom}`;
  for (let i = 0; i < n; i++) d += `V${bottom - h * (i + 1)}H${i === n - 1 ? right : left + w * (i + 1)}`;
  return `${d}V${bottom}Z`;
};

/** Cartaz da tela de entrada. */
export function Poster() {
  return (
    <svg aria-hidden viewBox="0 0 375 250" preserveAspectRatio="xMidYMax slice" className="block h-full w-full bg-accent">
      <circle cx="268" cy="112" r="88" fill="#f2ece1" />
      <path d={steps(8, 28, 11, 0, 250, 375)} fill="#121110" />
      <Fighter x={268} y={163} scale={2.1} body="#121110" gloves="#c9291f" />
    </svg>
  );
}

/** Escadaria da jornada: um degrau por fase, com o lutador na fase atual. */
export function Stairs({ stage }: { stage: number }) {
  const n = STAGES.length, w = 40, h = 11, base = 152;
  const top = base - Math.max(h * n, h * (stage + 1) + 57) - 1; // sem vazio acima nas primeiras fases
  return (
    <svg viewBox={`0 ${top} ${n * w - 2} ${base - top}`} className="block w-full" role="img" aria-label={`Degrau ${stage + 1} de ${n}`}>
      {STAGES.map((s, i) => (
        <rect key={s.name} x={i * w} width={w - 2} y={base - h * (i + 1)} height={h * (i + 1)} fill={i < stage ? "var(--soft)" : i === stage ? "var(--accent)" : "var(--raised)"} />
      ))}
      <Fighter x={stage * w + w / 2 - 1} y={base - h * (stage + 1)} scale={0.92} body="var(--ink)" gloves="var(--accent)" />
    </svg>
  );
}
