// The filters of the operations and the statistics (js/screens/operations/filters.js, filter-parts.js,
// category-filter.js): a sheet of fields — accounts, categories, type, tags, comment, how added — each
// opening its own picker; "Reset all" and "Apply". A picker has its title and how many are chosen, a
// list that scrolls, and Cancel / Confirm that stay in view. All chosen = no filter (null).
import { useState, type ReactNode } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { Pressable } from "../ui/pressable.tsx";
import type { Account } from "../domain/types.ts";
import { emptyFilters, WITHOUT, type Filters } from "../domain/periods.ts";
import { useLedger, usePalette, useT } from "../ui/app-context.tsx";
import { alpha } from "../ui/theme.ts";
import { DialogActions, DialogTitle, toast } from "../ui/dialogs.tsx";
import { PrimaryPill, TextButton } from "../ui/calendar-sheet.tsx";
import { Checkbox } from "../ui/checkbox.tsx";
import { Icon } from "../ui/kit.tsx";
import { ToneBadge } from "../ui/parts.tsx";
import { CategoryPicker } from "./category-picker.tsx";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";

export const filtersActive = (f: Filters): boolean => !!(f.accounts || f.categories || f.types || f.tags || f.origin);

export const TYPE_NAMES: Record<string, string> = { expense: "Expenses", income: "Incomes", transfer: "Transfers" };
const ORIGINS: Record<string, string> = { manual: "By hand", schedule: "By schedule" };
const ACCOUNT_GROUPS: readonly [string, (a: Account) => boolean][] = [
  ["Accounts", (a) => a.type === "Regular"],
  ["Savings", (a) => a.type === "Savings"],
  ["Debts", (a) => a.type === "Debt"],
];

// The tags of the picker (every tag, and the choice "Without tags" apart from them); and how a choice of tags reads.
export const tagItems = (tags: readonly string[]): { id: string; name: string }[] => tags.map((x) => ({ id: x, name: x }));
export const withoutTags = (t: ReturnType<typeof useT>): { id: string; name: string } => ({ id: WITHOUT, name: t.t("Without tags") });
export const tagsText = (chosen: readonly string[], t: ReturnType<typeof useT>): string => chosen.map((x) => (x === WITHOUT ? t.t("Without tags") : x)).join(", ");

// Two buttons side by side under a sheet (ui/primitives.js `sheetFooterHtml`).
function Footer({ left, right, dim = false }: { left: [string, () => void]; right: [string, () => void]; dim?: boolean }) {
  const p = usePalette();
  const t = useT();
  const button = ([label, onPress]: [string, () => void], primary: boolean) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flex: 1, minHeight: 50, borderRadius: 26, alignItems: "center", justifyContent: "center", borderWidth: primary ? 0 : 1, borderColor: p.line, backgroundColor: primary ? p.accent : "transparent", opacity: primary && dim ? 0.4 : pressed ? 0.85 : 1 })}>
      <Text style={{ color: primary ? p.onAccent : p.ink, fontSize: 16, fontWeight: primary ? "600" : "400" }}>{t.t(label)}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", gap: 12, paddingTop: 12, paddingBottom: 6 }}>
      {button(left, false)}
      {button(right, true)}
    </View>
  );
}

// The frame of a picker: title and what is chosen (or tools) on one line, the list, the footer.
function Picker({ title, summary, tool, children, onConfirm, blocked }: { title: string; summary?: ReactNode; tool?: ReactNode; children: ReactNode; onConfirm: () => void; blocked?: string }) {
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  return (
    <View style={{ flexShrink: 1 }}>
      {tool ? (
        <View style={{ flexDirection: "row", alignItems: "center", paddingBottom: 12 }}>
          <View style={{ width: 44 }} />
          <Text style={{ flex: 1, color: p.ink, fontSize: 20, textAlign: "center" }}>{t.t(title)}</Text>
          <View style={{ width: 44, alignItems: "flex-end" }}>{tool}</View>
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingBottom: 12 }}>
          <Text style={{ color: p.ink, fontSize: 20 }}>{t.t(title)}</Text>
          {summary}
        </View>
      )}
      <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      <Footer left={["Cancel", close]} right={["Confirm", blocked ? () => toast(blocked) : onConfirm]} dim={!!blocked} />
    </View>
  );
}

const rowLine = (p: ReturnType<typeof usePalette>) => ({ borderBottomWidth: 1, borderBottomColor: p.line });

