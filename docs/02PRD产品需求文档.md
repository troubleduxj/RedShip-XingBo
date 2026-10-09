# 文档B：PRD产品需求文档

**项目**：红船模拟（Redship）

角色 id 与压力命名以文档 C 为准：zhou_shenxing、lin_zhiwan、su_yan、a_li、chen_mo、lu_ye；pressure 统一称 stress。

## 1. 项目概述

红船模拟是一个回合制船员人际压力模拟系统。船长（auto_agent或直播间观众投票）做出决策，影响船员压力、人际亲和、长期记忆；系统自动生成连贯叙事。

**核心**：船员具备独立人格，不是简单工具人。

## 2. 核心模型

### 2.1 回合机制

`tick_interval_seconds`：60秒/回合（仿真模式可加速）。

每回合执行：压力自然变化 → 事件触发器检测 → 生成选项 → 决策（auto_agent/观众投票）→ 应用tag状态变更 → 记忆衰减/新增 → 生成上轮摘要存入previous_round_context。

### 2.2 亲和网络 affinity

`affinity[A][B]`：A对B的好感度，0~100。

**心境区间（五档，下界表，左闭右开）**：

```yaml
hostile: 0, estranged: 25, calm: 40, trust: 60, deep_trust: 80  # 下界
```

| 下界 | 心境标签 |
| ---- | -------- |
| 0    | 敌对     |
| 25   | 疏离     |
| 40   | 平静     |
| 60   | 信赖     |
| 80   | 深度信任 |

**TAG_ENGINEER_FORCE_REST说明**：

强制轮休给工程师留下的不满（`FORCED_REST_RESENTED` 记忆）重于继续抢修，是角色人格设计：工程师自我认同绑定在设备安全上，将“被强制休息”解读为对其专业判断的不信任，而非对其健康的关心。角色不是单纯追求休息的工具人，会基于自身职业信念评估船长指令。

### 2.3 压力模型 pressure

0~100。

- 70：危险阈值，触发质变事件
- 85：高风险

### 2.4 记忆模型 memory

分为 active（活跃记忆）、repressed（压抑记忆）。

每条记忆条目：`event_id`、`summary`、`timestamp`、`tag_list`、`current_strength`、`decay_rate`、`emotion_valence`。

每回合按decay_rate衰减；`current_strength <= 0`，移入repressed池。

公式：`decay_rate = memory_base_decay_per_tick * (1 - neuroticism * memory_ocean_n_damping)`

高神经质船员记忆衰减更慢，创伤记忆留存更久。

### 2.5 auto_agent 船长AI

船长人格由OCEAN五维度（0~1浮点数）定义。

每个决策选项绑定 `semantic_tags`，通过 `semantic_tag_to_ocean` 映射表匹配OCEAN倾向，计算加分/扣分。总分最高选项被选中。

权重配置存放在 params.yaml 的 `ocean_scoring_weights` 和 `auto_agent_base_weights`。

## 3. 事件与选项

事件触发条件：压力达到阈值、亲和大幅变动、记忆累积。

事件触发后，每个事件 2~4 个选项，其中至少 2 个始终可用；每个选项映射一个causal_tag，tag_catalog.yaml定义所有状态修改。

