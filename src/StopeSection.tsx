import { useId, useState } from 'react';
import { mine, stageLabels } from './engine';
import type { State, Stope } from './engine';
import './section.css';

type Feature = 'ore' | 'drift' | 'drawpoint' | 'haulage';
type SectionProps = { state: State; selected: string };

const features: { id: Feature; name: string }[] = [
  { id: 'ore', name: '采场边界' },
  { id: 'drift', name: '凿岩分段' },
  { id: 'drawpoint', name: '出矿点' },
  { id: 'haulage', name: '运输巷' },
];

// Diagram coordinates, in SVG user units. Levels and inventory come from the selected stope.
// The bottom of the ore panel intersects the lower drift. The haulage drift is cut end-on.
const panel = 'M 297 72 L 407 72 L 435 140 L 454 184 L 467 224 L 492 294 L 398 294 L 377 250 L 356 203 L 341 167 L 318 119 Z';
const crown = 72;
const floor = 294;
const formatTonnes = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });
function tonnes(value: number) {
  return formatTonnes.format(value) + ' t';
}

function describeMaterial(st: Stope) {
  if (st.job?.kind === 'fill') return `充填作业已完成 ${Math.floor(st.job.progress)}%`;
  if (st.stage === 'curing') return `充填体已就位，养护进度 ${Math.floor(st.cure)}%`;
  if (st.stage === 'review') return '养护演示完成，充填体等待验收';
  if (st.stage === 'complete') return '充填体已验收';
  if (st.solid > 0) return `原位矿石 ${tonnes(st.solid)}`;
  if (st.broken > 0) return `采场内崩落矿石 ${tonnes(st.broken)}`;
  return '场内矿石已移出，采空区显露';
}

function featureDescription(feature: Feature, st: Stope, level: number) {
  switch (feature) {
    case 'ore':
      return `矿体沿倾向向右下延伸。虚线圈出所选采场，顶底边界之外的矿体仍保留在原位。当前${describeMaterial(st)}。`;
    case 'drift':
      if (st.stage === 'planned') return '采准阶段将下盘的分段巷道与矿体连通。虚线标出拟形成的作业通道。';
      return '上部穿脉巷道连至矿体内的凿岩作业位置。上部和下部通道分别承担作业与出矿功能。';
    case 'drawpoint':
      if (st.solid > 0) return '下部通道与采场底部相交。矿石崩落后在这里进入出矿环节。';
      if (st.broken > 0) return `底部还留有 ${tonnes(st.broken)} 崩落矿石。装运开始后，这部分库存按每次实际装载量下降。`;
      return '场内崩落矿石已移出。充填时，下部口部的隔挡约束浆体，图中绿色纹理随充填进度自底部上升。';
    case 'haulage':
      return `下部穿脉巷道接入 ${level} m 中段的沿脉运输巷，矿石在此转入沿走向的线路。剖面只截到巷道断面，溜井与主井位于图面外。`;
  }
}

