// One operation in a list and the heading of a day (js/screens/operations/list.js `opRow`, `dayGroup`):
// a badge, the name, the account, the schedule note, comment and tags on the left; the amount (and the
// other amounts of a cross-currency operation) on the right.
import { memo } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { Pressable } from "../ui/pressable.tsx";
import { accountById, amountPair, categoryById, offRate, transferRoles } from "../domain/ledger.ts";
import { convert } from "../domain/money.ts";
import type { LedgerData, Operation } from "../domain/types.ts";
import { usePalette, useT } from "../ui/app-context.tsx";
import { Icon } from "../ui/kit.tsx";
import { WIDE_RETENTION } from "../ui/pager-motion.ts";
import { MoneyAmount, MoneyLine, ToneBadge } from "../ui/parts.tsx";
import { Spot } from "../ui/spotlight.tsx";
import { alpha } from "../ui/theme.ts";

type Translate = ReturnType<typeof useT>;
// What a row and the head of a day read from the ledger; the screen gives it (one subscription for a page, not one for every row).
export type RowData = Pick<LedgerData, "accounts" | "categories" | "rates" | "settings">;

// Name of a category as an operation shows it: a subcategory follows its category.
function categoryTitle(data: Pick<LedgerData, "categories">, id: string | undefined, t: Translate): string {
  const category = categoryById(data, id);
  if (!category) return t.t("Category");
  return category.parent ? `${categoryById(data, category.parent)?.name} (${category.name})` : category.name;
}

export function operationTitle(data: Pick<LedgerData, "categories">, o: Operation, t: Translate): string {
  if (o.type === "adjustment") return t.t("Adjustment");
  if (o.type === "transfer") return t.t("Transfer");
  return categoryTitle(data, o.category, t);
}

// Red for money spent, green for money earned, also for a transfer that counts as an expense or an
// income because of a debt account.
function tone(data: Pick<LedgerData, "accounts">, o: Operation): -1 | 0 | 1 {
  const roles = transferRoles(data, o);
  if (o.type === "expense" || (o.type === "adjustment" && o.from) || roles.expense) return -1;
  if (o.type === "income" || (o.type === "adjustment" && o.to) || roles.income) return 1;
  return 0;
}

// A rate quoted with the larger currency first: "1 USD = 87.5 KGS".
function rateText(t: Translate, from: string, to: string, ratio: number): string {
  const [base, quote, rate] = ratio >= 1 ? [from, to, ratio] : [to, from, 1 / ratio];
  return t.t("1 {from} = {rate} {to}", { from: base, rate: Number(rate.toPrecision(6)), to: quote });
}

