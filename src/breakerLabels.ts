import { mine, type State } from './engine';

const labels: Record<State['grizzly']['phase'], string> = {
  idle: '待命',
  waiting: '待车辆离开',
  positioning: '锤头就位',
  breaking: '锤击破碎',
  retracting: '收臂',
};

export function breakerStatus(state:State):string {
  if (state.grizzly.phase!=='idle') {
    if (!state.systems.fan) return '停风暂停';
    if (state.water>=mine.simulation.waterLimit) return '高水位暂停';
  }
  return labels[state.grizzly.phase];
}
