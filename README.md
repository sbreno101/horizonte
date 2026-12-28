<div align="center">

<img src="docs/img/09-buraco-negro.jpg" alt="Buraco negro com disco de acreção renderizado em tempo real" width="100%">

# Horizonte

**Um ensaio visual sobre a vida das estrelas, as galáxias e os buracos negros.**

Uma experiência web cinematográfica, guiada pela rolagem, onde cada imagem é calculada em tempo real no navegador:
nada aqui é vídeo, foto ou imagem pré-renderizada.

![WebGL 2](docs/badges/webgl.svg)
![Three.js](docs/badges/threejs.svg)
![GLSL](docs/badges/glsl.svg)
![Sem build](docs/badges/build.svg)
![Responsivo](docs/badges/responsivo.svg)

</div>

---

## A jornada

O site é uma única página de rolagem vertical, dividida em capítulos. A rolagem controla o tempo: descer a página é avançar milhões (ou bilhões) de anos.

### 01 · Origem: a vida de uma estrela

Uma única cena, contínua, conta o ciclo de vida de uma estrela massiva: a nuvem de gás que colapsa, a ignição, a supergigante, a supernova, o buraco negro que resta e, por fim, a galáxia onde tudo isso é apenas um ponto.

<table>
  <tr>
    <td width="50%"><img src="docs/img/01-origem.jpg" alt="Abertura: Toda luz tem uma origem"></td>
    <td width="50%"><img src="docs/img/02-ignicao.jpg" alt="Ignição de uma estrela dentro da nuvem"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Abertura</b>: a nuvem fria começa a ceder ao próprio peso</sub></td>
    <td align="center"><sub><b>II · Ignição</b>: o núcleo acende e a luz sopra a nuvem</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/img/03-supergigante.jpg" alt="Supergigante"></td>
    <td width="50%"><img src="docs/img/04-supernova.jpg" alt="Supernova"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>III · Supergigante</b>: superfície com granulação convectiva</sub></td>
    <td align="center"><sub><b>IV · Supernova</b>: a casca de gás filamentada em expansão</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/img/05-buraco-negro-nascimento.jpg" alt="Nascimento do buraco negro dentro dos restos da supernova"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub><b>V · Buraco negro</b>: o núcleo colapsado curva a luz dos restos da explosão</sub></td>
  </tr>
</table>

### 02 · Galáxias

Uma galáxia espiral com **170 mil estrelas**, braços com poeira, aglomerados de estrelas jovens e um núcleo dourado. A câmera passa de uma vista frontal para o perfil enquanto o texto avança ao lado. Em seguida, as três formas fundamentais: espiral, elíptica e irregular.

<table>
  <tr>
    <td width="50%"><img src="docs/img/06-galaxia.jpg" alt="Galáxia espiral"></td>
    <td width="50%"><img src="docs/img/07-formas.jpg" alt="Morfologia: espiral, elíptica e irregular"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Cidades de estrelas</b>: a espiral gira enquanto você lê</sub></td>
    <td align="center"><sub><b>Morfologia</b>: três galáxias, três histórias</sub></td>
  </tr>
</table>

### 03 · Colisões

Duas galáxias se atravessam numa **simulação gravitacional de verdade**, calculada no navegador. A rolagem avança e volta no tempo da simulação, com as caudas de maré se formando e o encontro terminando numa fusão.

<img src="docs/img/08-colisao.jpg" alt="Colisão de galáxias">

### 04 · Buracos negros

Um buraco negro supermassivo renderizado traçando **raios de luz pelo espaço-tempo curvo** (métrica de Schwarzschild). O disco de acreção aparece por cima e por baixo da sombra, um efeito da lente gravitacional. O lado que vem em nossa direção brilha mais por causa do efeito Doppler relativístico.

<img src="docs/img/09-buraco-negro.jpg" alt="Buraco negro supermassivo e disco de acreção">

### 05 · Escala

Uma viagem para fora, em velocidade exponencial: do Sol à estrela mais próxima, depois a Andrômeda, até o limite do universo observável. Os números contam ao aparecer.

<table>
  <tr>
    <td width="50%"><img src="docs/img/10-escala-sol.jpg" alt="O Sol: 8 minutos e 20 segundos"></td>
    <td width="50%"><img src="docs/img/11-escala-andromeda.jpg" alt="Andrômeda: 2,5 milhões de anos-luz"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>O Sol</b>: 8 min 20 s de luz até nós</sub></td>
    <td align="center"><sub><b>Andrômeda</b>: 2,5 milhões de anos-luz</sub></td>
  </tr>
</table>

### Epílogo

