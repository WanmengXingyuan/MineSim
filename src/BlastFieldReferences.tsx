import './blastFieldReferences.css'

const sources = [
  {
    title: 'Tempi T1 隧道 · 掌子面测量',
    credit: 'Sensors，2012，图 7–10',
    url: 'https://www.mdpi.com/1424-8220/12/8/11249',
    observation: '照片和激光点云记录了开挖后的掌子面。沿孔迹量得孔深，沿巷道比较前后掌子面才得到进尺。本作以此说明两种观察方向，图示孔迹采用模型相对长度。',
  },
  {
    title: 'Grasberg 地下矿 · 现场录像',
    credit: 'PT Freeport Indonesia，2019',
    url: 'https://ebk.ptfi.co.id/highlight-news/witness-the-first-drawbell-blast-at-ptfi-s-grasberg-block-cave',
    observation: '从 3:06 看到 3:12。巷内短暂亮起，灰白烟尘随后从深处开口涌出。该矿采用崩落法。这里对照的是摄像机能看到的现象，采场结构各有区别。',
  },
  {
    title: 'Cuiabá 金矿 · 爆后采场照片',
    credit: 'Freire 与 Cota，2017，图 7b、图 8',
    url: 'https://papers.acg.uwa.edu.au/d/1710_54_Freire/54_Freire.pdf#page=5',
    observation: '遥控航拍记录了分段空场回采后的岩壁，图 8 中仍有碎矿滞留在底盘。回看演示时，对照空区下缘与矿堆堆脚的位置。',
  },
  {
    title: '基律纳与马尔姆贝里 · 作业说明',
    credit: 'LKAB 矿方',
    url: 'https://lkab.com/en/what-we-do/our-environmental-efforts/blasting/',
    observation: '矿方分别说明掘进、开辟新生产区和回采爆破，也说明了撤人和爆后通风。烟尘淡去是画面变化，恢复出矿还需在生产流程中检查放行。',
  },
]

export default function BlastFieldReferences() {
  return (
    <details className="blast-field-references">
      <summary>现场影像与工程依据</summary>
      <p>这里的回放由 MineSim 在本机绘制。以下原始资料可在联网时打开。</p>
      <ul>{sources.map(source => (
        <li key={source.url}>
          <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title} ↗</a>
          <small>{source.credit}</small>
          <p>{source.observation}</p>
        </li>
      ))}</ul>
    </details>
  )
}