## 4. Snapshot 结构（snapshot_schema.json）

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "Snapshot for LLM Prompt",
  "type": "object",
  "properties": {
    "narrative_anchor": {"type": "string"},
    "active_memories": {"type": "array"},
    "emotional_underlay": {"type": "array", "items": {"type": "string"}},
    "crew_state": {"type": "object"},
    "affinity_preview": {"type": "object"},
    "previous_round_context": {
      "type": "object",
      "description": "规则引擎生成的极简上轮摘要，无LLM依赖，保证叙事连续性",
      "properties": {
        "last_narrative_summary": {"type": "string"},
        "last_decision": {"type": "string"},
        "last_affinity_change": {"type": "object"}
      },
      "required": ["last_narrative_summary", "last_decision", "last_affinity_change"]
    },
    "allowed_options": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "option_id": {"type": "string"},
          "causal_tag": {"type": "string"},
          "enabled": {"type": "boolean"},
          "skeleton_text": {"type": "string"}
        },
        "required": ["option_id", "causal_tag", "enabled", "skeleton_text"]
      }
    }
  },
  "required": [
    "narrative_anchor", "active_memories", "emotional_underlay",
    "crew_state", "affinity_preview", "previous_round_context", "allowed_options"
  ]
}
```

## 5. State Schema（state_schema.json）

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Redship Global State",
  "type": "object",
  "$defs": {
    "memory_entry": {
      "type": "object",
      "properties": {
        "holder": {"type": "string", "description": "持有该记忆的船员 id"},
        "event_id": {"type": "string"},
        "summary": {"type": "string"},
        "timestamp": {"type": "integer"},
        "tag_list": {"type": "array", "items": {"type": "string"}},
        "current_strength": {"type": "number"},
        "decay_rate": {"type": "number"},
        "emotion_valence": {"type": "number"}
      },
      "required": ["holder", "event_id", "summary", "tag_list", "current_strength"]
    }
  },
  "properties": {
    "round": {"type": "integer"},
    "hull": {
      "type": "object",
      "properties": {"health": {"type": "number", "minimum": 0, "maximum": 100}}
    },
    "crew": {
      "type": "object",
      "patternProperties": {
        "^[a-zA-Z0-9_]+$": {
          "type": "object",
          "properties": {
            "ocean": {
              "type": "object",
              "properties": {
                "openness": {"type": "number", "minimum": 0, "maximum": 1},
                "conscientiousness": {"type": "number", "minimum": 0, "maximum": 1},
                "extraversion": {"type": "number", "minimum": 0, "maximum": 1},
                "agreeableness": {"type": "number", "minimum": 0, "maximum": 1},
                "neuroticism": {"type": "number", "minimum": 0, "maximum": 1}
              }
            },
            "stress": {"type": "number", "minimum": 0, "maximum": 100},
            "latent_tension": {"type": "number", "minimum": 0, "maximum": 100}
          }
        }
      }
    },
    "affinity": {
      "type": "object",
      "patternProperties": {
        "^[a-zA-Z0-9_]+$": {
          "type": "object",
          "patternProperties": {
            "^[a-zA-Z0-9_]+$": {"type": "number", "minimum": 0, "maximum": 100}
          }
        }
      },
      "description": "affinity[A][B] = A对B的好感，0~100"
    },
    "memory": {
      "type": "object",
      "properties": {
        "active": {"type": "array", "items": {"$ref": "#/$defs/memory_entry"}},
        "repressed": {"type": "array", "items": {"$ref": "#/$defs/memory_entry"}}
      }
    }
  },
  "required": ["round", "hull", "crew", "affinity", "memory"]
}
```

## 6. 观众投票机制（后置，里程碑3之后）

事件触发分三段：

1. 10s 情境预告（overlay展示现状，不展示选项）
2. 25s 投票窗口（A/B/C/D选项弹出，弹幕投票）
3. 2s 缓冲（收集延迟到达的弹幕）

若有效票数 < `vote_min_valid_count`，判定投票失效，回退 auto_agent。

params.yaml 配置：`vote_window_seconds`、`vote_buffer_after_close`、`vote_min_valid_count`。

## 7. 测试指标

纯观测阶段观众平均停留时长：**目标≥180秒（3分钟）**；低于90秒视为严重不达标，需要重新评估叙事密度/可视化信息。

## 8. 开发里程碑

1. 里程碑1：纯数值循环（压力+亲和，无记忆、无LLM）
2. 里程碑2：记忆系统 + 事件触发器 + auto_agent决策
3. 里程碑3：snapshot + mock LLM叙事生成
4. 后续：HTML overlay、弹幕投票

## 9. 调参策略

优先使用 `--fast-forward N` 批量仿真，导出CSV，绘制压力/亲和曲线；基于仿真数据修改参数，不依靠人工猜测。

---

# 附属配置文件（合并完整版·终稿）

## params.yaml

