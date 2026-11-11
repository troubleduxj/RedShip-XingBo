import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import type { CrewId, RoomId } from "@/ship3d/ship.config";
import type { ExperienceShot } from "./ExperienceScene";
import {
  CHOICES,
  CHOICE_BY_ID,
  CREW_PROFILES,
  EPISODE,
  currentBeat,
  episodeReducer,
  loadEpisodeState,
  saveEpisodeState,
  seenBeats,
} from "./episode";
import "./experience.css";

const ExperienceScene = lazy(() => import("./ExperienceScene"));
const CAST: CrewId[] = ["lu_ye", "lin_zhiwan", "zhou_shenxing"];
const FEEDBACK_KEY = "redship.experience.feedback.v1";
const SIGNAL_PROFILE = [
  5, 8, 12, 8, 5, 7, 14, 26, 13, 8, 5, 9, 20, 42, 24, 11, 6, 8, 17, 34,
  19, 9, 5, 7, 15, 31, 17, 8, 5, 8, 18, 38, 22, 10, 6, 8, 14, 29, 15, 7,
];
const PROFILE = Object.fromEntries(
  CREW_PROFILES.map((p) => [p.id, p]),
) as Record<CrewId, (typeof CREW_PROFILES)[number]>;

function downloadText(
  name: string,
  contents: string,
  type = "text/plain;charset=utf-8",
) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Dialog({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    el?.showModal();
    return () => {
      el?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`ex-dialog ${wide ? "ex-dialog-wide" : ""}`}
      aria-labelledby="ex-dialog-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ex-dialog-head">
        <h2 id="ex-dialog-title">{title}</h2>
        <button
          className="ex-icon-button"
          onClick={onClose}
          aria-label="关闭弹窗"
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}

export default function ExperienceApp() {
  const [state, dispatch] = useReducer(episodeReducer, undefined, () =>
    loadEpisodeState(),
  );
  const [welcome, setWelcome] = useState(state.phase === "decision");
  const [tab, setTab] = useState<"scene" | "crew">("scene");
  const [selectedCrew, setSelectedCrew] = useState<CrewId>("lu_ye");
  const [dialog, setDialog] = useState<
    "about" | "journal" | "feedback" | "restart" | null
  >(null);
  const [render3d, setRender3d] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneError, setSceneError] = useState(false);
  const [sceneKey, setSceneKey] = useState(0);
  const [paused, setPaused] = useState(false);
  const [camera, setCamera] = useState<"auto" | "exterior" | "crew">("auto");
  const [canSave, setCanSave] = useState(true);
  const [feedbackRating, setFeedbackRating] = useState("");
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackSaved, setFeedbackSaved] = useState(false);
  const [feedbackError, setFeedbackError] = useState("");
  const [journalStatus, setJournalStatus] = useState("");
  const narrative = useRef<HTMLDivElement>(null);
  const sceneContainer = useRef<HTMLDivElement>(null);
  const phase = state.phase;
  const beat = welcome ? null : currentBeat(state);
  const choice = state.confirmedChoice
    ? CHOICE_BY_ID[state.confirmedChoice]
    : null;
  const profile = PROFILE[selectedCrew];
  const speaker =
    beat?.speaker && beat.speaker !== "xin" ? PROFILE[beat.speaker] : null;
  const observed = seenBeats(state);
  const isReading = phase === "aftermath";
  const sceneBeat =
    beat ??
    (welcome ? EPISODE.beats[0] : null) ??
    (phase === "decision"
      ? EPISODE.beats[EPISODE.beats.length - 1]
      : phase === "debrief" && choice
        ? choice.outcome.beats[choice.outcome.beats.length - 1]
        : null);
  const activeRoom: RoomId = sceneBeat?.room ?? "mess";
  const cast = useMemo(
    () => (sceneBeat?.crew?.length ? sceneBeat.crew : CAST),
    [sceneBeat],
  );
  const shot: ExperienceShot =
    welcome || camera === "exterior" || phase === "debrief"
      ? { kind: "exterior" }
      : camera === "crew"
        ? { kind: "follow", crew: selectedCrew }
        : {
            kind: "room",
            room: activeRoom,
            camIndex: activeRoom === "mess" ? 1 : 0,
          };

  useEffect(() => {
    document.title = "红船·星泊 · 登船体验";
  }, []);
  useEffect(() => {
    if (welcome) window.scrollTo({ top: 0, behavior: "instant" });
  }, [welcome]);
  useEffect(() => {
    setCanSave(saveEpisodeState(state));
  }, [state]);
  useEffect(() => {
    if (!welcome) {
      narrative.current?.focus({ preventScroll: true });
      if (window.matchMedia("(max-width: 760px)").matches) {
        const target =
          phase === "aftermath" && state.beatIndex === 0
            ? sceneContainer.current
            : narrative.current;
        target?.scrollIntoView({
          block: "start",
          behavior: "instant",
        });
      }
    }
    setCamera("auto");
  }, [phase, state.beatIndex, welcome]);
  const onSceneReady = useCallback(() => setSceneReady(true), []);
  const onSceneError = useCallback(() => {
    setSceneError(true);
    setSceneReady(false);
  }, []);

  const chooseResponse = (choiceId: (typeof CHOICES)[number]["id"]) => {
    dispatch({ type: "choose", choice: choiceId });
    setWelcome(false);
    setTab("scene");
    setCamera("auto");
    setRender3d(true);
  };
  const restart = () => {
    dispatch({ type: "restart" });
    setWelcome(true);
    setDialog(null);
    setTab("scene");
    setRender3d(false);
    setSceneReady(false);
    setSceneError(false);
    setFeedbackSaved(false);
    setFeedbackRating("");
    setFeedbackText("");
    setJournalStatus("");
    setPaused(false);
  };
  const toggle3d = () => {
    if (sceneError) {
      setSceneKey((key) => key + 1);
      setSceneError(false);
      setSceneReady(false);
      setRender3d(true);
    } else {
      setRender3d((value) => !value);
      setSceneReady(false);
    }
  };
  const showCrew = (id: CrewId) => {
    setSelectedCrew(id);
    setTab("crew");
    if (window.matchMedia("(max-width: 760px)").matches)
      requestAnimationFrame(() =>
        sceneContainer.current?.parentElement?.scrollIntoView({
          block: "start",
          behavior: "instant",
        }),
      );
  };
  const exportJournal = () => {
    const log = [
      "红船·星泊 / 航行记录",
      EPISODE.title,
      "",
      ...observed.map(
        (line) =>
          `${line.time} ${line.title}\n${line.narration}\n${line.speaker === "xin" ? "薪" : PROFILE[line.speaker].name}：${line.line}\n`,
      ),
      ...(choice
        ? [
            `我的选择：${choice.label}`,
            ...(state.phase === "debrief"
              ? [choice.outcome.summary, `留下的记忆：${choice.outcome.memory}`]
              : ["选择已经确认，后续故事尚未读完。"]),
          ]
        : ["本次体验尚未完成决策。"]),
      "",
      "这是预设序章的本地体验记录。",
    ].join("\n");
    downloadText("红船-航行记录.txt", log);
    setJournalStatus("航行记录已导出。");
  };
  const submitFeedback = (event: FormEvent) => {
    event.preventDefault();
    if (!feedbackRating) {
      setFeedbackError("请先选择你的体验感受。");
      return;
    }
    const response = {
      episode: EPISODE.id,
      choice: state.confirmedChoice,
      feeling: feedbackRating,
      comment: feedbackText.trim(),
      completed: state.phase === "debrief",
      createdAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(FEEDBACK_KEY, JSON.stringify(response));
    } catch {
      /* Download also works when browser storage is unavailable. */
    }
    downloadText(
      "红船-体验反馈.json",
      JSON.stringify(response, null, 2),
      "application/json",
    );
    setFeedbackSaved(true);
    setFeedbackError("");
  };

  return (
    <div className="ex-app">
      <a className="ex-skip" href="#experience-story">
        跳到当前故事
      </a>
      <header className={`ex-header ${welcome ? "ex-header-opening" : ""}`}>
        <div className="ex-brand" aria-label="红船星泊">
          <span className="ex-brand-mark" aria-hidden="true">
            红
          </span>
          <span>
            红船<span className="ex-brand-separator">·</span>星泊
            <small>RED SHIP / XINGBO</small>
          </span>
        </div>
        <nav className="ex-header-nav" aria-label="体验导航">
          <button
            className={tab === "scene" ? "is-active" : ""}
            onClick={() => setTab("scene")}
          >
            观察舱
          </button>
          <button
            className={tab === "crew" ? "is-active" : ""}
            onClick={() => setTab("crew")}
          >
            船员档案<span>06</span>
          </button>
          <button onClick={() => setDialog("journal")}>航行记录</button>
        </nav>
        <button className="ex-about-button" onClick={() => setDialog("about")}>
          关于这次体验 <span aria-hidden="true">↗</span>
        </button>
      </header>

      <main className={`ex-main ${welcome ? "ex-main-opening" : ""}`}>
        {!welcome && (
          <div className="ex-page-heading">
            <div>
              <p className="ex-kicker">
                {phase === "debrief" ? "航行记录 / 已完成" : "导航频道 / 事件记录"}
              </p>
              <h1>
                {phase === "debrief" ? "你的决定，留在了船上。" : EPISODE.title}
              </h1>
            </div>
            <div className="ex-experience-meta">
              <span className="ex-status-dot" />
              预设剧情
              <span className="ex-meta-divider" />
              {EPISODE.duration}
            </div>
          </div>
        )}

        <div
          className={`ex-workspace ${welcome ? "ex-workspace-opening" : ""} ${phase === "aftermath" ? "ex-workspace-aftermath" : ""} ${phase === "debrief" ? "ex-workspace-complete" : ""}`}
        >
          <section
            className="ex-observation"
            aria-label={tab === "crew" ? "船员档案" : "星泊号观察窗"}
          >
            <div className="ex-window-bar">
              <div>
                <span className="ex-window-dot" />
                {tab === "crew"
                  ? "船员档案"
                  : welcome
                    ? "母船旧频道 · 重复信号"
                    : camera === "exterior" || phase === "debrief"
                    ? "星泊号 · 外部视角"
                    : camera === "crew"
                      ? `正在观察 · ${profile.name}`
                      : `${sceneBeat?.title ?? "餐厅 · 夜班之后"}`}
              </div>
              <span>
                {tab === "crew"
                  ? `${String(CREW_PROFILES.findIndex((p) => p.id === selectedCrew) + 1).padStart(2, "0")} / 06`
                : welcome
                  ? EPISODE.beats[0].time
                  : (beat?.time ?? "深空航行中")}
              </span>
            </div>
            <div
              className={`ex-scene ${tab === "crew" ? "ex-scene-hidden" : ""}`}
              ref={sceneContainer}
            >
              <img
                className={`ex-cover ${sceneReady && render3d && !sceneError ? "is-covered" : ""}`}
                src="/experience/xingbo-cover.png"
                alt="在深空中航行的星泊号，白色船体保留着母船的红色誓约涂装"
              />
              {render3d && !sceneError && (
                <div className={`ex-canvas ${sceneReady ? "is-ready" : ""}`}>
                  <Suspense fallback={null}>
                    <ExperienceScene
                      key={sceneKey}
                      shot={shot}
                      participants={cast}
                      roomForParticipants={activeRoom}
                      talking={speaker?.id ?? null}
                      paused={paused || tab !== "scene"}
                      fallback={null}
                      onReady={onSceneReady}
                      onError={onSceneError}
                    />
                  </Suspense>
                </div>
              )}
              {welcome && (
                <div className="ex-signal-overlay" aria-hidden="true">
                  <div className="ex-signal-readout">
                    <span className="ex-signal-pulse" />
                    <span>RED SHIP / LEGACY BAND</span>
                    <strong>3 SHORT / 1 LONG</strong>
                  </div>
                  <div className="ex-signal-wave">
                    {SIGNAL_PROFILE.map((height, i) => (
                      <i
                        key={i}
                        style={{
                          height: `${height}px`,
                          animationDelay: `${i * -0.035}s`,
                        }}
                      />
                    ))}
                  </div>
                  <div className="ex-signal-footer">
                    <span>XB-01 / NAVIGATION</span>
                    <strong>SOURCE UNCONFIRMED</strong>
                  </div>
                </div>
              )}
              {(!render3d || !sceneReady || sceneError) && !welcome && (
                <div className="ex-cover-caption">
                  <span>应急指挥与动力舱段 / XB-01</span>
                  <strong>星泊号</strong>
                  <p>
                    船外仍是寂静的深空，舱内的故事继续。
                  </p>
                </div>
              )}
              {render3d && !sceneReady && !sceneError && !welcome && (
                <div className="ex-scene-loading" role="status">
                  <span />
                  正在接入舱内画面，故事可以继续阅读
                </div>
              )}
              {sceneError && (
                <div className="ex-scene-loading" role="status">
                  3D 暂时不可用，已保留静态画面与完整故事
                </div>
              )}
            </div>
            {tab === "crew" && (
              <div className="ex-profile" key={selectedCrew}>
                <div className="ex-profile-portrait">
                  <img src={profile.portrait} alt={`${profile.name}的立绘`} />
                </div>
                <div className="ex-profile-copy">
                  <span className="ex-profile-role">{profile.role}</span>
                  <h2>{profile.name}</h2>
                  <p>{profile.blurb}</p>
                  <blockquote>“{profile.quote}”</blockquote>
                  <div className="ex-profile-detail">
                    <span>最放不下的事</span>
                    <p>{profile.conflict}</p>
                  </div>
                  <div className="ex-profile-location">
                    日常所在 · {profile.locationLabel}
                  </div>
                  {!welcome && (
                    <button
                      className="ex-text-button"
                      onClick={() => {
                        setTab("scene");
                        setCamera("crew");
                        setRender3d(true);
                      }}
                    >
                      在船上找到{profile.name}{" "}
                      <span aria-hidden="true">↗</span>
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="ex-view-controls">
              <div
                className="ex-camera-switch"
                role="group"
                aria-label="观察视角"
              >
                <button
                  aria-pressed={tab === "scene" && camera === "auto"}
                  onClick={() => {
                    setTab("scene");
                    setCamera("auto");
                  }}
                >
                  剧情视角
                </button>
                <button
                  aria-pressed={tab === "scene" && camera === "exterior"}
                  onClick={() => {
                    setTab("scene");
                    setCamera("exterior");
                  }}
                >
                  船外
                </button>
              </div>
              <div className="ex-render-controls">
                <button onClick={toggle3d}>
                  {sceneError ? "重试 3D" : render3d ? "静态模式" : "开启 3D"}
                </button>
                {render3d && !sceneError && (
                  <button
                    onClick={() => setPaused(!paused)}
                    aria-pressed={paused}
                  >
                    {paused ? "继续画面" : "暂停画面"}
                  </button>
                )}
              </div>
            </div>
            <div className={`ex-crew-strip ${welcome ? "is-hidden-opening" : ""}`}>
              <div className="ex-crew-strip-title">
                <strong>同船的人</strong>
                <span>点开，认识他们</span>
              </div>
              <div className="ex-crew-members">
                {CREW_PROFILES.map((person) => (
                  <button
                    key={person.id}
                    onClick={() => showCrew(person.id)}
                    className={[
                      tab === "crew" && selectedCrew === person.id
                        ? "is-selected"
                        : "",
                      !welcome && cast.includes(person.id) ? "is-present" : "",
                    ].filter(Boolean).join(" ")}
                    aria-label={`认识${person.name}`}
                  >
                    <span className="ex-avatar">
                      <img src={person.portrait} alt="" loading="lazy" />
                    </span>
                    <span>{person.name}</span>
                    {!welcome && cast.includes(person.id) && <small>现场</small>}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section
            className={`ex-story ${welcome ? "ex-story-opening" : ""}`}
            id="experience-story"
            aria-label="互动故事"
            tabIndex={-1}
            ref={narrative}
          >
            {welcome && (
              <div className="ex-opening-content">
                <div className="ex-opening-signal">
                  <span className="ex-signal-pulse" aria-hidden="true" />
                  <span>母船旧频道 / 导航室</span>
                  <span className="ex-opening-time">{EPISODE.beats[0].time}</span>
                </div>
                <p className="ex-opening-kicker">{EPISODE.title} / 正在发生</p>
                <h2>她的备份里，<br />少了十分钟。</h2>
                <p className="ex-opening-premise">
                  {EPISODE.premise} 陆野等你的指令。
                </p>
                <div className="ex-opening-conflict">
                  <article>
                    <img src="/portraits/su_yan_focused.png" alt="" />
                    <div><strong>苏砚</strong><p>那是我的校验码。</p></div>
                  </article>
                  <span aria-hidden="true">VS</span>
                  <article>
                    <img src="/portraits/lu_ye_focused.png" alt="" />
                    <div><strong>陆野</strong><p>来源未明，不准改航线。</p></div>
                  </article>
                </div>
                <div className="ex-opening-choices" aria-label="回应母船信号">
                  {CHOICES.map((item, index) => (
                    <button
                      key={item.id}
                      className={index === 0 ? "is-featured" : ""}
                      onClick={() => chooseResponse(item.id)}
                    >
                      <span className="ex-opening-choice-index">0{index + 1}</span>
                      <span className="ex-opening-choice-copy">
                        <strong>{item.label}</strong>
                        <small>{item.description}</small>
                      </span>
                      <span className="ex-opening-choice-arrow" aria-hidden="true">→</span>
                    </button>
                  ))}
                </div>
                <small className="ex-opening-note">点击一项指令，直接看见它带来的后果</small>
              </div>
            )}

            {isReading && beat && (
              <div className="ex-reading" key={beat.id}>
                <div className="ex-reading-top">
                  <span className="ex-section-label">你的决定 / 现场记录</span>
                  <span>
                    {String(state.beatIndex + 1).padStart(2, "0")} /{" "}
                    {String(
                      choice?.outcome.beats.length ?? 0,
                    ).padStart(2, "0")}
                  </span>
                </div>
                <h2>{beat.title}</h2>
                <p className="ex-narration">{beat.narration}</p>
                <div className="ex-spoken">
                  <div className="ex-spoken-layout">
                    {speaker ? (
                      <span className="ex-speaking-portrait">
                        <img
                          src={`/portraits/${speaker.id}_${
                            speaker.id === "lu_ye" || speaker.id === "su_yan"
                              ? "focused"
                              : "worried"
                          }.png`}
                          alt=""
                        />
                      </span>
                    ) : (
                      <span className="ex-xin-avatar">薪</span>
                    )}
                    <div className="ex-speaking-copy">
                      <div className="ex-speaker">
                        <strong>{speaker?.name ?? "薪"}</strong>
                        <span>{speaker?.role ?? "舰载人工智能"}</span>
                      </div>
                      <blockquote>“{beat.line}”</blockquote>
                    </div>
                  </div>
                </div>
                {speaker && (
                  <button
                    className="ex-text-button"
                    onClick={() => showCrew(speaker.id)}
                  >
                    了解{speaker.name} <span aria-hidden="true">↗</span>
                  </button>
                )}
                <div className="ex-story-actions">
                  <button
                    className="ex-primary"
                    onClick={() => dispatch({ type: "next" })}
                  >
                      {phase === "aftermath" &&
                          state.beatIndex ===
                            (choice?.outcome.beats.length ?? 0) - 1
                        ? "查看这次航行记录"
                        : "继续看现场变化"}
                    <span aria-hidden="true">→</span>
                  </button>
                  <button
                    className="ex-text-button"
                    onClick={() => setDialog("journal")}
                  >
                    回看已读对话
                  </button>
                  <small>每一步都会记录在你的航行日志里</small>
                </div>
              </div>
            )}

            {!welcome && phase === "decision" && (
              <div className="ex-decision">
                <span className="ex-section-label">信号仍在重复</span>
                <h2>这一刻，你要怎么做？</h2>
                <p>{EPISODE.premise}</p>
                <fieldset className="ex-options">
                  <legend className="ex-sr-only">选择你对信号的回应</legend>
                  {CHOICES.map((item, i) => (
                    <label
                      key={item.id}
                      className="ex-choice"
                      onClick={() => chooseResponse(item.id)}
                    >
                      <input
                        type="radio"
                        name="episode-choice"
                        value={item.id}
                        checked={false}
                        onChange={() => chooseResponse(item.id)}
                      />
                      <span className="ex-choice-letter">
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span className="ex-choice-copy">
                        <strong>{item.label}</strong>
                        <span>{item.description}</span>
                          <small>可能失去：{item.tradeoff}</small>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <small className="ex-decision-note">选择之后，指令无法撤回。</small>
              </div>
            )}

            {phase === "debrief" && choice && (
              <div className="ex-debrief">
                <span className="ex-section-label">序章已完成</span>
                <h2>{choice.outcome.title}</h2>
                <p>{choice.outcome.summary}</p>
                <div className="ex-your-choice">
                  <span>你作出的安排</span>
                  <strong>{choice.label}</strong>
                </div>
                <div className="ex-consequences">
                  {choice.outcome.changes.map((change) => (
                    <div key={`${change.crew}-${change.label}`}>
                      <img src={PROFILE[change.crew].portrait} alt="" />
                      <div>
                        <strong>
                          {PROFILE[change.crew].name}
                          <span>{change.label}</span>
                        </strong>
                        <p>{change.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="ex-memory">
                  <span>留在船上的记忆</span>
                  <p>{choice.outcome.memory}</p>
                </div>
                <div className="ex-story-actions">
                  <button
                    className="ex-primary"
                    onClick={() => setDialog("feedback")}
                  >
                    告诉我们你的感受<span aria-hidden="true">↗</span>
                  </button>
                  <div className="ex-inline-actions">
                    <button className="ex-text-button" onClick={exportJournal}>
                      导出航行记录
                    </button>
                    <button
                      className="ex-text-button"
                      onClick={() => setDialog("restart")}
                    >
                      试试另一种选择
                    </button>
                  </div>
                  <span className="ex-save-note" role="status">
                    {journalStatus || "这段旅程结束了，六个人的生活还在继续。"}
                  </span>
                </div>
              </div>
            )}
          </section>
        </div>
        <footer className="ex-footer">
          <p>
            <span className="ex-status-dot" />
            {canSave ? "进度保存在此浏览器" : "进度暂时无法保存，仍可继续体验"}
          </p>
          <p>本次为预设互动序章，选择会改变本章结局。</p>
          <button onClick={() => setDialog("about")}>体验说明</button>
          <button onClick={() => setDialog("feedback")}>
            留下反馈 <span aria-hidden="true">↗</span>
          </button>
        </footer>
      </main>

      {dialog === "about" && (
        <Dialog title="登船之前" onClose={() => setDialog(null)}>
          <div className="ex-about-copy">
            <p>
              《红船·星泊》讲述六名船员在深空中的共同生活。你是观察者，也会在关键时刻参与决定。
            </p>
            <h3>这次能体验什么？</h3>
            <p>
              从母船信号事件开始，立即选择一项回应，再看见船员执行指令后的现场与记录。你可以随时切换人物档案，也可以暂停 3D 画面。
            </p>
            <h3>这段故事怎样运行？</h3>
            <p>
              当前序章采用预先编写的分支内容，不需要连接后端，也不会调用实时
              AI。它用来验证人物、镜头与选择是否足够清晰、有趣。后续版本再接入持续运行的社会模拟。
            </p>
            <h3>进度和反馈存在哪里？</h3>
            <p>
              进度只存于当前浏览器。反馈会导出为文件，由你交给测试组织者；页面不会自动发送。清理浏览器数据后，本地进度也会清除。
            </p>
            <button className="ex-primary" onClick={() => setDialog(null)}>
              明白了，回到船上<span aria-hidden="true">→</span>
            </button>
          </div>
        </Dialog>
      )}
      {dialog === "journal" && (
        <Dialog title="你的航行记录" wide onClose={() => setDialog(null)}>
          <div className="ex-journal">
            {observed.length === 0 ? (
              <div className="ex-empty">
                <h3>第一段故事，还没有开始。</h3>
                <p>你可以直接发出回应，看看船员会怎么做。</p>
                <button
                  className="ex-primary"
                  onClick={() => {
                    setDialog(null);
                    chooseResponse("decode");
                  }}
                >
                  核对那张航线卡<span aria-hidden="true">→</span>
                </button>
              </div>
            ) : (
              <>
                <p className="ex-dialog-intro">
                  {EPISODE.title} · {observed.length} 段已读内容
                </p>
                {observed.map((line) => (
                  <article key={line.id}>
                    <time>{line.time}</time>
                    <div>
                      <h3>{line.title}</h3>
                      <p>{line.narration}</p>
                      <blockquote>
                        <strong>
                          {line.speaker === "xin"
                            ? "薪"
                            : PROFILE[line.speaker].name}
                        </strong>{" "}
                        {line.line}
                      </blockquote>
                    </div>
                  </article>
                ))}
                {choice && (
                  <div className="ex-memory">
                    <span>你的选择</span>
                    <p>{choice.label}</p>
                  </div>
                )}
                <button className="ex-primary" onClick={exportJournal}>
                  导出这份记录<span aria-hidden="true">↓</span>
                </button>
                <p role="status">{journalStatus}</p>
              </>
            )}
          </div>
        </Dialog>
      )}
      {dialog === "restart" && (
        <Dialog title="重新开始这段航程？" onClose={() => setDialog(null)}>
          <p className="ex-dialog-intro">
            当前进度和选择会被新的航程替换。你可以先导出记录，再看看另一种安排会留下什么。
          </p>
          <div className="ex-dialog-actions">
            <button className="ex-secondary" onClick={exportJournal}>
              先导出记录
            </button>
            <button className="ex-primary" onClick={restart}>
              重新开始<span aria-hidden="true">→</span>
            </button>
          </div>
          <p role="status">{journalStatus}</p>
        </Dialog>
      )}
      {dialog === "feedback" && (
        <Dialog
          title={
            feedbackSaved ? "谢谢你陪他们走过这一段" : "这段航程，感觉怎么样？"
          }
          onClose={() => setDialog(null)}
        >
          {feedbackSaved ? (
            <div className="ex-feedback-done">
              <div className="ex-feedback-check">✓</div>
              <p>
                反馈文件已开始下载。请把文件交给邀请你体验的人，帮助我们继续打磨人物、画面和故事。
              </p>
              <p className="ex-dialog-intro">反馈没有自动发送到服务器。</p>
              <button className="ex-primary" onClick={() => setDialog(null)}>
                回到船上<span aria-hidden="true">→</span>
              </button>
            </div>
          ) : (
            <form className="ex-feedback" onSubmit={submitFeedback}>
              <fieldset>
                <legend>你想继续看他们的故事吗？</legend>
                <div className="ex-feedback-ratings">
                  {["想继续看", "还需要一点吸引力", "暂时不太感兴趣"].map(
                    (label) => (
                      <label
                        key={label}
                        className={
                          feedbackRating === label ? "is-selected" : ""
                        }
                      >
                        <input
                          type="radio"
                          name="feeling"
                          checked={feedbackRating === label}
                          onChange={() => setFeedbackRating(label)}
                          required
                        />
                        {label}
                      </label>
                    ),
                  )}
                </div>
              </fieldset>
              <label className="ex-feedback-label" htmlFor="feedback-text">
                哪里让你记住了，或者没看懂？<span>选填</span>
              </label>
              <textarea
                id="feedback-text"
                value={feedbackText}
                onChange={(event) => setFeedbackText(event.target.value)}
                maxLength={1200}
                rows={5}
                placeholder="例如：记住了谁、为什么这样选，或哪一段画面和台词让你困惑。"
              />
              <div className="ex-feedback-count">
                {feedbackText.length} / 1200
              </div>
              {feedbackError && <p role="alert">{feedbackError}</p>}
              <button className="ex-primary" type="submit">
                导出体验反馈<span aria-hidden="true">↓</span>
              </button>
              <p className="ex-dialog-intro">
                反馈包含你的本章选择与填写内容，保存为文件后可交给测试组织者。无需提供姓名或联系方式。
              </p>
            </form>
          )}
        </Dialog>
      )}
    </div>
  );
}
