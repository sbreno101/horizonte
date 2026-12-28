import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSite } from './load.mjs';

// abre o quality.js como se o endereço terminasse em `busca` (ex.: '?qualidade=baixa')
const load = (busca = '') =>
  loadSite(['math', 'quality'], { THREE: {}, URLSearchParams, location: { search: busca } });

const RTX = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5060 Direct3D11 vs_5_0 ps_5_0, D3D11)';
// renderizador de mentira: só sabe dizer o nome da placa de vídeo
const renderer = (nome) => ({
  getContext: () => ({ getExtension: () => null, getParameter: () => nome, RENDERER: 1 }),
});

describe('escolha do nível pela medição', () => {
  const { pickQuality } = load();

  test('quanto mais demorado o teste da placa, menor o nível', () => {
    assert.equal(pickQuality(0.5, RTX), 'alta');
    assert.equal(pickQuality(5, RTX), 'media');
    assert.equal(pickQuality(250, RTX), 'baixa');
  });

  test('exatamente no limite, cai para o nível de baixo', () => {
    assert.equal(pickQuality(2, RTX), 'media');
    assert.equal(pickQuality(8, RTX), 'baixa');
  });

  test('placa de vídeo por software sempre usa o nível baixo, mesmo com medição boa', () => {
    for (const nome of ['Google SwiftShader', 'llvmpipe (LLVM 15.0)', 'Microsoft Basic Render Driver']) {
      assert.equal(pickQuality(0.1, nome), 'baixa', nome);
    }
  });

  test('sem medição confiável, fica no meio-termo', () => {
    assert.equal(pickQuality(NaN, RTX), 'media');
    assert.equal(pickQuality(undefined, ''), 'media');
  });
});

describe('configuração de cada nível', () => {
  const { QUALITY_LEVELS: niveis } = load();

  test('um nível menor nunca é mais pesado que o de cima, em nenhum item', () => {
    for (const [acima, abaixo] of [['alta', 'media'], ['media', 'baixa']]) {
      for (const item of Object.keys(niveis[acima])) {
        assert.ok(niveis[abaixo][item] <= niveis[acima][item], `${item}: ${abaixo} passou de ${acima}`);
      }
    }
  });

  test('os três níveis definem os mesmos itens', () => {
    const itens = (nome) => Object.keys(niveis[nome]).sort().join();
    assert.equal(itens('media'), itens('alta'));
    assert.equal(itens('baixa'), itens('alta'));
  });

  test('a resolução inicial fica entre a mínima e a máxima', () => {
    for (const [nome, n] of Object.entries(niveis)) {
      assert.ok(n.minScale <= n.scale && n.scale <= n.maxScale, nome);
    }
  });
});

describe('?qualidade= no endereço', () => {
  test('força o nível pedido sem medir a placa', () => {
    const q = load('?qualidade=baixa').quality(renderer(RTX), false, null);
    assert.equal(q.tier, 'baixa');
    assert.equal(q.gpu, RTX);
    assert.ok(Number.isNaN(q.ms), 'não deveria ter medido');
  });

  test('no celular, nenhum item passa do valor do computador', () => {
    for (const nivel of ['alta', 'media', 'baixa']) {
      const H = load(`?qualidade=${nivel}`);
      const celular = H.quality(renderer(RTX), true, null);
      for (const [item, limite] of Object.entries(H.QUALITY_LEVELS[nivel])) {
        assert.ok(celular[item] <= limite, `${nivel}: ${item}`);
      }
      assert.ok(celular.minScale <= celular.scale && celular.scale <= celular.maxScale, nivel);
    }
  });

  test('no celular, nem o nível alto usa as 170 mil estrelas do computador', () => {
    const H = load('?qualidade=alta');
    assert.equal(H.quality(renderer(RTX), false, null).galaxy, 170000);
    assert.equal(H.quality(renderer(RTX), true, null).galaxy, 60000);
  });
});
