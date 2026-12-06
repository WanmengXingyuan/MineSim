import { useEffect, useRef, useState } from 'react';
import BlastReplayScene from './BlastReplayScene';
import BlastFieldReferences from './BlastFieldReferences';
import { productionProgress, type State, type Stope } from './engine';
import { stopeGeology } from './geology';
import { currentObservation, type BlastKind, type BlastObservation } from './blastObservation';
import { courseCaption, courseStageAt, courseStops, liveCoursePosition, siteAccess } from './blastCourse';
import { stopeStatus } from './stopeStatus';
import './blastObservation.css';

const names: Record<BlastKind, string> = { heading: '采准掘进', slot: '切割成槽', production: '分区回采' };
const changeFocus: Record<BlastKind,string> = {heading:'局部凹腔',slot:'起始槽扩展',production:'分区扩展'};
const stageName = (kind:BlastKind, stop:typeof courseStops[number]) =>
  stop.id==='handover' && kind!=='production' ? '清渣交接' : stop.label;
const keyframes = [
  { label: '爆前', at: 0 },
  { label: '岩体崩落', at: .34 },
  { label: '烟尘消散后', at: 1 },
] as const;
const reelDurationMs = 12500;

type Props = { initial: BlastObservation; event: boolean; state: State; stope: Stope; rehearsal: boolean; onExit: () => void };

function SectionLocator({ panel, count, opened }: { panel: number; count: number; opened: boolean }) {
  return <aside className="blast-locator" aria-label={panel ? '采场定位，第 '+panel+' 分区' : '采场定位，起始切割槽'}>
    <span>采场纵剖 · 沿走向 →</span>
    <div>{Array.from({ length: count + 1 }, (_, i) => {
      const name = i === 0 ? '槽' : String(i);
      const location = i === 0 ? '切割槽' : '第 '+i+' 分区';
      return <b key={i} className={i < panel || (i === panel && opened) ? 'open' : 'rock'}
        aria-current={panel === i ? 'location' : undefined}
        title={location+(i === panel ? ' · 本次观察' : '')}>{name}</b>;
    })}</div>
  </aside>;
}

