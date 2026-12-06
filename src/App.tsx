import { useEffect, useRef, useState } from 'react';
import MineView from './MineView';
import S01Showcase from './S01Showcase';
import S01Atlas from './S01Atlas';
import { truckRoutePose } from './s01TruckRoute';
import { advanceLessonClock, firstTruckLoaded, nextUnloading, nextTruckUnloading, nextGrizzlyBreaking } from './lesson';
import { createPlaybackClock } from './playbackClock';
import StopeSection from './StopeSection';
import { createMuckingLesson } from './lesson';
import { act, availableAction, blockReason, clearance, deliveredToPass, initialState, jobBlocked, mine, parseSave, passInventory, stageLabels, tick, toggleSystem, truckDischargeLabel, actionLabels } from './engine';
import type { State, Stage } from './engine';
import { breakerStatus } from './breakerLabels';

type MineViewMode = 'overview' | 'focus' | 'section' | 'showcase';
function workingStope(state: State) {
  return state.stopes.find(st => st.job || (st.stage !== 'planned' && st.stage !== 'complete'));
}
function selectOnRestore(state: State) {
  return workingStope(state)?.id ?? state.stopes.find(st => st.stage !== 'complete')?.id ?? state.stopes[0].id;
}

const STORAGE='minesim.ms01.v6';
const fmt=(n:number)=>n.toLocaleString('zh-CN',{maximumFractionDigits:2});
const stamp=(n:number)=>`${String(Math.floor(n/60)).padStart(2,'0')}:${String(Math.floor(n%60)).padStart(2,'0')}`;
const steps=['采准','凿岩','爆破','通风检查','出矿运输','胶结充填','养护','验收'];
const stepIndex:Record<Stage,number>={planned:0,prepared:1,drilled:2,ventilating:3,ready:4,empty:5,curing:6,review:7,complete:8};
const explanations:Record<Stage,string>={planned:'连通运输与作业通道，建立采场作业条件。开拓网络已预设，采准在当前采场内抽象演示。',prepared:'完成凿岩准备。首版以工序进度表达凿岩，不设置真实炮孔或装药参数。',drilled:'确认模拟撤人、警戒和作业区封闭后，触发一次抽象爆破，使原位矿石转为崩落矿石。',ventilating:'通风降低无量纲污染指数。达到演示阈值后仍需手动检查放行，计时结束不会自动获得作业许可。',ready:'矿车向格筛卸料。小块直接落入溜井，大块留在筛上。待车辆离开作业区，碎石机将大块破小过筛。井底矿仓接收溜井下口放出的矿石。',empty:'出矿完成后模拟封闭与胶结充填。充填不是把矿石变回来，而是用充填体占据采空区。',curing:'养护进度使用压缩教学时间。进度满后仍需验收，不能代表真实充填强度已经达标。',review:'确认本次模拟的充填与养护记录，完成验收后解锁下一采场。真实工程还需强度与现场条件验证。',complete:'本采场已完成完整循环。选择下一采场继续，或导出存档保留演示记录。'};
function Icon({name,size=20}:{name:string;size?:number}){const paths:Record<string,string>={mountain:'M3 19 9 6l4 8 3-5 5 10H3Z M9 6l2 4H7',cube:'m12 3 9 5v8l-9 5-9-5V8l9-5Zm0 10 9-5M12 13 3 8m9 5v8',fan:'M12 12c-7-9 4-13 4-6 0 3-4 6-4 6Zm0 0c11-2 9 10 3 7-3-1-3-7-3-7Zm0 0c-4 10-13 2-7-1 3-2 7 1 7 1Z',water:'M12 3C10 7 5 11 5 15a7 7 0 0 0 14 0c0-4-5-8-7-12Z',lift:'M5 3h14M12 3v5M7 8h10v12H7V8Zm0 6h10',play:'m8 5 11 7-11 7V5Z',pause:'M8 5v14M16 5v14',book:'M12 6c-3-3-7-3-10-2v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 2Zm0 0v15',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',reset:'M4 10a8 8 0 1 1 1 8M4 3v7h7',check:'m5 12 4 4L19 6',clock:'M12 7v5l4 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',layers:'m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5',info:'M12 11v6m0-10v1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',close:'m6 6 12 12M18 6 6 18'};return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]??paths.cube}/></svg>;}
function download(name:string,text:string){const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export default function App(){
  const [loaded]=useState(()=>{try{const text=localStorage.getItem(STORAGE) ?? localStorage.getItem('minesim.ms01.v5') ?? localStorage.getItem('minesim.ms01.v4') ?? localStorage.getItem('minesim.ms01.v3') ?? localStorage.getItem('minesim.ms01.v2') ?? localStorage.getItem('minesim.ms01.v1');return {state:text?parseSave(JSON.parse(text)):initialState(),notice:text?'已恢复本地存档，模拟处于暂停状态。':''};}catch{return {state:initialState(),notice:'本地存档不可用，已安全建立新模拟。'};}});
  const [mineState, setMineState] = useState<State>(loaded.state);
  const [lessonState, setLessonState] = useState<State | null>(null);
  const inLesson = lessonState !== null;
  const state = lessonState ?? mineState;
  const [selected,setSelected]=useState(() => selectOnRestore(loaded.state)),[running,setRunning]=useState(false),[speed,setSpeed]=useState(1);
  const [view,setView]=useState<MineViewMode>(selected==='S-01'?'showcase':'focus');
  const [camera,setCamera]=useState<'cutaway'|'inside'|'atlas'>('cutaway');
  const [capture,setCapture]=useState(false);
  const stationSequence=useRef(0);
  const [stationRequest,setStationRequest]=useState({pass:0,breaker:0});
  const [expanded,setExpanded]=useState(false);
  const [economy,setEconomy]=useState(false);
  function chooseStope(id: string) {
    setSelected(id);
    setExpanded(false);
    if (id !== 'S-01' && view === 'showcase') setView('focus');
    if (id === 'S-01' && selected !== id && view === 'focus') setView('showcase');
  }
  useEffect(()=>{
    if (!expanded) return;
    const close = (event: KeyboardEvent) => { if (event.key==='Escape') setExpanded(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  },[expanded]);
  const previousView = useRef({selected,speed,running,view,camera});
  function setState(update: State | ((previous: State) => State)) {
    if (inLesson) {
      setLessonState(previous => {
        if (!previous) return null;
        return typeof update === 'function' ? update(previous) : update;
      });
    } else {
      setMineState(update);
    }
  }
  function toggleLesson() {
    setStationRequest({pass:0,breaker:0});
    if (inLesson) {
      setLessonState(null);
      setSelected(previousView.current.selected);
      setSpeed(previousView.current.speed);
      setRunning(previousView.current.running);
      setView(previousView.current.view);
      setCamera(previousView.current.camera);
      setCapture(false);
      setExpanded(false);
    } else {
      previousView.current = {selected,speed,running,view,camera};
      setView('showcase');
      setCamera('inside');
      setCapture(true);
      setExpanded(false);
      setRunning(false);
      setSpeed(1);
      setSelected('S-01');
      setLessonState(createMuckingLesson());
    }
  }
  const [air,setAir]=useState(true),[rock,setRock]=useState(true),[cameraReset,setCameraReset]=useState(0);
  const [modal,setModal]=useState<'help'|'reset'|null>(null),[notice,setNotice]=useState(loaded.notice),[saveStatus,setSaveStatus]=useState('本地自动保存');
  const latest=useRef(mineState);latest.current=mineState;const upload=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    if (!running) return;
    const clock = createPlaybackClock(speed, performance.now());
    let timer = 0;
    function schedule() {
      if (!document.hidden) timer = window.setTimeout(advance,clock.nextDelayMs());
    }
    function advance() {
      if (document.hidden) return;
      const seconds = clock.poll(performance.now());
      if (seconds > 0) setState(s=>inLesson && capture ? advanceLessonClock(s,seconds) : tick(s,seconds));
      schedule();
    }
    function visibilityChanged() {
      window.clearTimeout(timer);
      clock.rebase(performance.now());
      schedule();
    }
    schedule();
    document.addEventListener('visibilitychange',visibilityChanged);
    return ()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',visibilityChanged);};
  },[running,speed,inLesson,capture]);
  useEffect(()=>{
    if (capture && lessonState && firstTruckLoaded(lessonState)) {
      setRunning(false);
      setCapture(false);
      setNotice('首车已装满 30 t。点击「继续计时」观察它驶向溜井。');
    }
  },[lessonState,capture]);
  useEffect(()=>{const save=()=>{try{localStorage.setItem(STORAGE,JSON.stringify(latest.current));setSaveStatus('本地自动保存');}catch{setSaveStatus('自动保存不可用，请导出存档');}};const timer=setInterval(save,2000);window.addEventListener('pagehide',save);return()=>{clearInterval(timer);window.removeEventListener('pagehide',save);};},[]);
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),6500);return()=>clearTimeout(timer);},[notice]);
  useEffect(()=>{if(!modal)return;const resume=running;setRunning(false);const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setModal(null);};window.addEventListener('keydown',close);return()=>{window.removeEventListener('keydown',close);if(resume&&modal==='help')setRunning(true);};},[modal]); // Dialogs pause simulation so progress remains reviewable.
  const st=state.stopes.find(x=>x.id===selected)!,meta=mine.stopes.find(x=>x.id===selected)!;
  const action=availableAction(st),reason=action?blockReason(state,selected,action):null;
  const activeStope = workingStope(state);
  const mayStudyLoad = inLesson && selected==='S-01' && st.stage==='ready' && !running &&
    !(st.job ? jobBlocked(state,st) : blockReason(state,selected,'muck'));
  const mayStudyBreaking = !running && state.systems.fan && state.water<mine.simulation.waterLimit &&
    (mayStudyLoad || state.grizzly.phase!=='idle');
  const pausedJob=st.job?jobBlocked(state,st):null;
  const loading = st.job?.kind==='muck' || st.loader.cargo>0 || st.truck.cargo>0;
  const waitingForTruck = st.loader.phase==='scoop' && (st.truck.position>0 || st.truck.cargo>=mine.simulation.truckCapacity);
  const bucketActivity = !loading?'待命':waitingForTruck?'等待矿车':{scoop:'取矿',carry:'载矿行驶',tip:'举斗卸矿',return:'空斗返回'}[st.loader.phase];
  let truckActivity = truckDischargeLabel(st);
  if (st.truck.position>0 && st.truck.position<1) {
    const travel=truckRoutePose(st.truck.position,st.truck.cargo===0).travel;
    if(travel==='stop')truckActivity='停车换向';
    if(travel==='reverse')truckActivity=st.truck.cargo?'倒入卸矿支巷':'装车湾调位';
  }
  const atPass = Boolean(st.unload || st.truck.position>0 || state.grizzly.phase!=='idle');
  function studyTransfer(target: 'bucket'|'pass'|'breaker') {
    if (!lessonState) return;
    setCamera('inside');
    if (target!=='bucket') setCapture(false);
    const sequence=++stationSequence.current;
    if (target==='breaker') {
      setStationRequest({pass:0,breaker:sequence});
      const next=nextGrizzlyBreaking(lessonState);
      setLessonState(next);
      if (next.grizzly.phase==='idle') setNotice('当前演练没有可定位的格上破碎作业。');
    } else {
      setStationRequest({pass:target==='pass'?sequence:-sequence,breaker:0});
      setLessonState(target==='pass' ? nextTruckUnloading(lessonState) : nextUnloading(lessonState,capture));
    }
  }
  const complete=state.stopes.filter(x=>x.stage==='complete').length;
  const totalSolid=state.stopes.reduce((n,s)=>n+s.solid,0),totalBroken=state.stopes.reduce((n,s)=>n+s.broken,0);
  function execute(){if(!action)return;setState(s=>act(s,selected,action));if(['prepare','drill','blast','muck','fill'].includes(action))setRunning(true);}
  async function importSave(file:File|undefined){if(!file)return;try{if(file.size>2_000_000)throw Error('文件过大');const restored=parseSave(JSON.parse(await file.text()));setRunning(false);setState(restored);chooseStope(selectOnRestore(restored));setNotice('存档已导入，模拟已暂停。');}catch{setNotice('导入失败：文件格式、版本或矿量校验不通过。当前模拟未改变。');}if(upload.current)upload.current.value='';}
  return <div className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-mark"><Icon name="mountain" size={28}/></div><div><strong>MineSim<span>MS–01</span></strong><small>地下金属矿山综合模拟系统</small></div></div><nav aria-label="应用导航"><span className="active-nav">矿山模拟</span><button onClick={()=>setModal('help')}><Icon name="book" size={17}/>工程与操作指南</button></nav><div className="header-tools"><span className="offline"><i/>离线就绪</span><button className="icon-button" title="导出存档" aria-label="导出存档" onClick={()=>{download(`MineSim-${Math.floor(state.time)}.json`,JSON.stringify(state,null,2));setNotice('存档已导出，可在另一台电脑导入。');}}><Icon name="download"/></button><button className="icon-button" title="重置模拟" disabled={inLesson} aria-label="重置模拟" onClick={()=>setModal('reset')}><Icon name="reset"/></button></div></header>
    <div className="workspace">
      <aside className="sidebar"><div className="mine-heading"><span className="eyebrow">MINE OVERVIEW</span><h1>{mine.name}</h1><p>地下开采 · 铜锌多金属矿</p><span className="pill">教学模拟 / 概念矿山</span></div>
        <div className="section-heading"><span>采场资源树</span><span className="muted">{complete} / 6 完成</span></div>
        {[-240,-360].map(level=><section className="level-group" key={level}><h2><Icon name="layers" size={16}/>{level} m 中段 <span>3 采场</span></h2>{mine.stopes.filter(x=>x.level===level).map(m=>{const s=state.stopes.find(x=>x.id===m.id)!;const locked=!!m.prerequisite&&state.stopes.find(x=>x.id===m.prerequisite)?.stage!=='complete';return <button key={m.id} className={`stope-item ${selected===m.id?'selected':''}`} onClick={()=>chooseStope(m.id)} aria-pressed={selected===m.id}><span className={`stope-symbol ${s.stage==='complete'?'done':''}`}><Icon name={s.stage==='complete'?'check':'cube'} size={18}/></span><span><b>{m.id}<small>{m.name}</small></b><em>{locked?'待前序采场验收':stageLabels[s.stage]}</em></span>{selected===m.id&&<span className="selected-bar"/>}</button>;})}</section>)}
        <div className="sidebar-bottom"><span className="eyebrow">PRODUCTION OBJECTIVE</span><p>完成一个采场的完整生命周期</p><div className="thin-progress"><i style={{width:`${complete/6*100}%`}}/></div><div className="objective-count"><strong>{complete}<small> / 6</small></strong><span>采场已验收</span></div><button className="text-button" disabled={inLesson} onClick={()=>upload.current?.click()}>导入演示存档</button><input ref={upload} type="file" accept=".json,application/json" hidden onChange={e=>void importSave(e.target.files?.[0])}/></div>
      </aside>
      <main className="main"><div className="page-title"><div><span className="eyebrow">OPERATIONS CONTROL</span><h2>矿山运行总览</h2></div><div className="simulation-tag"><Icon name="clock" size={16}/><span>模拟时钟 <b>{stamp(state.time)}</b></span><span className={`run-tag ${running?'live':''}`}>{running?'运行中':'已暂停'}</span></div></div>
        <section className="metrics" aria-label="矿山指标"><div className="metric"><span>累计提升至地表 <Icon name="lift" size={17}/></span><strong>{fmt(state.surface)}<small>t</small></strong><em>计划总矿量 3,600 t</em></div><div className="metric"><span>井底矿仓 <Icon name="cube" size={17}/></span><strong>{fmt(state.bin)}<small>/ 180 t</small></strong><div className="mini-bar"><i style={{width:`${state.bin/180*100}%`}}/></div></div><div className="metric"><span>通风状态 <Icon name="fan" size={17}/></span><strong className={state.systems.fan?'green':'amber'}>{state.systems.fan?'运行正常':'已停机'}</strong><em>示意通风路径 · 非网络解算</em></div><div className="metric"><span>集水仓水位 <Icon name="water" size={17}/></span><strong className={state.water>=65?'amber':''}>{Math.round(state.water)}<small>%</small></strong><em>{state.water>=65?'高水位联锁已触发':'演示联锁阈值 65%'}</em></div></section>
        <section className={`viewport-panel ${expanded ? 'expanded-viewport' : ''}`} id="mine-viewport" tabIndex={-1}>
          <div className="viewport-top view-select">
            <b>{selected} · {meta.level} m 中段</b>
            <div className="segmented" role="group" aria-label="观察视图">
              {(['showcase','focus','overview','section'] as const).filter(mode=>mode!=='showcase' || selected==='S-01').map(mode =>
                <button key={mode} aria-pressed={view===mode} className={view===mode?'on':''} onClick={()=>{setView(mode);setExpanded(false);}}>
                  {{showcase:'出矿点样板',section:'采场剖面',focus:'三维局部',overview:'矿山全景'}[mode]}
                </button>
              )}
            </div>
          </div>
          {view==='showcase' ? <>
            <div className="exhibit-tools">
              <div className="exhibit-tabs" role="group" aria-label="出矿点观察方式">
                {(['cutaway','inside','atlas'] as const).map(mode=>
                  <button key={mode} aria-pressed={camera===mode} onClick={()=>setCamera(mode)}>
                    {{cutaway:'剖切观察',inside:'巷内观察',atlas:'平面与剖面'}[mode]}
                  </button>)}
              </div>
              <div className="exhibit-window">
                {camera!=='atlas' && <button type="button" aria-pressed={economy} onClick={()=>setEconomy(value=>!value)}
                  title="降低三维绘制开销，再次点击恢复自动画质">流畅画质</button>}
                {camera!=='atlas' && <button onClick={()=>setCameraReset(n=>n+1)} title="复位样板视角" aria-label="复位样板视角"><Icon name="reset" size={15}/></button>}
                <button onClick={()=>setExpanded(!expanded)} aria-pressed={expanded}>{expanded?'收起观察':'放大观察'}</button>
              </div>
            </div>
            {camera==='atlas'?<S01Atlas state={state}/>:<div className="exhibit-frame">
              <S01Showcase key={inLesson?'rehearsal':'mine'} rehearsal={inLesson} economy={economy} passRequest={stationRequest.pass} breakerRequest={stationRequest.breaker} state={state} cameraMode={camera} reset={cameraReset} running={running} speed={speed}/>
            </div>}
            <div className={`handoff-strip ${atPass?'station-handoff':''}`} aria-label="S-01 装运状态">
              {atPass ? <>
                <div><span>矿车 · {truckActivity}</span><b>{fmt(st.truck.cargo)} <small>/ 30 t</small></b></div>
                <div className={state.grizzly.oversize>0?'retained-ore':''}><span>筛上大块 · <span className="breaker-phase" aria-live="polite">{breakerStatus(state)}</span></span><b>{fmt(state.grizzly.oversize)} <small>t</small></b></div>
                <div><span>溜井 · 下行与暂存</span><b>{fmt(passInventory(state))} <small>/ {mine.simulation.passCapacity} t</small></b></div>
                <div><span>井底矿仓</span><b>{fmt(state.bin)} <small>/ {mine.simulation.binCapacity} t</small></b></div>
              </> : <>
                <div><span>出矿点 · 碎矿</span><b>{fmt(st.broken)} <small>t</small></b></div>
                <div><span>{st.loader.phase==='tip'?'本斗 · 卸完交接':'铲斗 · '+bucketActivity}</span><b>{fmt(st.loader.cargo)} <small>/ 5 t</small></b></div>
                <div><span>矿车 · {truckActivity}</span><b>{fmt(st.truck.cargo)} <small>/ 30 t</small></b></div>
              </>}
            </div>
          </> : view==='section' ? <StopeSection key={selected} selected={selected} state={state}/> : (
          <div className="scene"><MineView state={state} selected={selected} onSelect={chooseStope} view={view} air={air} rock={rock} reset={cameraReset} running={running} speed={speed}/><div className="scene-caption"><span>{view==='focus'?'采场作业':'矿山全景'}</span><p>{selected} · {meta.level} m</p></div><div className="scene-controls"><button aria-pressed={rock} className={rock?'on':''} onClick={()=>setRock(!rock)} title="显示或隐藏围岩"><Icon name="layers" size={17}/>围岩</button><button aria-pressed={air} className={air?'on':''} onClick={()=>setAir(!air)}><Icon name="fan" size={17}/>风流</button><button onClick={()=>setCameraReset(x=>x+1)} title="复位视角" aria-label="复位视角"><Icon name="reset" size={17}/></button></div><div className="scene-legend"><span><i className="ore"/>矿体 / 原矿</span><span><i className="void"/>采空区</span><span><i className="fill"/>充填体</span><span><i className="air"/>风流示意</span></div><div className="scene-hint">拖动旋转 · 滚轮缩放 · 点击采场</div></div>
          )}
          {view !== 'section' && <section className="model-console" aria-label="模型作业控制">
            <div className="model-console-copy">
              <strong>{selected} · {st.job ? { prepare:'采准中', drill:'凿岩中', muck:'出矿运输中', fill:'充填中' }[st.job.kind] : stageLabels[st.stage]}</strong>
              {st.job ? <small>{pausedJob ?? (running ? '模拟运行中' : '计时已暂停')} · {st.job.kind==='muck' ? `累计卸至格筛 ${fmt(deliveredToPass(st))} / ${meta.reserve} t` : Math.floor(st.job.progress)+'%'}</small>
                : <small>{reason ?? (st.stage==='curing' ? `充填体养护进度 ${Math.floor(st.cure)}%` : st.stage==='ventilating' ? `污染指数 ${st.contaminant.toFixed(1)}，等待模拟检查` : '操作对象为画面中选定的采场')}</small>}
            </div>
            <div className="model-console-actions">
              {inLesson && view==='showcase' && selected==='S-01' && (st.stage==='ready' || state.grizzly.phase!=='idle') && <>
                <button type="button" disabled={!mayStudyLoad || st.broken===0 && st.loader.phase!=='carry'}
                  onClick={()=>studyTransfer('bucket')}>定位下一斗卸料</button>
                <button type="button" disabled={!mayStudyLoad} onClick={()=>studyTransfer('pass')}>定位矿车卸矿</button>
                <button type="button" disabled={!mayStudyBreaking} onClick={()=>studyTransfer('breaker')}>定位格上破碎</button>
                <button type="button" disabled={running || !st.job && state.grizzly.phase==='idle'}
                  onClick={()=>setLessonState(s=>s && (capture ? advanceLessonClock(s,.25) : tick(s,.25)))}>步进 0.25 秒</button>
              </>}
              {activeStope && activeStope.id !== selected &&
                <button onClick={()=>{setSelected(activeStope.id);setView('focus');}}>定位作业采场 {activeStope.id}</button>}
              {st.stage==='drilled' && <label><input type="checkbox" checked={st.cleared}
                onChange={e=>setState(s=>clearance(s,selected,e.target.checked))}/>确认模拟撤人和警戒</label>}
              {action && !st.job && <button className="model-command" onClick={execute} disabled={Boolean(reason)}>{actionLabels[action]}</button>}
            </div>
          </section>}
          <div className="lesson-launch">
            <div><strong>{inLesson?'S-01 出矿演练中':'S-01 出矿演练'}</strong>
              <small>{inLesson?'演练进度单独计时，可随时返回原矿山。':'跟随首车装矿、卸矿，观察筛上大块如何破小入井。'}</small></div>
            {inLesson && (firstTruckLoaded(state) && !running
              ? <strong className="checkpoint">首车已装满 · 六斗 / 30 t</strong>
              : state.stopes[0].removed <= mine.simulation.truckCapacity && state.stopes[0].truck.position===0 &&
                <label className="checkpoint"><input type="checkbox" checked={capture} onChange={e=>setCapture(e.target.checked)}/>首车满载时定格</label>)}
            <button onClick={toggleLesson}>{inLesson?'结束演练并返回':'进入出矿演练'}</button>
          </div>
          <div className="playback"><a className="jump-control" href="#mine-actions">当前作业</a><button className={`play-button ${running?'playing':''}`} onClick={()=>setRunning(!running)}><Icon name={running?'pause':'play'} size={17}/>{running?'暂停计时':'继续计时'}</button><div className="speed"><span>速度</span>{[1,4,12].map(n=><button key={n} aria-pressed={speed===n} className={speed===n?'on':''} onClick={()=>setSpeed(n)}>{n}×</button>)}</div><span className="time-note">压缩教学时间</span></div>
        </section>
        <section className="haul-ledger" aria-label="运输交接记录">
          <div><span>铲运机 · 待交接</span><b>{fmt(state.stopes.reduce((n, st) => n + st.loader.cargo, 0))} t</b></div>
          <div><span>运输车 · 全矿在途</span><b>{fmt(state.stopes.reduce((n, st) => n + st.truck.cargo, 0))} t</b></div>
          <div><span>格筛 · 筛上大块</span><b>{fmt(state.grizzly.oversize)} t</b></div>
          <div><span>溜井 · 下行与暂存</span><b>{fmt(passInventory(state))} t</b></div>
          <div><span>井底矿仓</span><b>{fmt(state.bin)} t</b></div>
          <div><span>箕斗 · {state.systems.hoist ? (state.skip.cargo ? '重载上行' : state.skip.position ? '空载返回' : '井底待装') : '停机'}</span><b>{fmt(state.skip.cargo)} t</b></div>
          <div><span>地表已卸矿</span><b>{fmt(state.surface)} t</b></div>
        </section>
        <div className="bottom-grid"><section className="panel systems"><div className="section-heading"><h3>辅助系统</h3><span className="muted">可操作联动</span></div>{(['fan','pump','hoist'] as const).map(key=><div className="system-row" key={key}><span className={`system-icon ${state.systems[key]?'enabled':''}`}><Icon name={{fan:'fan',pump:'water',hoist:'lift'}[key]} size={19}/></span><div><b>{{fan:'主通风机',pump:'排水泵',hoist:'提升系统'}[key]}</b><small>{{fan:'停风后需重新检查',pump:'控制集水仓水位',hoist:'矿仓 → 地表'}[key]}</small></div><button role="switch" aria-checked={state.systems[key]} aria-label={{fan:'主通风机',pump:'排水泵',hoist:'提升系统'}[key]} className={`switch ${state.systems[key]?'enabled':''}`} onClick={()=>setState(s=>toggleSystem(s,key))}><span/></button></div>)}</section>
          <section className="panel log-panel"><div className="section-heading"><h3>运行日志</h3><span className="muted">最近 {state.logs.length} 条</span></div><div className="log-list" aria-label="运行日志">{state.logs.slice(0,20).map((l,i)=><div className="log-entry" key={`${l.time}-${i}`}><time>{stamp(l.time)}</time><i/><span>{l.text}</span></div>)}</div></section></div>
      </main>
      <aside className="inspector"><div className="inspector-heading"><span className="eyebrow">STOPE CONTROL</span><div><h2>{selected}</h2><span className={`stage-badge ${st.stage==='complete'?'complete':''}`}>{stageLabels[st.stage]}</span></div><p>{meta.name} <span> / {meta.level} m 中段</span></p></div>
        <div className="stope-stats"><div><span>原位矿石</span><b>{fmt(st.solid)} <small>t</small></b></div><div><span>待出矿量</span><b>{fmt(st.broken)} <small>t</small></b></div></div>
        <a className="jump-control back-to-mine" href="#mine-viewport">返回矿山视图</a><section className="workflow"><div className="section-heading"><h3>生产循环</h3><span className="muted">{Math.min(stepIndex[st.stage]+1,8)} / 8</span></div><ol>{steps.map((label,i)=>{const current=stepIndex[st.stage]===i,done=stepIndex[st.stage]>i;return <li className={`${current?'current':''} ${done?'finished':''}`} key={label}><span className="step-number">{done?<Icon name="check" size={13}/>:String(i+1).padStart(2,'0')}</span><div><b>{label}</b>{current&&<small>{st.job?pausedJob??(running?'工序进行中':'模拟暂停'):st.stage==='curing'?`养护进度 ${Math.floor(st.cure)}%`:'当前工序'}</small>}</div>{done&&<span className="step-done">完成</span>}{current&&<span className="current-dot"/>}</li>;})}</ol></section>
        <section className="action-panel" id="mine-actions" tabIndex={-1}><div className="section-heading"><h3>{st.stage==='complete'?'循环已完成':'当前作业'}</h3><Icon name="info" size={16}/></div><p>{explanations[st.stage]}</p>
          {st.stage==='drilled'&&<label className="clearance"><input type="checkbox" checked={st.cleared} onChange={e=>setState(s=>clearance(s,selected,e.target.checked))}/>已完成模拟撤人、警戒与封闭</label>}
          {st.stage==='ventilating'&&<div className="contaminant"><div><span>污染指数（无量纲）</span><b>{st.contaminant.toFixed(1)}</b></div><div className="thin-progress"><i style={{width:`${st.contaminant}%`,background:st.contaminant>10?'var(--amber)':'var(--accent)'}}/></div><small>演示检查条件 ≤ 10，随后手动放行</small></div>}
          {(st.job||st.stage==='curing')&&<div className="job-progress"><div><span>{st.job?pausedJob??'工序进度':'养护演示'}</span><b>{Math.floor(st.job?.progress??st.cure)}%</b></div><div className="thin-progress"><i style={{width:`${st.job?.progress??st.cure}%`}}/></div></div>}
          {action&&!st.job&&<><button className="primary-action" onClick={execute} disabled={!!reason}>{actionLabels[action]}</button>{reason&&<p className="block-reason">{reason}</p>}</>}
          {st.stage==='complete'&&<div className="success-card"><Icon name="check"/><span>{complete===6?'全部采场已验收。请等待剩余矿仓提升完成。':'本采场已验收，可选择下一采场。'}</span></div>}
        </section><div className="engineering-note"><Icon name="book" size={17}/><p>几何、速率与阈值均为教学假设。<button onClick={()=>setModal('help')}>查看工程边界与依据</button></p></div>
      </aside>
    </div>
    <footer className="statusbar"><span><i/>{inLesson?'演练会话 · 原矿山进度已保留':saveStatus}</span><span>矿量守恒：{fmt(totalSolid)} 原位 + {fmt(totalBroken)} 崩落 + {fmt(state.grizzly.oversize)} 筛上 + {fmt(passInventory(state))} 溜井 + {fmt(state.bin)} 矿仓 + {fmt(state.stopes.reduce((n, st) => n + st.truck.cargo + st.loader.cargo, state.skip.cargo))} 在途 + {fmt(state.surface)} 地表 = 3,600 t</span><span>MineSim 0.4.4 · 本地版</span></footer>
    {notice&&<div className="toast" role="status">{notice}</div>}
    {modal&&<div className="modal-backdrop" onClick={()=>setModal(null)}><section className="modal" role="dialog" aria-modal="true" aria-label={modal==='help'?'工程与操作指南':'重置模拟'} onClick={e=>e.stopPropagation()}><button className="modal-close icon-button" aria-label="关闭对话框" onClick={()=>setModal(null)} autoFocus><Icon name="close"/></button>{modal==='reset'?<><span className="eyebrow">NEW SIMULATION</span><h2>开始新的矿山模拟？</h2><p>当前进度将被替换。需要保留时，请先取消并导出存档。</p><div className="dialog-actions"><button onClick={()=>setModal(null)}>取消</button><button className="primary-action" onClick={()=>{setRunning(false);setState(initialState());setSelected('S-01');setModal(null);setNotice('新模拟已建立。');}}>重置并开始</button></div></>:<><span className="eyebrow">FIELD GUIDE / MS–01</span><h2>从一块矿石，到一个完整循环。</h2><p>MineSim 是地下金属矿山教学原型。选择采场、执行当前工序，观察生产与辅助系统的联动。</p><h3>在三维模型中作业</h3><p>在模型下方启动当前工序。作业状态标记位于采场旁；暂停计时可停在当前工序观察。S-01 出矿点样板可在剖切、巷内和平剖图之间切换，演练默认在第六斗卸完时定格。暂停时点击「定位矿车卸矿」可跟到满车停稳的溜井口，逐步观察举厢、落料和落厢。点击「定位格上破碎」可以停在车辆离开后的碎石机就位阶段，再用「步进 0.25 秒」观察锤击、过筛和收臂。查看其他采场后，可用「定位作业采场」回到正在工作的采场。</p><h3>观察典型采场</h3><p>在「采场剖面」选择构造标注，沿矿体往下找到出矿点。切换「三维局部」观察巷道在剖面前后的延伸。「进入出矿演练」会暂停当前矿山并打开独立样例，点击「启动出矿运输」后可跟随第一车矿。结束演练即可回到原进度。</p><h3>生产循环</h3><ol><li>选择 S-01，点击「开始采准」，将速度设为 4×。</li><li>采准结束后开始凿岩；确认模拟撤人警戒后执行爆破。</li><li>观察污染指数下降，达到阈值后点击「检查并放行」。</li><li>启动出矿运输，观察采场、矿仓与地表矿量变化。</li><li>开始充填，等待养护演示结束，手动验收，解锁 S-02。</li><li>试着关闭通风机、提升系统或排水泵，观察联锁与日志。</li></ol><h3>已实现与简化边界</h3><p>三中段、六采场；预设井巷、抽象采准与凿岩；单采场状态机；矿量守恒；污染衰减、集水仓和矿仓模型；本地存档。风流粒子只表示路径，未求解风网。辅助斜坡道与井架为概念几何。</p><p>矿体稳固性、采场尺寸、开采顺序与充填强度均未完成工程核验。S-01 至 S-06 串行解锁仅用于展示工序依赖，不是推荐的实际回采顺序。矿量不含损失、贫化和选矿；时间、65% 水位和污染指数 10 均为演示参数。</p><h3>典型采场的工程依据</h3><p>本图采用一种横向布置。下盘巷道经穿脉进路接入矿体，剖面把上部作业位置与下部出矿点放在同一张图上。剖面线长和矿量之间没有换算关系。</p>
      <p><a href="https://www.sec.gov/Archives/edgar/data/1517006/000095010324015266/dp219515_ex9601.htm" target="_blank" rel="noreferrer">Cerro Los Gatos 技术报告 · §13.6.9，图 13.13</a></p>
      <p>离线包的 docs/SECTION_BASIS.md 列出三个矿山案例、所用图号和页码，并记录本项目合并的转运环节与待核验的布置。</p><h3>怎样辨认卸矿溜井</h3><p>S-01 采用主运输巷旁的独立卸矿支巷。车尾朝井口倒入，车轮停在实体地坪上。在「卸矿站剖面」可以分辨筛上大块、溜井存矿与井底矿仓。格筛拦住过大的矿块，碎石机从筛侧伸臂破碎，破小的矿石才进入井筒。筛面坡度及硐室尺寸采用教学假设。</p><p><a href="https://dmp.wa.gov.au/Documents/Safety/MSH_G_VerticalOpeningSafetyPracticeUGMines.pdf" target="_blank" rel="noreferrer">西澳地下矿山竖向开口指南 · §6.1，图 1</a></p><h3>工程依据与待核验项</h3><p>爆后气体监测与再进入条件参考 NIOSH 研究；模型保留「通风后检查」的概念，未引用其中数值作为现场标准。</p><p><a href="https://stacks.cdc.gov/view/cdc/227865" target="_blank" rel="noreferrer">NIOSH · Evaluation of Post-blast Re-entry Times Based on Gas Monitoring of Return Air</a></p><p>请指导老师核验：采矿方法适用条件、采场结构与采准关系、回采顺序、充填体强度及养护判据、通风与排水设计。更多记录见项目 docs 文件夹。</p><h3>离线与存档</h3><p>发行版 MineSim.html 可以直接双击打开，不依赖网络或 Node.js。浏览器自动存档可能受文件路径与隐私设置影响，比赛前请导出 JSON 备份。导入会校验工序和矿量一致性。</p></>}</section></div>}
  </div>;
}