// One group whose head chooses everything or nothing (filters.js `multiSelect`).
// Nothing chosen is not allowed: Confirm says so.
// `extra`: one more choice that is not like the others (the tags: "Without tags"), a card of its own above the list.
export function MultiSelect({ title, items: listed, selected, done, extra }: { title: string; items: readonly { id: string; name: string }[]; selected: string[] | null; done: (v: string[] | null) => void; extra?: { id: string; name: string } }) {
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const items = extra ? [extra, ...listed] : listed;
  const [values, setValues] = useState(() => new Set(selected ?? items.map((x) => x.id)));
  const all = items.length > 0 && values.size === items.length;
  const flip = (id: string) => setValues((v) => {
    const next = new Set(v);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  return (
    <Picker
      title={title}
      tool={
        <Pressable accessibilityRole="button" accessibilityLabel={t.t(all ? "Deselect all" : "Select all")} onPress={() => setValues(all ? new Set() : new Set(items.map((x) => x.id)))} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name="clipboardList" size={26} color={p.ink} />
        </Pressable>
      }
      blocked={values.size === 0 ? "Choose at least one" : undefined}
      onConfirm={() => {
        close();
        done(values.size === items.length ? null : [...values]);
      }}
    >
      {extra ? (
        <Pressable accessibilityRole="checkbox" accessibilityLabel={t.t(extra.name)} accessibilityState={{ checked: values.has(extra.id) }} onPress={() => flip(extra.id)} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 16, marginBottom: 10, borderRadius: 16, borderWidth: 1.5, borderColor: p.accent, backgroundColor: alpha(p.accent, 0.1) }}>
          <Text style={{ flex: 1, color: p.accentInk, fontSize: 16, fontWeight: "600" }}>{t.t(extra.name)}</Text>
          <Checkbox on={values.has(extra.id)} />
        </Pressable>
      ) : null}
      <View style={{ borderRadius: 16, backgroundColor: p.key, paddingHorizontal: 4, marginBottom: 6 }}>
        {listed.map((x, i) => (
          <Pressable key={x.id} accessibilityRole="checkbox" accessibilityLabel={t.t(x.name)} accessibilityState={{ checked: values.has(x.id) }} onPress={() => flip(x.id)} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 12, ...(i ? { borderTopWidth: 1, borderTopColor: p.line } : null) }}>
            <Text style={{ flex: 1, color: p.ink, fontSize: 16 }}>{t.t(x.name)}</Text>
            <Checkbox on={values.has(x.id)} />
          </Pressable>
        ))}
      </View>
    </Picker>
  );
}

// Accounts grouped by kind; a group head folds the group and chooses all of it (filters.js
// `filterAccountSelect`).
export function AccountSelect({ selected, done }: { selected: string[] | null; done: (v: string[] | null) => void }) {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const [values, setValues] = useState(() => new Set(selected ?? data.accounts.map((a) => a.id)));
  const [open, setOpen] = useState(() => new Set(ACCOUNT_GROUPS.map(([name]) => name)));
  const chosen = (ids: string[]) => ids.length > 0 && ids.every((id) => values.has(id));
  const toggle = (ids: string[]) =>
    setValues((v) => {
      const next = new Set(v);
      const on = ids.every((id) => next.has(id));
      ids.forEach((id) => (on ? next.delete(id) : next.add(id)));
      return next;
    });
  return (
    <Picker
      title="Accounts"
      tool={
        <Pressable accessibilityRole="button" accessibilityLabel={t.t(values.size === data.accounts.length ? "Deselect all" : "Select all")} onPress={() => setValues(values.size === data.accounts.length ? new Set() : new Set(data.accounts.map((a) => a.id)))} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name="clipboardList" size={26} color={p.ink} />
        </Pressable>
      }
      blocked={values.size === 0 ? "Choose at least one" : undefined}
      onConfirm={() => {
        close();
        done(values.size === data.accounts.length ? null : [...values]);
      }}
    >
      {ACCOUNT_GROUPS.map(([name, belongs]) => {
        const items = data.accounts.filter(belongs);
        if (!items.length) return null;
        const ids = items.map((a) => a.id);
        const isOpen = open.has(name);
        return (
          <View key={name} style={{ marginBottom: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", minHeight: 50, ...rowLine(p) }}>
              <Pressable accessibilityRole="button" accessibilityLabel={t.t(name)} onPress={() => setOpen((o) => { const n = new Set(o); if (!n.delete(name)) n.add(name); return n; })} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 6, minHeight: 50 }}>
                <Icon name={isOpen ? "down" : "right"} size={18} color={p.ink} />
                <Text style={{ flex: 1, color: p.ink, fontSize: 16, fontWeight: "600" }}>{t.t(name)}</Text>
                <Text style={{ color: p.inkSoft, fontSize: 12 }}>
                  {ids.filter((id) => values.has(id)).length}/{ids.length}
                </Text>
              </Pressable>
              <Pressable accessibilityRole="checkbox" accessibilityLabel={t.t("Toggle all {name}", { name: t.t(name) })} accessibilityState={{ checked: chosen(ids) }} onPress={() => toggle(ids)} style={{ padding: 12 }}>
                <Checkbox on={chosen(ids)} />
              </Pressable>
            </View>
            {isOpen
              ? items.map((a) => (
                  <Pressable key={a.id} accessibilityRole="checkbox" accessibilityLabel={a.name} accessibilityState={{ checked: values.has(a.id) }} onPress={() => toggle([a.id])} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingLeft: 10, paddingRight: 12, ...rowLine(p) }}>
                    <ToneBadge icon={a.icon} color={a.color} size={38} iconSize={22} />
                    <Text numberOfLines={1} style={{ flex: 1, color: p.ink, fontSize: 16 }}>{a.name}</Text>
                    <Checkbox on={values.has(a.id)} />
                  </Pressable>
                ))
              : null}
          </View>
        );
      })}
    </Picker>
  );
}

