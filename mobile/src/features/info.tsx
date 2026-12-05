// The information pages of the More menu (js/screens/more/info-pages.js, support.js): instructions with their
// guides, support topics, about, privacy and terms. Texts that spoke of a browser say "device" here.
import { useCallback, useState, type ReactNode } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AboutArt } from "./about-art.tsx";
import { Pressable } from "../ui/pressable.tsx";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { authConfig } from "../platform/auth-config.ts";
import { httpTransport } from "../platform/auth-http.ts";
import { readLastSync, readSession, usableSession } from "../platform/auth-session.ts";
import { loadPlan, type Plan } from "../services/auth/cloud.ts";
import { ProfileBadge } from "./sign-in-art.tsx";
import type { Session } from "../services/auth/gotrue.ts";
import { changePasswordLayer, settleAfterSignIn, signOutHere } from "./account-gate.tsx";
import { syncWhen } from "./sync-status.ts";
import { useCommand, usePalette, useT } from "../ui/app-context.tsx";
import { showInfo } from "../ui/dialogs.tsx";
import { mix } from "../ui/theme.ts";
import { Button, Icon } from "../ui/kit.tsx";
import { Footnote, SettingRow } from "../ui/rows.tsx";
import { GUIDES } from "./guides.ts";
import { startTour, type TourStep } from "../ui/coach.tsx";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";
import { SignIn } from "./sign-in.tsx";

const SUPPORT: Record<string, { title: string; icon: string; text: readonly string[]; instructions?: boolean }> = {
  refund: { title: "Request a refund", icon: "calendarX", text: ["Please write the date of the purchase and the store where it was made, so that we can find it.", "Write anything else you consider important. We will definitely read everything you send."] },
  bugReport: { title: "Report a bug", icon: "alertCircle", text: ["Please describe the problem in as much detail as possible. What steps do you take before the problem occurs? What results do you get and what do you expect?", "Please attach screenshots or screen recordings to your message that demonstrate the issue. This will greatly help us understand and resolve the issue faster."] },
  featureRequest: { title: "Request a feature", icon: "note", text: ["Please describe your idea in as much detail as possible so that we can understand it better.", "Attach sketches, examples, or any materials that could visually explain what exactly you want to see.", "If mathematical calculations are required, please attach information or sources that will help us better understand these calculations."] },
  usageQuestion: { title: "Question on how to use", icon: "helpScan", instructions: true, text: ["Before asking a question, please read the instructions explaining various aspects of using the app.", "If you still have questions after reading, please write to us."] },
  otherSupport: { title: "Other", icon: "lines", text: ["Write anything, in any volume. We will definitely read everything you send, regardless of the length of the letter!"] },
};

const page = (kind: string) => () => router.push({ pathname: "/info", params: { kind } });

function Heading({ children }: { children: string }) {
  const p = usePalette();
  const t = useT();
  return <Text style={{ color: p.ink, fontSize: 17, fontWeight: "600", paddingTop: 14, paddingBottom: 6 }}>{t.t(children)}</Text>;
}
function Para({ children }: { children: string }) {
  const p = usePalette();
  const t = useT();
  return <Text style={{ color: p.inkSoft, fontSize: 15, lineHeight: 22, paddingBottom: 8 }}>{t.t(children)}</Text>;
}
const Body = ({ children }: { children: ReactNode }) => <View style={{ padding: 18 }}>{children}</View>;

// The introduction: only the main things, one lit element at a time.
const TOUR: readonly TourStep[] = [
  { tab: "/categories", target: "sum-tabs", text: "Here you switch between expenses and incomes." },
  { target: "first-category", text: "Tap a category to add an expense or an income to it. Press and hold it to see its operations." },
  { tab: "/", target: "tab-index", text: "Accounts: your cash, cards and debts. Add the first one with the plus at the top." },
  { tab: "/operations", target: "tab-operations", text: "Operations: everything you have added, by day." },
  { tab: "/statistics", target: "tab-statistics", text: "Statistics: charts and totals for the period you choose." },
  { tab: "/more", target: "tab-more", text: "More: scheduled payments, budgets, settings and data." },
];

function Instructions() {
  const t = useT();
  const run = useCommand();
  return (
    <>
      <View style={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 16 }}>
        <Text style={{ fontSize: 16, textAlign: "center" }}>{t.t("Learn the basics of {app}", { app: "Monivra" })}</Text>
      </View>
      {/* One button: the tips that were closed come back, and the tour of the main things starts. */}
      <SettingRow title="Repeat hints" caption="Restart tooltips throughout the application" chevron={false} onPress={() => (run((tx) => (tx.setSettings({ dismissedHints: [] }), true)), startTour(TOUR))} />
      {GUIDES.map((g) => (
        <SettingRow key={g.id} title={g.title} caption={g.about} onPress={page("guide:" + g.id)} />
      ))}
    </>
  );
}

