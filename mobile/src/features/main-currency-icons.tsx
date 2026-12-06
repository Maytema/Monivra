// The four small pictures of the main currency change: what is changed (the places with the current main currency, the
// places with any currency) and how (at the exchange rate, keeping the figures).
import Svg, { Circle, ClipPath, Defs, G, Path, Text as SvgText } from "react-native-svg";

export type ChangeIconName = "scope-old" | "scope-all" | "rate" | "keep";

export function ChangeIcon({ name, color, size = 40 }: { name: ChangeIconName; color: string; size?: number }) {
  const stripes = [-6, -2.5, 1, 4.5, 8, 11.5, 15, 18.5, 22, 25.5, 29].map((d) => `M${d} 24L${d + 24} 0`).join("");
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "scope-old" ? (
        <>
          <Circle cx={12} cy={12} r={9.2} fill="none" stroke={color} strokeWidth={1.8} />
          <Path fill={color} d="M2.8 12a9.2 9.2 0 0 1 18.4 0z" />
          <Path stroke={color} strokeWidth={1.7} strokeLinecap="round" d="M5 14.7h14M5.8 17.2h12.4M8 19.7h8" />
        </>
      ) : name === "scope-all" ? (
        <>
          <Defs>
            <ClipPath id="all-circle">
              <Circle cx={12} cy={12} r={9.2} />
            </ClipPath>
          </Defs>
          <G clipPath="url(#all-circle)">
            <Path stroke={color} strokeWidth={1.9} d={stripes} />
          </G>
          <Circle cx={12} cy={12} r={9.2} fill="none" stroke={color} strokeWidth={1.8} />
        </>
      ) : name === "rate" ? (
        <>
          <Path fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" d="M4.6 12.2A7.6 7.6 0 0 1 17.6 6.6M17.8 2.8v4h-4M19.4 11.8A7.6 7.6 0 0 1 6.4 17.4M6.2 21.2v-4h4" />
          <SvgText x={12} y={15.6} fontSize={10.5} fontWeight="bold" fill={color} textAnchor="middle">$</SvgText>
        </>
      ) : (
        <>
          <Path fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" d="M14.5 4.8l4.7 4.7-9.2 9.2-5.2.5.5-5.2z" />
          <Path fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" d="M2.8 21.4c1.4-3.2 2.8 1.2 4.2-1.2M12.4 7l4.7 4.7" />
        </>
      )}
    </Svg>
  );
}