// The categories of a filter: the shared picker (category-picker.tsx) with both kinds. The filter keeps a list of every
// category taken: a chosen category stands for itself and all its subcategories.
export function CategorySelect({ selected, done }: { selected: string[] | null; done: (v: string[] | null) => void }) {
  const data = useLedger();
  const parentOf = (id: string) => data.categories.find((c) => c.id === id)?.parent ?? null;
  const family = (id: string) => [id, ...data.categories.filter((c) => c.parent === id).map((c) => c.id)];
  // What the picker holds: a category with its subcategories as that category, the rest one by one.
  const start = selected === null ? null : selected.filter((id) => !parentOf(id) || !selected.includes(parentOf(id) as string));
  return (
    <CategoryPicker
      types={["expense", "income"]}
      required
      selected={start}
      onDone={(ids) => done(ids === null ? null : [...new Set(ids.flatMap((id) => (parentOf(id) ? [id] : family(id))))])}
    />
  );
}

// The comment of a filter: a text to look for, or the box "Without comments" (then there is no text).
function CommentFilter({ text, without, done }: { text: string; without: boolean; done: (text: string, without: boolean) => void }) {
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const [value, setValue] = useState(text);
  const [no, setNo] = useState(without);
  return (
    <View>
      <DialogTitle>{t.t("Comment")}</DialogTitle>
      <TextInput
        autoFocus={!no}
        editable={!no}
        value={no ? "" : value}
        onChangeText={setValue}
        placeholder={t.t("Comment")}
        placeholderTextColor={p.muted}
        style={{ borderWidth: 1, borderColor: p.muted, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 13, color: p.ink, fontSize: 16, opacity: no ? 0.45 : 1 }}
      />
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: no }} onPress={() => { setNo(!no); setValue(""); }} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 14 }}>
        <Checkbox on={no} />
        <Text style={{ flex: 1, color: p.ink, fontSize: 15 }}>{t.t("Without comments")}</Text>
      </Pressable>
      <DialogActions>
        <TextButton label="Cancel" onPress={close} />
        <PrimaryPill
          label="OK"
          onPress={() => {
            close();
            done(no ? "" : value.trim(), no);
          }}
        />
      </DialogActions>
    </View>
  );
}

