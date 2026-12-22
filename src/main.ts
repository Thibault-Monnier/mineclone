import { Game } from './Game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

if (!canvas || !uiRoot) {
  throw new Error('Missing root canvas or UI mount point.');
}

new Game(canvas, uiRoot);
