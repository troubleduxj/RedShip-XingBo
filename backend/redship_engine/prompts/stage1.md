# 任务：阶段1 · 事件情境叙事

为下面这一回合的事件写一段情境叙事。只描述此刻的现状：在哪里、谁在场、读数和动作、简短的对话。

- 不暴露任何决策选项，不提投票，不写“选项”“投票”“请选择”之类的字样，不用 A. / B、这类编号开头。
- 不预测结果，不替船长做决定。
- 只写下面列出的在场角色；speaker 与 character_id 只能是：${speaker_ids}。
- token_directives 中的每个角色，必须在 token_actions 中各有一条信物微动作，并写出信物本身。
- 不在 token_directives 中的角色，不要描写其信物。
- 字数上限：broadcast ≤ ${broadcast_max_chars} 字；narration ≤ ${narration_max_chars} 字；dialogue 最多 ${dialogue_max_lines} 条，每条 line ≤ ${line_max_chars} 字；每条 token_actions.text ≤ ${token_action_max_chars} 字。
- 禁用词：${banned_terms}。

## 本回合数据

叙事锚点：${narrative_anchor}

事件（trigger_reason 是引擎记录的触发原因，含原始数值，仅供参考，不要照抄）：
${event_json}

### 在场角色
${characters}

亲和预览（键为“来源->目标”）：
${affinity_preview_json}

活跃记忆：
${active_memories_json}

情绪底色：
${emotional_underlay_json}

上一回合上下文（last_narrative_excerpt 仅供文风衔接，不是事实来源，状态以本回合数值为准）：
${previous_round_context_json}

信物指令（token_directives）：
${token_directives_json}

## 输出格式

只输出一个 JSON 对象，包含且只包含 broadcast、narration、dialogue、token_actions 四个键：

- broadcast：薪的系统播报，一行，以“【薪·日志】”开头。
- narration：情境叙事，薪的监控口吻。
- dialogue：数组，每项 {"speaker": 角色 id, "line": 台词}；可以为空数组。
- token_actions：数组，每项 {"character_id": 角色 id, "text": 信物微动作}；没有信物指令时为空数组。

示例（只示意 JSON 结构，角色与内容以本回合数据为准）：
{"broadcast": "【薪·日志】第12回合，轮机控制室，主泵压力读数偏高。", "narration": "轮机控制室的照明降了一档。两个人站在控制台前，屏幕上的曲线还在往上爬。", "dialogue": [{"speaker": "<character_id>", "line": "压力还在涨。"}], "token_actions": [{"character_id": "<character_id>", "text": "<信物微动作，写出该角色的信物>"}]}
