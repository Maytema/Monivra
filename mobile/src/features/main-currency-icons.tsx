// The four small pictures of the main currency change, drawn as in the reference: what is changed (the places with the current main
// currency: a ring cut by a diagonal, its lower half in stripes; the places with any currency: a ring filled with diagonal stripes)
// and how (at the exchange rate: two arrows round a dollar; keeping the figures: a pencil with a squiggle). One line weight (2).
import Svg, { Circle, ClipPath, Defs, G, Path } from "react-native-svg";

export type ChangeIconName = "scope-old" | "scope-all" | "rate" | "keep";

// The lower-right half of the first ring, as horizontal bands (a: top, b: bottom) cut by the diagonal x + y = 24.
const BANDS: [number, number][] = [[6.2, 8.4], [9.8, 12], [13.4, 15.6], [17, 19.2]];
const bandPath = BANDS.map(([a, b]) => `M${24 - a} ${a}H24V${b}H${24 - b}Z`).join("");
// Diagonal stripes of the second ring, "/" every 3.3 units across.
const SLASHES = [-3, -2, -1, 0, 1, 2, 3].map((n) => `M-2 ${26 + n * 4.67}L${26 + n * 4.67} -2`).join("");

// Two arcs of one circle (centre 12 12, radius 8), each 140 degrees, clockwise, each ending in an arrowhead whose barbs are laid
// along the tangent of the arc, so the head sits on the circle and the ring stays round.
const RING = 8;
function ringPoint(deg: number, r = RING): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [12 + r * Math.cos(a), 12 + r * Math.sin(a)];
}
function ringArc(from: number, to: number): string {
  const [sx, sy] = ringPoint(from);
  const [ex, ey] = ringPoint(to);
  // The head's axis follows the arc a little behind its end (the average direction over the length of the head), not the tangent at the tip.
  const a = ((to - 12) * Math.PI) / 180;
  const [dx, dy] = [-Math.sin(a), Math.cos(a)];
  const barb = (turn: number): string => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    return `L${(ex - 3.2 * (dx * c - dy * s)).toFixed(2)} ${(ey - 3.2 * (dx * s + dy * c)).toFixed(2)}`;
  };
  const f = (n: number): string => n.toFixed(2);
  return `M${f(sx)} ${f(sy)}A${RING} ${RING} 0 0 1 ${f(ex)} ${f(ey)}M${f(ex)} ${f(ey)}${barb(0.72)}M${f(ex)} ${f(ey)}${barb(-0.72)}`;
}
const RATE_ARCS = `${ringArc(205, 345)}${ringArc(25, 165)}`;

export function ChangeIcon({ name, color, size = 32 }: { name: ChangeIconName; color: string; size?: number }) {
  const stroke = { stroke: color, strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "scope-old" ? (
        <>
          <Defs>
            <ClipPath id="ring-inner-old">
              <Circle cx={12} cy={12} r={9} />
            </ClipPath>
          </Defs>
          <G clipPath="url(#ring-inner-old)">
            <Path fill={color} d={bandPath} />
          </G>
          <Path {...stroke} d="M5.2 18.8L18.8 5.2" />
          <Circle cx={12} cy={12} r={9.4} {...stroke} />
        </>
      ) : name === "scope-all" ? (
        <>
          <Defs>
            <ClipPath id="ring-inner-all">
              <Circle cx={12} cy={12} r={9} />
            </ClipPath>
          </Defs>
          <G clipPath="url(#ring-inner-all)">
            <Path stroke={color} strokeWidth={2.1} d={SLASHES} />
          </G>
          <Circle cx={12} cy={12} r={9.4} {...stroke} />
        </>
      ) : name === "rate" ? (
        <>
          <Path {...stroke} d={RATE_ARCS} />
          <Path {...stroke} strokeWidth={1.6} d="M14.2 10.1C13.9 9 13 8.5 12 8.5C10.7 8.5 9.8 9.2 9.8 10.1C9.8 12.2 14.3 11.3 14.3 13.6C14.3 14.6 13.3 15.4 12 15.4C10.8 15.4 9.8 14.8 9.6 13.9M12 7V8.5M12 15.4V17" />
        </>
      ) : (
        <>
          <G transform="translate(14 11.2) rotate(45)">
            <Path {...stroke} d="M-3 -7.2A1.8 1.8 0 0 1 -1.2 -9H1.2A1.8 1.8 0 0 1 3 -7.2V5L0 10.4L-3 5Z" />
            <Path {...stroke} d="M-3 -4.6H3" />
            <Path fill={color} stroke={color} strokeWidth={1.2} strokeLinejoin="round" d="M-1.4 7.8L0 10.4L1.4 7.8Z" />
          </G>
          <Path {...stroke} strokeWidth={1.7} d="M6 10.5C3.2 9.9 2.6 12.3 4.5 13.6C6.3 14.9 5.7 18 2.8 17.8" />
        </>
      )}
    </Svg>
  );
}