// Memoised: the list passes stable handlers (they receive the id) and the parts of the ledger the row shows, so it is drawn again only when
// its own operation, its selection or those parts change — not on every scroll, selection of another row or saved operation.
export const OperationRow = memo(function OperationRow({ op, data, selecting = false, selected = false, tinted = true, spot = true, onPress, onLongPress }: { op: Operation; data: RowData; selecting?: boolean; selected?: boolean; tinted?: boolean; spot?: boolean; onPress: (id: string) => void; onLongPress?: (id: string) => void }) {
  const p = usePalette();
  const t = useT();
  const compact = useWindowDimensions().width <= 360;
  const account = accountById(data, op.from || op.to);
  const category = categoryById(data, op.category);
  // The icon and colour of the main category, also when a subcategory was chosen (the title says which one).
  const shown = category?.parent ? categoryById(data, category.parent) ?? category : category;
  const sign = tone(data, op);
  const color = sign < 0 ? p.negativeInk : sign > 0 ? p.positiveInk : p.ink;
  // The two amounts of a balance correction between the account and "Adjustment" in different currencies.
  const raise = !!op.to;
  const adjustment = op.type === "adjustment" && op.receive !== undefined && account ? { account: raise ? op.receive : op.amount, pseudo: raise ? op.amount : op.receive } : null;
  // The amount in the category's currency, shown while the category and account differ.
  const inCategory = op.categoryAmount?.currency === category?.currency && category?.currency !== account?.currency ? op.categoryAmount : null;
  const pair = amountPair(data, op);
  const off = pair && offRate(pair, data.rates) ? pair : null;
  const small = { fontSize: 13, textAlign: "right" as const };
  const nameSize = compact ? 15 : 17;
  const lineSize = compact ? 14 : 15;
  const row = (
    <Pressable
      accessibilityRole="button"
      pressRetentionOffset={WIDE_RETENTION}
      onPress={() => onPress(op.id)}
      onLongPress={onLongPress ? () => onLongPress(op.id) : undefined}
      style={{ flexDirection: "row", alignItems: "center", gap: 16, minHeight: 70, paddingVertical: 13, marginHorizontal: -12, marginVertical: 2, paddingHorizontal: 12, borderRadius: 18, backgroundColor: selected && tinted ? alpha(p.accent, 0.13) : "transparent" }}
    >
      {selecting && selected ? (
        <View style={{ width: 48, height: 48, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: p.accent }}>
          <Icon name="check" size={25} color={p.onAccent} />
        </View>
      ) : (
        <ToneBadge icon={shown?.icon ?? (op.type === "adjustment" ? "repair" : "transfer")} color={shown?.color ?? "#8694bb"} size={48} iconSize={25} />
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text numberOfLines={1} style={{ flexShrink: 1, color: p.ink, fontSize: nameSize }}>
            {operationTitle(data, op, t)}
          </Text>
          {op.photos?.length ? <Icon name="clip" size={15} color={p.muted} /> : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 5 }}>
          <Icon name={account?.icon ?? "wallet"} size={18} color={p.ink} />
          <Text numberOfLines={1} style={{ flexShrink: 1, color: p.ink, fontSize: lineSize }}>
            {(account?.name ?? "") + (op.type === "transfer" ? " → " + (accountById(data, op.to)?.name ?? "") : "")}
          </Text>
        </View>
        {op.fromSchedule ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="calendar" size={15} color={p.muted} />
            <Text style={{ color: p.muted, fontSize: 13 }}>
              {op.fromSchedule.byHand ? t.t("By schedule, by hand (planned {date})", { date: t.day(op.fromSchedule.date) }) : t.t("By schedule")}
            </Text>
          </View>
        ) : null}
        {op.comment ? <Text style={{ color: p.muted, fontSize: 12, marginTop: 8 }}>{op.comment}</Text> : null}
        {op.tags.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {op.tags.map((tag) => (
              <View key={tag} style={{ paddingVertical: 3, paddingHorizontal: 8, borderWidth: 1, borderColor: p.line, borderRadius: 9 }}>
                <Text style={{ color: p.ink, fontSize: 12, fontWeight: "500" }}>{tag}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
      <View style={{ alignItems: "flex-end", flexShrink: 0, maxWidth: "45%" }}>
        {op.recalculated ? <MoneyLine style={[small, { color: p.muted }]}>{(money) => t.t("was {amount}", { amount: money(op.recalculated!.amount, op.recalculated!.currency) })}</MoneyLine> : null}
        {adjustment && adjustment.pseudo !== undefined ? <MoneyLine style={[small, { color: p.muted }]}>{(money) => money(adjustment.pseudo!, data.settings.currency)}</MoneyLine> : null}
        {inCategory ? <MoneyLine style={[small, { color }]}>{(money) => money(inCategory.amount, inCategory.currency)}</MoneyLine> : null}
        <MoneyLine style={{ color, fontSize: compact ? 14 : 17, fontVariant: ["tabular-nums"] }}>
          {(money) => (op.type === "adjustment" ? (op.to ? "+" : "−") : "") + money(adjustment ? adjustment.account : op.amount, account?.currency)}
        </MoneyLine>
        {off ? <Text style={[small, { color: p.muted }]}>{rateText(t, off[0][1], off[1][1], off[1][0] / off[0][0])}</Text> : null}
      </View>
    </Pressable>
  );
  // The row is lit when it is what was just saved or looked for; a page that lights more than the row (the
  // scheduled payments, with the details under it) does it itself.
  return spot ? <Spot id={op.id}>{row}</Spot> : row;
});

// Net result of one day (income minus expenses) in the main currency.
function dayTotal(data: Pick<LedgerData, "accounts" | "rates" | "settings">, ops: Operation[]): number {
  return ops.reduce((sum, o) => {
    const sign = o.type === "income" ? 1 : o.type === "expense" ? -1 : 0;
    const currency = accountById(data, o.from || o.to)?.currency;
    const inMain = convert(o.amount, currency, data.settings.currency, data.rates);
    return sum + sign * inMain;
  }, 0);
}

// The date of a group with its day total, and a line under it.
export const DayHead = memo(function DayHead({ date, ops, data }: { date: string; ops: Operation[]; data: RowData }) {
  const p = usePalette();
  const t = useT();
  const weekday = t.weekday(date, "long");
  const monthYear = t.monthYear(date);
  const total = dayTotal(data, ops);
  const head = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingTop: 23, paddingBottom: 15, borderBottomWidth: 1, borderBottomColor: p.line, backgroundColor: p.bg }}>
      <Text style={{ color: p.ink, fontSize: 28 }}>{Number(date.slice(-2))}</Text>
      <Text style={{ flexShrink: 1, color: p.ink, fontSize: 15, lineHeight: 21 }}>{`${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}\n${monthYear}`}</Text>
      <View style={{ marginLeft: "auto" }}>
        <MoneyAmount value={total} size={17} />
      </View>
    </View>
  );
  return head;
});

// The strip under the period bar while filters are on.
export function FilteredBanner({ onChange, onClear }: { onChange: () => void; onClear: () => void }) {
  const p = usePalette();
  const t = useT();
  return (
    <View style={{ flexDirection: "row", alignItems: "stretch", marginTop: 4, marginHorizontal: 16, marginBottom: 10, minHeight: 40, borderWidth: 1, borderColor: p.accent, borderRadius: 12, overflow: "hidden" }}>
      <View style={{ justifyContent: "center", marginLeft: 12, marginRight: 8 }}>
        <Icon name="info" size={20} color={p.accentInk} />
      </View>
      <Pressable accessibilityRole="button" onPress={onChange} style={{ flex: 1, justifyContent: "center" }}>
        <Text style={{ color: p.ink, fontSize: 13 }}>{t.t("Filtered data")}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t.t("Clear filters")} onPress={onClear} style={{ width: 56, alignItems: "center", justifyContent: "center", backgroundColor: alpha(p.negative, 0.14) }}>
        <Icon name="filterOff" size={22} color={p.negative} />
      </Pressable>
    </View>
  );
}
