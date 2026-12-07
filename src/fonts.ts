import '@fontsource/patrick-hand/latin-400.css';
import '@fontsource/im-fell-english/latin-400.css';
import '@fontsource/im-fell-english/latin-400-italic.css';
import '@fontsource/im-fell-english-sc/latin-400.css';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/roboto-condensed/latin-400.css';
import '@fontsource/roboto-condensed/latin-700.css';

/** Canvas text only uses a web font once it is loaded, so wait for them before the first render. */
export async function loadMapFonts(): Promise<void> {
  const fonts = [
    '16px "Patrick Hand"',
    '16px "IM Fell English"',
    'italic 16px "IM Fell English"',
    '16px "IM Fell English SC"',
    'bold 16px "Cinzel"',
    '16px "Roboto Condensed"',
    'bold 16px "Roboto Condensed"',
  ];
  await Promise.all(fonts.map((f) => document.fonts.load(f, 'ÅÄÖ åäö 0123')));
}
