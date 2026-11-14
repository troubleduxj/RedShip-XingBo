import { CREW_BY_ID } from "@/ship3d/crew.config";
import type { CrewId, RoomId } from "@/ship3d/ship.config";

/** An authored introduction. It never mutates the live simulation. */
export type ChoiceId = "decode" | "divert" | "record";
export type EpisodePhase = "decision" | "aftermath" | "debrief";

export interface CrewProfile {
  id: CrewId;
  name: string;
  role: string;
  blurb: string;
  conflict: string;
  location: RoomId;
  locationLabel: string;
  portrait: string;
  quote: string;
}

function profile(
  id: CrewId,
  details: Omit<CrewProfile, "id" | "name" | "role" | "portrait">,
): CrewProfile {
  const { name, role } = CREW_BY_ID[id];
  return {
    id,
    name,
    role,
    portrait: `/portraits/${id}_neutral.png`,
    ...details,
  };
}

export const CREW_PROFILES: CrewProfile[] = [
  profile("zhou_shenxing", {
    blurb:
      "他修过母船的第一盏灯，也守着星泊号最后的引擎。机器的异响，总比自己的疲惫先被听见。",
    conflict:
      "他尊重专业，却很难把这艘船交到别人手上。母船留下的事，他和陆野始终没有谈过。",
    location: "workshop",
    locationLabel: "维修工坊",
    quote: "灯还亮着。继续。",
  }),
  profile("lin_zhiwan", {
    blurb:
      "船上唯一的医疗官。她记得每个人上一次睡好的时间，却总把自己的名字放到最后。",
    conflict: "她想接住每个人的疲惫，也需要有人察觉她已经接不动了。",
    location: "medbay",
    locationLabel: "医疗舱",
    quote: "先坐一会儿，好吗？",
  }),
  profile("su_yan", {
    blurb:
      "她把星图算了一遍又一遍。数字可以重算，母船曾经走过的航线却无法重来。",
    conflict:
      "准确是她保护同伴的方式。每一次暂停演算，都像是把通往明天的路推迟了一点。",
    location: "bridge",
    locationLabel: "导航室",
    quote: "误差还在。我再算一次。",
  }),
  profile("a_li", {
    blurb:
      "生态中庭是她的小小农场。她会和幼苗说话，也会把多出来的一点绿意放到餐桌上。",
    conflict:
      "她相信活下去需要希望；当配给表要求牺牲一株作物，她总想再试一种办法。",
    location: "hydro",
    locationLabel: "生态中庭",
    quote: "种子都没放弃呢。",
  }),
  profile("chen_mo", {
    blurb:
      "补给不会从深空凭空出现。他把每一份食物、每一件备件，都记在从母船带来的旧账本上。",
    conflict:
      "他总得说明什么不够用。照顾眼前的人，和替更远的明天留一点余量，常常撞在一起。",
    location: "logistics",
    locationLabel: "后勤库",
    quote: "账得算清。人也算在里面。",
  }),
  profile("lu_ye", {
    blurb:
      "那次分离，是他拉下了闸。如今，他仍在已经封死的母船对接口下值班，守着剩下的五个人。",
    conflict:
      "他信任规则，也把每一次漏检都看得太重。按时交班，对他并不像听起来那么容易。",
    location: "briefing",
    locationLabel: "安保室",
    quote: "确认。今晚我值守。",
  }),
];

export interface EpisodeBeat {
  id: string;
  title: string;
  room: RoomId;
  speaker: CrewId | "xin";
  line: string;
  narration: string;
  crew: CrewId[];
  time: string;
}

export interface OutcomeChange {
  crew: CrewId;
  label: string;
  detail: string;
  tone: "relief" | "strain" | "mixed";
}

export interface Choice {
  id: ChoiceId;
  label: string;
  description: string;
  tradeoff: string;
  outcome: {
    title: string;
    summary: string;
    beats: EpisodeBeat[];
    changes: OutcomeChange[];
    memory: string;
  };
}

export const EPISODE: {
  id: string;
  title: string;
  premise: string;
  duration: string;
  stakes: string[];
  beats: EpisodeBeat[];
} = {
  id: "mothership-signal",
  title: "残骸来信",
  premise:
    "红船旧频道发来重复脉冲，校验码与苏砚私藏的母船航线卡吻合。信号可能来自幸存者，也可能只是自动信标。",
  duration: "现场抉择 · 三种后续",
  stakes: [
    "校验码与苏砚的航线卡吻合",
    "来源未知，无法确认残骸里是否有人",
    "转向会消耗原定航行余量",
  ],
  beats: [
    {
      id: "signal-open",
      title: "旧频段重复了十七年前的校验码",
      room: "bridge",
      speaker: "su_yan",
      line: "这组校验码在我的航线卡上。来源，我还不能确认。",
      narration:
        "导航屏亮起一串三短一长的脉冲。它与苏砚藏了十七年的母船航线卡吻合。陆野的手按在航向确认键上。",
      crew: ["su_yan", "lu_ye", "chen_mo"],
      time: "00:17",
    },
  ],
};

