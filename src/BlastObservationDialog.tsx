import { useEffect, useRef, useState } from 'react';
import BlastReplayScene from './BlastReplayScene';
import BlastFieldReferences from './BlastFieldReferences';
import { productionProgress, type Stope } from './engine';
import { stopeGeology } from './geology';
import type { BlastKind, BlastObservation } from './blastObservation';
import './blastObservation.css';

const names: Record<BlastKind, string> = { heading: '采准掘进', slot: '切割成槽', production: '分区回采' };
const notes: Record<BlastKind, readonly string[]> = {
  heading: ['先看巷道尽头的旧掌子面，记住它与两侧岩壁的交线。', '掌子面岩体破碎，碎岩向巷道底板堆积。', '烟尘遮住迎头，旧轮廓暂时难以辨认。', '对照爆前轮廓，看新掌子面的位置和巷底留下的掘进碎岩。'],
  slot: ['观察矿体起始端，辨认将形成切割空间的位置。', '局部岩体脱落，碎块落向下方。', '烟尘在狭窄的起始空间内遮住新形成的壁面。', '对照起始端形成的槽形空间，辨认留给后续回采的自由面。'],
  production: ['找到本分区的原位矿石，观察它与已有开放空间的相对位置。', '本分区矿石崩落并向下移动。', '烟尘遮挡采场内部，崩落矿石集中在下部空间。', '比较分区的空区轮廓和下部矿堆。崩落矿石还需由出矿设备运走。'],
};
const keyframes = [
  { label: '爆前', at: 0 },
  { label: '岩体崩落', at: .34 },
  { label: '烟尘消散后', at: 1 },
] as const;
const phases = ['爆前观察', '岩体崩落', '烟尘遮挡', '爆后对照'];
const cameraPhases = ['爆前视野', '开口起尘', '巷道能见度下降', '巷道视野恢复'];
const cameraNotes = [
  '从巷道远处看开口，先辨认开口的轮廓和灯光照到的位置。',
  '留意开口边缘最先出现的烟尘。工作面内部的碎岩运动可在剖视中观察。',
  '尘云从开口涌入巷道，遮住远端轮廓。灯光中的悬尘使能见度进一步下降。',
  '观察开口轮廓逐渐显露，再切换剖视检查岩体变化。能见度恢复后仍需按模拟流程通风检查。',
];
const reelDurationMs = 9500;

type Props = { initial: BlastObservation; event: boolean; stope: Stope; onExit: () => void };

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

export default function BlastObservationDialog({ initial, event, stope, onExit }: Props) {
  const [kind, setKind] = useState(initial.kind);
  const [panel, setPanel] = useState(initial.panel);
  const [view, setView] = useState<'section'|'camera'>(event ? 'camera' : 'section');
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);
  const playhead = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const geo = stopeGeology(stope.id);
  const status = productionProgress(stope);
  const isEvent = event && kind === initial.kind && (kind !== 'production' || panel === initial.panel);
  const phase = progress < .24 ? 0 : progress < .44 ? 1 : progress < .77 ? 2 : 3;
  const phaseLabel = (view === 'camera' ? cameraPhases : phases)[phase];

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
    data-origin={isEvent ? 'event' : 'preview'} onCancel={e => { e.preventDefault(); onExit(); }}
    onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation(); }}>
    <header className="blast-observation-header">
      <div><p>{stope.id} · {geo.level} m 中段 · {geo.sector}</p><h2 id="blast-observation-title">爆破三维观察</h2></div>
      <button type="button" className="blast-return" onClick={onExit} autoFocus>返回现场</button>
    </header>
    <div className="blast-selectors">
      <div role="group" aria-label="观察工序">
        {(Object.keys(names) as BlastKind[]).map(item =>
          <button type="button" key={item} aria-pressed={kind === item} onClick={() => {
            if (kind !== item) { setKind(item); seek(0, true); }
          }}>{names[item]}</button>)}
      </div>
      {kind === 'production' && <label>观察分区 <select aria-label="观察分区" value={panel}
        onChange={e => { setPanel(Number(e.target.value)); seek(0, true); }}>
        {Array.from({ length: status.panels }, (_, i) => <option key={i} value={i + 1}>第 {i + 1} 分区</option>)}
      </select></label>}
    </div>
    <div className="blast-view-switch">
      <div role="group" aria-label="回放机位">
        <button type="button" aria-pressed={view === 'camera'} onClick={()=>setView('camera')}>巷道固定机位</button>
        <button type="button" aria-pressed={view === 'section'} onClick={()=>setView('section')}>工作面剖视</button>
      </div>
      <span>{view === 'camera' ? '观察远端开口、灯光与烟尘' : '教学剖视，观察内部轮廓与碎岩去向'}</span>
    </div>
    <div className="blast-picture">
      <BlastReplayScene kind={kind} view={view} panel={kind === 'production' ? panel : 1} stopeId={stope.id} progress={progress}/>
      {view === 'section' && kind !== 'heading' &&
        <SectionLocator panel={kind === 'slot' ? 0 : panel} count={status.panels} opened={progress >= .72}/>}
      {view === 'section' && progress >= .72 &&
        <span className="blast-outline-legend"><i aria-hidden="true"/>虚线 · 爆前岩面边界</span>}
    </div>
    <div className="blast-reading"><strong>{phaseLabel}</strong><p>{(view === 'camera' ? cameraNotes : notes[kind])[phase]}</p></div>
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
    </div>
    <p className="blast-clock-note"><b>{isEvent ? '本次作业回放' : '工序预演'}</b> · 教学重建。观察期间模拟时钟暂停，退出后返回原进度。</p>
    <BlastFieldReferences/>
  </dialog>;
}
