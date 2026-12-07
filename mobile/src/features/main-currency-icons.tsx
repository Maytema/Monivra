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
          <Path {...stroke} d="M3.4 12.6A8.8 8.8 0 0 1 19.6 7.6M21 3.4V7.4H17" />
          <Path {...stroke} d="M20.6 11.4A8.8 8.8 0 0 1 4.4 16.4M3 20.6V16.6H7" />
          <Path {...stroke} strokeWidth={1.6} d="M14.6 9.7C14.3 8.5 13.2 8 12 8C10.6 8 9.5 8.8 9.5 9.9C9.5 12.5 14.7 11.4 14.7 14.1C14.7 15.3 13.5 16 12 16C10.6 16 9.4 15.4 9.2 14.3M12 6.5V8M12 16V17.5" />
        </>
      ) : (
        <>
          <Path {...stroke} d="M10.2 14.6L17.2 6.2L20.8 9.2L13.7 17.6Z" />
          <Path fill={color} stroke={color} strokeWidth={1.4} strokeLinejoin="round" d="M10.2 14.6L13.7 17.6L8.6 19.6Z" />
          <Path {...stroke} d="M6.4 4.4C3.4 3.4 2.2 6.4 4.4 7.9C6.6 9.4 6 12.6 2.8 12.4" />
        </>
      )}
    </Svg>
  );
}
