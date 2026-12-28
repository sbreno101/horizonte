import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSite } from './load.mjs';

const H = loadSite(['math']);
const near = (actual, expected, margin = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= margin, `esperado ${expected}, veio ${actual}`);

describe('progresso da rolagem', () => {
  const TELA = 900;

  test('seção mais alta que a tela vai de 0 (topo com topo) a 1 (fim com fim)', () => {
    const altura = 5000;
    near(H.scrollProgress(0, altura, TELA), 0);
    near(H.scrollProgress(-(altura - TELA) / 2, altura, TELA), 0.5);
    near(H.scrollProgress(-(altura - TELA), altura, TELA), 1);
  });

  test('antes e depois da seção, fica preso em 0 e em 1', () => {
    near(H.scrollProgress(3000, 5000, TELA), 0);
    near(H.scrollProgress(-9000, 5000, TELA), 1);
  });

  test('seção que cabe na tela vai de 0 (entrando por baixo) a 1 (saindo por cima)', () => {
    const altura = 600;
    near(H.scrollProgress(TELA, altura, TELA), 0);
    near(H.scrollProgress((TELA - altura) / 2, altura, TELA), 0.5); // centralizada
    near(H.scrollProgress(-altura, altura, TELA), 1);
  });

  test('seção do tamanho exato da tela não divide por zero', () => {
    near(H.scrollProgress(0, TELA, TELA), 0.5);
  });

  test('rolar para baixo nunca faz o progresso voltar', () => {
    for (const altura of [600, 905, 5000]) {
      let anterior = -1;
      for (let top = 1500; top > -6000; top -= 50) {
        const p = H.scrollProgress(top, altura, TELA);
        assert.ok(p >= anterior, `voltou com altura ${altura} e topo ${top}`);
        anterior = p;
      }
    }
  });
});

describe('suavização da câmera (damp)', () => {
  // aproxima 0 de 1 durante um segundo, na taxa de quadros dada
  const umSegundo = (fps) => {
    let x = 0;
    for (let i = 0; i < fps; i++) x = H.damp(x, 1, 3.2, 1 / fps);
    return x;
  };

  test('o movimento é o mesmo a 30, 60 ou 144 quadros por segundo', () => {
    near(umSegundo(30), umSegundo(60));
    near(umSegundo(144), umSegundo(60));
  });

  test('chega perto do destino sem nunca passar dele', () => {
    assert.ok(umSegundo(60) > 0.95 && umSegundo(60) < 1);
    assert.ok(H.damp(0, 1, 3.2, 1000) <= 1);
  });

  test('sem tempo decorrido, não sai do lugar', () => {
    near(H.damp(0.3, 1, 3.2, 0), 0.3);
  });
});

describe('interpolação', () => {
  test('clamp prende o valor entre os limites', () => {
    assert.equal(H.clamp(-1, 0, 10), 0);
    assert.equal(H.clamp(5, 0, 10), 5);
    assert.equal(H.clamp(11, 0, 10), 10);
  });

  test('range é o inverso de lerp', () => {
    near(H.range(H.lerp(20, 80, 0.25), 20, 80), 0.25);
  });

  test('range também funciona com o intervalo invertido', () => {
    near(H.range(8, 10, 0), 0.2);
  });

  test('smooth vai de 0 a 1 com início e fim suaves', () => {
    near(H.smooth(2, 4, 1), 0);
    near(H.smooth(2, 4, 3), 0.5);
    near(H.smooth(2, 4, 5), 1);
    assert.ok(H.smooth(0, 1, 0.01) < 0.001, 'deveria sair devagar');
    assert.ok(H.smooth(0, 1, 0.99) > 0.999, 'deveria chegar devagar');
  });

  test('todas as curvas de ease começam em 0 e terminam em 1', () => {
    for (const nome of Object.keys(H.ease)) {
      near(H.ease[nome](0), 0);
      near(H.ease[nome](1), 1);
    }
  });

  test('ease.inOut não dá salto no meio, onde troca de fórmula', () => {
    near(H.ease.inOut(0.5 - 1e-9), H.ease.inOut(0.5), 1e-6);
  });

  test('keyNum passa por cada valor no seu tempo e fica parado fora deles', () => {
    const f = H.keyNum([150, 200, 165], [0, 0.6, 1]);
    near(f(0), 150);
    near(f(0.6), 200);
    near(f(1), 165);
    near(f(-5), 150);
    near(f(5), 165);
  });
});

describe('sorteio', () => {
  const amostra = (f, n) => Array.from({ length: n }, f);

  test('a mesma semente gera sempre a mesma galáxia', () => {
    assert.deepEqual(amostra(H.rng(202), 50), amostra(H.rng(202), 50));
  });

  test('sementes diferentes geram sequências diferentes', () => {
    assert.notDeepEqual(amostra(H.rng(1), 50), amostra(H.rng(2), 50));
  });

  test('rng sorteia entre 0 e 1, espalhado por igual', () => {
    const xs = amostra(H.rng(7), 20000);
    assert.ok(xs.every((x) => x >= 0 && x < 1));
    near(xs.reduce((s, x) => s + x, 0) / xs.length, 0.5, 0.01);
  });

  test('gauss tem média 0 e desvio 1', () => {
    const r = H.rng(7);
    const xs = amostra(() => H.gauss(r), 20000);
    const media = xs.reduce((s, x) => s + x, 0) / xs.length;
    const desvio = Math.sqrt(xs.reduce((s, x) => s + (x - media) ** 2, 0) / xs.length);
    near(media, 0, 0.03);
    near(desvio, 1, 0.03);
  });
});
