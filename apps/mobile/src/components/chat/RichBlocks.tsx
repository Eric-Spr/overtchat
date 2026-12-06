import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type {
  CompareRaw,
  StatsRaw,
  StepsRaw,
  ThresholdRaw,
  VerdictRaw,
} from "@overtchat/shared";
import { useTheme } from "@/lib/theme";
import type { RichBlockData } from "@/lib/chat/rich-blocks";

/**
 * Native counterparts of the web Rich Blocks. The shared parser decides what
 * is drawable; these views only present it, so a malformed final block stays a
 * code block instead of becoming a half-empty card.
 */
export function RichBlock({ block }: { block: RichBlockData }) {
  switch (block.language) {
    case "verdict":
      return <VerdictCard data={block.data} />;
    case "stats":
      return <StatsCard data={block.data} />;
    case "compare":
      return <CompareCard data={block.data} />;
    case "threshold":
      return <ThresholdCard data={block.data} />;
    case "steps":
      return <StepsCard data={block.data} />;
  }
}

function VerdictCard({ data }: { data: VerdictRaw }) {
  const { colors, fonts, radii } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          borderColor: colors.border,
          borderLeftColor: colors.ring,
          backgroundColor: colors.card,
          borderRadius: radii.xl,
        },
      ]}
    >
      {data.title ? (
        <View style={styles.titleRow}>
          <View
            style={[
              styles.badge,
              { backgroundColor: colors.muted, borderRadius: radii.pill },
            ]}
          >
            <Ionicons name="checkmark" size={14} color={colors.ring} />
          </View>
          <Text
            style={[
              styles.title,
              { color: colors.foreground, fontFamily: fonts.sansSemiBold },
            ]}
          >
            {data.title}
          </Text>
        </View>
      ) : null}
      {data.body ? (
        <Text
          style={[
            styles.body,
            { color: colors.cardForeground, fontFamily: fonts.sansRegular },
          ]}
        >
          {data.body}
        </Text>
      ) : null}
      {data.tag.length > 0 ? (
        <View style={styles.tags}>
          {data.tag.map((tag, index) => (
            <View
              key={`${tag}-${index}`}
              style={[
                styles.tag,
                {
                  borderColor: colors.border,
                  borderRadius: radii.pill,
                },
              ]}
            >
              <Text
                style={[
                  styles.tagText,
                  {
                    color: colors.mutedForeground,
                    fontFamily: fonts.sansMedium,
                  },
                ]}
              >
                {tag}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function StatsCard({ data }: { data: StatsRaw }) {
  const { colors, fonts, radii } = useTheme();
  return (
    <View style={styles.statsGrid}>
      {data.items.map((item, index) => (
        <View
          key={`${item.value}-${index}`}
          style={[
            styles.stat,
            {
              borderColor: colors.border,
              backgroundColor: colors.card,
              borderRadius: radii.xl,
            },
          ]}
        >
          <Text
            style={[
              styles.statValue,
              {
                color: item.tone === "good" ? colors.ring : colors.foreground,
                fontFamily: fonts.sansSemiBold,
              },
            ]}
          >
            {item.value}
          </Text>
          <Text
            style={[
              styles.statLabel,
              { color: colors.mutedForeground, fontFamily: fonts.sansRegular },
            ]}
          >
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

function numericValue(value: string): number {
  const cleaned = value.replace(/[^0-9,.-]/g, "").replace(",", ".");
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function CompareCard({ data }: { data: CompareRaw }) {
  const { colors, fonts, radii } = useTheme();
  return (
    <View
      style={[
        styles.card,
        styles.compareCard,
        {
          borderColor: colors.border,
          backgroundColor: colors.card,
          borderRadius: radii.xl,
        },
      ]}
    >
      {data.groups.map((group, groupIndex) => {
        const max = Math.max(1, ...group.rows.map((row) => numericValue(row.value)));
        return (
          <View
            key={`${group.label}-${groupIndex}`}
            style={[
              styles.compareGroup,
              groupIndex > 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: colors.border,
              },
            ]}
          >
            {group.label ? (
              <Text
                style={[
                  styles.groupLabel,
                  { color: colors.foreground, fontFamily: fonts.sansSemiBold },
                ]}
              >
                {group.label}
              </Text>
            ) : null}
            {group.rows.map((row, rowIndex) => {
              const width = Math.max(
                0,
                Math.min(100, (numericValue(row.value) / max) * 100),
              );
              return (
                <View key={`${row.name}-${rowIndex}`} style={styles.compareRow}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.compareName,
                      {
                        color: row.win ? colors.foreground : colors.mutedForeground,
                        fontFamily: row.win
                          ? fonts.sansSemiBold
                          : fonts.sansRegular,
                      },
                    ]}
                  >
                    {row.name}
                  </Text>
                  <View
                    style={[
                      styles.barTrack,
                      { backgroundColor: colors.muted, borderRadius: radii.pill },
                    ]}
                  >
                    <View
                      style={[
                        styles.barFill,
                        {
                          width: `${width}%`,
                          backgroundColor: row.win
                            ? colors.ring
                            : colors.mutedForeground,
                          borderRadius: radii.pill,
                          opacity: row.win ? 1 : 0.4,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[
                      styles.compareValue,
                      {
                        color: row.win ? colors.foreground : colors.mutedForeground,
                        fontFamily: row.win
                          ? fonts.sansSemiBold
                          : fonts.sansRegular,
                      },
                    ]}
                  >
                    {row.value} {data.unit}
                  </Text>
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

function ThresholdCard({ data }: { data: ThresholdRaw }) {
  const { colors, fonts, radii } = useTheme();
  const span = Number.isFinite(data.min) && Number.isFinite(data.max)
    ? data.max - data.min || 1
    : 1;
  const toPercent = (value: number) =>
    Number.isFinite(value) && Number.isFinite(data.min)
      ? ((value - data.min) / span) * 100
      : 0;
  return (
    <View
      style={[
        styles.card,
        styles.thresholdCard,
        {
          borderColor: colors.border,
          backgroundColor: colors.card,
          borderRadius: radii.xl,
        },
      ]}
    >
      <View
        style={[
          styles.thresholdTrack,
          { backgroundColor: colors.muted, borderRadius: radii.pill },
        ]}
      >
        {Number.isFinite(data.at) ? (
          <View
            style={[
              styles.thresholdDot,
              {
                left: `${toPercent(data.at)}%`,
                backgroundColor: colors.ring,
                borderColor: colors.card,
              },
            ]}
          />
        ) : null}
        {data.marks.map((mark, index) => (
          <View
            key={`${mark.value}-${index}`}
            style={[styles.thresholdMark, { left: `${toPercent(mark.value)}%` }]}
          >
            <Text
              style={[
                styles.thresholdMarkValue,
                { color: colors.foreground, fontFamily: fonts.sansSemiBold },
              ]}
            >
              {mark.value} {data.unit}
            </Text>
            {mark.label ? (
              <Text
                style={[
                  styles.thresholdMarkLabel,
                  {
                    color: colors.mutedForeground,
                    fontFamily: fonts.sansRegular,
                  },
                ]}
              >
                {mark.label}
              </Text>
            ) : null}
            <View
              style={[styles.thresholdTick, { backgroundColor: colors.border }]}
            />
          </View>
        ))}
      </View>
      {data.below || data.above ? (
        <View style={styles.thresholdEnds}>
          <Text
            style={[
              styles.thresholdEnd,
              { color: colors.mutedForeground, fontFamily: fonts.sansRegular },
            ]}
          >
            {data.below ? `◀ ${data.below}` : ""}
          </Text>
          <Text
            style={[
              styles.thresholdEnd,
              { color: colors.mutedForeground, fontFamily: fonts.sansRegular },
            ]}
          >
            {data.above ? `${data.above} ▶` : ""}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function StepsCard({ data }: { data: StepsRaw }) {
  const { colors, fonts, radii } = useTheme();
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  const requested = Number.isFinite(data.visible)
    ? Math.max(0, Math.floor(data.visible))
    : data.items.length;
  const visible = showAll ? data.items.length : requested;
  const shown = data.items.slice(0, visible);
  const hidden = data.items.length - shown.length;
  return (
    <View>
      <View style={styles.stepsList}>
        {shown.map((item, index) => (
          <View key={`${item.title}-${index}`} style={styles.stepRow}>
            <View style={styles.stepRail}>
              <View
                style={[
                  styles.stepBadge,
                  {
                    borderColor: colors.ring,
                    backgroundColor: colors.muted,
                    borderRadius: radii.pill,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.stepNumber,
                    { color: colors.ring, fontFamily: fonts.sansSemiBold },
                  ]}
                >
                  {index + 1}
                </Text>
              </View>
              {index < shown.length - 1 ? (
                <View
                  style={[styles.stepLine, { backgroundColor: colors.border }]}
                />
              ) : null}
            </View>
            <View style={styles.stepContent}>
              <Text
                style={[
                  styles.stepTitle,
                  { color: colors.foreground, fontFamily: fonts.sansSemiBold },
                ]}
              >
                {item.title}
              </Text>
              {item.description ? (
                <Text
                  style={[
                    styles.stepDescription,
                    {
                      color: colors.mutedForeground,
                      fontFamily: fonts.sansRegular,
                    },
                  ]}
                >
                  {item.description}
                </Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>
      {hidden > 0 || showAll ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowAll((shownAll) => !shownAll)}
          hitSlop={8}
          style={({ pressed }) => [
            styles.moreButton,
            { opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Text
            style={[
              styles.moreText,
              { color: colors.ring, fontFamily: fonts.sansSemiBold },
            ]}
          >
            {showAll
              ? t("common.actions.showLess")
              : t("chat.richBlocks.moreSteps", { count: hidden })}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderLeftWidth: 3,
    padding: 14,
    gap: 10,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  badge: { width: 26, height: 26, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 16, lineHeight: 22 },
  body: { fontSize: 14, lineHeight: 20 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { fontSize: 12, lineHeight: 16 },

  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stat: {
    flexGrow: 1,
    flexBasis: "46%",
    borderWidth: 1,
    padding: 12,
    gap: 2,
  },
  statValue: { fontSize: 20, lineHeight: 26 },
  statLabel: { fontSize: 12, lineHeight: 16 },

  compareCard: { borderLeftWidth: 1, padding: 0 },
  compareGroup: { paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  groupLabel: { fontSize: 14, lineHeight: 20 },
  compareRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  compareName: { width: 58, fontSize: 13, lineHeight: 18 },
  barTrack: { flex: 1, height: 6, overflow: "hidden" },
  barFill: { height: 6 },
  compareValue: {
    minWidth: 76,
    fontSize: 12,
    lineHeight: 16,
    textAlign: "right",
  },

  thresholdCard: {
    borderLeftWidth: 1,
    paddingTop: 54,
    paddingBottom: 14,
    gap: 8,
  },
  thresholdTrack: { height: 6, marginHorizontal: 10 },
  thresholdDot: {
    position: "absolute",
    top: -3,
    width: 12,
    height: 12,
    marginLeft: -6,
    borderWidth: 2,
    borderRadius: 6,
  },
  thresholdMark: {
    position: "absolute",
    bottom: 18,
    width: 96,
    marginLeft: -48,
    alignItems: "center",
    gap: 1,
  },
  thresholdMarkValue: { fontSize: 11, lineHeight: 15 },
  thresholdMarkLabel: { fontSize: 11, lineHeight: 15 },
  thresholdTick: { width: 1, height: 8, marginTop: 2 },
  thresholdEnds: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  thresholdEnd: { flexShrink: 1, fontSize: 12, lineHeight: 16 },

  stepsList: { gap: 0 },
  stepRow: { flexDirection: "row", gap: 12 },
  stepRail: { width: 28, alignItems: "center" },
  stepBadge: {
    width: 28,
    height: 28,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumber: { fontSize: 12, lineHeight: 16 },
  stepLine: { width: 1, flex: 1, marginVertical: 4 },
  stepContent: { flex: 1, paddingTop: 4, paddingBottom: 16, gap: 2 },
  stepTitle: { fontSize: 14, lineHeight: 20 },
  stepDescription: { fontSize: 13, lineHeight: 18 },
  moreButton: { marginLeft: 40, paddingVertical: 4 },
  moreText: { fontSize: 13, lineHeight: 18 },
});