Um céu profundo e vivo, com galáxias de todas as formas girando, estrelas cintilando e supernovas distantes que acendem e se apagam de tempos em tempos.

<img src="docs/img/12-epilogo.jpg" alt="Epílogo com várias galáxias">

---

## No celular

O layout se adapta a telas pequenas: menu em tela cheia, textos na parte de baixo, câmeras reenquadradas para o modo retrato e qualidade gráfica ajustada ao aparelho.

<p align="center">
  <img src="docs/img/mobile-m1.jpg" alt="Abertura no celular" width="30%">
  &nbsp;
  <img src="docs/img/mobile-m2.jpg" alt="Buraco negro no celular" width="30%">
  &nbsp;
  <img src="docs/img/mobile-m3.jpg" alt="Epílogo no celular" width="30%">
</p>

---

## Por trás das imagens

| | Técnica |
|---|---|
| **Estrela e supernova** | *Raymarching* volumétrico num único shader: ruído 3D em textura *half-float*, granulação da superfície estelar e uma casca filamentada feita com ruído *ridged* em espaço 3D. |
| **Buraco negro** | Integração de geodésicas da luz na métrica de Schwarzschild (`a = −1,5·h²·r / r⁵`), cruzamento com o disco, *beaming* Doppler e textura do gás em fluxo. |
| **Galáxias** | Sistemas de partículas na GPU com coordenadas polares, braços em espiral logarítmica, poeira com mistura multiplicativa e rotação calculada no shader. |
| **Colisão** | N-corpos restrito (modelo de Toomre) com integrador *leapfrog* reversível e *snapshots*, o que permite avançar e voltar no tempo pela rolagem. |
| **Imagem final** | Render HDR (*half-float*), *bloom* em pirâmide (downsample de 13 amostras + upsample em tenda), *tone mapping* ACES, granulação de filme e *dithering* para gradientes sem degraus. |
| **Desempenho** | Um único `<canvas>` desenha todas as cenas nos retângulos dos elementos da página (*viewport/scissor*). Só as cenas visíveis são renderizadas, e uma resolução dinâmica protege a fluidez. |

Tudo é **JavaScript puro**, sem framework e sem etapa de build. O Three.js é carregado por CDN via *import map*.

---

## Estrutura

```
├── index.html          estrutura da página e textos
├── css/
│   └── style.css       tipografia, layout e responsividade
├── js/
│   ├── math.js         contas puras: suavização, progresso da rolagem, sorteio
│   ├── util.js         utilitários, ruído 3D, estrelas, câmera
│   ├── quality.js      mede a placa de vídeo e escolhe o nível de qualidade
│   ├── post.js         pós-processamento: HDR, bloom, tone mapping, dithering
│   ├── galaxy.js       gerador de galáxias (espiral, elíptica, irregular)
│   ├── ch-genesis.js   01 · vida da estrela (shader principal)
│   ├── views.js        galáxia, morfologia, escala e epílogo
│   ├── ch-collision.js 03 · colisão de galáxias (N-corpos)
│   ├── ch-blackhole.js 04 · buraco negro (geodésicas)
│   └── main.js         carregamento, rolagem, legendas, laço de render
├── tests/              testes automáticos das contas e da qualidade
└── docs/img/           imagens deste README
```

---

## Rodando localmente

Não há dependências para instalar. Você pode abrir o `index.html` direto, mas o ideal é usar um servidor local simples:

```bash
python -m http.server 8765
```

Depois, abra `http://localhost:8765`.

**Requisitos:** um navegador com WebGL 2 (Chrome, Edge, Firefox ou Safari recentes). Uma placa de vídeo dedicada dá a melhor experiência, mas a qualidade se ajusta sozinha em aparelhos mais modestos.

### Testes

Com o Node 22 ou mais recente:

```bash
npm test
```

Os testes conferem as contas que conduzem o site (progresso da rolagem, suavização da câmera, sorteio das estrelas) e a escolha do nível de qualidade. Eles usam o testador que já vem no Node, então também não há nada para instalar.

---

## Publicação

O projeto é 100% estático e roda em qualquer hospedagem de arquivos: Vercel, Netlify, GitHub Pages etc. Na Vercel, basta importar o repositório e manter as configurações padrão (sem comando de build, pasta raiz).

> **Ao atualizar o site:** aumente o número da versão em `index.html` (`const V = '9'` e o `?v=9` do CSS) para que os visitantes recebam os arquivos novos, e não a cópia guardada em cache.

---

<div align="center">
<sub>Renderizado em tempo real com WebGL · cada estrela, galáxia e raio de luz é calculado no seu navegador.</sub>
</div>
