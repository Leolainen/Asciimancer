import './styles/tokens.css';
import sample from '../tests/fixtures/sample.txt?raw';
import { mountApp } from './app/app';
import { loadMapFonts } from './fonts';

await loadMapFonts();
mountApp(document.querySelector<HTMLElement>('#app')!, sample);