// The topics of support (as on the owner's screen of the reference): an icon, the topic, an arrow,
// thin lines between the rows.
function Support() {
  const p = usePalette();
  const t = useT();
  const topics = Object.entries(SUPPORT);
  return (
    <View style={{ paddingHorizontal: 24, paddingTop: 8 }}>
      {topics.map(([key, topic], i) => (
        <Pressable key={key} accessibilityRole="button" onPress={page(key)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 26, minHeight: 73, borderTopWidth: i ? 1 : 0, borderTopColor: p.line, backgroundColor: pressed ? p.soft : "transparent" })}>
          <Icon name={topic.icon} size={26} color={p.ink} />
          <Text style={{ flex: 1, color: p.ink, fontSize: 18 }}>{t.t(topic.title)}</Text>
          <Icon name="right" size={20} color={p.accentInk} />
        </Pressable>
      ))}
    </View>
  );
}

// A support topic (js/screens/more/support.js `supportTopicPage`): the text, under a line what will happen, and
// the button that stays at the bottom.
function SupportTopic({ topic }: { topic: (typeof SUPPORT)[string] }) {
  const t = useT();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const note = { color: p.inkSoft, fontSize: 13, lineHeight: 20, paddingBottom: 8 } as const;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 12 }}>
        {topic.text.map((x) => (
          <Para key={x}>{x}</Para>
        ))}
        {topic.instructions ? <Button label="View instructions" kind="outline" onPress={page("instructions")} /> : null}
        <View style={{ marginTop: 12, paddingTop: 16, borderTopWidth: 1, borderTopColor: p.line }}>
          <Text style={note}>{t.t("You will be redirected to the email sending application.")}</Text>
          <Text style={note}>{t.t("A correctly completed letter will help process your request faster.")}</Text>
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12) + 4 }}>
        <Button label="Continue" onPress={() => void Linking.openURL(`mailto:?subject=${encodeURIComponent(t.t(topic.title))}`)} />
      </View>
    </View>
  );
}

function About() {
  const p = usePalette();
  const t = useT();
  const text = { color: p.inkSoft, fontSize: 16, lineHeight: 24 } as const;
  // Everything is meant to fit without scrolling. Only when a longer translation does not fit, the page scrolls and a
  // down arrow shows at the bottom until the end is reached. The state lives in the page, so leaving it closes it again.
  const [view, setView] = useState(0);
  const [content, setContent] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const overflow = content > view + 2;
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setView(e.nativeEvent.layout.height)}>
      <ScrollView
        scrollEnabled={overflow}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={(_w, h) => setContent(h)}
        onScroll={(e) => {
          const m = e.nativeEvent;
          setAtEnd(m.contentOffset.y + m.layoutMeasurement.height >= m.contentSize.height - 8);
        }}
        scrollEventThrottle={64}
        contentContainerStyle={{ flexGrow: 1, justifyContent: "space-evenly", paddingHorizontal: 22, paddingTop: 8, paddingBottom: overflow ? 48 : 16 }}
      >
        <View style={{ marginHorizontal: -8 }}>
          <AboutArt />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginVertical: 16 }}>
          <Icon name="pin" size={22} color={p.ink} />
          <Text style={{ color: p.ink, fontSize: 18 }}>{t.t("Bishkek, Kyrgyzstan")}</Text>
        </View>
        <Text style={{ ...text, marginBottom: 14 }}>{t.t("The {app} team works every day to make the app convenient and useful for you.", { app: "Monivra" })}</Text>
        <Text style={{ ...text, marginBottom: 14 }}>{t.t("Most likely, while you are reading this, we are working on something new for the app.")}</Text>
        <Text style={{ ...text, marginBottom: 14 }}>{t.t("Your ideas and remarks help us a lot. Write to us through Support: we read every message.")}</Text>
        <Text style={text}>{t.t("We hope our work will help you manage your money better and reach your goals!")}</Text>
      </ScrollView>
      {overflow && !atEnd ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 6, alignItems: "center" }}>
          <View style={{ transform: [{ rotate: "-90deg" }] }}>
            <Icon name="right" size={28} color={p.inkSoft} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Policy() {
  return (
    <Body>
      <Heading>Privacy in the current beta</Heading>
      <Para>The application stores accounts, categories and operations on this device only, in its own protected storage. Nothing is sent to a server; there are no accounts, no analytics and no advertising.</Para>
      <Heading>Exchange rates</Heading>
      <Para>When automatic rates are on, the application asks free public rate sources for currency rates. These requests contain no data of yours, only the request for rates.</Para>
      <Heading>Export and deletion</Heading>
      <Para>You can save a data file under More → Data. Files you have already saved must be deleted separately. Removing the application removes its data.</Para>
      <Footnote>This is a technical summary of the beta, not a finalized privacy policy.</Footnote>
    </Body>
  );
}

