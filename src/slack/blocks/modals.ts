import { MAX_WOOD_EXTRA } from "@/game/constants";
import { encodeDayRef, INPUT_IDS, MODAL_IDS, type DayRef } from "@/slack/ids";
import { MORNING_TIME, woodChoiceLabel } from "@/slack/messages";
import type { ModalView, OptionObject } from "@/slack/port";
import { context, plain } from "./parts";

/** 伐採のモーダル。追加の本数を 0〜5 から選ぶ。 */
export const woodModal = (ref: DayRef): ModalView => {
  const options: OptionObject[] = Array.from({ length: MAX_WOOD_EXTRA + 1 }, (_, extra) => ({
    text: plain(woodChoiceLabel(extra)),
    value: String(extra),
  }));
  return {
    type: "modal",
    callback_id: MODAL_IDS.wood,
    private_metadata: encodeDayRef(ref),
    title: plain("🪓 伐採"),
    submit: plain("伐採する"),
    close: plain("やめる"),
    blocks: [
      context(
        "確実に木材を1本得る。さらに追加で挑戦すると、🐍 ヘビに咬まれなければ追加の本数も得る。咬まれると追加分はなく、翌日の夕方まで動けない。",
      ),
      {
        type: "input",
        block_id: INPUT_IDS.woodExtra.block,
        label: plain("追加で何本に挑戦する？"),
        element: { type: "radio_buttons", action_id: INPUT_IDS.woodExtra.action, options, initial_option: options[0]! },
      },
    ],
  };
};

/** 投票のモーダル。自分も含めた生存者から1人選ぶ。 */
export const voteModal = (ref: DayRef, candidates: { userId: string; name: string }[], currentTargetId: string | null): ModalView => {
  const options: OptionObject[] = candidates.map((c) => ({ text: plain(`${c.name}さん`), value: c.userId }));
  const initial = options.find((o) => o.value === currentTargetId);
  return {
    type: "modal",
    callback_id: MODAL_IDS.vote,
    private_metadata: encodeDayRef(ref),
    title: plain("🗳 投票"),
    submit: plain("投票する"),
    close: plain("やめる"),
    blocks: [
      {
        type: "input",
        block_id: INPUT_IDS.voteTarget.block,
        label: plain("犠牲になる人を1人選ぶ"),
        element: {
          type: "static_select",
          action_id: INPUT_IDS.voteTarget.action,
          placeholder: plain("投票先を選ぶ"),
          options,
          ...(initial ? { initial_option: initial } : {}),
        },
      },
      context(`投票先は他の参加者には公開されません。締め切り（翌営業日の ${MORNING_TIME}）までは変更できます。`),
    ],
  };
};
