import { LAST_JOIN_DAY, type ActionKind } from "@/game/constants";
import type { Stock } from "@/game/stock";
import type { VoteKind } from "@/game/survival";
import { ACTION_IDS, encodeDayRef } from "@/slack/ids";
import { ACTION_LABEL, ICON, MORNING_TIME, san } from "@/slack/messages";
import type { Block, Message } from "@/slack/port";
import { button, context, divider, header, postTitle, section, stockLine } from "./parts";

interface AutoActionView {
  name: string;
  kind: ActionKind;
  food: number;
  water: number;
  wood: number;
}

export type EveningResult =
  /** まだ誰も登録しておらず、これから途中参加できる。閉じるだけ。 */
  | { type: "waiting" }
  /** 途中参加できる最後の日まで、誰も登録しなかった。 */
  | { type: "no_players" }
  /** 足りていた。escaped なら消費の後に脱出の条件を満たした。 */
  | { type: "consume"; survivors: number; stockAfter: Stock; escaped: boolean }
  /** 嵐の日に全員が乗れた。 */
  | { type: "escape"; survivors: number; stockAfter: Stock }
  /** 投票の日。stock は消費前の在庫。open が false なら締め切り後の形（投票ボタンなし）。 */
  | { type: "vote"; kind: VoteKind; eliminate: number; survivors: number; stock: Stock; voted: number; eligible: number; open: boolean }
  | { type: "all_dead"; survivors: number; stock: Stock }
  | { type: "hurricane_lost"; survivors: number; stock: Stock };

export interface EveningView {
  gameId: number;
  day: number;
  autoActions: AutoActionView[];
  result: EveningResult;
}

const delta = (a: AutoActionView): string => {
  if (a.kind === "fish") return `${ICON.food}+${a.food}`;
  if (a.kind === "water") return `${ICON.water}+${a.water}`;
  return `${ICON.wood}+${a.wood}`;
};

const shortageOf = (stock: Stock, survivors: number): string => {
  const water = stock.water < survivors;
  const food = stock.food < survivors;
  if (water && food) return "水と食料";
  return water ? "水" : "食料";
};

const resultBlocks = (view: EveningView): Block[] => {
  const r = view.result;
  switch (r.type) {
    case "waiting":
      return [section("今日は誰も流れ着かなかった。次の営業日の朝を待とう。")];
    case "no_players":
      return [section(`${LAST_JOIN_DAY}日目まで、誰も島に流れ着かなかった。このゲームは参加者なしで終わった。`)];
    case "consume":
      return [
        section(
          `${r.survivors}人分を消費した（${ICON.food}-${r.survivors}・${ICON.water}-${r.survivors}）。\n*消費後の在庫:* ${stockLine(r.stockAfter)}`,
        ),
        ...(r.escaped ? [section(`${ICON.raft} *いかだの席も、航海の水と食料もそろった！ 全員で島を脱出する！*`)] : []),
      ];
    case "escape":
      return [section(`⛈ 嵐が来た！ ${r.survivors}人全員がいかだに乗って出航した。\n*消費後の在庫:* ${stockLine(r.stockAfter)}`)];
    case "all_dead":
      return [section(`*夕方の在庫:* ${stockLine(r.stock)}\n💀 ${shortageOf(r.stock, r.survivors)}が尽きた… 参加者は全滅した。`)];
    case "hurricane_lost":
      return [section(`*夕方の在庫:* ${stockLine(r.stock)}\n⛈ 嵐が来た！ いかだに乗れる人がいない… 全員の敗北。`)];
    case "vote": {
      const reason =
        r.kind === "hurricane"
          ? `⛈ 嵐が来た！ いかだに乗れるのは ${r.survivors - r.eliminate}人だけ。 *${r.eliminate}人が犠牲になる。*`
          : `⚠️ ${shortageOf(r.stock, r.survivors)}が足りない！ *${r.eliminate}人が犠牲になる。*`;
      const blocks: Block[] = [section(`*夕方の在庫:* ${stockLine(r.stock)}\n${ICON.people} 生存者 ${r.survivors}`), section(reason)];
      if (r.open) {
        blocks.push(
          {
            type: "actions",
            elements: [button(ACTION_IDS.vote, "🗳 投票する", encodeDayRef({ gameId: view.gameId, day: view.day }), "danger")],
          },
          context(`投票済み ${r.voted} / ${r.eligible}人 ／ 締め切りは翌営業日の ${MORNING_TIME} ／ 投票先は公開されません`),
        );
      } else {
        blocks.push(context(`🔒 投票締め切り（投票 ${r.voted} / ${r.eligible}人）`));
      }
      return blocks;
    }
  }
};

/** 夕方の投稿。DB から読める情報だけで組み立て、何度でも作り直す。 */
export const eveningMessage = (view: EveningView): Message => {
  const title = postTitle(view.gameId, `${view.day}日目の夕方`);
  const blocks: Block[] = [header(title)];
  if (view.autoActions.length > 0) {
    const lines = view.autoActions.map((a) => `• ${san(a.name)}: ${ACTION_LABEL[a.kind]} ${delta(a)}`);
    blocks.push(section(`*アクションしなかった ${view.autoActions.length}人の分を、bot が代行した:*\n${lines.join("\n")}`));
  }
  blocks.push(divider, ...resultBlocks(view));
  return { text: title, blocks };
};
