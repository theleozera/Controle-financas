/* ================= Configuração ================= */
const CHAVES = {
  gastos: "controle-financas:gastos",
  parcelamentos: "controle-financas:parcelamentos",
  categorias: "controle-financas:categorias",
  alertasFechados: "controle-financas:alertas-fechados",
  faturasAntigas: "controle-financas:faturas",
};

const CATEGORIAS_PADRAO = ["Casa", "Luz", "Água", "Mercado", "Gasolina", "Lazer"];

// Fatura = mês da data da compra: de 1 a 31/12 é dezembro, 1/01 já é janeiro
// cor: gráficos e etiquetas; cor2: fundo do cartão
const BANCOS = [
  { id: "picpay", nome: "PicPay", letra: "P", cor: "#21c25e", cor2: "#063d1d" },
  { id: "inter", nome: "Inter", letra: "i", cor: "#ff7a00", cor2: "#4a2200" },
  { id: "c6", nome: "C6 Bank", letra: "C6", cor: "#f4f4f5", cor2: "#000000" },
  { id: "neon", nome: "Neon", letra: "N", cor: "#7dd3fc", cor2: "#0c3a52" },
];
const SEM_CARTAO = { id: "", nome: "Pix / dinheiro", letra: "$", cor: "#22d3ee" };

const PALETA = ["#8b5cf6", "#22d3ee", "#f472b6", "#facc15", "#34d399", "#fb923c", "#60a5fa", "#f43f5e", "#a3e635", "#e879f9"];
const PRETO = "#000000"; // no fundo escuro precisa de contorno claro (ver style.css e corVisivel)
const corVisivel = (cor) => (cor === PRETO ? "#d4d4d8" : cor);
const CORES_POR_ASSUNTO = [
  [PRETO, /antes do app/],
  ["#94a3b8", /aluguel|condominio|financiamento/], // cinza
  ["#ef4444", /\bcasa\b|moradia|movel|moveis|reforma/], // vermelho
  ["#facc15", /\bluz\b|energia/], // amarelo
  ["#3b82f6", /\bagua\b/], // azul
  ["#fb923c", /gasolina|combustivel|\bposto\b|\bcarro\b|\bmoto\b/], // laranja
  ["#7dd3fc", /viagem|viagens|ferias|hotel/], // azul claro
  ["#f472b6", /lazer|diversao|festa|passeio/], // rosa
  ["#8b5cf6", /assinatura|streaming|netflix/], // roxo
  ["#22c55e", /mercado|feira|acougue|comida|alimentacao|restaurante|lanche|ifood|delivery|padaria/], // verde
  ["#22d3ee", /transporte|onibus|uber|passagem|internet|celular/], // ciano
  ["#2dd4bf", /saude|farmacia|remedio|medico|dentista|academia/], // verde-água
  ["#e879f9", /roupa|beleza|presente|cabelo/], // lilás
  ["#a3e635", /\bpets?\b|cachorro|\bgatos?\b|educacao|curso|estudo|escola|faculdade/], // limão
];
const MESES_NO_GRAFICO = 6;
const MESES_FUTUROS = 6;

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/* ================= Dados ================= */
// Lê o formato antigo, de antes do login
function ler(chave, padrao) {
  try {
    const valor = JSON.parse(localStorage.getItem(chave));
    return valor ?? padrao;
  } catch {
    return padrao;
  }
}

// Preenchidos depois do login, com o que está na conta (ver nuvem.js)
let gastos = [];
let parcelamentos = [];
let categoriasSalvas = []; // { nome, cor, oculta, criadaEm }: as criadas por você e as que tiveram a cor trocada ou foram excluídas
let alertasFechados = [];

// Cada lançamento vira um registro { "tipo|id": conteudo } na conta
function paraRegistros(d) {
  const registros = {};
  d.gastos.forEach((g) => (registros[`gasto|${g.id}`] = g));
  d.parcelamentos.forEach((p) => (registros[`parcelamento|${p.id}`] = p));
  d.categorias.forEach((c) => (registros[`categoria|${c.nome}`] = { ...c }));
  d.alertas.forEach((chave) => (registros[`alerta|${chave}`] = { chave }));
  return registros;
}
function aplicarRegistros(registros) {
  const doTipo = (tipo) => Object.keys(registros).filter((k) => k.startsWith(`${tipo}|`)).map((k) => registros[k]);
  const porCriacao = (x, y) => (x.criadoEm || 0) - (y.criadoEm || 0);
  gastos = doTipo("gasto").sort(porCriacao);
  parcelamentos = doTipo("parcelamento").sort(porCriacao);
  categoriasSalvas = doTipo("categoria")
    .map((c) => ({ ...c }))
    .sort((x, y) => (x.criadaEm || 0) - (y.criadaEm || 0) || x.nome.localeCompare(y.nome));
  alertasFechados = doTipo("alerta").map((x) => x.chave);
  if (appIniciado) render();
}

// Lançamentos feitos neste navegador antes de existir login
function lerLegado() {
  const comId = (x) => ({ ...x, id: String(x.id ?? novoId()) });
  // Versão bem antiga tinha "lançamentos de fatura" separados: viram gastos no cartão
  const deFatura = ler(CHAVES.faturasAntigas, []).map((f) => ({
    id: f.id, categoria: f.categoria, descricao: f.descricao, valor: f.valor,
    quantidade: 1, data: `${f.mes}-01`, banco: f.banco, criadoEm: f.criadoEm,
  }));
  return paraRegistros({
    gastos: [...ler(CHAVES.gastos, []), ...deFatura].map(comId),
    parcelamentos: ler(CHAVES.parcelamentos, []).map(comId),
    categorias: ler(CHAVES.categorias, []).map((nome) => ({ nome })),
    alertas: ler(CHAVES.alertasFechados, []),
  });
}
function apagarLegado() {
  Object.values(CHAVES).forEach((chave) => localStorage.removeItem(chave));
}

let appIniciado = false;

const estado = {
  pagina: "faturas",
  bancoAberto: null,
  mes: mesDeHoje(),
  filtroCategoria: null,
  modoCategorias: "mes", // ou "total" (ver gastosPorCategoria)
  filtroBanco: null,
  filtroCatBanco: null,
  categoriaGasto: null,
  editandoCategorias: false,
  editandoGasto: null, // id do lançamento aberto na ficha
  cartaoGasto: "",
  formaGasto: "avista",
  jurosGasto: false,
};

/* ================= Utilidades ================= */
const $ = (id) => document.getElementById(id);