// The privacy policy or the terms over the whole screen, for the first screen (where there is no page stack yet).
function LegalSheet({ kind }: { kind: "privacyPolicy" | "terms" }) {
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, height: 56 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t.t("Back")} onPress={close} hitSlop={8} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
          <Icon name="back" size={24} color={p.ink} />
        </Pressable>
        <Text style={{ flex: 1, color: p.ink, fontSize: 20 }}>{t.t(kind === "terms" ? "Terms of use" : "Privacy policy")}</Text>
      </View>
      <ScrollView>{kind === "terms" ? <Terms /> : <Policy />}</ScrollView>
    </View>
  );
}
export const openLegal = (kind: "privacyPolicy" | "terms"): number => sheets.open(<LegalSheet kind={kind} />, "full", { swipeDown: true });

function Terms() {
  return (
    <Body>
      <Heading>Closed beta information</Heading>
      <Para>Monivra is currently an unfinished testing build. Features, appearance and stored-data formats may change during development.</Para>
      <Heading>Financial information</Heading>
      <Para>This tool is intended for personal expense tracking. It is not a banking service and does not execute real transfers.</Para>
      <Heading>Data safety</Heading>
      <Para>Keep your own backup before clearing application data or moving to another device.</Para>
      <Footnote>These notes are not a binding user agreement.</Footnote>
    </Body>
  );
}

// The label of pages of features that do not exist yet (js/screens/more/info-pages.js `soon`).
function SoonPill() {
  const p = usePalette();
  const t = useT();
  return <Text style={{ alignSelf: "flex-start", backgroundColor: mix(p.accent, p.bg, 0.12), color: p.accentInk, paddingVertical: 5, paddingHorizontal: 12, borderRadius: 18, overflow: "hidden", fontSize: 12 }}>{t.t("Coming soon")}</Text>;
}