export default function BlastObservationDialog({ initial, event, state, stope, rehearsal, onExit }: Props) {
  const actual = currentObservation(stope);
  const actualPosition = liveCoursePosition(stope);
  const start = event ? .19 : actualPosition;
  const [kind, setKind] = useState(initial.kind);
  const [panel, setPanel] = useState(initial.panel);
  const [view, setView] = useState<'section'|'camera'|'structure'>(event ? 'camera' : 'structure');
  const [showTrace, setShowTrace] = useState(true);
  const [progress, setProgress] = useState(start);
  const [playing, setPlaying] = useState(event);
  const playhead = useRef(start);
  const dialog = useRef<HTMLDialogElement>(null);
  const geo = stopeGeology(stope.id);
  const status = productionProgress(stope);
  const isEvent = event && kind === initial.kind && (kind !== 'production' || panel === initial.panel);
  const stage = courseStageAt(progress);
  const phaseLabel = stageName(kind, courseStops.find(s=>s.id===stage)!);
  const actualMatches = kind===actual.kind && (kind!=='production'||panel===actual.panel)
    && !['empty','curing','review','complete'].includes(stope.stage);
  const traceProgress = Math.min(1,progress/.16);
  const actualStatus = stopeStatus(state,stope);
  const access = siteAccess(state,stope);

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last: number | null = null;
    const paintInterval = 1000 / 60;
    let nextPaint = 0;
    function update(now: number) {
      if (document.hidden) return;
      if (last !== null) playhead.current = Math.min(1, playhead.current + (now - last) / reelDurationMs);
      last = now;
      if (now >= nextPaint || playhead.current >= 1) {
        setProgress(playhead.current);
        nextPaint = nextPaint > 0 ? Math.max(now, nextPaint + paintInterval) : now + paintInterval;
      }
      if (playhead.current >= 1) setPlaying(false);
      else frame = requestAnimationFrame(update);
    }
    function onVisibility() {
      cancelAnimationFrame(frame);
      last = null;
      nextPaint = 0;
      if (!document.hidden) frame = requestAnimationFrame(update);
    }
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [playing, kind, panel]);

  function seek(to: number, autoplay: boolean) {
    playhead.current = to;
    setProgress(to);
    setPlaying(autoplay);
  }

  return <dialog ref={dialog} className="blast-observation" aria-labelledby="blast-observation-title"
    data-origin={isEvent ? 'event' : 'preview'} data-course-stage={stage} data-scene-view={view}
    onCancel={e => { e.preventDefault(); onExit(); }}
    onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation(); }}>
    <header className="blast-observation-header">
      <div><p>{stope.id} · {geo.level} m 中段 · {geo.sector}</p><h2 id="blast-observation-title">爆破三维观察</h2></div>
      <button type="button" className="blast-return" onClick={onExit} autoFocus>返回现场</button>
    </header>
    <div className="blast-selectors">
      <div role="group" aria-label="观察工序">
        {(Object.keys(names) as BlastKind[]).map(item =>
          <button type="button" key={item} aria-pressed={kind === item} onClick={() => {
            if (kind !== item) {
              setKind(item);
              seek(item===actual.kind && (item!=='production'||panel===actual.panel) ? actualPosition : 0, false);
            }
          }}>{names[item]}</button>)}
      </div>
      {kind === 'production' && <label>观察分区 <select aria-label="观察分区" value={panel}
        onChange={e => {
          const selectedPanel=Number(e.target.value);
          setPanel(selectedPanel); seek(actual.kind==='production' && selectedPanel===actual.panel ? actualPosition : 0,false);
        }}>
        {Array.from({ length: status.panels }, (_, i) => <option key={i} value={i + 1}>第 {i + 1} 分区</option>)}
      </select></label>}
    </div>
    <div className="blast-view-switch">
      <div role="group" aria-label="回放机位">
        <button type="button" aria-pressed={view === 'structure'} onClick={()=>setView('structure')}>结构剖切</button>
        <button type="button" aria-pressed={view === 'camera'} onClick={()=>setView('camera')}>巷道固定机位</button>
        <button type="button" aria-pressed={view === 'section'} onClick={()=>setView('section')}>工作面剖视</button>
      </div>
      {view==='structure' ? <button type="button" className="blast-trace" aria-pressed={showTrace}
        onClick={()=>setShowTrace(!showTrace)}>显示孔迹</button> :
        <span>{view === 'camera' ? '远端巷道 · 灯光与烟尘' : '工作面 · 岩壁与碎岩'}</span>}
    </div>
    <div className="blast-picture">
      <BlastReplayScene kind={kind} view={view} panel={kind === 'production' ? panel : 1} stopeId={stope.id}
        progress={progress} showTrace={showTrace} traceProgress={traceProgress}/>
      {view === 'section' && kind !== 'heading' &&
        <SectionLocator panel={kind === 'slot' ? 0 : panel} count={status.panels} opened={progress >= .72}/>}
      {view === 'section' && progress >= .72 &&
        <span className="blast-outline-legend"><i aria-hidden="true"/>虚线 · 爆前岩面边界</span>}
    </div>
    <div role="group" aria-label="工序交接" className="blast-course-stops">
      {courseStops.map(stop=><button type="button" key={stop.id} data-step={stop.id} aria-pressed={stage===stop.id}
        onClick={()=>seek(stop.at,false)}>{stageName(kind,stop)}</button>)}
    </div>
    <div className="blast-reading"><strong>{phaseLabel}</strong><p>{view==='camera' && stage==='release'
      ? '巷道远端短暂亮起，随后烟尘从深处开口涌出。切到结构剖切可观察同一时刻的岩体变化。'
      :courseCaption(kind,stage)}</p></div>
    <div className="blast-transport">
      <button type="button" className="blast-toggle" disabled={!playing && progress >= 1}
        onClick={() => setPlaying(!playing)}>{playing ? '暂停回放' : progress >= 1 ? '回放结束' : '继续回放'}</button>
      <input type="range" aria-label="回放进度" aria-valuetext={phaseLabel} min="0" max="1000" step="1"
        value={Math.round(progress * 1000)} onChange={e => seek(Number(e.target.value) / 1000, false)}/>
      <button type="button" onClick={() => seek(0, true)}>从头播放</button>
    </div>
    <div className="blast-keyframes" role="group" aria-label="关键帧对照">
      <span>定格对照</span>
      {keyframes.map(mark => <button type="button" key={mark.label} aria-pressed={!playing && progress === mark.at}
        onClick={() => seek(mark.at, false)}>{mark.label}</button>)}
      <button type="button" aria-pressed={view==='structure' && !playing && progress===.08}
        onClick={()=>{setView('structure');setShowTrace(true);seek(.08,false);}}>成孔中</button>
      <button type="button" aria-pressed={view==='structure' && !playing && progress===.39}
        onClick={()=>{setView('structure');seek(.39,false);}}>{changeFocus[kind]}</button>
    </div>
    <section aria-label="当前作业记录" className="blast-work-record" data-live-stage={actualMatches?courseStageAt(actualPosition):undefined}>
      <div><b>{rehearsal?'独立演练':'正式矿山'} · {stope.id}</b><span>{actualStatus}{access!==actualStatus?' · '+access:''}</span></div>
      <div><span>原位 <b>{stope.solid.toLocaleString('zh-CN')} t</b></span>
        <span>崩落 <b>{stope.broken.toLocaleString('zh-CN',{maximumFractionDigits:2})} t</b></span></div>
    </section>
    <p className="blast-clock-note"><b>{isEvent ? '本次作业回放' : '工序预演'}</b> · 观察期间模拟时钟暂停。返回现场后可继续作业。</p>
    <BlastFieldReferences/>
  </dialog>;
}