```yaml
# ===== 回合节奏 =====
tick_interval_seconds: 60
max_quiet_rounds: 3

# ===== 压力模型 =====
pressure_base_decay_per_tick: 1.5
pressure_dangerous_threshold: 70
pressure_high_risk: 85
pressure_engineer_work_inc: 4.0
pressure_medic_work_inc: 3.0

# ===== 亲和变化 =====
# 不设统一步长；每条 affinity_effects 的 delta 必须落在文档 C affinity_update 的区间内
# （positive: [3, 8]，negative: [-15, -5]），加载期按 source 校验

# ===== 心境阈值（下界，左闭右开）=====
affinity_moods: {hostile: 0, estranged: 25, calm: 40, trust: 60, deep_trust: 80}

# ===== 记忆系统 =====
memory_base_decay_per_tick: 0.08  # 记忆强度尺度 0~1
# decay_rate = memory_base_decay_per_tick * (1 - neuroticism * memory_ocean_n_damping)
memory_ocean_n_damping: 0.6

# ===== 船长 OCEAN 覆盖值（auto_agent 用，可选）=====
# 用户决定 P19：原名 captain_decision_style。该名字归文档 C 的风格七维参数；
# 默认由 C 的风格参数经 captain_style_to_ocean 线性映射得到船长 OCEAN（映射系数见 backend/README.md
# “船长风格 → OCEAN”表，默认结果 O 0.40 / C 0.725 / E 0.43 / A 0.29 / N 0.65）。
# 本块非空时直接使用这里的五维值，跳过映射；后端默认为 null。
captain_ocean_override:
  openness: 0.5
  conscientiousness: 0.6
  extraversion: 0.4
  agreeableness: 0.4
  neuroticism: 0.3

# ===== auto_agent OCEAN 打分权重 =====
ocean_scoring_weights:
  agreeableness_match_bonus: 8.0
  agreeableness_mismatch_penalty: -6.0
  conscientiousness_match_bonus: 7.0
  conscientiousness_mismatch_penalty: -5.0
  neuroticism_match_bonus: 6.0
  neuroticism_mismatch_penalty: -4.0
  openness_match_bonus: 5.0
  openness_mismatch_penalty: -3.0
  extraversion_match_bonus: 4.0
  extraversion_mismatch_penalty: -2.0

# ===== auto_agent 基础加权 =====
auto_agent_base_weights:
  base_score: 0.0
  affinity_weight: 0.30
  pressure_urgency_weight: 0.25
  hull_emergency_weight: 0.15
  emotional_underlay_weight: 0.05

# ===== semantic_tag → OCEAN 维度映射（key: {dim: 维度, polarity: high|low}）=====
semantic_tag_to_ocean:
  comfort:            {dim: agreeableness, polarity: high}
  soft_approach:      {dim: agreeableness, polarity: high}
  authority_command:  {dim: agreeableness, polarity: low}
  override_judgement: {dim: agreeableness, polarity: low}
  confrontation:      {dim: agreeableness, polarity: low}
  tension:            {dim: agreeableness, polarity: low}
  task_priority:      {dim: conscientiousness, polarity: high}
  long_term_safety:   {dim: conscientiousness, polarity: high}
  breakdown:          {dim: conscientiousness, polarity: low}
  authority_failure:  {dim: conscientiousness, polarity: low}
  short_term_gain:    {dim: conscientiousness, polarity: low}
  safe_conservative:  {dim: neuroticism, polarity: high}
  high_risk:          {dim: neuroticism, polarity: low}
  human_touch:        {dim: openness, polarity: high}
  unconventional:     {dim: openness, polarity: high}
  protocol_bound:     {dim: openness, polarity: low}
  shared_burden:      {dim: extraversion, polarity: high}
  collaborative:      {dim: extraversion, polarity: high}
  delegate_duty:      {dim: extraversion, polarity: low}

# ===== 投票窗口 =====
vote_window_seconds: 25
vote_buffer_after_close: 2
vote_min_valid_count: 3

# ===== TagValidator =====
tag_similarity_threshold: 0.85
tag_ambiguity_delta: 0.05
```

## tag_catalog.yaml