// The sheet of fields; `apply` receives the new filters (the sheet works on a copy until then).
function FiltersSheet({ current, apply }: { current: Filters; apply: (f: Filters) => void }) {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const [f, setF] = useState<Filters>(() => ({ ...current }));
  const set = (part: Partial<Filters>) => setF((x) => ({ ...x, ...part }));
  const count = (v: string[] | null, one: string, other: string) => (v ? t.tc(one, other, v.length) : null);
  // A field with a filter in it is marked: the frame and the tint in the theme colour, how many are taken, and a cross that
  // takes the filter away. Without one it shows what the filter lets through (everything).
  const field = (label: string, value: string, onPress: () => void, on?: { n?: number; clear: () => void }) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={t.t(label)} onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", borderWidth: on ? 1.5 : 1, borderColor: on ? p.accent : p.line, borderRadius: 14, paddingVertical: 12, paddingLeft: 14, paddingRight: on ? 6 : 14, marginBottom: 10, backgroundColor: on ? alpha(p.accent, 0.1) : pressed ? p.soft : p.bg })}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: p.ink, fontSize: 14 }}>{t.t(label)}</Text>
        <Text numberOfLines={1} style={{ color: p.accentInk, fontSize: 15, marginTop: 3 }}>{value}</Text>
      </View>
      {on ? (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel={t.t("Clear")} onPress={on.clear} hitSlop={4} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
            <Icon name="filterOff" size={22} color={p.negative} />
          </Pressable>
        </>
      ) : null}
    </Pressable>
  );
  const many = (title: string, items: { id: string; name: string }[], selected: string[] | null, done: (v: string[] | null) => void, extra?: { id: string; name: string }) => sheets.open(<MultiSelect title={title} items={items} selected={selected} done={done} extra={extra} />, "sheet", { scrolls: true });
  return (
    <View style={{ flexShrink: 1 }}>
      <Text style={{ color: p.ink, fontSize: 22, textAlign: "center", marginTop: 2 }}>{t.t("Filters")}</Text>
      <Text style={{ color: p.inkSoft, fontSize: 12, textAlign: "center", marginTop: 8, marginBottom: 14 }}>{t.t("Archived accounts and categories are included in the selection.")}</Text>
      <ScrollView style={{ flexShrink: 1 }}>
        {field("Accounts", count(f.accounts, "{n} account", "{n} accounts") ?? t.t("All accounts"), () => sheets.open(<AccountSelect selected={f.accounts} done={(v) => set({ accounts: v })} />, "sheet", { scrolls: true }), f.accounts ? { n: f.accounts.length, clear: () => set({ accounts: null }) } : undefined)}
        {field(f.categories ? "Categories" : "All categories", count(f.categories, "{n} category", "{n} categories") ?? t.t("All subcategories"), () => sheets.open(<CategorySelect selected={f.categories} done={(v) => set({ categories: v })} />, "sheet", { scrolls: true }), f.categories ? { n: f.categories.length, clear: () => set({ categories: null }) } : undefined)}
        {field("Type", f.types ? f.types.map((x) => t.t(TYPE_NAMES[x] ?? x)).join(", ") : t.t("All types of operations"), () =>
          many("Type", Object.entries(TYPE_NAMES).map(([id, name]) => ({ id, name })), f.types, (v) => set({ types: v })), f.types ? { n: f.types.length, clear: () => set({ types: null }) } : undefined,
        )}
        {field("Tags", f.tags ? tagsText(f.tags, t) : t.t("All tags"), () => many("Tags", tagItems(data.tags), f.tags, (v) => set({ tags: v }), withoutTags(t)), f.tags ? { n: f.tags.length, clear: () => set({ tags: null }) } : undefined)}
        {field("Comment", f.noComment ? t.t("Without comments") : f.comment || t.t("Any comment"), () => sheets.open(<CommentFilter text={f.comment} without={f.noComment} done={(comment, noComment) => set({ comment, noComment })} />, "dialog", { keyboard: true }), f.comment || f.noComment ? { clear: () => set({ comment: "", noComment: false }) } : undefined)}
        {field("How added", f.origin ? f.origin.map((x) => t.t(ORIGINS[x] ?? x)).join(", ") : t.t("All operations"), () =>
          many("How added", Object.entries(ORIGINS).map(([id, name]) => ({ id, name })), f.origin, (v) => set({ origin: v as Filters["origin"] })), f.origin ? { n: f.origin.length, clear: () => set({ origin: null }) } : undefined,
        )}
      </ScrollView>
      <Footer
        left={[
          "Reset all",
          () => {
            close();
            apply(emptyFilters());
          },
        ]}
        right={[
          "Apply",
          () => {
            close();
            apply(f);
          },
        ]}
      />
    </View>
  );
}

export const openFilters = (current: Filters, apply: (f: Filters) => void): number => sheets.open(<FiltersSheet current={current} apply={apply} />, "sheet", { scrolls: true });
