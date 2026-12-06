// The picker of categories, one for every place that chooses them (the filters, the export, a budget): a card "All",
// the categories with a check box each (empty when not chosen), an arrow that opens the subcategories of a category.
// A budget offers the expense categories, the filters both kinds. A tap on a category chooses it with its subcategories.
import { useState, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import type { Category } from "../domain/types.ts";
import { WITHOUT } from "../domain/periods.ts";
import { useLedger, usePalette, useT } from "../ui/app-context.tsx";
import { PrimaryPill, TextButton } from "../ui/calendar-sheet.tsx";
import { DialogActions, DialogTitle, toast } from "../ui/dialogs.tsx";
import { Icon } from "../ui/kit.tsx";
import { ToneBadge } from "../ui/parts.tsx";
import { Pressable } from "../ui/pressable.tsx";
import { useCloseLayer } from "../ui/sheets.tsx";

function Box({ on }: { on: boolean }) {
  const p = usePalette();
  return (
    <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: on ? p.accent : p.muted, backgroundColor: on ? p.accent : "transparent", alignItems: "center", justifyContent: "center" }}>{on ? <Icon name="check" size={16} color={p.onAccent} /> : null}</View>
  );
}

// `without`: a filter also chooses "without a category" (the transfers) — a row of its own with this name, `WITHOUT` in the
// result; nothing chosen is then not allowed. A budget has no such row and takes all when nothing is chosen.
export function CategoryPicker({ types, selected, onDone, without }: { types: readonly Category["type"][]; selected: string[] | null; onDone: (ids: string[] | null) => void; without?: string }) {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const close = useCloseLayer();
  const pool = data.categories.filter((c) => types.includes(c.type));
  const parents = pool.filter((c) => !c.parent);
  const children = (id: string) => pool.filter((x) => x.parent === id);
  const [chosen, setChosen] = useState(() => new Set((selected ?? []).filter((id) => id !== WITHOUT)));
  const [none, setNone] = useState(selected === null || selected.includes(WITHOUT));
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [all, setAll] = useState(selected === null);
  const has = (c: Category) => all || chosen.has(c.id) || (!!c.parent && chosen.has(c.parent));
  const edit = (change: (s: Set<string>) => void) => {
    setAll(false);
    setChosen((old) => {
      const next = new Set(old);
      change(next);
      return next;
    });
  };
  const toggle = (c: Category) =>
    edit((s) => {
      // With "All" on every box shows a tick: a tap on one takes that one out of the rest.
      if (all) for (const x of parents) s.add(x.id);
      if (!c.parent) {
        const on = s.has(c.id);
        for (const x of [c, ...children(c.id)]) s.delete(x.id);
        if (!on) s.add(c.id);
      } else if (s.has(c.parent)) {
        // The rest of the group stays chosen one by one.
        s.delete(c.parent);
        for (const x of children(c.parent)) if (x.id !== c.id) s.add(x.id);
      } else if (s.has(c.id)) s.delete(c.id);
      else s.add(c.id);
    });
  // The head of a kind (Expenses, Incomes) chooses or clears all of its categories at once.
  const kindOn = (type: Category["type"]) => parents.filter((c) => c.type === type).every(has);
  const toggleKind = (type: Category["type"]) => {
    const on = kindOn(type);
    edit((s) => {
      if (all) for (const x of parents) s.add(x.id);
      for (const c of parents.filter((x) => x.type === type)) {
        for (const x of [c, ...children(c.id)]) s.delete(x.id);
        if (!on) s.add(c.id);
      }
    });
  };
  const flipNone = () => {
    edit((s) => {
      if (all) for (const x of parents) s.add(x.id);
    });
    setNone(!none);
  };
  const everyone = all || (parents.every(has) && (!without || none));
  const nothing = !all && chosen.size === 0 && !none;
  const row = (c: Category, depth = 0): ReactNode => {
    const kids = children(c.id);
    return (
      <View key={c.id}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: depth * 28 }}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: has(c) }} onPress={() => toggle(c)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
            <ToneBadge icon={c.icon} color={c.color} size={34} iconSize={19} radius={17} />
            <Text style={{ flex: 1, color: p.ink, fontSize: 16 }}>{c.name}</Text>
            <Box on={has(c)} />
          </Pressable>
          {kids.length ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t.t("Subcategories")} onPress={() => setOpen((o) => { const n = new Set(o); if (!n.delete(c.id)) n.add(c.id); return n; })} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
              <Icon name={open.has(c.id) ? "up" : "down"} size={20} color={p.muted} />
            </Pressable>
          ) : null}
        </View>
        {open.has(c.id) ? kids.map((k) => row(k, depth + 1)) : null}
      </View>
    );
  };
  const card = (children_: ReactNode) => <View style={{ borderWidth: 1, borderColor: p.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 4, marginBottom: 12, backgroundColor: p.key }}>{children_}</View>;
  return (
    <View style={{ maxHeight: 640 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingBottom: 8 }}>
        <View style={{ width: 44 }} />
        <View style={{ flex: 1 }}>
          <DialogTitle center tight>{t.t("Select categories")}</DialogTitle>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.t(everyone ? "Deselect all" : "Select all")}
          onPress={() => {
            setChosen(new Set());
            setAll(!everyone);
            setNone(!everyone);
          }}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="clipboardList" size={26} color={p.ink} />
        </Pressable>
      </View>
      <ScrollView>
        {without
          ? card(
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: none }} onPress={flipNone} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 12 }}>
                <Text style={{ flex: 1, color: p.ink, fontSize: 16 }}>{t.t(without)}</Text>
                <Box on={none} />
              </Pressable>,
            )
          : null}
        {/* A tap on a category picks it with all its subcategories; the arrow opens them, and they can be picked one by one. */}
        {types.map((type) => {
          const own = parents.filter((c) => c.type === type);
          const live = own.filter((c) => !c.archived);
          const old = own.filter((c) => c.archived);
          const name = type === "expense" ? "Expenses" : "Incomes";
          return (
            <View key={type}>
              {types.length > 1 ? (
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: kindOn(type) }} onPress={() => toggleKind(type)} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 6, paddingBottom: 6 }}>
                  <Text style={{ flex: 1, color: p.muted, fontSize: 13 }}>{t.t(name)}</Text>
                  <Box on={kindOn(type)} />
                </Pressable>
              ) : null}
              {live.length ? card(<>{live.map((c) => row(c))}</>) : null}
              {old.length ? (
                <>
                  <Text style={{ color: p.muted, fontSize: 13, marginLeft: 6, marginBottom: 6 }}>{t.t(`${name} (archived)`)}</Text>
                  {card(<>{old.map((c) => row(c))}</>)}
                </>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
      <DialogActions>
        <TextButton label="Cancel" onPress={close} />
        <PrimaryPill
          label="Confirm"
          dim={!!without && nothing}
          onPress={() => {
            // A filter needs something chosen; a budget with nothing chosen takes all.
            if (without && nothing) return toast("Choose at least one");
            close();
            onDone(everyone || (!without && chosen.size === 0) ? null : [...chosen, ...(without && none ? [WITHOUT] : [])]);
          }}
        />
      </DialogActions>
    </View>
  );
}