```yaml
TAG_ENGINEER_CONTINUE_SHIFT:
  desc: 工程师继续高危抢修
  semantic_tags: ["task_priority", "high_risk", "delegate_duty"]
  pressure_delta:
    engineer: 6.0
  affinity_effects: []   # 船长亲和不演化（文档 C 第七部分），对船长的不满由记忆承载
  memory_trigger: ["WORK_OVERLOAD"]
  risk_level: normal

TAG_ENGINEER_FORCE_REST:
  desc: 船长强制工程师轮休
  semantic_tags: ["authority_command", "safe_conservative", "override_judgement"]
  pressure_delta:
    engineer: -12.0
  affinity_effects: []   # 船长亲和不演化（文档 C 第七部分），对船长的不满由记忆承载
  memory_trigger: ["FORCED_REST_RESENTED"]
  risk_level: normal

TAG_MEDIC_INTERVENE:
  desc: 医疗官介入安抚工程师
  semantic_tags: ["comfort", "human_touch", "soft_approach"]
  pressure_delta:
    engineer: -10.0
    medic: 3.0
  affinity_effects:
    - source: engineer
      target: medic
      delta: 5.0
    - source: medic
      target: engineer
      delta: 3.0
  memory_trigger: ["EMPATHY_SUPPORT"]
  risk_level: normal

TAG_MEDIC_ACCOMPANY_SHIFT:
  desc: 医疗官陪同工程师值班（高亲和解锁D选项）
  semantic_tags: ["comfort", "shared_burden", "collaborative"]
  pressure_delta:
    engineer: -10.0
    medic: 5.0
  affinity_effects:
    - source: engineer
      target: medic
      delta: 3.0
    - source: medic
      target: engineer
      delta: 3.0
  memory_trigger: ["MUTUAL_SUPPORT"]
  risk_level: normal

# 用户决定 P18：以下两个 tag 采用后端 tag_catalog.yaml 补写的效果（T17、T20）。
# 后端 stress 只写 {crew, cause}，数值查文档 C 的压力 Delta；这里括注 cause 并写出对应数值。
TAG_COOPERATION_FAILURE:
  desc: 不干预，让阿荔和陈默自己解决（协作失败，人际隔阂）
  semantic_tags: ["tension", "breakdown", "delegate_duty"]
  pressure_delta:
    a_li: 12.0        # cause: crew_conflict_witnessed
  affinity_effects:
    - source: a_li
      target: chen_mo
      delta: -5.0
    - source: chen_mo
      target: a_li
      delta: -5.0
  memory_trigger: ["RATION_QUARREL"]   # holders: a_li, chen_mo；weight 0.4；emotion_valence -0.4；普通记忆
  risk_level: normal

TAG_CREW_DEFIANCE:
  desc: 默许老周绕过陆野自行撬开武器库（船员抗命）
  semantic_tags: ["confrontation", "authority_failure"]
  pressure_delta:
    lu_ye: 20.0       # cause: order_breach
  affinity_effects:
    - source: lu_ye
      target: zhou_shenxing
      delta: -6.0
    - source: zhou_shenxing
      target: lu_ye
      delta: -5.0
  memory_trigger: ["DEFIANCE"]         # holders: lu_ye；weight 0.5；emotion_valence -0.6；普通记忆
  risk_level: medium

TAG_LLM_UNKNOWN_FALLBACK:
  desc: 叙事内意外标签，无害兜底
  semantic_tags: []
  pressure_delta: {}
  affinity_effects: []
  memory_trigger: []
  risk_level: low

TAG_LLM_CRITICAL_FALLBACK:
  desc: 叙事内高危标签告警，禁止修改状态
  semantic_tags: []
  pressure_delta: {}
  affinity_effects: []
  memory_trigger: []
  risk_level: critical
```

## state_store.py（里程碑1初始代码·修正版）

> 仅示意，不作为实现基准。