function SectionDrawing({ st, reserve, level, feature, onPick }: {
  st: Stope; reserve: number; level: number; feature: Feature; onPick: (value: Feature) => void;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const url = (part: string) => `url(#${id}-${part})`;
  const developing = st.stage === 'planned';
  const fillRatio = st.job?.kind === 'fill' ? st.job.progress / 100 :
    ['curing', 'review', 'complete'].includes(st.stage) ? 1 : 0;
  const pileRatio = Math.min(1, st.broken / reserve);
  // The silhouette indicates inventory change; this view does not calculate fragmented-rock volume.
  const pileHeight = 130 * Math.sqrt(pileRatio);
  const pileShoulder = floor - pileHeight * 0.87;
  const rubble = `M 295 ${floor} L 333 ${pileShoulder + 30 * pileRatio} L 356 ${pileShoulder}
    L 368 ${pileShoulder + 4 * pileRatio} L 388 ${floor - pileHeight} L 410 ${pileShoulder + 5 * pileRatio}
    L 436 ${pileShoulder - 4 * pileRatio} L 462 ${pileShoulder + 12 * pileRatio}
    L 495 ${pileShoulder + 31 * pileRatio} L 505 ${floor} Z`;
  const fillTop = floor - (floor - crown) * fillRatio;
  const driftClass = developing ? 'ss-drive ss-planned' : 'ss-drive';

  function callout(key: Feature, x: number, y: number, path: string, name: string) {
    return <g className={`ss-note ${feature === key ? 'is-selected' : ''}`} onClick={() => onPick(key)}>
      <path d={path} className="ss-leader" />
      <rect x={x - 7} y={y - 16} width={name.length * 15 + 14} height="24" rx="3" />
      <text x={x} y={y}>{name}</text>
    </g>;
  }

  return <svg viewBox="0 0 720 355" className="ss-drawing" role="img" aria-label={`${st.id} 沿倾向概念剖面，矿体向右下方倾斜。${describeMaterial(st)}。`}>
    <defs>
      <pattern id={`${id}-rock`} width="48" height="41" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
        <path d="M2 12h8m3 1h2m11 15h8m-3 4h4" stroke="#64736c" strokeWidth=".75" opacity=".29" />
        <circle cx="18" cy="34" r="1.1" fill="#657268" opacity=".22" />
      </pattern>
      <pattern id={`${id}-ore`} width="18" height="19" patternUnits="userSpaceOnUse" patternTransform="rotate(-17)">
        <path d="M2 1l6 3-4 6-3-2z M13 13l4-2-1 6-4 1z" fill="#8a572e" opacity=".44" />
        <path d="M0 13l5 2m6-8 4-4" stroke="#f2d094" strokeWidth="1.1" />
      </pattern>
      <pattern id={`${id}-broken`} width="19" height="13" patternUnits="userSpaceOnUse">
        <path d="M1 9l4-6 5 4-1 4z M12 5l2-4 4 3-1 4z" fill="#d4a05e" stroke="#82582d" strokeWidth=".9" />
      </pattern>
      <pattern id={`${id}-fill`} width="14" height="12" patternUnits="userSpaceOnUse">
        <path d="M0 12l14-12M-7 7l9-8m10 14 8-8" stroke="#377a78" opacity=".6" strokeWidth="1.1" />
      </pattern>
      <clipPath id={`${id}-panel`}><path d={panel} /></clipPath>
    </defs>

    <rect width="720" height="355" fill="#d9dfd4" />
    <path d="M0 0h238l38 60-68 56-98 39L0 183z" fill="#cbd5c8" />
    <path d="M0 180l112-25 89-33 87-67 67 85-114 54-67 49L0 296z" fill="#d2d9ce" />
    <path d="M0 322l97-44 118-31 72-53 87-27 45 121-93 67H0z" fill="#c7d1c5" />
    <path d="M412 0h308v90l-119 20-72 31-70 5z" fill="#c6d3ca" />
    <path d="M463 166l112-41 145-22v60l-126 46-89 15z" fill="#d0d9cf" />
    <path d="M467 251l113-20 91-39 49-8v90l-73 31-114 36z" fill="#c5d1c8" />
    <g fill="none" stroke="#7c887d" opacity=".34">
      <path d="M0 78l94-19 60-22 48-37M0 154l117-40 68-17 57-51 49-34M0 181l112-26 89-33 87-67M0 295l174-53 67-49 113-53M0 322l97-44 118-31 72-53 87-27M199 355l74-53 68-39 47-27" />
      <path d="M413 56l67-16 42-25 74-15M446 147l81-7 74-31 119-21M464 166l111-41 145-22M479 234l113-25 128-45M497 250l83-19 91-39 49-8M532 341l115-36 73-31" />
    </g>
    <rect width="720" height="355" fill={url('rock')} />

    {/* The thin band continues beyond the limits of this particular mining panel. */}
    <path d="M264 0h120l23 72h-110z M398 294h94l24 61h-91z" fill="#b49c71" />
    <path d="M264 0h120l23 72h-110z M398 294h94l24 61h-91z" fill={url('ore')} opacity=".73" />
    <path d={panel} fill={st.solid > 0 ? '#bf8e50' : '#35494d'} />
    <g clipPath={url('panel')}>
      {st.solid > 0 && <rect x="280" y={crown} width="220" height={floor-crown} fill={url('ore')} />}
      {st.broken > 0 && <><path d={rubble} fill="#a67441" /><path d={rubble} fill={url('broken')} stroke="#ecd09a" strokeWidth="1.5" /></>}
      {fillRatio > 0 && <>
        <rect x="290" y={fillTop} width="210" height={floor-fillTop} fill="#76aca1" />
        <rect x="290" y={fillTop} width="210" height={floor-fillTop} fill={url('fill')} />
        <path d={`M290 ${fillTop} h210`} stroke="#cae5d2" strokeWidth="2" />
      </>}
    </g>
    <path d="M264 0l33 72 21 47 23 48 15 36 21 47 21 44 27 61M384 0l23 72 28 68 19 44 13 40 25 70 24 61" stroke="#645f4c" fill="none" strokeWidth="1.6" />
    <path d={panel} fill="transparent" className={`ss-panel-outline ${feature === 'ore' ? 'is-selected' : ''}`} onClick={() => onPick('ore')} />

    <g className={driftClass}>
      <path d="M148 84H356v14H148z" />
      <path d="M148 278h270v16H148z" />
    </g>
    {/* The two end-on drifts are in footwall rock. The lower one connects to the hauling level. */}
    {[98, 294].map(bottom => <path key={bottom} d={`M130 ${bottom}v-10a12 12 0 0 1 24 0v10z`} className="ss-end-drift" />)}
    {!developing && <path d="M156 95h194m-194 195h253" className="ss-floor-line" />}
    {fillRatio > 0 && <path d="M389 276v19m4-19v19" stroke="#367270" strokeWidth="3" />}
    <g className="ss-feature-focus" aria-hidden="true">
      {feature === 'drift' && <rect x="125" y="72" width="237" height="32" rx="7" />}
      {feature === 'drawpoint' && <ellipse cx="409" cy="286" rx="22" ry="17" />}
      {feature === 'haulage' && <circle cx="142" cy="284" r="19" />}
    </g>

    <text x="82" y="193" className="ss-wall-label">下盘围岩</text>
    <text x="581" y="136" className="ss-wall-label">上盘围岩</text>
    <g className="ss-datum">
      <path d="M13 294h111" />
      <text x="18" y="285">{level} m</text>
    </g>
    {callout('drift', 33, 50, 'M124 47h60l46 44', '上部作业巷')}
    {callout('ore', 541, 68, 'M537 65h-50l-65 51', '采场边界')}
    {callout('drawpoint', 539, 224, 'M535 221h-41l-86 65', '下部出矿点')}
    {callout('haulage', 171, 329, 'M167 325l-23-33', '沿脉运输巷')}
    <g fill="none" stroke="#628375" strokeWidth="1" opacity=".75">
      <path d="M10 21v-11h11m678 0h11v11M10 334v11h11m678 0h11v-11" />
    </g>
  </svg>;
}

export default function StopeSection({ state, selected }: SectionProps) {
  const [feature, setFeature] = useState<Feature>('ore');
  const st = state.stopes.find(item => item.id === selected);
  const meta = mine.stopes.find(item => item.id === selected);
  if (!st || !meta) return null;
  return <section className="stope-section" aria-label={`${selected} 采场工程剖面`}>
    <header className="ss-header">
      <div><b>{selected}</b><h3>沿倾向剖面</h3></div>
      <span>{meta.level} m 中段 · {selected==='S-01'?'概念剖面由 +X 望 −X，下盘在左':'概念示意'}</span>
    </header>
    <SectionDrawing st={st} reserve={meta.reserve} level={meta.level} feature={feature} onPick={setFeature} />
    <div className="ss-caption"><span>{stageLabels[st.stage]}</span><strong>{describeMaterial(st)}</strong></div>
    <div className="ss-features" role="group" aria-label="剖面讲解点">
      {features.map(item => <button type="button" key={item.id} aria-pressed={feature === item.id} onClick={() => setFeature(item.id)}>{item.name}</button>)}
    </div>
    <p className="ss-description">{featureDescription(feature, st, meta.level)}</p>
  </section>;
}
