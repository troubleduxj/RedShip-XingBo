# 阶段 C progress（2026-10-24 Asia/Shanghai）

## 本轮已做
- 刷新根 README：主路径 `/?page=ship` + `scripts/dev.ps1` / `serve`；旧四页标为原型壳（不移 legacy）
- 双轨命名显式标注：README 对照表 + `src/data/mock.ts` / `src/ship3d/crew.config.ts` 头注释
- 新增 `.github/workflows/ci.yml`：前端 `npm test` + `npm run build`，后端 `pytest -q`

## 本地验证（本机）
- `npm test`：35 files / 1113 passed
- `npm run build`：ok
- `backend` `pytest -q`：exit 0（含少量 `@pytest.mark.live` skip）

## 未做（需晓在私聊确认后再执行）
- `git remote add` / `push`（不擅自做）
- GitHub Cursor 插件未连接（needsAuth）；Origin `list_namespaces` 为空
- 本机无 `gh` CLI

## 不纳入 commit
- `.kiro/`（本地 IDE，保持 untracked）