// Shared access (info-pages.js `sharedAccessPage`).
function Shared() {
  const p = usePalette();
  const t = useT();
  return (
    <View style={{ alignItems: "center", gap: 14, paddingTop: 50, paddingBottom: 20, paddingHorizontal: 24 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <SoonPill />
        <Icon name="user" size={64} color={p.accentInk} />
      </View>
      <Text style={{ color: p.ink, fontSize: 15, textAlign: "center" }}>{t.t("Shared access will be available after sign-in is added.")}</Text>
    </View>
  );
}

// "Today at 18:40", "Yesterday at 18:40" or "05.12, 18:40": when the copy was last saved or loaded.
function syncedText(at: number, t: ReturnType<typeof useT>): string {
  const when = syncWhen(at, Date.now());
  if (when.day === "today") return t.t("Today at {time}", { time: when.time });
  if (when.day === "yesterday") return t.t("Yesterday at {time}", { time: when.time });
  return `${when.date}, ${when.time}`;
}

// Half hidden, so a person with several accounts still tells them apart: the start and the end stay, a fixed few dots stand
// between (the dots do not tell how long it was).
function hideMiddle(text: string, head: number, tail: number): string {
  return text.length <= head + tail + 2 ? `${text.slice(0, 1)}•••${text.slice(-1)}` : `${text.slice(0, head)}•••${text.slice(text.length - tail)}`;
}
const hiddenEmail = (email: string): string => {
  const [name = "", domain = ""] = email.split("@");
  return `${hideMiddle(name, 2, 2)}@${domain}`;
};

// The profile (info-pages.js `profilePage`): the orbit picture; without an account the way to sign in, with one the
// state of the copy, the account and the two actions.
function Profile() {
  const p = usePalette();
  const t = useT();
  const [session, setSession] = useState<Session | null>(null);
  const [synced, setSynced] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const load = useCallback(() => {
    void Promise.all([readSession(), readLastSync()]).then(([found, at]) => {
      setSession(found);
      setSynced(at);
      setReady(true);
      // The plan comes from the server; without one (or without a connection) the page says "Closed beta" as before.
      const cfg = authConfig;
      if (found && cfg) void usableSession(cfg).then((current) => (current ? loadPlan(cfg, httpTransport, current.accessToken) : null)).then(setPlan, () => setPlan(null));
    });
  }, []);
  useFocusEffect(load);
  // The account is shown half hidden: enough to recognise it, not enough to read it out.
  const rows: [string, string][] = session
    ? [
        ["Sync status", synced ? syncedText(synced, t) : t.t("Signed in · not synced yet")],
        ["User ID", hideMiddle(session.userId, 4, 3)],
        ["Signed in via", `${t.t("E-mail")}: ${hiddenEmail(session.email)}`],
        ["Subscription status", plan === "pro" ? t.t("Active") : t.t("Closed beta")],
      ]
    : [];
  const action = (label: string, onPress: () => void, danger = false) => (
    <Pressable key={label} accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: 47, borderRadius: 28, borderWidth: 1, borderColor: p.line, alignItems: "center", justifyContent: "center", marginVertical: 12, backgroundColor: pressed ? p.soft : "transparent" })}>
      <Text style={{ color: danger ? p.negativeInk : p.ink, fontSize: 14 }}>{t.t(label)}</Text>
    </Pressable>
  );
  // Without an account the Profile is the sign-in page itself: the badge, the two ways in and the questions.
  if (ready && !session)
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <SignIn topOnly title="Profile" onGuest={() => router.back()} onBack={() => router.back()} onDone={(found) => (load(), void settleAfterSignIn(found, t))} />
      </>
    );
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingBottom: 25 }}>
      <View style={{ height: 150, alignItems: "center", justifyContent: "center", marginTop: 6, marginBottom: 14 }}>
        <ProfileBadge size={110} />
      </View>
      <View style={{ backgroundColor: p.sheet, borderRadius: 18, paddingHorizontal: 18, paddingBottom: 18, marginBottom: 12 }}>
        {rows.map(([label, value], i) => (
          <View key={label}>
            <Text style={{ color: p.muted, fontSize: 12, marginTop: 16, marginBottom: 6 }}>{t.t(label)}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
              {i === 0 ? <Icon name="cloud" size={17} color={p.positive} /> : null}
              <Text style={{ color: p.ink, fontSize: 15, lineHeight: 20 }}>{value}</Text>
            </View>
          </View>
        ))}
      </View>
      {session ? (
        <View style={{ marginTop: "auto", paddingTop: 30 }}>
          {action("Change password", () => changePasswordLayer(session.email, () => load()))}
          {action("Sign out", () => void signOutHere().then(() => load()))}
          {action("Delete account", () => showInfo("Account deletion will be available in a later version. Until then, your data stays on this phone."), true)}
        </View>
      ) : null}
    </ScrollView>
  );
}

const PLANS = [
  { key: "Lifetime", name: "Lifetime access", price: "$19.00", detail: "One time payment", note: "All future features are included at no additional cost", tag: "" },
  { key: "Annually", name: "Annually", price: "$12.00", detail: "(Approx. $0.23 per week)", note: "", tag: "Beta offer" },
  { key: "Monthly", name: "Monthly", price: "$1.50", detail: "(Approx. $0.35 per week)", note: "", tag: "" },
] as const;
const FEATURES = [
  "Synchronization of devices in real time via a shared account",
  "Any number of accounts, debts and goals",
  "Any number of expense and income categories",
  "Any number of budgets",
  "Any number of scheduled and recurring payments",
  "Export and import of data",
  "Backup and restore data",
  "No ads",
];

