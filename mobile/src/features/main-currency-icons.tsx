// The four small pictures of the main currency change, drawn as in the reference: what is changed (the places with the current main
// currency: a ring cut by a diagonal, its lower half in stripes; the places with any currency: a ring filled with diagonal stripes)
// and how (at the exchange rate: two arrows round a dollar; keeping the figures: a pencil with a squiggle, traced from the reference).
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

// The pencil with its line, traced from the reference picture (outline with a hollow slot, a solid tip, the line as a curve beside it).
const PENCIL =
  "M6.3 6.2L5.1 6.1L4.7 6.3L4.3 6.8L4.3 7.4L4.5 7.8L4.8 8.0L5.4 8.2L6.4 8.4L7.2 8.9L7.5 9.4L7.6 9.6L7.4 10.1L7.0 10.5L6.7 10.6L5.4 10.7L3.6 11.1L2.5 11.4L1.8 11.8L1.2 12.3L0.7 12.8L0.4 13.2L0.0 14.2L0.0 15.9L0.7 17.2L1.5 18.0L2.1 18.4L3.5 18.8L4.6 18.9L5.0 18.8L5.3 18.3L5.3 17.6L5.1 17.2L4.8 16.8L4.3 16.7L3.4 16.6L2.7 16.2L2.4 15.8L2.2 15.3L2.2 14.7L2.4 14.1L3.0 13.6L3.8 13.2L6.6 12.8L7.8 12.4L8.9 11.7L9.4 11.1L9.6 10.5L9.7 10.1L9.6 8.7L9.0 7.6L8.4 7.1L7.8 6.7ZM21.4 4.2L21.0 3.9L20.6 3.8L19.8 3.8L19.2 4.1L8.7 14.6L8.4 15.4L8.2 16.5L7.6 19.1L7.6 19.5L8.0 20.0L8.6 20.1L11.8 19.5L13.0 19.2L23.4 8.7L23.9 7.8L24.0 7.2L23.9 6.9L23.2 6.0ZM20.5 6.3L21.4 7.2L21.5 7.7L21.4 7.8L12.8 16.4L12.4 16.5L12.1 16.3L11.3 15.4L11.2 15.2L11.4 14.9L20.0 6.3L20.1 6.2Z";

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
        <G transform="translate(12 12) scale(0.92) translate(-12 -12)">
          <Path fill={color} fillRule="evenodd" d={PENCIL} />
        </G>
      )}
    </Svg>
  );
}
