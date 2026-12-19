/**
 * Static, age-bracketed 辅食 (complementary food) suggestions used as the
 * "today's recommendation" default whenever a family hasn't set their own
 * override for the day (see recipe_plans in db.ts). This is general
 * reference guidance, not personalized medical or nutritional advice —
 * the frontend shows a disclaimer alongside it, and any parent can
 * override a given day's suggestion with whatever they actually plan to
 * feed instead.
 *
 * Each bracket lists a handful of options appropriate for that age range;
 * which one is shown on a given day rotates deterministically by day-of-
 * year, so the same day always shows the same suggestion (stable across
 * repeated loads / multiple family members looking at once) without
 * showing the literal same food every single day.
 */

interface Bracket {
  minMonths: number;
  maxMonths: number; // exclusive
  label: string;
  options: string[];
}

const BRACKETS: Bracket[] = [
  {
    minMonths: 0,
    maxMonths: 6,
    label: "母乳/配方奶喂养期（未满6个月）",
    options: ["还没到添加辅食的月龄，继续母乳或配方奶喂养"],
  },
  {
    minMonths: 6,
    maxMonths: 7,
    label: "辅食添加初期（6-7个月）",
    options: ["婴儿高铁米粉（米糊）", "南瓜泥", "苹果泥", "胡萝卜泥", "西蓝花泥"],
  },
  {
    minMonths: 7,
    maxMonths: 9,
    label: "辅食进阶期（7-9个月）",
    options: ["蛋黄泥拌米糊", "猪肝泥拌蔬菜泥", "鸡肉泥拌南瓜泥", "红薯泥", "香蕉泥"],
  },
  {
    minMonths: 9,
    maxMonths: 12,
    label: "辅食丰富期（9-12个月）",
    options: ["肉末蔬菜粥", "鱼肉泥拌胡萝卜碎", "软烂面条拌蔬菜碎", "鸡蛋羹", "小米南瓜粥"],
  },
  {
    minMonths: 12,
    maxMonths: 9999,
    label: "家庭餐过渡期（12个月以上）",
    options: ["软米饭配清蒸鱼和炒蔬菜（少盐少油）", "小馄饨", "蔬菜鸡蛋面", "软饭拌肉末豆腐", "水果切小块"],
  },
];

/** Whole months between `birthday` and `today` (both "YYYY-MM-DD"). */
function ageInMonths(birthday: string, today: string): number {
  const b = new Date(`${birthday}T00:00:00Z`);
  const t = new Date(`${today}T00:00:00Z`);
  let months = (t.getUTCFullYear() - b.getUTCFullYear()) * 12 + (t.getUTCMonth() - b.getUTCMonth());
  if (t.getUTCDate() < b.getUTCDate()) months--;
  return Math.max(0, months);
}

function dayOfYear(dateStr: string): number {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.floor((d.getTime() - start) / 86400000);
}

export interface RecipeDefault {
  ageMonths: number | null;
  ageLabel: string;
  recipe: string;
}

/** `today` must be "YYYY-MM-DD" in the family's local timezone. */
export function defaultRecipeFor(birthday: string | null, today: string): RecipeDefault {
  if (!birthday) {
    return {
      ageMonths: null,
      ageLabel: "尚未填写宝宝生日",
      recipe: "请先在设置中填写宝宝的出生日期，才能按月龄推荐辅食",
    };
  }
  const months = ageInMonths(birthday, today);
  const bracket = BRACKETS.find((b) => months >= b.minMonths && months < b.maxMonths) || BRACKETS[BRACKETS.length - 1];
  const idx = dayOfYear(today) % bracket.options.length;
  return { ageMonths: months, ageLabel: bracket.label, recipe: bracket.options[idx] };
}
