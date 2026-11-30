// Speed-check lab only: lets the autotest reach a part of a screen by the code a finger reaches (platform/lab.ts registry).
import { useEffect, useRef } from "react";
import { useNavigation } from "expo-router";
import { LAB_BUILD, labRegister, type LabKind } from "../platform/lab.ts";

export function useLabRegister(kind: LabKind, call: (n?: number) => void): void {
  let navigation: { isFocused(): boolean } | null = null;
  try {
    navigation = useNavigation();
  } catch {
    navigation = null;
  }
  const live = useRef(call);
  live.current = call;
  useEffect(
    () =>
      LAB_BUILD
        ? labRegister(kind, (n) => live.current(n), () => {
            try {
              return navigation ? navigation.isFocused() : true;
            } catch {
              return true;
            }
          })
        : undefined,
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
}
