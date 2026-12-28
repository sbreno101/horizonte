// Carrega arquivos do site no Node. Eles são scripts comuns de navegador, que penduram tudo no
// objeto global H; aqui cada chamada roda os arquivos num ambiente novo e devolve esse H.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export const loadSite = (files, globals = {}) => {
  const context = vm.createContext({ ...globals });
  context.window = context;
  for (const file of files) {
    const url = new URL(`../js/${file}.js`, import.meta.url);
    vm.runInContext(readFileSync(url, 'utf8'), context, { filename: `js/${file}.js` });
  }
  return context.H;
};