```python
# state_store.py
import argparse
import csv
import yaml
from dataclasses import dataclass
from pathlib import Path

CONFIG_PATH = Path("params.yaml")


@dataclass
class CrewState:
    pressure: float


@dataclass
class GlobalState:
    round: int
    engineer: CrewState
    medic: CrewState
    affinity: dict[str, dict[str, float]]


def load_params():
    with open(CONFIG_PATH, "r", encoding="utf-8") as f:
        return yaml.safe_load(f)


def init_state() -> GlobalState:
    return GlobalState(
        round=0,
        engineer=CrewState(pressure=0.0),
        medic=CrewState(pressure=0.0),
        affinity={
            "engineer": {"medic": 50.0, "captain": 50.0},
            "medic": {"engineer": 50.0, "captain": 50.0},
        },
    )


def tick(state: GlobalState, params):
    state.round += 1
    state.engineer.pressure += (
        params["pressure_engineer_work_inc"] - params["pressure_base_decay_per_tick"]
    )
    state.medic.pressure = max(
        0.0, state.medic.pressure - params["pressure_base_decay_per_tick"]
    )
    state.engineer.pressure = max(0.0, min(100.0, state.engineer.pressure))
    state.medic.pressure = max(0.0, min(100.0, state.medic.pressure))
    return state


def run_fast_forward(round_count: int = 20):
    params = load_params()
    s = init_state()
    out_rows = []
    for _ in range(round_count):
        s = tick(s, params)
        row = {
            "round": s.round,
            "engineer_pressure": s.engineer.pressure,
            "medic_pressure": s.medic.pressure,
            "captain_pressure": 0.0,
            "affinity_eng_med": s.affinity["engineer"]["medic"],
            "affinity_med_eng": s.affinity["medic"]["engineer"],
            "affinity_eng_cap": s.affinity["engineer"]["captain"],
            "affinity_med_cap": s.affinity["medic"]["captain"],
            "memory_eng_strongest": 0,
            "memory_med_strongest": 0,
            "event_triggered": False,
            "event_type": "",
            "chosen_option": "",
            "causal_tag": "",
        }
        out_rows.append(row)
        print(
            f"round {s.round} | engineer_pressure={s.engineer.pressure:.1f} "
            f"| medic_pressure={s.medic.pressure:.1f}"
        )

    with open("simulation_out.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(out_rows[0].keys()))
        writer.writeheader()
        writer.writerows(out_rows)
    print("\nCSV saved to simulation_out.csv")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--fast-forward",
        type=int,
        default=None,
        help="Run N rounds without LLM/UI, export CSV",
    )
    args = parser.parse_args()

    if args.fast_forward:
        run_fast_forward(args.fast_forward)
    else:
        print("Normal mode not implemented yet. Use --fast-forward N")
```

---

**下一步**：直接运行

```
python state_store.py --fast-forward 20
```

看压力曲线，确认增长速率符合预期。然后决定是调 `pressure_engineer_work_inc` / `pressure_base_decay_per_tick`，还是进入里程碑2。

---

## 修订记录（be-m12b）

- P1：开头补充“角色 id 与压力命名以文档 C 为准，pressure 统一称 stress”；state_schema 中 crew 的 `pressure` 字段改为 `stress`。
- P2：tag_catalog `TAG_ENGINEER_FORCE_REST` 的 `soften_risk` 改为 `safe_conservative`；params.yaml 映射表加入 `safe_conservative: {dim: neuroticism, polarity: high}`。
- P3：params.yaml `semantic_tag_to_ocean` 改为 `{dim, polarity}` 格式，与后端 params.yaml 的 19 个 key 对齐。
- P4：state_schema 改用 `https://json-schema.org/draft/2020-12/schema`；crew 增加 `latent_tension`；memory_entry 增加必填字段 `holder`。
- P5：params.yaml `memory_base_decay_per_tick` 由 0.8 改为 0.08（记忆强度尺度 0~1）。
- P8：删除 `TAG_ENGINEER_CONTINUE_SHIFT`、`TAG_ENGINEER_FORCE_REST` 中所有 `→captain` 的 affinity_effects；`TAG_ENGINEER_FORCE_REST` 的 memory_trigger 改为 `FORCED_REST_RESENTED`；2.2 的说明同步改为“不满由记忆承载”。
- P9：删除 params.yaml 的亲和步长参数（`affinity_small_positive` 等），改为注明 delta 须落在文档 C 的区间内；`TAG_MEDIC_ACCOMPANY_SHIFT` 的两条 delta 改为 +3.0。
- P13：2.2 心境五档改为左闭右开下界表；params.yaml 的心境阈值同步改为 `affinity_moods` 下界表。
- P22：state_store.py 示例前注明“仅示意，不作为实现基准”。
- P25：第 3 节选项数量改为“每个事件 2~4 个选项，其中至少 2 个始终可用”。

## 修订记录（用户决定 P7/P11/P14/P16/P18/P19）

- P18：tag_catalog 的 `TAG_COOPERATION_FAILURE`、`TAG_CREW_DEFIANCE` 同步为后端 T17 / T20 的值（desc、semantic_tags、压力、亲和、记忆、risk_level），原来三个改状态字段全空。
- P19：params.yaml 中五维版本的 `captain_decision_style` 改名为 `captain_ocean_override`，注明默认由文档 C 的风格参数经 `captain_style_to_ocean` 映射得到，并引用 backend/README.md 的映射表。