export const CHOICES: Choice[] = [
  {
    id: "decode",
    label: "核对那张航线卡",
    description: "让苏砚拆解校验码，错过最后一次完整回传。",
    tradeoff: "得到一条具体时间线索，信号源仍未知。",
    outcome: {
      title: "卡片上的时间戳错开了十分钟",
      summary:
        "校验码属于母船航线系统，记录时间早于乱流冲击十分钟。苏砚的备份里没有这条记录。它证明当时有一段未完成的通信，不能证明残骸里还有幸存者。",
      beats: [
        {
          id: "decode-timestamp",
          title: "卡片上多出一段时间",
          room: "bridge",
          speaker: "su_yan",
          line: "校验码生成于乱流前十分钟。我的备份里没有这条记录。",
          narration:
            "苏砚把航线卡贴上读取区。两条记录精准重合，时间戳却比她的备份早了十分钟。她停住了下一步校验。",
          crew: ["su_yan"],
          time: "00:18",
        },
        {
          id: "decode-window",
          title: "回传窗口合上",
          room: "logistics",
          speaker: "chen_mo",
          line: "先记证据。不要把它写成求救信号。",
          narration:
            "最后一组脉冲消失时，陈默把校验码、时间戳和卡片编号并排存档。信号源没有被追上。",
          crew: ["chen_mo", "su_yan"],
          time: "00:20",
        },
      ],
      changes: [
        {
          crew: "su_yan",
          label: "发现备份缺页",
          detail: "她找到一个早于母船失联十分钟的校验码，自己的备份里却没有。",
          tone: "strain",
        },
        {
          crew: "chen_mo",
          label: "保存可核对的证据",
          detail: "他并排保存原始波形和卡片编号，没有把未知信号记作求救或物资。",
          tone: "mixed",
        },
      ],
      memory: "苏砚记住了：自己的航线卡上，少了一段早于乱流十分钟的记录。",
    },
  },
  {
    id: "divert",
    label: "转向信号源",
    description: "转向残骸做外部观察，消耗两天航行余量。",
    tradeoff: "耗去两天航行余量，仍不能确认舱内情况。",
    outcome: {
      title: "外壳亮起一盏红色信标",
      summary:
        "靠近后只确认了一盏仍在工作的航行信标，远距扫描没有发现可确认的人体热源。星泊号耗去两天航行余量，残骸舱内仍不可见。",
      beats: [
        {
          id: "divert-command",
          title: "原定航线偏了出去",
          room: "bridge",
          speaker: "su_yan",
          line: "航向正在修正。信号源还没有确认。",
          narration:
            "苏砚执行转向指令。导航屏上的航线弯向残骸，原定航程被挤出两天余量。她没有承诺靠近就能找到答案。",
          crew: ["su_yan"],
          time: "00:18",
        },
        {
          id: "divert-security",
          title: "只有航行信标在回应",
          room: "briefing",
          speaker: "lu_ye",
          line: "红色信标确认。没有可确认的生命信号。不开闸。",
          narration:
            "陆野完成外部扫描，没有解除封锁。信标还亮着，残骸舱内没有可见画面。",
          crew: ["lu_ye"],
          time: "00:20",
        },
      ],
      changes: [
        {
          crew: "su_yan",
          label: "航行余量减少两天",
          detail: "陈默需要重新核算补给；未确认的残骸物资不能记入库存。",
          tone: "strain",
        },
        {
          crew: "chen_mo",
          label: "重新核算补给余量",
          detail: "他把两天航程损耗记入补给估算，没有把未知残骸物资当作库存。",
          tone: "strain",
        },
        {
          crew: "lu_ye",
          label: "接近残骸，但封锁区仍关闭",
          detail: "他完成外部扫描，没有因信标仍亮着就打开那扇门。",
          tone: "mixed",
        },
      ],
      memory: "陆野记住了：信标仍然亮着，但他没有打开那扇门。",
    },
  },
  {
    id: "record",
    label: "封存波形，保持航线",
    description: "封存原始波形并维持航线，之后无法再追踪信号。",
    tradeoff: "守住原定航程，信号离开接收范围后就无法追踪。",
    outcome: {
      title: "一段回声留在了星泊号",
      summary:
        "星泊号维持原航线，信号在接收范围外消失。「薪」的初步分析更像自动航行信标，但证据不足以确认。阿荔把波形留在档案里，没有让它成为一段被删掉的噪声。",
      beats: [
        {
          id: "record-protocol",
          title: "时间戳写进航行记录",
          room: "briefing",
          speaker: "lu_ye",
          line: "频道、时间和方向都记下了。航线不变。",
          narration:
            "陆野保存时间戳，封锁区保持关闭。航向确认灯转绿，母船残骸继续漂在原来的路线之外。",
          crew: ["lu_ye"],
          time: "00:18",
        },
        {
          id: "record-archive",
          title: "一段回声被留下",
          room: "bridge",
          speaker: "xin",
          line: "信标协议匹配度百分之六十二。无法确认发送者。原始波形已存档。",
          narration:
            "脉冲淡出接收范围。「薪」只给出百分之六十二的匹配度。阿荔在记录旁写下“不要删除”，随后关掉了信号窗。",
          crew: ["su_yan", "a_li"],
          time: "00:20",
        },
      ],
      changes: [
        {
          crew: "lu_ye",
          label: "守住原定航线",
          detail: "不在来源未明时偏航，也没有开放封锁区域。",
          tone: "mixed",
        },
        {
          crew: "su_yan",
          label: "波形可供后续核验",
          detail: "「薪」判断更像自动信标，但匹配度不足以确认发送者。",
          tone: "relief",
        },
        {
          crew: "a_li",
          label: "把波形留在档案",
          detail: "信号离开接收范围，阿荔坚持保留了这段记录。",
          tone: "mixed",
        },
      ],
      memory: "阿荔记住了：那段回声还在档案里，没有被当作噪音删除。",
    },
  },
];

