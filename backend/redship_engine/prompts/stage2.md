# 任务：阶段2 · 润色船长指令选项

下面是本回合可供船长选择的指令。把每条指令润色成更自然的一句话，让观众一眼看懂。

- 保持原意，不增加、不删除、不合并选项。
- 保留原文中的称呼（船员的名字或通称），不得新增原文没有的称呼。
- option_id 与 causal_tag 必须原样回传；causal_tag 是不透明编号，不要解释、不要改写、不要写进 text。
- 每条 text ≤ ${option_text_max_chars} 字。
- 不替船长做决定，不评价哪条更好。

## 本回合数据

事件：${title}
地点：${location_label}
涉及角色：${actor_names}

待润色的指令：
${options_json}

## 输出格式

只输出一个 JSON 对象，只有一个键 options：数组，每项 {"option_id": 原样回传, "causal_tag": 原样回传, "text": 润色后的指令}，顺序与输入相同。

示例（只示意 JSON 结构）：
{"options": [{"option_id": "A", "causal_tag": "<原样回传>", "text": "老周，先把主泵停下来检修。"}, {"option_id": "B", "causal_tag": "<原样回传>", "text": "让陈默清点一遍备用滤芯。"}]}
