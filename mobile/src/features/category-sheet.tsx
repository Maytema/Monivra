// The sheet of a held category tile (js/screens/categories.js `categoryActions`): its name, how many
// operations and how much in the period, its share of all of its kind, three actions, and one row for each
// subcategory that lists that subcategory's operations.
import { useMemo } from "react";
import { Text, View } from "react-native";
import { Pressable } from "../ui/pressable.tsx";
import { router } from "expo-router";
import { categoryById, categoryTotalIn, reportRows, totalByType, categoryRows } from "../domain/ledger.ts";
import { emptyFilters, operationsIn } from "../domain/periods.ts";
import { useCommand, useLedger, useMoney, usePalette, useT } from "../ui/app-context.tsx";
import { promptDialog, toast } from "../ui/dialogs.tsx";
import { renameTag } from "../domain/operations.ts";
import { openEditor, dateOfShownPeriod } from "./editor/editor-sheet.tsx";
import { Icon } from "../ui/kit.tsx";
import { ActionGrid, ActionTile, ToneBadge } from "../ui/parts.tsx";
import { sheets, useCloseLayer } from "../ui/sheets.tsx";
import { useViewPeriod } from "./ui-state.ts";


export const openCategorySheet = (id: string): number => sheets.open(<CategorySheet id={id} />);

function CategorySheet({ id }: { id: string }) {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const money = useMoney();
  const close = useCloseLayer();
  const period = useViewPeriod();
  const c = categoryById(data, id);
  // The sums are worked out once for the ledger and the period, not at every draw of the sheet (the sheet drew them again
  // while it was opening, which made it slow to appear).
  const stats = useMemo(() => {
    if (!c) return null;
    const rows = reportRows(data, operationsIn(data, period, emptyFilters()));
    const own = categoryRows(data, rows, c.id, c.type);
    const all = totalByType(rows, c.type);
    const total = own.reduce((n, r) => n + r.reportAmount, 0);
    return { rows, count: own.length, share: all ? Math.round((total / all) * 100) : 0 };
  }, [data, period, c]);
  if (!c || !stats) return null;
  const { rows, count, share } = stats;
  const children = data.categories.filter((x) => x.parent === c.id && !x.archived);
  // The next page opens when the sheet is gone: the two animations do not run together.
  const list = (category: string) => close(() => router.push({ pathname: "/filtered", params: { category } }));
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 6 }}>
        <ToneBadge icon={c.icon} color={c.color} size={48} />
        <Text style={{ color: p.ink, fontSize: 20, fontWeight: "600", flex: 1 }} numberOfLines={1}>
          {c.name}
        </Text>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 14 }}>
        <Text style={{ color: p.muted, fontSize: 14 }}>{t.tc("{n} operation", "{n} operations", count)}</Text>
        <Text style={{ color: p.ink, fontSize: 14 }}>{money(categoryTotalIn(data, rows, c), c.currency)}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 }}>
        <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: p.line, overflow: "hidden" }}>
          <View style={{ width: `${share}%`, height: 8, backgroundColor: c.color }} />
        </View>
        <Text style={{ color: p.muted, fontSize: 14 }}>{share} %</Text>
      </View>
      <ActionGrid>
        <ActionTile
          icon="edit"
          label="Edit"
          tone="#c04fd8"
          onPress={() => close(() => router.push({ pathname: "/category", params: { id } }))}
        />
        <ActionTile icon={c.type === "income" ? "income" : "expense"} label={c.type === "income" ? "Income" : "Expense"} tone={c.type === "income" ? "#22b573" : "#e5384f"} onPress={() => close(() => openEditor({ type: c.type, category: id, date: dateOfShownPeriod() }))} />
        <ActionTile icon="receipt" label="Operations" tone="#1f8fe0" onPress={() => list(id)} />
      </ActionGrid>
      {data.settings.subcategories
        ? children.map((x) => (
            <Pressable key={x.id} accessibilityRole="button" onPress={() => list(x.id)} style={{ flexDirection: "row", alignItems: "center", gap: 16, minHeight: 62, paddingHorizontal: 4 }}>
              <Icon name={x.icon} size={24} color={p.ink} />
              <Text style={{ flex: 1, color: p.ink, fontSize: 16 }}>{x.name}</Text>
              <Text style={{ color: p.muted, fontSize: 14 }}>{money(categoryTotalIn(data, rows, x), x.currency)}</Text>
            </Pressable>
          ))
        : null}
    </View>
  );
}


// The sheet of a tag tapped in the statistics: the same as a category's: its name, how many operations and how much in the
// period, its share of all of its kind, and the action that lists its operations.
export const openTagSheet = (tag: string, type: "expense" | "income"): number => sheets.open(<TagSheet tag={tag} type={type} />);

function TagSheet({ tag, type }: { tag: string; type: "expense" | "income" }) {
  const data = useLedger();
  const p = usePalette();
  const t = useT();
  const money = useMoney();
  const close = useCloseLayer();
  const period = useViewPeriod();
  const run = useCommand();
  const stats = useMemo(() => {
    const rows = reportRows(data, operationsIn(data, period, emptyFilters()));
    const own = rows.filter((o) => o.reportType === type && o.tags?.includes(tag));
    const all = totalByType(rows, type);
    const total = own.reduce((n, r) => n + r.reportAmount, 0);
    return { count: own.length, total, share: all ? Math.round((total / all) * 100) : 0 };
  }, [data, period, tag, type]);
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 6 }}>
        <ToneBadge icon="tag" color={p.accent} size={48} />
        <Text style={{ color: p.ink, fontSize: 20, fontWeight: "600", flex: 1 }} numberOfLines={1}>
          {tag}
        </Text>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 14 }}>
        <Text style={{ color: p.muted, fontSize: 14 }}>{t.tc("{n} operation", "{n} operations", stats.count)}</Text>
        <Text style={{ color: p.ink, fontSize: 14 }}>{money(stats.total, data.settings.currency)}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 }}>
        <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: p.line, overflow: "hidden" }}>
          <View style={{ width: `${stats.share}%`, height: 8, backgroundColor: p.accent }} />
        </View>
        <Text style={{ color: p.muted, fontSize: 14 }}>{stats.share} %</Text>
      </View>
      <ActionGrid>
        <ActionTile
          icon="edit"
          label="Edit"
          tone="#c04fd8"
          onPress={() =>
            close(() =>
              promptDialog(
                "Rename tag",
                tag,
                (value) => {
                  const name = value.trim();
                  if (!name) return toast("Enter a tag");
                  if (name !== tag && data.tags.includes(name)) return toast("Tag already exists");
                  run((tx) => (renameTag(tx, tag, name), true));
                },
                "Name",
              ),
            )
          }
        />
        <ActionTile icon={type === "income" ? "income" : "expense"} label={type === "income" ? "Income" : "Expense"} tone={type === "income" ? "#22b573" : "#e5384f"} onPress={() => close(() => openEditor({ type, tags: [tag], category: data.categories.find((x) => !x.archived && !x.parent && x.type === type)?.id, date: dateOfShownPeriod() }))} />
        <ActionTile icon="receipt" label="Operations" tone="#1f8fe0" onPress={() => close(() => router.push({ pathname: "/filtered", params: { tag } }))} />
      </ActionGrid>
    </View>
  );
}