export const CHOICE_BY_ID = Object.fromEntries(
  CHOICES.map((choice) => [choice.id, choice]),
) as Record<ChoiceId, Choice>;

export interface EpisodeState {
  version: 2;
  phase: EpisodePhase;
  beatIndex: number;
  confirmedChoice: ChoiceId | null;
}

export type EpisodeAction =
  | { type: "next" }
  | { type: "choose"; choice: ChoiceId }
  | { type: "restart" };

export function initialEpisodeState(): EpisodeState {
  return {
    version: 2,
    phase: "decision",
    beatIndex: 0,
    confirmedChoice: null,
  };
}

function isChoice(value: unknown): value is ChoiceId {
  return typeof value === "string" && Object.hasOwn(CHOICE_BY_ID, value);
}

/** The visitor chooses on entry; every outcome then advances explicitly. */
export function episodeReducer(
  state: EpisodeState,
  action: EpisodeAction,
): EpisodeState {
  if (action.type === "restart") return initialEpisodeState();
  if (action.type === "choose") {
    return state.phase === "decision" && isChoice(action.choice)
      ? {
          ...state,
          phase: "aftermath",
          beatIndex: 0,
          confirmedChoice: action.choice,
        }
      : state;
  }
  if (
    action.type === "next" &&
    state.phase === "aftermath" &&
    state.confirmedChoice
  ) {
    return state.beatIndex <
      CHOICE_BY_ID[state.confirmedChoice].outcome.beats.length - 1
      ? { ...state, beatIndex: state.beatIndex + 1 }
      : { ...state, phase: "debrief", beatIndex: 0 };
  }
  return state;
}

export function currentBeat(state: EpisodeState): EpisodeBeat | null {
  if (state.phase === "aftermath" && state.confirmedChoice)
    return (
      CHOICE_BY_ID[state.confirmedChoice].outcome.beats[state.beatIndex] ?? null
    );
  return null;
}

/** Previously reached beats for the reading history; unrevealed outcomes stay hidden. */
export function seenBeats(state: EpisodeState): EpisodeBeat[] {
  if (state.phase === "decision" || !state.confirmedChoice)
    return [...EPISODE.beats];
  const aftermath = CHOICE_BY_ID[state.confirmedChoice].outcome.beats;
  return [
    ...EPISODE.beats,
    ...aftermath.slice(
      0,
      state.phase === "debrief" ? aftermath.length : state.beatIndex + 1,
    ),
  ];
}

export const EPISODE_STORAGE_KEY = "redship.web-experience.progress.v3";
type EpisodeStorage = Pick<Storage, "getItem" | "setItem">;

/** Reject incompatible versions, invalid indices and impossible stage/choice pairs. */
export function restoreEpisodeState(raw: string | null): EpisodeState {
  if (!raw) return initialEpisodeState();
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value))
      return initialEpisodeState();
    const s = value as Record<string, unknown>;
    if (
      s.version !== 2 ||
      !Number.isInteger(s.beatIndex) ||
      (s.beatIndex as number) < 0
    )
      return initialEpisodeState();
    const confirmed =
      isChoice(s.confirmedChoice);
    const index = s.beatIndex as number;
    let valid = false;
    switch (s.phase) {
      case "decision":
        valid = index === 0 && s.confirmedChoice === null;
        break;
      case "aftermath":
        valid =
          confirmed &&
          index <
            CHOICE_BY_ID[s.confirmedChoice as ChoiceId].outcome.beats.length;
        break;
      case "debrief":
        valid = confirmed && index === 0;
        break;
    }
    if (!valid) return initialEpisodeState();
    return {
      version: 2,
      phase: s.phase as EpisodePhase,
      beatIndex: index,
      confirmedChoice: s.confirmedChoice as ChoiceId | null,
    };
  } catch {
    return initialEpisodeState();
  }
}

function browserStorage(): EpisodeStorage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export function loadEpisodeState(
  storage: EpisodeStorage | undefined = browserStorage(),
): EpisodeState {
  try {
    return restoreEpisodeState(storage?.getItem(EPISODE_STORAGE_KEY) ?? null);
  } catch {
    return initialEpisodeState();
  }
}

export function saveEpisodeState(
  state: EpisodeState,
  storage: EpisodeStorage | undefined = browserStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(EPISODE_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
