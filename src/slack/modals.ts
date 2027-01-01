/** 伐採と投票のモーダル。 */

import { BITE_ODDS, MAX_WOOD_EXTRA } from "@/game/constants";
import { context, plain, section } from "./blocks";
import { encodeDayRef, INPUT_IDS, MODAL_IDS, type DayRef } from "./ids";
import type { ModalView, OptionObject } from "./port";
import { ACTION_LABEL, MORNING_TIME, plainSan } from "./wording";

const woodChoiceLabel = (extra: number): string => {
  if (extra === 0) return "追加0本（安全）";
  return `追加${extra}本（咬まれる確率 ${Math.round((extra / BITE_ODDS) * 100)}%）`;
};

/** 伐採のモーダル。嵐の日は翌日が来ないので、咬まれて失うのは今日の投票だけになる。 */
export const woodModal = (ref: DayRef, hurricane: boolean): ModalView => {
  const penalty = hurricane ? "今日の投票ができない" : "今日の投票と、次の営業日のアクションができない";
  const options: OptionObject[] = Array.from({ length: MAX_WOOD_EXTRA + 1 }, (_, extra) => ({
    text: plain(woodChoiceLabel(extra)),
    value: String(extra),
  }));
  return {
    type: "modal",
    callback_id: MODAL_IDS.wood,
    private_metadata: encodeDayRef(ref),
    title: plain(ACTION_LABEL.wood),
    submit: plain("伐採する"),
    close: plain("やめる"),
    blocks: [
      context(`確実に木材を1本得る。さらに追加で挑戦すると、🐍 ヘビに咬まれなければ追加の本数も得る。咬まれると追加分はなく、${penalty}。`),
      {
        type: "input",
        block_id: INPUT_IDS.woodExtra.block,
        label: plain("追加で何本に挑戦する？"),
        element: { type: "radio_buttons", action_id: INPUT_IDS.woodExtra.action, options, initial_option: options[0]! },
      },
    ],
  };
};

interface VoteModalInput {
  candidates: { userId: string; name: string }[];
  voterId: string;
  /** この投票で脱落する人数。 */
  eliminate: number;
  /** 前回の投票先。まだ投票していなければ null。 */
  currentTargetId: string | null;
}

/** 投票のモーダル。自分も含めた生存者から1人選ぶ。 */
export const voteModal = (ref: DayRef, input: VoteModalInput): ModalView => {
  const options: OptionObject[] = input.candidates.map((c) => ({
    text: plain(`${plainSan(c.name)}${c.userId === input.voterId ? "（自分）" : ""}`),
    value: c.userId,
  }));
  const initial = options.find((o) => o.value === input.currentTargetId);
  return {
    type: "modal",
    callback_id: MODAL_IDS.vote,
    private_metadata: encodeDayRef(ref),
    title: plain("🗳 投票"),
    submit: plain("投票する"),
    close: plain("やめる"),
    blocks: [
      section(`1人1票で、得票の多い順に ${input.eliminate}人が犠牲になります。同票の場合は抽選で決まります。`),
      {
        type: "input",
        block_id: INPUT_IDS.voteTarget.block,
        label: plain("あなたの投票先"),
        element: {
          type: "static_select",
          action_id: INPUT_IDS.voteTarget.action,
          placeholder: plain("1人選ぶ"),
          options,
          ...(initial ? { initial_option: initial } : {}),
        },
      },
      context(`投票先は他の参加者には公開されません。締め切り（次の営業日の ${MORNING_TIME}）までは変更できます。`),
    ],
  };
};