// The subscription page (info-pages.js `subscriptionPage`): plans to pick, what they give, the store's
// actions and, pinned under the page, Continue. Nothing can be bought yet; every action says so.
function Subscription() {
  const p = usePalette();
  const t = useT();
  const [plan, setPlan] = useState<string>("Lifetime");
  const notYet = () => showInfo("Store billing is not connected yet.");
  const insets = useSafeAreaInsets();
  // No page header: as the first application (info-pages.js .sub-head), the back arrow and the title line
  // "Use the full potential of the application!" come under the "Coming soon" pill.
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <ScrollView contentContainerStyle={{ paddingTop: 14, paddingHorizontal: 20, paddingBottom: 24 }}>
        <SoonPill />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6, marginBottom: 10 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t.t("Back")} onPress={() => router.back()} hitSlop={8} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
            <Icon name="back" size={24} color={p.ink} />
          </Pressable>
          <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flex: 1, color: p.ink, fontSize: 18, lineHeight: 23, textAlign: "center" }}>{t.t("Use the full potential of the application!")}</Text>
        </View>
        <View style={{ gap: 10, paddingHorizontal: 8, paddingTop: 8, marginBottom: 13 }}>
          {PLANS.map((x, i) => {
            const on = plan === x.key;
            return (
              <Pressable key={x.key} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setPlan(x.key)} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, minHeight: i ? 80 : 108, borderRadius: 11, borderWidth: on ? 2 : 1, borderColor: on ? p.accent : p.line, backgroundColor: p.key, paddingVertical: on ? 14 : 15, paddingHorizontal: on ? 12 : 13, elevation: 1 }}>
                <View style={{ flex: 1, gap: 5 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ color: p.ink, fontSize: 14, fontWeight: "600" }}>{t.t(x.name)}</Text>
                    {x.tag ? <Text style={{ backgroundColor: p.positive, color: "#ffffff", fontSize: 10, paddingVertical: 3, paddingHorizontal: 6, borderRadius: 9, overflow: "hidden" }}>{t.t(x.tag)}</Text> : null}
                  </View>
                  <Text style={{ color: p.muted, fontSize: 12, lineHeight: 16 }}>{t.t(x.detail)}</Text>
                  {x.note ? <Text style={{ color: p.muted, fontSize: 12, lineHeight: 16, maxWidth: 235 }}>{t.t(x.note)}</Text> : null}
                </View>
                <Text style={{ color: p.ink, fontSize: 14, marginTop: 4 }}>{x.price}</Text>
                {on ? (
                  <View style={{ position: "absolute", right: -9, top: -9, width: 22, height: 22, borderRadius: 11, backgroundColor: p.accent, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="check" size={13} color={p.onAccent} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <View style={{ gap: 14, marginVertical: 17, paddingHorizontal: 4 }}>
          {FEATURES.map((x) => (
            <View key={x} style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
              <Icon name="check" size={17} color={p.accentInk} />
              <Text style={{ flex: 1, color: p.ink, fontSize: 12, lineHeight: 17 }}>{t.t(x)}</Text>
            </View>
          ))}
        </View>
        <View style={{ gap: 8 }}>
          {["Solving the payment problem", "Check purchase status", "Restore purchases", "Subscription management"].map((x) => (
            <Pressable key={x} accessibilityRole="button" onPress={notYet} style={({ pressed }) => ({ borderWidth: 1, borderColor: p.line, borderRadius: 40, paddingVertical: 10, paddingHorizontal: 16, alignItems: "center", backgroundColor: pressed ? p.soft : "transparent" })}>
              <Text style={{ color: p.ink, fontSize: 14, lineHeight: 18 }}>{t.t(x)}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={{ color: p.muted, fontSize: 11, lineHeight: 16, marginTop: 17 }}>{t.t("Prices are indicative and payments are not available yet. Plans and prices may change before launch.")}</Text>
      </ScrollView>
      <View style={{ paddingTop: 11, paddingHorizontal: 21, paddingBottom: 15, borderTopWidth: 1, borderTopColor: p.line, backgroundColor: p.bg }}>
        <Button label="Continue" onPress={() => showInfo("Subscriptions are not available yet.")} />
      </View>
    </View>
  );
}

// `own`: the page scrolls by itself (and may pin something under it).
function resolve(kind: string): { title: string; body: ReactNode; own?: boolean; bare?: boolean } | null {
  if (kind.startsWith("guide:")) {
    const g = GUIDES.find((x) => x.id === kind.slice(6));
    return g ? { title: g.title, body: <Body>{g.sections.map(([h, text]) => <View key={h}><Heading>{h}</Heading><Para>{text}</Para></View>)}</Body> } : null;
  }
  const topic = SUPPORT[kind];
  if (topic) return { title: topic.title, body: <SupportTopic topic={topic} />, own: true };
  switch (kind) {
    case "instructions": return { title: "Instructions", body: <Instructions /> };
    case "support": return { title: "Support", body: <Support /> };
    case "about": return { title: "About our team", body: <About /> };
    case "privacyPolicy": return { title: "Privacy policy", body: <Policy /> };
    case "terms": return { title: "Terms of use", body: <Terms /> };
    case "profile": return { title: "Profile", body: <Profile />, own: true };
    case "shared": return { title: "Shared access", body: <Shared /> };
    case "subscription": return { title: "Subscription", body: <Subscription />, own: true, bare: true };
    default: return null;
  }
}

export function InfoPage() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const p = usePalette();
  const t = useT();
  const found = resolve(kind ?? "");
  if (!found) return null;
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: t.t(found.title), headerShown: !found.bare }} />
      {found.own ? found.body : <ScrollView contentContainerStyle={{ flexGrow: 1 }}>{found.body}</ScrollView>}
    </View>
  );
}

