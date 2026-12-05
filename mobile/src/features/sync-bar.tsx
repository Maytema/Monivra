// How the account shows itself: the line at the top of More (one of four states) and the yellow bar above the tab bar
// that offers to start synchronization once, after the first sign-in.
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { authConfig } from "../platform/auth-config.ts";
import { readLastSync, readSession, readSyncBarClosed, closeSyncBar, subscribeAccount } from "../platform/auth-session.ts";
import { Icon } from "../ui/kit.tsx";
import { Pressable } from "../ui/pressable.tsx";
import { usePalette, useT } from "../ui/app-context.tsx";
import { showSyncBar, syncKind, syncWhen, type SyncKind } from "./sync-status.ts";

interface Status {
  kind: SyncKind;
  at: number | null;
  barClosed: boolean;
}

// Reads the account and listens for changes: signing in or out, a copy saved, the bar closed.
export function useSyncStatus(): Status | null {
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      void Promise.all([readSession(), readLastSync(), readSyncBarClosed()]).then(([session, at, barClosed]) => {
        if (live) setStatus({ kind: syncKind({ configured: authConfig !== null, signedIn: session !== null, at }), at, barClosed });
      });
    load();
    const off = subscribeAccount(load);
    return () => {
      live = false;
      off();
    };
  }, []);
  return status;
}

// Amber for "waiting for you": a readable ink on the light theme, a brighter one on the dark theme.
export function amber(dark: boolean) {
  return { ink: dark ? "#f2b441" : "#b87400", fill: "#ffb300", onFill: "#2b1c00" };
}

const SIGNED_OUT_RED = "#e5384f";
const openProfile = () => router.push({ pathname: "/info", params: { kind: "profile" } });

export function SyncLine() {
  const p = usePalette();
  const t = useT();
  const status = useSyncStatus();
  if (!status) return null;
  const a = amber(p.dark);
  // Signed out is always red, whatever the colour of the application.
  let color = SIGNED_OUT_RED;
  let text = t.t("Sign in to sync!");
  let textColor = SIGNED_OUT_RED;
  if (status.kind === "pending") {
    color = a.ink;
    textColor = p.muted;
    text = t.t("Click to start synchronization.");
  } else if (status.kind === "synced" && status.at !== null) {
    const when = syncWhen(status.at, Date.now());
    color = p.positive;
    textColor = p.muted;
    text = when.day === "date" ? `${t.t("Synced on")} ${when.date}, ${when.time}` : `${t.t(when.day === "today" ? "Synced today at" : "Synced yesterday at")} ${when.time}`;
  }
  return (
    <Pressable accessibilityRole="button" onPress={openProfile} style={{ flexDirection: "row", alignItems: "center", gap: 12, height: 34, paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: p.line }}>
      <Icon name={status.kind === "out" ? "syncProblem" : "cloud"} size={22} color={color} />
      <Text style={{ color: textColor, fontSize: 13 }}>{text}</Text>
    </Pressable>
  );
}

// The yellow bar above the tab bar. Tapping it opens the profile, where the synchronization starts; the cross closes it for good.
export function SyncBar() {
  const p = usePalette();
  const t = useT();
  const status = useSyncStatus();
  if (!status || !showSyncBar(status.kind, status.barClosed)) return null;
  const a = amber(p.dark);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: a.fill }}>
      <Pressable accessibilityRole="button" onPress={openProfile} style={{ flex: 1, minHeight: 56, justifyContent: "center", paddingLeft: 20, paddingRight: 8, paddingVertical: 10 }}>
        <Text style={{ color: a.onFill, fontSize: 15, fontWeight: "500", textAlign: "center" }}>{t.t("Click to start synchronizing data with the server")}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t.t("Close")} onPress={() => void closeSyncBar()} hitSlop={8} style={{ width: 48, height: 56, alignItems: "center", justifyContent: "center" }}>
        <Icon name="close" size={22} color={a.onFill} />
      </Pressable>
    </View>
  );
}