function hojeISO() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}
function mesDeHoje() {
  return hojeISO().slice(0, 7);
}
function somarMes(mes, n) {
  const [ano, m] = mes.split("-").map(Number);
  const d = new Date(ano, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function diferencaMeses(de, ate) {
  const [a1, m1] = de.split("-").map(Number);
  const [a2, m2] = ate.split("-").map(Number);
  return (a2 - a1) * 12 + (m2 - m1);
}
function nomeMes(mes) {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(ano, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}
function soMes(mes) {
  return nomeMes(mes).split(" de ")[0];
}
function nomeMesCurto(mes) {
  const [ano, m] = mes.split("-").map(Number);
  const nome = new Date(ano, m - 1, 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  return `${nome[0].toUpperCase()}${nome.slice(1)}/${String(ano).slice(2)}`;
}
function capitalizar(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
function ultimosMeses(fim, n = MESES_NO_GRAFICO) {
  return Array.from({ length: n }, (_, i) => somarMes(fim, i - n + 1));
}
// Janela do gráfico de linha: termina no mês atual (ou no selecionado, se ele estiver fora da janela)
function mesesDoGrafico() {
  const hoje = mesDeHoje();
  if (estado.mes >= hoje) return ultimosMeses(estado.mes);
  const janela = ultimosMeses(hoje);
  return janela.includes(estado.mes) ? janela : ultimosMeses(estado.mes);
}
function formatarData(iso) {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}
// "1.234,56" ou "1234.56" -> 1234.56
function lerValor(texto) {
  let t = texto.trim().replace(/[R$\s]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}
function escapar(texto) {
  const div = document.createElement("div");
  div.textContent = texto ?? "";
  return div.innerHTML;
}
function somar(lista) {
  return lista.reduce((s, x) => s + x.valor, 0);
}
function agrupar(lista, chaveDe) {
  const mapa = new Map();
  lista.forEach((x) => {
    const k = chaveDe(x);
    mapa.set(k, (mapa.get(k) || 0) + x.valor);
  });
  return mapa;
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function novoId() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
}
const qtd = (x) => (x.quantidade == null ? 1 : Number(x.quantidade) || 0);
const arredondar = (v) => Math.round(v * 100) / 100;
const mesDoGasto = (g) => g.data.slice(0, 7);

// "Monster ", "monster" e "MONSTER" contam como o mesmo item
function chaveItem(texto) {
  return (texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}

function categorias() {
  const todas = [
    ...CATEGORIAS_PADRAO,
    ...categoriasSalvas.map((c) => c.nome),
    ...gastos.map((g) => g.categoria),
    ...parcelamentos.map((p) => p.categoria),
  ];
  return [...new Set(todas.filter(Boolean))];
}
const categoriaSalva = (nome) => categoriasSalvas.find((c) => c.nome === nome);
// As que aparecem para escolher no novo gasto
function categoriasDaFicha() {
  return categorias().filter((c) => !categoriaSalva(c)?.oculta || c === estado.categoriaGasto);
}
// Cor que lembra o assunto da categoria; null quando o nome não diz nada
function corPeloNome(cat) {
  const nome = chaveItem(cat);
  return CORES_POR_ASSUNTO.find(([, assunto]) => assunto.test(nome))?.[0] || null;
}
// Quase preto some no fundo do site: vira o preto com contorno claro
function corSegura(cor) {
  const n = parseInt(cor.slice(1), 16);
  return Math.max((n >> 16) & 255, (n >> 8) & 255, n & 255) < 60 ? PRETO : cor;
}
const corDefinida = (cat) => categoriaSalva(cat)?.cor || corPeloNome(cat);
function coresLivres() {
  const usadas = new Set(categorias().map(corDefinida));
  const livres = PALETA.filter((c) => !usadas.has(c));
  return livres.length ? livres : PALETA;
}
function corCategoria(cat) {
  const direta = corDefinida(cat);
  if (direta) return corSegura(direta);
  // As demais usam as cores da paleta que sobraram, na ordem em que foram criadas
  const cores = coresLivres();
  return cores[Math.max(categorias().filter((c) => !corDefinida(c)).indexOf(cat), 0) % cores.length];
}
function bancoPorId(id) {
  return BANCOS.find((b) => b.id === id) || SEM_CARTAO;
}

function mostrarToast(texto) {
  const toast = $("toast");
  toast.textContent = texto;
  toast.classList.add("show");
  clearTimeout(mostrarToast.t);
  mostrarToast.t = setTimeout(() => toast.classList.remove("show"), 2400);
}

/* ================= Faturas (compras no cartão + parcelamentos) ================= */
function parcelaNoMes(p, mes) {
  const n = diferencaMeses(p.mesInicio, mes);
  if (n < 0) return null;
  if (p.parcelas && n >= p.parcelas) return null;
  return n + 1;
}

function itensDaFatura(mes, bancoId) {
  // Compra à vista cai na fatura do mês dela; parcelada, uma parcela por mês a partir do mês da compra
  const compras = gastos
    .filter((g) => g.banco && (!bancoId || g.banco === bancoId))
    .map((g) => {
      const n = g.parcelas > 1 ? g.parcelas : 1;
      const k = diferencaMeses(mesDoGasto(g), mes);
      if (k < 0 || k >= n) return null;
      if (n === 1) return { ...g, tipo: "compra" };
      return {
        ...g,
        valor: g.valorParcela,
        tipo: k === 0 ? "compra" : "parcela",
        numero: k + 1,
        totalParcelas: n,
        quantidade: k === 0 ? qtd(g) : 0, // só conta a quantidade na primeira fatura
      };
    })
    .filter(Boolean);
  const parcelas = parcelamentos
    .filter((p) => !bancoId || p.banco === bancoId)
    .map((p) => {
      const numero = parcelaNoMes(p, mes);
      if (!numero) return null;
      return {
        id: p.id, banco: p.banco, categoria: p.categoria, descricao: p.descricao,
        valor: p.valor, quantidade: 1, tipo: "parcela", numero, totalParcelas: p.parcelas,
      };
    })
    .filter(Boolean);
  return [...compras, ...parcelas];
}

function totalDaFatura(mes, bancoId) {
  return somar(itensDaFatura(mes, bancoId));
}
function totalParcelasNoMes(mes, bancoId) {
  return somar(itensDaFatura(mes, bancoId).filter((i) => i.tipo === "parcela"));
}

/* ================= Gráficos (ECharts) ================= */
const graficos = {};
const aoCriarGrafico = {};
function grafico(id) {
  if (!graficos[id]) {
    graficos[id] = echarts.init($(id), null, { renderer: "canvas" });
    aoCriarGrafico[id]?.(graficos[id]);
  }
  return graficos[id];
}

const TOOLTIP = {
  backgroundColor: "rgba(12, 12, 18, 0.92)",
  borderColor: "rgba(255,255,255,0.12)",
  borderWidth: 1,
  padding: [10, 14],
  textStyle: { color: "#f2f3f7", fontFamily: "Inter", fontSize: 13 },
  extraCssText: "border-radius:12px; backdrop-filter:blur(10px); box-shadow:0 10px 40px rgba(0,0,0,.6);",
};

const contorno = (cor) => (cor === PRETO ? { borderColor: "rgba(255,255,255,0.6)", borderWidth: 1.5 } : {});
function corGradiente(cor) {
  if (cor === PRETO) return cor;
  return new echarts.graphic.LinearGradient(0, 0, 1, 1, [
    { offset: 0, color: cor },
    { offset: 1, color: hexA(cor, 0.55) },
  ]);
}

function opcaoPizza(fatias, total, filtro, rotuloTotal = "total do mês") {
  const vazio = fatias.length === 0;
  const selecionada = filtro ? fatias.find((f) => f.chave === filtro) : null;
  return {
    backgroundColor: "transparent",
    animationDuration: 900,
    animationEasing: "cubicOut",
    tooltip: vazio
      ? { show: false }
      : {
          ...TOOLTIP,
          trigger: "item",
          formatter: (p) => `${p.marker}${escapar(p.name)}<br><b style="font-size:15px">${moeda.format(p.value)}</b> · ${p.percent}%`,
        },
    graphic: [
      {
        type: "text", left: "center", top: "41%",
        style: {
          text: moeda.format(filtro ? selecionada?.valor || 0 : total),
          fill: "#fff", font: "700 19px 'Space Grotesk', Inter, sans-serif", textAlign: "center",
        },
      },
      {
        type: "text", left: "center", top: "54%",
        style: {
          text: vazio || (filtro && !selecionada) ? "sem lançamentos" : selecionada ? selecionada.nome : rotuloTotal,
          fill: "#8a8fa3", font: "500 12px Inter, sans-serif", textAlign: "center",
        },
      },
    ],
    series: [
      {
        type: "pie",
        radius: ["62%", "86%"],
        padAngle: vazio ? 0 : 3,
        minAngle: 4,
        label: { show: false },
        labelLine: { show: false },
        silent: vazio,
        itemStyle: { borderRadius: 8 },
        emphasis: { scale: true, scaleSize: 7 },
        data: vazio
          ? [{ name: "", value: 1, itemStyle: { color: "rgba(255,255,255,0.06)" } }]
          : fatias.map((f) => ({
              name: f.nome,
              value: Math.round(f.valor * 100) / 100,
              chave: f.chave,
              itemStyle: {
                color: corGradiente(f.cor),
                shadowBlur: 18,
                shadowColor: hexA(f.cor, 0.55),
                opacity: filtro && filtro !== f.chave ? 0.2 : 1,
                ...contorno(f.cor),
              },
            })),
      },
    ],
  };
}

// Pizza "rosa" (raio proporcional ao valor) para os itens/subcategorias
function opcaoItens(itens) {
  const vazio = itens.length === 0;
  return {
    backgroundColor: "transparent",
    animationDuration: 900,
    animationEasing: "cubicOut",
    tooltip: vazio
      ? { show: false }
      : {
          ...TOOLTIP,
          trigger: "item",
          formatter: (p) =>
            `${p.marker}<b>${escapar(p.name)}</b><br>${moeda.format(p.value)} · ${p.percent}%<br><span style="color:#8a8fa3">${p.data.qtd} ${p.data.qtd === 1 ? "compra" : "compras"} · ${escapar(p.data.categoria)}</span>`,
        },
    graphic: vazio
      ? [{ type: "text", left: "center", top: "middle", style: { text: "Nenhum item neste mês", fill: "#8a8fa3", font: "500 13px Inter", textAlign: "center" } }]
      : [],
    series: vazio
      ? []
      : [
          {
            type: "pie",
            radius: ["40%", "66%"],
            minAngle: 6,
            avoidLabelOverlap: true,
            center: ["50%", "52%"],
            padAngle: 2,
            itemStyle: { borderRadius: 6 },
            label: {
              color: "#d6d8e3",
              fontFamily: "Inter",
              fontSize: 12,
              formatter: (p) => `{n|${p.name}}\n{v|${moeda.format(p.value)}}`,
              rich: {
                n: { color: "#f2f3f7", fontWeight: 600, fontSize: 12, lineHeight: 16 },
                v: { color: "#8a8fa3", fontSize: 11, fontFamily: "Space Grotesk" },
              },
            },
            labelLine: { length: 10, length2: 12, smooth: true, lineStyle: { color: "rgba(255,255,255,0.25)" } },
            emphasis: { scale: true, scaleSize: 6 },
            data: itens.map((it) => ({
              name: it.nome,
              value: Math.round(it.valor * 100) / 100,
              qtd: it.qtd,
              categoria: it.categoria,
              itemStyle: { color: corGradiente(it.cor), shadowBlur: 16, shadowColor: hexA(it.cor, 0.5), ...contorno(it.cor) },
            })),
          },
        ],
  };
}

function opcaoLinha(meses, mesSelecionado, series) {
  const rotulos = meses.map(nomeMesCurto);
  const iSel = meses.indexOf(mesSelecionado);
  const arred = (v) => (v == null ? null : Math.round(v * 100) / 100);
  return {
    backgroundColor: "transparent",
    animationDuration: 1000,
    animationEasing: "cubicOut",
    grid: { left: 8, right: 30, top: 24, bottom: 8, containLabel: true },
    tooltip: {
      ...TOOLTIP,
      trigger: "axis",
      axisPointer: { type: "line", lineStyle: { color: "rgba(255,255,255,0.25)", type: "dashed" } },
      valueFormatter: (v) => (v == null ? "—" : moeda.format(v)),
    },
    xAxis: {
      type: "category",
      data: rotulos,
      boundaryGap: false,
      axisLine: { lineStyle: { color: "rgba(255,255,255,0.12)" } },
      axisTick: { show: false },
      axisLabel: {
        color: "#8a8fa3",
        fontFamily: "Inter",
        margin: 14,
        formatter: (v, i) => (i === iSel ? `{sel|${v}}` : v),
        rich: { sel: { color: "#fff", fontWeight: 700, fontFamily: "Inter" } },
      },
    },
    yAxis: {
      type: "value",
      splitNumber: 4,
      axisLabel: {
        color: "#6b7085",
        fontFamily: "Inter",
        formatter: (v) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k` : `R$ ${v}`),
      },
      splitLine: { lineStyle: { color: "rgba(255,255,255,0.05)", type: "dashed" } },
    },
    series: series.length
      ? series.map((s, idx) => ({
          name: s.nome,
          type: "line",
          smooth: 0.35,
          smoothMonotone: "x",
          symbol: "circle",
          symbolSize: (v, p) => (p.dataIndex === iSel ? 11 : 7),
          connectNulls: false,
          data: s.valores.map(arred),
          lineStyle: { width: 3, color: s.cor, type: s.tracejado ? "dashed" : "solid", shadowBlur: 14, shadowColor: hexA(s.cor, 0.7) },
          itemStyle: { color: s.cor, borderColor: "#000", borderWidth: 2 },
          areaStyle: s.tracejado
            ? { color: hexA(s.cor, 0.05) }
            : {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: hexA(s.cor, series.length > 1 ? 0.18 : 0.35) },
                  { offset: 1, color: hexA(s.cor, 0) },
                ]),
              },
          emphasis: { focus: "series" },
          markLine:
            idx === 0 && iSel >= 0
              ? {
                  silent: true, symbol: "none", label: { show: false },
                  lineStyle: { color: "rgba(255,255,255,0.22)", type: "dashed", width: 1 },
                  data: [{ xAxis: rotulos[iSel] }],
                }
              : undefined,
        }))
      : [{ type: "line", data: meses.map(() => 0), lineStyle: { color: "rgba(255,255,255,0.15)", type: "dashed" }, symbol: "none" }],
  };
}

// Clique em qualquer ponto da área do gráfico de linha -> seleciona aquele mês
function cliqueNoMes(chart, mesesAtuais) {
  chart.getZr().on("click", (e) => {
    const ponto = [e.offsetX, e.offsetY];
    if (!chart.containPixel("grid", ponto)) return;
    const idx = Math.round(chart.convertFromPixel({ xAxisIndex: 0 }, ponto[0]));
    const meses = mesesAtuais();
    if (idx >= 0 && idx < meses.length) mudarMes(meses[idx]);
  });
}

function renderLegenda(el, fatias, total, filtro) {
  el.innerHTML = fatias
    .map((f) => {
      const pct = total ? Math.round((f.valor / total) * 100) : 0;
      const classe = filtro === f.chave ? "ativo" : filtro ? "apagado" : "";
      return `<button class="leg-item ${classe}" data-chave="${escapar(f.chave)}" type="button">
        <span class="leg-dot" style="color:${f.cor}"></span>
        <span>${escapar(f.nome)}</span>
        <span class="leg-valor">${moeda.format(f.valor)}</span>
        <span class="leg-pct">${pct}%</span>
      </button>`;
    })
    .join("");
}

function fatiasPorCategoria(itens) {
  const porCategoria = agrupar(itens, (x) => x.categoria);
  return [...porCategoria]
    .map(([c, v]) => ({ chave: c, nome: c, valor: v, cor: corCategoria(c) }))
    .sort((a, b) => b.valor - a.valor);
}

// Agrupa por item (descrição): nome, quantidade e valor
function agruparItens(itens) {
  const mapa = new Map();
  itens.forEach((x) => {
    const k = chaveItem(x.descricao || x.categoria);
    const atual = mapa.get(k) || { chave: k, nome: x.descricao || x.categoria, categoria: x.categoria, qtd: 0, valor: 0, parcela: null };
    atual.qtd += qtd(x);
    atual.valor += x.valor;
    if (x.totalParcelas) atual.parcela = `parcela ${x.numero}/${x.totalParcelas}`;
    else if (x.tipo === "parcela") atual.parcela = "fixo mensal";
    mapa.set(k, atual);
  });
  return mapa;
}

/* ================= Alertas ================= */
function alertasPorValor(tipo, atuais, anteriores, grupoDe, nomeDoGrupo, verbo) {
  const mesAnt = somarMes(estado.mes, -1);
  const agora = agrupar(atuais, grupoDe);
  const antes = agrupar(anteriores, grupoDe);
  const lista = [];
  agora.forEach((valor, grupo) => {
    const v0 = antes.get(grupo) || 0;
    if (v0 > 0 && valor - v0 >= 0.01) {
      const pct = ((valor - v0) / v0) * 100;
      lista.push({
        chave: `${tipo}|${estado.mes}|${grupo}|${valor.toFixed(2)}`,
        peso: valor - v0,
        titulo: `${nomeDoGrupo(grupo)}: ${moeda.format(valor - v0)} a mais que em ${soMes(mesAnt)} (+${pct.toFixed(0)}%)`,
        texto: `${verbo} ${moeda.format(valor)} em ${nomeMes(estado.mes)}, contra ${moeda.format(v0)} no mês anterior. Vale dar uma estudada nesse gasto ou segurar um pouco até o fim do mês.`,
      });
    }
  });
  return lista;
}

function alertasPorItem(tipo, atuais, anteriores) {
  const mesAnt = somarMes(estado.mes, -1);
  const agora = agruparItens(atuais.filter((x) => x.tipo !== "parcela"));
  const antes = agruparItens(anteriores.filter((x) => x.tipo !== "parcela"));
  const lista = [];
  agora.forEach((it, k) => {
    const a = antes.get(k);
    if (a && a.qtd > 0 && it.qtd > a.qtd) {
      lista.push({
        chave: `${tipo}-item|${estado.mes}|${k}|${it.qtd}`,
        peso: it.valor - a.valor,
        titulo: `${it.nome}: ${it.qtd} compras em ${soMes(estado.mes)}, contra ${a.qtd} em ${soMes(mesAnt)}`,
        texto: `Você comprou ${it.qtd - a.qtd} a mais que no mês passado e já gastou ${moeda.format(it.valor)} com ${it.nome} (antes: ${moeda.format(a.valor)}). Esse mês tu comprou um pouco a mais — vale segurar.`,
      });
    }
  });
  return lista;
}

function renderAlertas(el, alertas) {
  const visiveis = alertas.filter((a) => !alertasFechados.includes(a.chave)).sort((a, b) => b.peso - a.peso);
  const assinatura = visiveis.map((a) => a.chave).join(";");
  if (el.dataset.assinatura === assinatura) return;
  el.dataset.assinatura = assinatura;
  el.innerHTML = visiveis
    .map(
      (a) => `<div class="alerta" role="alert">
        <div class="alerta-icone">!</div>
        <div class="alerta-texto">
          <strong>${escapar(a.titulo)}</strong>
          <span>${escapar(a.texto)}</span>
        </div>
        <button class="alerta-fechar" type="button" data-chave="${escapar(a.chave)}" aria-label="Fechar alerta">✕</button>
      </div>`
    )
    .join("");
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest(".alerta-fechar");
  if (!btn) return;
  alertasFechados.push(btn.dataset.chave);
  Nuvem.salvar();
  btn.closest(".alerta").remove();
});

/* ================= Variação ================= */
function textoVariacao(atual, anterior) {
  if (!anterior) return { texto: "—", classe: "", sub: "sem valor no mês anterior" };
  const pct = ((atual - anterior) / anterior) * 100;
  return {
    texto: `${pct > 0 ? "+" : ""}${pct.toFixed(0)}%`,
    classe: pct > 0 ? "sobe" : pct < 0 ? "desce" : "",
    sub: `${pct > 0 ? "a mais" : pct < 0 ? "a menos" : "igual"} que ${moeda.format(anterior)}`,
  };
}

/* ================= Seletores (chips e bancos) ================= */
function renderChips() {
  const editando = estado.editandoCategorias;
  $("chips-gasto").classList.toggle("editando", editando);
  $("chips-gasto").innerHTML =
    categoriasDaFicha()
      .map(
        (c) => `<button type="button" class="chip ${!editando && c === estado.categoriaGasto ? "ativo" : ""}" data-cat="${escapar(c)}" style="--c:${corCategoria(c)}">
          <span class="chip-dot"></span>${escapar(c)}${editando ? ICONE_LAPIS : ""}</button>`
      )
      .join("") +
    (editando
      ? `<button type="button" class="chip chip-nova" data-acao="pronto">Pronto</button>`
      : `<button type="button" class="chip chip-nova" data-acao="nova">+ Nova</button>
         <button type="button" class="chip chip-nova" data-acao="editar">${ICONE_LAPIS}Editar</button>`);
}
const ICONE_LAPIS = `<svg class="lapis" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19z"/></svg>`;

$("chips-gasto").onclick = (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  $("chips-gasto").classList.remove("invalido");
  const { acao, cat } = chip.dataset;
  if (acao === "nova") return abrirEditorCategoria(null);
  if (acao) {
    estado.editandoCategorias = acao === "editar";
    fecharEditorCategoria();
    return renderChips();
  }
  if (estado.editandoCategorias) return abrirEditorCategoria(cat);
  estado.categoriaGasto = cat;
  renderChips();
};

/* ---------- Criar, trocar a cor e excluir categoria ---------- */
let editorCategoria = null; // { nome: categoria aberta (null = nova), mexeuNaCor }
function mostrarCorNoEditor(cor) {
  $("cat-cor").value = cor;
  $("editor-categoria").style.setProperty("--c", corSegura(cor));
}
function abrirEditorCategoria(nome) {
  editorCategoria = { nome, mexeuNaCor: false };
  $("editor-categoria").hidden = false;
  $("cat-titulo").textContent = nome ? `Cor de ${nome}` : "Nova categoria";
  $("cat-campo-nome").hidden = !!nome;
  $("cat-excluir").hidden = !nome;
  $("cat-nome").value = "";
  $("cat-nome").classList.remove("invalido");
  mostrarCorNoEditor(nome ? corCategoria(nome) : coresLivres()[0]);
  if (!nome) $("cat-nome").focus();
}
function fecharEditorCategoria() {
  editorCategoria = null;
  $("editor-categoria").hidden = true;
}
function guardarCategoria(nome, mudancas) {
  const salva = categoriaSalva(nome);
  if (salva) Object.assign(salva, mudancas);
  else categoriasSalvas.push({ nome, criadaEm: Date.now(), ...mudancas });
}
function salvarEditorCategoria() {
  const { nome, mexeuNaCor } = editorCategoria;
  const cor = $("cat-cor").value;
  if (nome) {
    if (mexeuNaCor) guardarCategoria(nome, { cor });
  } else {
    const digitado = $("cat-nome").value.trim();
    if (!digitado) {
      $("cat-nome").classList.add("invalido");
      return $("cat-nome").focus();
    }
    const existente = categorias().find((c) => chaveItem(c) === chaveItem(digitado));
    // Se já existe, volta a aparecer e só troca a cor se você escolheu uma
    if (!existente) guardarCategoria(digitado, { cor });
    else if (mexeuNaCor || categoriaSalva(existente)?.oculta) guardarCategoria(existente, { oculta: false, ...(mexeuNaCor ? { cor } : {}) });
    estado.categoriaGasto = existente || digitado;
  }
  Nuvem.salvar();
  fecharEditorCategoria();
  render();
  mostrarToast(nome ? "Cor alterada." : "Categoria criada.");
}
function excluirCategoria() {
  const { nome } = editorCategoria;
  const usos = [...gastos, ...parcelamentos].filter((x) => x.categoria === nome).length;
  const aviso = usos
    ? `\n\n${usos === 1 ? "O lançamento que já está nela continua" : `Os ${usos} lançamentos que já estão nela continuam`} nas faturas e nos gráficos. Ela só sai da ficha de novo gasto.`
    : "";
  if (!confirm(`Excluir a categoria ${nome}?${aviso}`)) return;
  // As que vêm com o site ou já têm lançamentos ficam só escondidas; as outras somem de vez
  if (usos || CATEGORIAS_PADRAO.includes(nome)) guardarCategoria(nome, { oculta: true });
  else categoriasSalvas = categoriasSalvas.filter((c) => c.nome !== nome);
  if (estado.categoriaGasto === nome) estado.categoriaGasto = null;
  Nuvem.salvar();
  fecharEditorCategoria();
  render();
  mostrarToast("Categoria excluída.");
}
$("cat-cor").oninput = (e) => {
  editorCategoria.mexeuNaCor = true;
  mostrarCorNoEditor(e.target.value);
};
$("cat-nome").oninput = (e) => {
  e.target.classList.remove("invalido");
  // Enquanto você não escolhe a cor, sugere uma que combine com o nome
  if (!editorCategoria.mexeuNaCor) mostrarCorNoEditor(corPeloNome(e.target.value) || coresLivres()[0]);
};
$("editor-categoria").onkeydown = (e) => {
  if (e.key === "Enter" && e.target.tagName === "INPUT") {
    e.preventDefault(); // não pode cadastrar o gasto junto
    if (e.target.id === "cat-nome") salvarEditorCategoria();
  }
  if (e.key === "Escape") fecharEditorCategoria();
};
$("cat-salvar").onclick = salvarEditorCategoria;
$("cat-cancelar").onclick = fecharEditorCategoria;
$("cat-excluir").onclick = excluirCategoria;

function renderSegBancos(container, opcoes, selecionado) {
  container.innerHTML = opcoes
    .map(
      (b) => `<button type="button" class="seg-banco ${selecionado === b.id ? "ativo" : ""}" data-banco="${b.id}" style="--c:${b.cor}">
        <span class="chip-dot"></span>${b.nome}</button>`
    )
    .join("");
}

function botoesDoItem(id, nome, podeExcluir = true) {
  return `<span class="item-acoes">
    <button class="btn-editar" type="button" data-id="${id}" aria-label="Editar ${nome}" title="Editar">${ICONE_LAPIS}</button>
    ${podeExcluir ? `<button class="btn-excluir" type="button" data-id="${id}" aria-label="Excluir ${nome}" title="Excluir"><svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>` : `<span class="sem-excluir"></span>`}
  </span>`;
}

/* ================= Gastos por categoria (dentro de Faturas) ================= */
// Faturas antigas lançadas num valor só: contam na fatura, mas não dizem com o que foi gasto
const SEM_DETALHE = "antes do app";

// Gastos do mês + o que é cobrado todo mês (assinaturas, contas fixas)
// modo "mes": o que foi comprado no mês, pelo valor inteiro
// modo "total": tudo o que pesa no mês, com as parcelas de compras antigas (cada uma pelo valor da parcela)
function gastosPorCategoria(mes, bancoId, modo = "mes") {
  if (modo === "total") {
    const semCartao = gastos.filter((g) => !g.banco && mesDoGasto(g) === mes);
    const daFatura = itensDaFatura(mes)
      .filter((i) => chaveItem(i.categoria) !== SEM_DETALHE)
      .map((i) => (i.data ? i : { ...i, data: `${mes}-01`, parcelas: null, fixo: true }));
    return [...semCartao, ...daFatura].filter((g) => !bancoId || g.banco === bancoId);
  }
  const fixos = parcelamentos
    .filter((p) => parcelaNoMes(p, mes) && chaveItem(p.categoria) !== SEM_DETALHE)
    .map((p) => ({ ...p, quantidade: 1, data: `${mes}-01`, parcelas: null, fixo: true }));
  return [...gastos.filter((g) => mesDoGasto(g) === mes), ...fixos].filter((g) => !bancoId || g.banco === bancoId);
}

// Banco e categoria escolhidos valem para os dois pares de gráficos; as etiquetas aparecem nos dois
function renderFiltros() {
  const etiqueta = (tipo, nome, cor) =>
    `<span class="filtro-chip" style="border-color:${cor}">${escapar(nome)} <button type="button" data-filtro="${tipo}" aria-label="Limpar filtro ${escapar(nome)}">✕</button></span>`;
  const banco = estado.filtroBanco && bancoPorId(estado.filtroBanco);
  const html =
    (banco ? etiqueta("banco", banco.nome, banco.cor) : "") +
    (estado.filtroCategoria ? etiqueta("categoria", estado.filtroCategoria, corVisivel(corCategoria(estado.filtroCategoria))) : "");
  ["faturas", "categorias"].forEach((id) => {
    $(`filtro-${id}`).innerHTML = html;
    $(`filtro-${id}`).hidden = !html;
    $(`hint-linha-${id}`).hidden = !!html;
  });
}

function renderGastos() {
  const modo = estado.modoCategorias;
  const doMes = gastosPorCategoria(estado.mes, estado.filtroBanco, modo);
  document.querySelectorAll("#modo-categorias button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.modo === modo));
  const total = somar(doMes);
  const fatias = fatiasPorCategoria(doMes);

  // Pizza + legenda
  grafico("pizza-categorias").setOption(opcaoPizza(fatias, total, estado.filtroCategoria, modo === "total" ? "total com parcelas" : "gasto no mês"), true);
  renderLegenda($("legenda-categorias"), fatias, total, estado.filtroCategoria);

  // Linha
  const meses = mesesDoGrafico();
  const porMes = meses.map((m) => gastosPorCategoria(m, estado.filtroBanco, modo));
  const cats = estado.filtroCategoria
    ? [estado.filtroCategoria]
    : categorias().filter((c) => porMes.some((lista) => lista.some((g) => g.categoria === c)));
  const series = cats.map((c) => ({
    nome: c,
    cor: corVisivel(corCategoria(c)),
    valores: porMes.map((lista) => somar(lista.filter((g) => g.categoria === c))),
  }));
  grafico("linha-categorias").setOption(opcaoLinha(meses, estado.mes, series), true);

  renderFiltros();

  // Lista
  const lista = doMes
    .filter((g) => !estado.filtroCategoria || g.categoria === estado.filtroCategoria)
    .sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm - a.criadoEm);
  $("lista-gastos-titulo").textContent =
    `Gastos de ${soMes(estado.mes)}` +
    (estado.filtroBanco ? ` · ${bancoPorId(estado.filtroBanco).nome}` : "") +
    (estado.filtroCategoria ? ` · ${estado.filtroCategoria}` : "");
  $("lista-gastos").innerHTML = lista
    .map((g) => {
      const cor = corCategoria(g.categoria);
      const banco = bancoPorId(g.banco || "");
      const q = qtd(g);
      return `<li class="item">
        <div class="item-icone" style="--c:${cor}">${escapar(g.categoria.charAt(0).toUpperCase())}</div>
        <div class="item-info">
          <div class="item-titulo">${q > 1 ? `${q}× ` : ""}${escapar(g.descricao || g.categoria)}</div>
          <div class="item-meta">
            <span class="tag" style="--c:${cor}">${escapar(g.categoria)}</span>
            <span class="tag" style="--c:${banco.cor}">${banco.nome}</span>
            ${g.parcelas > 1 ? `<span class="tag" style="--c:${g.juros ? "#ff3b5c" : "#8b5cf6"}">${g.parcelas}× ${moeda.format(g.valorParcela)}${g.juros ? " c/ juros" : ""}</span>` : ""}
            ${g.fixo ? "todo mês" : g.totalParcelas ? `parcela ${g.numero} de ${g.totalParcelas}` : formatarData(g.data)}
          </div>
        </div>
        <div class="item-valor">${moeda.format(g.valor)}</div>
        ${botoesDoItem(g.id, "gasto", !g.fixo && !(g.numero > 1)) /* excluir um fixo ou parcela tiraria de todos os meses: isso fica na lista de ativos */}
      </li>`;
    })
    .join("");
  $("vazio-gastos").hidden = lista.length > 0;

  // Formulário
  renderChips();
  renderSegBancos($("seg-cartao-gasto"), [SEM_CARTAO, ...BANCOS], estado.cartaoGasto);
  const nomes = new Map();
  gastos.forEach((g) => g.descricao && nomes.set(chaveItem(g.descricao), g.descricao));
  $("itens-conhecidos").innerHTML = [...nomes.values()].map((n) => `<option value="${escapar(n)}">`).join("");
}

function alternarFiltroCategoria(cat) {
  estado.filtroCategoria = estado.filtroCategoria === cat ? null : cat;
  renderFaturas();
}

/* ================= Página: Faturas ================= */
function renderFaturas() {
  const mesAnt = somarMes(estado.mes, -1);
  const doMes = itensDaFatura(estado.mes);
  const doAnterior = itensDaFatura(mesAnt);
  // Nos gráficos, só a categoria escolhida embaixo; os cartões do topo mostram sempre a fatura inteira
  const daCategoria = (itens) => itens.filter((i) => !estado.filtroCategoria || i.categoria === estado.filtroCategoria);
  const noGrafico = daCategoria(doMes);
  const total = somar(noGrafico);

  // Cartões dos bancos (clicar abre a página do banco)
  $("bancos-cards").innerHTML = BANCOS.map((b) => {
    const itens = doMes.filter((i) => i.banco === b.id);
    const valor = somar(itens);
    const antes = somar(doAnterior.filter((i) => i.banco === b.id));
    let variacao = "sem fatura no mês anterior";
    if (antes) {
      const pct = ((valor - antes) / antes) * 100;
      variacao = `${pct > 0 ? "▲ +" : "▼ "}${pct.toFixed(0)}% vs. ${moeda.format(antes)}`;
    }
    const nParc = itens.filter((i) => i.tipo === "parcela").length;
    const nComp = itens.length - nParc;
    return `<a href="#/banco/${b.id}" class="banco-card banco-${b.id}" style="--c:${b.cor};--c2:${b.cor2}">
      <span class="banco-chip-card"></span>
      <span class="banco-topo"><span class="banco-logo">${b.letra}</span>${b.nome}</span>
      <span class="banco-valor">${moeda.format(valor)}</span>
      <span class="banco-var ${antes ? "" : "so-tela-larga"}">${variacao}</span>
      <span class="banco-abrir">${nComp} ${nComp === 1 ? "compra" : "compras"} · ${nParc} ${nParc === 1 ? "parcela" : "parcelas"} — ver detalhes
        <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg></span>
    </a>`;
  }).join("");

  // Pizza + legenda
  const porBanco = agrupar(noGrafico, (i) => i.banco);
  const fatias = BANCOS.filter((b) => porBanco.get(b.id)).map((b) => ({ chave: b.id, nome: b.nome, valor: porBanco.get(b.id), cor: b.cor }));
  grafico("pizza-faturas").setOption(opcaoPizza(fatias, total, estado.filtroBanco, estado.filtroCategoria ? "nas faturas do mês" : undefined), true);
  renderLegenda($("legenda-faturas"), fatias, total, estado.filtroBanco);

  // Linha
  const meses = mesesDoGrafico();
  const todas = BANCOS.map((b) => ({ id: b.id, nome: b.nome, cor: b.cor, valores: meses.map((m) => somar(daCategoria(itensDaFatura(m, b.id)))) }));
  const series = todas.filter((s) => (estado.filtroBanco ? s.id === estado.filtroBanco : s.valores.some((v) => v > 0)));
  grafico("linha-faturas").setOption(opcaoLinha(meses, estado.mes, series), true);

  // Lista de parcelamentos
  // Compras parceladas no cartão entram aqui também, para não sumirem nos meses seguintes
  const comprasParceladas = gastos
    .filter((g) => g.banco && g.parcelas > 1)
    .map((g) => ({ ...g, valor: g.valorParcela, mesInicio: mesDoGasto(g) }));
  const ativos = [...parcelamentos, ...comprasParceladas]
    .filter((p) => !p.parcelas || diferencaMeses(p.mesInicio, estado.mes) < p.parcelas)
    .sort((a, b) => a.banco.localeCompare(b.banco) || b.valor - a.valor);
  $("lista-parcelas").innerHTML = ativos
    .map((p) => {
      const b = bancoPorId(p.banco);
      const n = parcelaNoMes(p, estado.mes);
      let detalhe;
      let progresso = "";
      let restante = "";
      if (p.parcelas) {
        const pagas = Math.max(0, Math.min(p.parcelas, diferencaMeses(p.mesInicio, estado.mes) + 1));
        const faltam = p.parcelas - pagas;
        const fim = somarMes(p.mesInicio, p.parcelas - 1);
        detalhe = n
          ? `parcela ${n} de ${p.parcelas} · termina em ${nomeMesCurto(fim)}`
          : `começa em ${nomeMesCurto(p.mesInicio)} · ${p.parcelas} parcelas`;
        progresso = `<div class="progresso" style="--c:${b.cor}"><span style="width:${(pagas / p.parcelas) * 100}%"></span></div>`;
        restante = `<small>${faltam ? `faltam ${moeda.format(faltam * p.valor)}` : "última parcela"}</small>`;
      } else {
        detalhe = n ? `fixo mensal desde ${nomeMesCurto(p.mesInicio)}` : `fixo mensal a partir de ${nomeMesCurto(p.mesInicio)}`;
      }
      return `<li class="item parcela">
        <div class="item-icone" style="--c:${b.cor}">${b.letra}</div>
        <div class="item-info">
          <div class="item-titulo">${escapar(p.descricao)}</div>
          <div class="item-meta">
            <span class="tag" style="--c:${b.cor}">${b.nome}</span>
            <span class="tag" style="--c:${corCategoria(p.categoria)}">${escapar(p.categoria)}</span>
            ${detalhe}
          </div>
          ${progresso}
        </div>
        <div class="item-valor">${moeda.format(p.valor)}<small>por mês</small>${restante}</div>
        ${botoesDoItem(p.id, "parcelamento")}
      </li>`;
    })
    .join("");
  $("vazio-parcelas").hidden = ativos.length > 0;
  const totalParc = somar(ativos.filter((p) => parcelaNoMes(p, estado.mes)));
  $("parcelas-total").textContent = totalParc ? `${moeda.format(totalParc)} em ${soMes(estado.mes)}` : "";

  // Alertas: bancos, categorias e itens que subiram
  const gastosDoMes = gastos.filter((g) => mesDoGasto(g) === estado.mes);
  const gastosDoAnterior = gastos.filter((g) => mesDoGasto(g) === mesAnt);
  renderAlertas($("alertas-faturas"), [
    ...alertasPorValor("fatura", doMes, doAnterior, (i) => i.banco, (id) => `Fatura ${bancoPorId(id).nome}`, "A fatura ficou em"),
    ...alertasPorValor("gasto", gastosPorCategoria(estado.mes), gastosPorCategoria(mesAnt), (g) => g.categoria, (c) => c, "Você gastou"),
    ...alertasPorItem("gasto", gastosDoMes, gastosDoAnterior),
  ]);

  renderGastos();
}

function alternarFiltroBanco(id) {
  estado.filtroBanco = estado.filtroBanco === id ? null : id;
  renderFaturas();
}

/* ================= Página: Banco ================= */
function renderBanco() {
  const b = bancoPorId(estado.bancoAberto);
  const mesAnt = somarMes(estado.mes, -1);
  const itens = itensDaFatura(estado.mes, b.id);
  const anteriores = itensDaFatura(mesAnt, b.id);
  const total = somar(itens);
  const compras = itens.filter((i) => i.tipo === "compra");
  const parcelas = itens.filter((i) => i.tipo === "parcela");
  const v = textoVariacao(total, somar(anteriores));

  $("titulo-pagina").textContent = b.nome;
  $("sub-pagina").textContent = "Tudo o que entrou nesta fatura";

  // Destaque
  const hero = $("banco-hero");
  hero.className = `banco-hero banco-${b.id}`;
  hero.style.setProperty("--c", b.cor);
  hero.style.setProperty("--c2", b.cor2);
  hero.innerHTML = `
    <div class="hero-principal">
      <span class="banco-topo"><span class="banco-logo">${b.letra}</span>${b.nome}</span>
      <span class="banco-label">Fatura de ${nomeMes(estado.mes)}</span>
      <div class="banco-valor">${moeda.format(total)}</div>
    </div>
    <div class="hero-mini"><span>Compras</span><strong>${moeda.format(somar(compras))}</strong></div>
    <div class="hero-mini"><span>Parcelas e fixos</span><strong>${moeda.format(somar(parcelas))}</strong></div>
    <div class="hero-mini"><span>Vs. ${soMes(mesAnt)}</span><strong class="${v.classe}">${v.texto}</strong></div>`;

  // Pizza por categoria
  const fatias = fatiasPorCategoria(itens);
  if (estado.filtroCatBanco && !fatias.some((f) => f.chave === estado.filtroCatBanco)) estado.filtroCatBanco = null;
  grafico("pizza-banco").setOption(opcaoPizza(fatias, total, estado.filtroCatBanco, "total da fatura"), true);
  renderLegenda($("legenda-banco"), fatias, total, estado.filtroCatBanco);

  // Itens (subcategorias) da categoria escolhida, ou de todas
  const filtrados = estado.filtroCatBanco ? itens.filter((i) => i.categoria === estado.filtroCatBanco) : itens;
  const grupos = [...agruparItens(filtrados).values()].sort((a, b2) => b2.valor - a.valor);
  const corBase = estado.filtroCatBanco ? corCategoria(estado.filtroCatBanco) : null;
  grafico("itens-banco").setOption(opcaoItens(grupos.map((g) => ({ ...g, cor: corCategoria(g.categoria) }))), true);
  $("itens-banco-titulo").textContent = estado.filtroCatBanco ? `Itens de ${estado.filtroCatBanco}` : "Todos os itens";
  const chip = $("filtro-banco");
  chip.hidden = !estado.filtroCatBanco;
  if (estado.filtroCatBanco) {
    chip.style.borderColor = corVisivel(corBase);
    chip.innerHTML = `${escapar(estado.filtroCatBanco)} <button type="button" aria-label="Ver todas as categorias">✕</button>`;
  }

  // Linha: meses passados + parcelas futuras já comprometidas
  const passados = mesesDoGrafico();
  const ultimo = passados[passados.length - 1];
  const futuros = Array.from({ length: MESES_FUTUROS }, (_, i) => somarMes(ultimo, i + 1));
  const meses = [...passados, ...futuros];
  grafico("linha-banco").setOption(
    opcaoLinha(meses, estado.mes, [
      { nome: "Fatura", cor: b.cor, valores: meses.map((m, i) => (i < passados.length ? totalDaFatura(m, b.id) : null)) },
      {
        nome: "Parcelas já comprometidas",
        cor: "#ffffff",
        tracejado: true,
        valores: meses.map((m, i) => (i < passados.length - 1 ? null : i === passados.length - 1 ? totalDaFatura(m, b.id) : totalParcelasNoMes(m, b.id))),
      },
    ]),
    true
  );
  linhaBancoMeses = meses;

  // Tabela de itens
  const anterioresPorItem = agruparItens(anteriores);
  $("tabela-banco-titulo").textContent =
    `Itens da fatura de ${soMes(estado.mes)}` + (estado.filtroCatBanco ? ` · ${estado.filtroCatBanco}` : "");
  $("tabela-banco").innerHTML = grupos.length
    ? `<thead><tr><th>Item</th><th>Categoria</th><th class="num">Qtd</th><th class="num">Total</th><th class="num">Vs. ${soMes(mesAnt)}</th></tr></thead>
       <tbody>${grupos
         .map((g) => {
           const ant = anterioresPorItem.get(g.chave);
           let delta = `<span class="delta" style="color:#8a8fa3">novo</span>`;
           if (g.parcela) delta = `<span class="delta" style="color:#8a8fa3">${g.parcela}</span>`;
           else if (ant) {
             const dq = g.qtd - ant.qtd;
             delta =
               dq > 0
                 ? `<span class="delta sobe">+${dq} compra${dq > 1 ? "s" : ""}</span>`
                 : dq < 0
                   ? `<span class="delta desce">${dq} compra${dq < -1 ? "s" : ""}</span>`
                   : `<span class="delta" style="color:#8a8fa3">igual</span>`;
           }
           const cor = corCategoria(g.categoria);
           return `<tr>
             <td><span class="item-nome" style="--c:${cor}"><i></i>${escapar(g.nome)}</span></td>
             <td><span class="tag" style="--c:${cor}">${escapar(g.categoria)}</span></td>
             <td class="num">${g.qtd}</td>
             <td class="num">${moeda.format(g.valor)}</td>
             <td class="num">${delta}</td>
           </tr>`;
         })
         .join("")}</tbody>`
    : "";
  $("vazio-banco").hidden = grupos.length > 0;

  // Alertas do banco: categorias e itens que subiram
  renderAlertas($("alertas-banco"), [
    ...alertasPorValor(`banco-${b.id}`, itens, anteriores, (i) => i.categoria, (c) => `${c} no ${b.nome}`, "Você gastou"),
    ...alertasPorItem(`banco-${b.id}`, itens, anteriores),
  ]);
}
let linhaBancoMeses = [];

/* ================= Navegação e mês ================= */
function render() {
  $("mes-texto").textContent = capitalizar(nomeMes(estado.mes));
  $("mes-input").value = estado.mes;
  $("mes-hoje").hidden = estado.mes === mesDeHoje();
  if (estado.pagina === "faturas") renderFaturas();
  else renderBanco();
}

function mudarMes(mes) {
  if (!mes || mes === estado.mes) return;
  estado.mes = mes;
  render();
}

function irParaPagina() {
  const partes = location.hash.replace("#/", "").split("/");
  let pagina = "faturas";
  if (partes[0] === "banco" && BANCOS.some((b) => b.id === partes[1])) {
    pagina = "banco";
    if (estado.bancoAberto !== partes[1]) estado.filtroCatBanco = null;
    estado.bancoAberto = partes[1];
  }
  estado.pagina = pagina;
  ["faturas", "banco"].forEach((p) => ($(`page-${p}`).hidden = pagina !== p));
  const titulos = {
    faturas: ["Faturas", "PicPay, Inter, C6 Bank e Neon num lugar só"],
    banco: ["", ""],
  };
  $("titulo-pagina").textContent = titulos[pagina][0];
  $("sub-pagina").textContent = titulos[pagina][1];
  document.title = `${pagina === "banco" ? bancoPorId(estado.bancoAberto).nome : "Faturas"} · Controle de Finanças`;
  window.scrollTo(0, 0);
  render();
  Object.values(graficos).forEach((g) => g.resize());
}

$("mes-anterior").onclick = () => mudarMes(somarMes(estado.mes, -1));
$("mes-proximo").onclick = () => mudarMes(somarMes(estado.mes, 1));
$("mes-hoje").onclick = () => mudarMes(mesDeHoje());
$("mes-label").onclick = () => {
  const input = $("mes-input");
  if (input.showPicker) input.showPicker();
  else input.focus();
};
$("mes-input").onchange = (e) => mudarMes(e.target.value);

window.addEventListener("hashchange", () => appIniciado && irParaPagina());
window.addEventListener("resize", () => Object.values(graficos).forEach((g) => g.resize()));

/* ================= Eventos: Gastos ================= */
$("atalho-gasto").onclick = () => {
  if (estado.editandoGasto) sairDaEdicao();
  if (estado.pagina !== "faturas") {
    history.pushState(null, "", "#/faturas");
    irParaPagina();
  }
  $("form-gasto").scrollIntoView({ block: "start" });
};
aoCriarGrafico["pizza-categorias"] = (c) => c.on("click", (p) => p.name && alternarFiltroCategoria(p.name));
aoCriarGrafico["linha-categorias"] = (c) => cliqueNoMes(c, mesesDoGrafico);
$("modo-categorias").onclick = (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  estado.modoCategorias = btn.dataset.modo;
  renderGastos();
};
$("legenda-categorias").onclick = (e) => {
  const item = e.target.closest(".leg-item");
  if (item) alternarFiltroCategoria(item.dataset.chave);
};
["filtro-faturas", "filtro-categorias"].forEach((id) => {
  $(id).onclick = (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.filtro === "banco") alternarFiltroBanco(estado.filtroBanco);
    else alternarFiltroCategoria(estado.filtroCategoria);
  };
});
$("seg-cartao-gasto").onclick = (e) => {
  const btn = e.target.closest(".seg-banco");
  if (!btn) return;
  estado.cartaoGasto = btn.dataset.banco;
  renderSegBancos($("seg-cartao-gasto"), [SEM_CARTAO, ...BANCOS], estado.cartaoGasto);
  atualizarParcelado();
};

/* ---- À vista / parcelado / todo mês (só para cartão) ---- */
function atualizarParcelado() {
  const noCartao = !!estado.cartaoGasto;
  const parcelado = noCartao && estado.formaGasto === "parcelado";
  $("bloco-forma").hidden = !noCartao;
  $("campos-parcelado").hidden = !parcelado;
  const mensal = noCartao && estado.formaGasto === "mensal";
  $("campo-meses").hidden = !mensal;
  $("campo-qtd").hidden = mensal;
  $("linha-valor").classList.toggle("sem-qtd", mensal);
  $("g-valor-rotulo").textContent = mensal ? "Valor por mês" : "Valor total";
  $("g-data-rotulo").textContent = mensal ? "Começa em" : "Data";
  $("campo-valor-parcela").hidden = !(parcelado && estado.jurosGasto);
  document.querySelectorAll("#seg-forma .seg-banco").forEach((b) => b.classList.toggle("ativo", b.dataset.forma === estado.formaGasto));
  document.querySelectorAll("#seg-juros .seg-banco").forEach((b) => b.classList.toggle("ativo", (b.dataset.juros === "1") === estado.jurosGasto));

  const resumo = $("g-resumo-parc");
  resumo.classList.remove("juros");
  resumo.hidden = !noCartao;
  if (!noCartao) return;
  const valor = lerValor($("g-valor").value);
  const n = parseInt($("g-nparc").value, 10);
  const mes = ($("g-data").value || hojeISO()).slice(0, 7);
  if (mensal) {
    const meses = parseInt($("g-meses").value, 10);
    const quanto = valor > 0 ? moeda.format(valor) : "O valor entra";
    resumo.textContent =
      meses > 0
        ? `${quanto} por mês, de ${nomeMesCurto(mes)} até ${nomeMesCurto(somarMes(mes, meses - 1))}${valor > 0 ? ` · total ${moeda.format(arredondar(valor * meses))}` : ""}`
        : `${quanto} todo mês a partir de ${nomeMesCurto(mes)}, sem data para acabar`;
    return;
  }
  if (!parcelado) {
    resumo.textContent = `${valor > 0 ? moeda.format(valor) : "Cai inteiro"} na fatura de ${nomeMes(mes)}.`;
    return;
  }
  if (!(valor > 0) || !(n >= 2)) {
    resumo.textContent = `Informe o valor total e o número de parcelas. A 1ª cai na fatura de ${nomeMes(mes)}.`;
    return;
  }
  const ate = nomeMesCurto(somarMes(mes, n - 1));
  if (!estado.jurosGasto) {
    resumo.textContent = `${n}× de ${moeda.format(arredondar(valor / n))} sem juros · de ${nomeMesCurto(mes)} até ${ate}`;
    return;
  }
  const parcela = lerValor($("g-vparc").value);
  if (!(parcela > 0)) {
    resumo.textContent = "Com juros: informe quanto ficou cada parcela.";
    return;
  }
  const totalComJuros = arredondar(parcela * n);
  const juros = arredondar(totalComJuros - valor);
  resumo.classList.toggle("juros", juros > 0);
  resumo.textContent =
    `${n}× de ${moeda.format(parcela)} = ${moeda.format(totalComJuros)} · ` +
    (juros > 0 ? `${moeda.format(juros)} de juros (${((juros / valor) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)` : "sem diferença de juros") +
    ` · até ${ate}`;
}
$("seg-forma").onclick = (e) => {
  const btn = e.target.closest(".seg-banco");
  if (!btn) return;
  estado.formaGasto = btn.dataset.forma;
  atualizarParcelado();
};
$("seg-juros").onclick = (e) => {
  const btn = e.target.closest(".seg-banco");
  if (!btn) return;
  estado.jurosGasto = btn.dataset.juros === "1";
  atualizarParcelado();
  if (estado.jurosGasto) $("g-vparc").focus();
};
["g-valor", "g-nparc", "g-vparc", "g-meses", "g-data"].forEach((id) => $(id).addEventListener("input", atualizarParcelado));
// Ao escolher um item já usado, sugere a mesma categoria
$("g-descricao").addEventListener("change", () => {
  const k = chaveItem($("g-descricao").value);
  const anterior = [...gastos].reverse().find((g) => chaveItem(g.descricao) === k);
  if (anterior && !estado.categoriaGasto && categoriasDaFicha().includes(anterior.categoria)) {
    estado.categoriaGasto = anterior.categoria;
    renderChips();
  }
});

/* ---------- Editar um lançamento na mesma ficha ---------- */
function editarGasto(id) {
  const fixo = parcelamentos.find((p) => p.id === id);
  const g = fixo || gastos.find((x) => x.id === id);
  if (!g) return;
  fecharEditorCategoria();
  Object.assign(estado, {
    editandoGasto: id,
    editandoCategorias: false,
    categoriaGasto: g.categoria,
    cartaoGasto: g.banco || "",
    formaGasto: fixo ? "mensal" : g.parcelas > 1 ? "parcelado" : "avista",
    jurosGasto: !!g.juros,
  });
  const emReais = (v) => v.toFixed(2).replace(".", ",");
  $("g-descricao").value = g.descricao || "";
  $("g-valor").value = emReais(g.valor);
  $("g-qtd").value = fixo ? 1 : qtd(g) || 1;
  $("g-data").value = fixo ? `${g.mesInicio}-01` : g.data;
  $("g-meses").value = (fixo && g.parcelas) || "";
  $("g-nparc").value = (!fixo && g.parcelas) || "2";
  $("g-vparc").value = g.juros ? emReais(g.valorParcela) : "";
  mostrarModoEdicao();
  $("form-gasto").scrollIntoView({ block: "start" });
}
function mostrarModoEdicao() {
  const editando = !!estado.editandoGasto;
  $("form-gasto").classList.toggle("editando", editando);
  $("form-titulo").textContent = editando ? "Editar gasto" : "Novo gasto";
  $("g-salvar").textContent = editando ? "Salvar alterações" : "Cadastrar gasto";
  $("g-cancelar").hidden = !editando;
  $("g-erro").textContent = "";
  document.querySelectorAll("#form-gasto .invalido").forEach((el) => el.classList.remove("invalido"));
  renderGastos();
  atualizarParcelado();
}
// Volta a ficha para "Novo gasto", vazia
function sairDaEdicao() {
  Object.assign(estado, { editandoGasto: null, categoriaGasto: null, cartaoGasto: "", formaGasto: "avista", jurosGasto: false });
  ["g-descricao", "g-valor", "g-vparc", "g-meses"].forEach((id) => ($(id).value = ""));
  $("g-qtd").value = "1";
  $("g-nparc").value = "2";
  $("g-data").value = hojeISO();
  mostrarModoEdicao();
}
$("g-cancelar").onclick = sairDaEdicao;

$("form-gasto").addEventListener("submit", (e) => {
  e.preventDefault();
  const campos = { descricao: $("g-descricao"), valor: $("g-valor"), qtd: $("g-qtd"), data: $("g-data") };
  Object.values(campos).forEach((c) => c.classList.remove("invalido"));
  $("chips-gasto").classList.remove("invalido");
  $("g-nparc").classList.remove("invalido");
  $("g-vparc").classList.remove("invalido");
  $("g-meses").classList.remove("invalido");

  const valor = lerValor(campos.valor.value);
  const quantidade = parseInt(campos.qtd.value, 10);
  const erros = [];
  if (!estado.categoriaGasto) erros.push($("chips-gasto"));
  if (!campos.descricao.value.trim()) erros.push(campos.descricao);
  if (!(valor > 0)) erros.push(campos.valor);
  if (!campos.data.value) erros.push(campos.data);

  const parcelado = !!estado.cartaoGasto && estado.formaGasto === "parcelado";
  const mensal = !!estado.cartaoGasto && estado.formaGasto === "mensal";
  if (!mensal && !(quantidade >= 1)) erros.push(campos.qtd);
  const textoMeses = $("g-meses").value.trim();
  const meses = textoMeses ? parseInt(textoMeses, 10) : null; // vazio = sem fim
  const nParcelas = parseInt($("g-nparc").value, 10);
  const valorParcelaJuros = lerValor($("g-vparc").value);
  let erroParcela = "";
  // Número que o navegador não entende chega como texto vazio: não pode virar "sem fim"
  if (mensal && ($("g-meses").validity.badInput || (textoMeses && !(meses >= 1)))) {
    erros.push($("g-meses"));
    erroParcela = "Informe os meses com um número, ou deixe vazio se não tem fim.";
  }
  if (parcelado && !(nParcelas >= 2)) {
    erros.push($("g-nparc"));
    erroParcela = "Parcelado precisa de pelo menos 2 parcelas.";
  }
  if (parcelado && estado.jurosGasto && !(valorParcelaJuros > 0)) {
    erros.push($("g-vparc"));
    erroParcela = erroParcela || "Com juros: informe o valor de cada parcela.";
  }

  if (erros.length) {
    erros.forEach((el) => el.classList.add("invalido"));
    $("g-erro").textContent = erroParcela && erros.length <= 2 && !erros.includes(campos.valor)
      ? erroParcela
      : !estado.categoriaGasto
      ? "Escolha uma categoria."
      : erros.includes(campos.valor) && campos.valor.value.trim()
        ? "Informe um valor maior que zero."
        : "Preencha os campos destacados.";
    return;
  }
  $("g-erro").textContent = "";

  // Na edição, o lançamento novo entra no lugar do antigo, com o mesmo id
  const antigo = estado.editandoGasto && [...gastos, ...parcelamentos].find((x) => x.id === estado.editandoGasto);
  const id = antigo?.id || novoId();
  const criadoEm = antigo?.criadoEm || Date.now();
  if (antigo) {
    gastos = gastos.filter((x) => x.id !== id);
    parcelamentos = parcelamentos.filter((x) => x.id !== id);
  }
  if (mensal)
    parcelamentos.push({
      id,
      banco: estado.cartaoGasto,
      categoria: estado.categoriaGasto,
      descricao: campos.descricao.value.trim(),
      valor,
      parcelas: meses,
      mesInicio: campos.data.value.slice(0, 7),
      criadoEm,
    });
  else gastos.push({
    id,
    categoria: estado.categoriaGasto,
    descricao: campos.descricao.value.trim(),
    valor,
    quantidade,
    data: campos.data.value,
    banco: estado.cartaoGasto || null,
    ...(parcelado
      ? {
          parcelas: nParcelas,
          juros: estado.jurosGasto,
          valorParcela: estado.jurosGasto ? valorParcelaJuros : arredondar(valor / nParcelas),
        }
      : {}),
    criadoEm,
  });
  Nuvem.salvar();
  if (estado.editandoGasto) {
    sairDaEdicao();
    render();
    return mostrarToast("Alterações salvas.");
  }
  $("g-vparc").value = "";
  $("g-nparc").value = "2";
  $("g-meses").value = "";
  estado.formaGasto = "avista";
  estado.jurosGasto = false;

  const mesLancado = campos.data.value.slice(0, 7);
  const ondeFoi = estado.cartaoGasto
    ? mensal
      ? ` todo mês na fatura ${bancoPorId(estado.cartaoGasto).nome}`
      : ` na fatura ${bancoPorId(estado.cartaoGasto).nome} de ${soMes(mesLancado)}`
    : "";
  campos.descricao.value = "";
  campos.valor.value = "";
  campos.qtd.value = "1";
  if (mesLancado !== estado.mes) {
    mostrarToast(ondeFoi ? `Gasto cadastrado${ondeFoi}!` : `Gasto cadastrado em ${nomeMes(mesLancado)}.`);
    estado.mes = mesLancado;
  } else {
    mostrarToast(`Gasto cadastrado${ondeFoi}!`);
  }
  render();
  atualizarParcelado();
  campos.descricao.focus();
});

$("lista-gastos").onclick = (e) => {
  const editar = e.target.closest(".btn-editar");
  if (editar) return editarGasto(editar.dataset.id);
  const btn = e.target.closest(".btn-excluir");
  if (!btn || !confirm("Excluir este gasto?")) return;
  gastos = gastos.filter((g) => g.id !== btn.dataset.id);
  if (estado.editandoGasto === btn.dataset.id) sairDaEdicao();
  Nuvem.salvar();
  render();
  mostrarToast("Gasto excluído.");
};

/* ================= Eventos: Faturas ================= */
aoCriarGrafico["pizza-faturas"] = (c) =>
  c.on("click", (p) => p.data?.chave && alternarFiltroBanco(p.data.chave));
aoCriarGrafico["linha-faturas"] = (c) => cliqueNoMes(c, mesesDoGrafico);
$("legenda-faturas").onclick = (e) => {
  const item = e.target.closest(".leg-item");
  if (item) alternarFiltroBanco(item.dataset.chave);
};
$("lista-parcelas").onclick = (e) => {
  const editar = e.target.closest(".btn-editar");
  if (editar) return editarGasto(editar.dataset.id);
  const btn = e.target.closest(".btn-excluir");
  if (!btn || !confirm("Excluir este parcelamento de todas as faturas?")) return;
  parcelamentos = parcelamentos.filter((p) => p.id !== btn.dataset.id);
  gastos = gastos.filter((g) => g.id !== btn.dataset.id);
  if (estado.editandoGasto === btn.dataset.id) sairDaEdicao();
  Nuvem.salvar();
  render();
  mostrarToast("Parcelamento excluído.");
};

/* ================= Eventos: Banco ================= */
function alternarCatBanco(cat) {
  estado.filtroCatBanco = estado.filtroCatBanco === cat ? null : cat;
  renderBanco();
}
aoCriarGrafico["pizza-banco"] = (c) => c.on("click", (p) => p.data?.chave && alternarCatBanco(p.data.chave));
aoCriarGrafico["linha-banco"] = (c) => cliqueNoMes(c, () => linhaBancoMeses);
$("legenda-banco").onclick = (e) => {
  const item = e.target.closest(".leg-item");
  if (item) alternarCatBanco(item.dataset.chave);
};
$("filtro-banco").onclick = (e) => {
  if (e.target.closest("button")) alternarCatBanco(estado.filtroCatBanco);
};

/* ================= Início ================= */
$("g-data").value = hojeISO();
atualizarParcelado();
Nuvem.iniciar({
  lerRegistros: () => paraRegistros({ gastos, parcelamentos, categorias: categoriasSalvas, alertas: alertasFechados }),
  aplicarRegistros,
  lerLegado,
  apagarLegado,
  avisar: mostrarToast,
  iniciar() {
    appIniciado = true;
    irParaPagina();
  },
});
