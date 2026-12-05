/* ================= Configuração ================= */
const CHAVES = {
  gastos: "controle-financas:gastos",
  faturas: "controle-financas:faturas",
  categorias: "controle-financas:categorias",
  alertasFechados: "controle-financas:alertas-fechados",
};

const CATEGORIAS_PADRAO = ["Casa", "Gasolina", "Lazer"];

const BANCOS = [
  { id: "picpay", nome: "PicPay", letra: "P", cor: "#21c25e", cor2: "#063d1d" },
  { id: "inter", nome: "Inter", letra: "i", cor: "#ff7a00", cor2: "#4a2200" },
  { id: "c6", nome: "C6 Bank", letra: "C6", cor: "#a1a1aa", cor2: "#18181b" },
];

const PALETA = ["#8b5cf6", "#22d3ee", "#f472b6", "#facc15", "#34d399", "#fb923c", "#60a5fa", "#f43f5e"];
const MESES_NO_GRAFICO = 6;

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/* ================= Dados ================= */
function ler(chave, padrao) {
  try {
    const valor = JSON.parse(localStorage.getItem(chave));
    return valor ?? padrao;
  } catch {
    return padrao;
  }
}
function gravar(chave, valor) {
  localStorage.setItem(chave, JSON.stringify(valor));
}

let gastos = ler(CHAVES.gastos, []);
let faturas = ler(CHAVES.faturas, []);
let categoriasExtras = ler(CHAVES.categorias, []);
let alertasFechados = ler(CHAVES.alertasFechados, []);

const estado = {
  pagina: "inicio",
  mes: mesDeHoje(),
  filtroCategoria: null,
  filtroBanco: null,
  categoriaGasto: null,
  categoriaFatura: null,
  bancoFatura: null,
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
function nomeMes(mes) {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(ano, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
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

const mesDoGasto = (g) => g.data.slice(0, 7);
const mesDaFatura = (f) => f.mes;

function categorias() {
  const todas = [...CATEGORIAS_PADRAO, ...categoriasExtras, ...gastos.map((g) => g.categoria), ...faturas.map((f) => f.categoria)];
  return [...new Set(todas.filter(Boolean))];
}
function corCategoria(cat) {
  const i = categorias().indexOf(cat);
  return PALETA[Math.max(i, 0) % PALETA.length];
}
function bancoPorId(id) {
  return BANCOS.find((b) => b.id === id);
}

function mostrarToast(texto) {
  const toast = $("toast");
  toast.textContent = texto;
  toast.classList.add("show");
  clearTimeout(mostrarToast.t);
  mostrarToast.t = setTimeout(() => toast.classList.remove("show"), 2400);
}

/* ================= Gráficos (ECharts) ================= */
const graficos = {};
function grafico(id) {
  if (!graficos[id]) graficos[id] = echarts.init($(id), null, { renderer: "canvas" });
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

function opcaoPizza(fatias, total, filtro) {
  const vazio = fatias.length === 0;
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
        type: "text",
        left: "center",
        top: "41%",
        style: {
          text: vazio ? "R$ 0,00" : moeda.format(filtro ? fatias.find((f) => f.nome === filtro)?.valor || 0 : total),
          fill: "#fff",
          font: "700 19px 'Space Grotesk', Inter, sans-serif",
          textAlign: "center",
        },
      },
      {
        type: "text",
        left: "center",
        top: "54%",
        style: {
          text: vazio ? "sem lançamentos" : filtro || "total do mês",
          fill: "#8a8fa3",
          font: "500 12px Inter, sans-serif",
          textAlign: "center",
        },
      },
    ],
    series: [
      {
        type: "pie",
        radius: ["62%", "86%"],
        center: ["50%", "50%"],
        padAngle: vazio ? 0 : 3,
        minAngle: 4,
        avoidLabelOverlap: true,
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
              itemStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 1, 1, [
                  { offset: 0, color: f.cor },
                  { offset: 1, color: hexA(f.cor, 0.55) },
                ]),
                shadowBlur: 18,
                shadowColor: hexA(f.cor, 0.55),
                opacity: filtro && filtro !== f.nome ? 0.2 : 1,
              },
            })),
      },
    ],
  };
}

function opcaoLinha(meses, mesSelecionado, series) {
  const rotulos = meses.map(nomeMesCurto);
  const iSel = meses.indexOf(mesSelecionado);
  return {
    backgroundColor: "transparent",
    animationDuration: 1000,
    animationEasing: "cubicOut",
    grid: { left: 8, right: 30, top: 24, bottom: 8, containLabel: true },
    tooltip: {
      ...TOOLTIP,
      trigger: "axis",
      axisPointer: { type: "line", lineStyle: { color: "rgba(255,255,255,0.25)", type: "dashed" } },
      valueFormatter: (v) => moeda.format(v),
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
          symbol: "circle",
          symbolSize: (v, p) => (p.dataIndex === iSel ? 11 : 7),
          showSymbol: true,
          data: s.valores.map((v) => Math.round(v * 100) / 100),
          lineStyle: { width: 3, color: s.cor, shadowBlur: 14, shadowColor: hexA(s.cor, 0.7) },
          itemStyle: { color: s.cor, borderColor: "#000", borderWidth: 2 },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: hexA(s.cor, series.length > 1 ? 0.18 : 0.35) },
              { offset: 1, color: hexA(s.cor, 0) },
            ]),
          },
          emphasis: { focus: "series" },
          markLine:
            idx === 0 && iSel >= 0
              ? {
                  silent: true,
                  symbol: "none",
                  label: { show: false },
                  lineStyle: { color: "rgba(255,255,255,0.22)", type: "dashed", width: 1 },
                  data: [{ xAxis: rotulos[iSel] }],
                }
              : undefined,
        }))
      : [{ type: "line", data: meses.map(() => 0), lineStyle: { color: "rgba(255,255,255,0.15)", type: "dashed" }, symbol: "none" }],
  };
}

// Clique em qualquer ponto da área do gráfico de linha -> seleciona aquele mês
function ligarCliqueNoMes(id, mesesAtuais) {
  const chart = grafico(id);
  chart.getZr().off("click");
  chart.getZr().on("click", (e) => {
    const ponto = [e.offsetX, e.offsetY];
    if (!chart.containPixel("grid", ponto)) return;
    const idx = Math.round(chart.convertFromPixel({ xAxisIndex: 0 }, ponto[0]));
    const meses = mesesAtuais();
    if (idx >= 0 && idx < meses.length) mudarMes(meses[idx]);
  });
}

function renderLegenda(el, fatias, total, filtro, chaveData) {
  el.innerHTML = fatias
    .map((f) => {
      const pct = total ? Math.round((f.valor / total) * 100) : 0;
      const classe = filtro === f.chave ? "ativo" : filtro ? "apagado" : "";
      return `<button class="leg-item ${classe}" ${chaveData}="${escapar(f.chave)}" type="button">
        <span class="leg-dot" style="color:${f.cor}"></span>
        <span>${escapar(f.nome)}</span>
        <span class="leg-valor">${moeda.format(f.valor)}</span>
        <span class="leg-pct">${pct}%</span>
      </button>`;
    })
    .join("");
}

/* ================= Alertas ================= */
function calcularAlertas(tipo, itens, mesDe, grupoDe, nomeDoGrupo) {
  const anterior = somarMes(estado.mes, -1);
  const atualPorGrupo = agrupar(itens.filter((x) => mesDe(x) === estado.mes), grupoDe);
  const anteriorPorGrupo = agrupar(itens.filter((x) => mesDe(x) === anterior), grupoDe);
  const alertas = [];
  atualPorGrupo.forEach((valor, grupo) => {
    const antes = anteriorPorGrupo.get(grupo) || 0;
    if (antes > 0 && valor - antes >= 0.01) {
      const chave = `${tipo}|${estado.mes}|${grupo}|${valor.toFixed(2)}`;
      if (!alertasFechados.includes(chave)) {
        alertas.push({ chave, nome: nomeDoGrupo(grupo), valor, antes, dif: valor - antes, pct: ((valor - antes) / antes) * 100 });
      }
    }
  });
  return alertas.sort((a, b) => b.dif - a.dif);
}

function renderAlertas(el, alertas, verbo) {
  const mesAnterior = nomeMes(somarMes(estado.mes, -1));
  const assinatura = alertas.map((a) => a.chave).join(";");
  if (el.dataset.assinatura === assinatura) return;
  el.dataset.assinatura = assinatura;
  el.innerHTML = alertas
    .map(
      (a) => `<div class="alerta" role="alert">
        <div class="alerta-icone">!</div>
        <div class="alerta-texto">
          <strong>${escapar(a.nome)}: ${moeda.format(a.dif)} a mais que em ${mesAnterior} (+${a.pct.toFixed(0)}%)</strong>
          <span>${verbo} ${moeda.format(a.valor)} em ${nomeMes(estado.mes)}, contra ${moeda.format(a.antes)} no mês anterior. Vale dar uma estudada nesse gasto ou segurar um pouco até o fim do mês.</span>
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
  gravar(CHAVES.alertasFechados, alertasFechados);
  btn.closest(".alerta").remove();
});

/* ================= Variação ================= */
function mostrarVariacao(elValor, elSub, atual, anterior) {
  elValor.classList.remove("sobe", "desce");
  if (!anterior) {
    elValor.textContent = "—";
    elSub.textContent = "sem gastos no mês anterior";
    return;
  }
  const pct = ((atual - anterior) / anterior) * 100;
  const sinal = pct > 0 ? "+" : "";
  elValor.textContent = `${sinal}${pct.toFixed(0)}%`;
  elValor.classList.add(pct > 0 ? "sobe" : "desce");
  elSub.textContent = `${pct > 0 ? "a mais" : "a menos"} que ${moeda.format(anterior)}`;
}

/* ================= Chips de categoria ================= */
function renderChips(container, selecionada, aoSelecionar) {
  container.innerHTML =
    categorias()
      .map(
        (c) => `<button type="button" class="chip ${c === selecionada ? "ativo" : ""}" data-cat="${escapar(c)}" style="--c:${corCategoria(c)}">
          <span class="chip-dot"></span>${escapar(c)}</button>`
      )
      .join("") + `<button type="button" class="chip chip-nova" data-nova="1">+ Nova</button>`;

  container.onclick = (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    container.classList.remove("invalido");
    if (chip.dataset.nova) {
      chip.outerHTML = `<span class="chip-input"><input type="text" maxlength="24" placeholder="Nome da categoria"><button type="button">OK</button></span>`;
      const input = container.querySelector(".chip-input input");
      const confirmar = () => {
        const nome = input.value.trim();
        if (!nome) return renderChips(container, selecionada, aoSelecionar);
        const existente = categorias().find((c) => c.toLowerCase() === nome.toLowerCase());
        if (!existente) {
          categoriasExtras.push(nome);
          gravar(CHAVES.categorias, categoriasExtras);
        }
        aoSelecionar(existente || nome);
      };
      input.focus();
      input.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") { ev.preventDefault(); confirmar(); }
        if (ev.key === "Escape") renderChips(container, selecionada, aoSelecionar);
      });
      container.querySelector(".chip-input button").onclick = confirmar;
      return;
    }
    aoSelecionar(chip.dataset.cat);
  };
}

/* ================= Página: Início ================= */
function fatiasInicio(gastosDoMes) {
  const porCategoria = agrupar(gastosDoMes, (g) => g.categoria);
  return categorias()
    .filter((c) => porCategoria.get(c))
    .map((c) => ({ chave: c, nome: c, valor: porCategoria.get(c), cor: corCategoria(c) }))
    .sort((a, b) => b.valor - a.valor);
}

function renderInicio() {
  const doMes = gastos.filter((g) => mesDoGasto(g) === estado.mes);
  const doAnterior = gastos.filter((g) => mesDoGasto(g) === somarMes(estado.mes, -1));
  const total = somar(doMes);

  // Cards
  $("i-total").textContent = moeda.format(total);
  $("i-total-sub").textContent = capitalizar(nomeMes(estado.mes));
  mostrarVariacao($("i-var"), $("i-var-sub"), total, somar(doAnterior));
  $("i-qtde").textContent = doMes.length;
  const fatias = fatiasInicio(doMes);
  $("i-maior").textContent = fatias[0]?.nome || "—";
  $("i-maior-sub").textContent = fatias[0] ? moeda.format(fatias[0].valor) : "sem gastos";

  // Pizza + legenda
  grafico("pizza-inicio").setOption(opcaoPizza(fatias, total, estado.filtroCategoria), true);
  renderLegenda($("legenda-inicio"), fatias, total, estado.filtroCategoria, "data-cat");

  // Linha
  const meses = mesesDoGrafico();
  const cats = estado.filtroCategoria
    ? [estado.filtroCategoria]
    : categorias().filter((c) => gastos.some((g) => g.categoria === c && meses.includes(mesDoGasto(g))));
  const series = cats.map((c) => ({
    nome: c,
    cor: corCategoria(c),
    valores: meses.map((m) => somar(gastos.filter((g) => g.categoria === c && mesDoGasto(g) === m))),
  }));
  grafico("linha-inicio").setOption(opcaoLinha(meses, estado.mes, series), true);

  const chip = $("filtro-inicio");
  chip.hidden = !estado.filtroCategoria;
  $("hint-linha-inicio").hidden = !!estado.filtroCategoria;
  if (estado.filtroCategoria) {
    chip.style.borderColor = corCategoria(estado.filtroCategoria);
    chip.innerHTML = `Filtrando: ${escapar(estado.filtroCategoria)} <button type="button" aria-label="Limpar filtro">✕</button>`;
  }

  // Lista
  const lista = doMes
    .filter((g) => !estado.filtroCategoria || g.categoria === estado.filtroCategoria)
    .sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm - a.criadoEm);
  $("lista-inicio-titulo").textContent =
    `Gastos de ${nomeMes(estado.mes).split(" de ")[0]}` + (estado.filtroCategoria ? ` · ${estado.filtroCategoria}` : "");
  $("lista-inicio").innerHTML = lista
    .map((g) => {
      const cor = corCategoria(g.categoria);
      return `<li class="item">
        <div class="item-icone" style="--c:${cor}">${escapar(g.categoria.charAt(0).toUpperCase())}</div>
        <div class="item-info">
          <div class="item-titulo">${escapar(g.descricao || g.categoria)}</div>
          <div class="item-meta"><span class="tag" style="--c:${cor}">${escapar(g.categoria)}</span>${formatarData(g.data)}</div>
        </div>
        <div class="item-valor">${moeda.format(g.valor)}</div>
        <button class="btn-excluir" type="button" data-id="${g.id}" aria-label="Excluir gasto"><svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
      </li>`;
    })
    .join("");
  $("vazio-inicio").hidden = lista.length > 0;

  // Chips do formulário
  renderChips($("chips-gasto"), estado.categoriaGasto, (cat) => {
    estado.categoriaGasto = cat;
    renderInicio();
  });

  // Alertas
  renderAlertas(
    $("alertas-inicio"),
    calcularAlertas("gasto", gastos, mesDoGasto, (g) => g.categoria, (c) => c),
    "Você gastou"
  );
}

function alternarFiltroCategoria(cat) {
  estado.filtroCategoria = estado.filtroCategoria === cat ? null : cat;
  renderInicio();
}

/* ================= Página: Faturas ================= */
function fatiasFaturas(doMes) {
  const porBanco = agrupar(doMes, (f) => f.banco);
  return BANCOS.filter((b) => porBanco.get(b.id)).map((b) => ({ chave: b.id, nome: b.nome, valor: porBanco.get(b.id), cor: b.cor }));
}

function renderFaturas() {
  const doMes = faturas.filter((f) => mesDaFatura(f) === estado.mes);
  const doAnterior = faturas.filter((f) => mesDaFatura(f) === somarMes(estado.mes, -1));
  const total = somar(doMes);
  const filtroNome = estado.filtroBanco ? bancoPorId(estado.filtroBanco).nome : null;

  // Cartões dos bancos
  $("bancos-cards").innerHTML = BANCOS.map((b) => {
    const valor = somar(doMes.filter((f) => f.banco === b.id));
    const antes = somar(doAnterior.filter((f) => f.banco === b.id));
    let variacao = "sem fatura no mês anterior";
    if (antes) {
      const pct = ((valor - antes) / antes) * 100;
      variacao = `${pct > 0 ? "▲ +" : "▼ "}${pct.toFixed(0)}% vs. ${moeda.format(antes)}`;
    }
    const classe = estado.filtroBanco === b.id ? "ativo" : estado.filtroBanco ? "apagado" : "";
    return `<button type="button" class="banco-card ${classe}" data-banco="${b.id}" style="--c:${b.cor};--c2:${b.cor2}">
      <span class="banco-chip-card"></span>
      <span class="banco-topo"><span class="banco-logo">${b.letra}</span>${b.nome}</span>
      <span class="banco-label">Fatura de ${nomeMes(estado.mes).split(" de ")[0]}</span>
      <span class="banco-valor">${moeda.format(valor)}</span>
      <span class="banco-var">${variacao}</span>
    </button>`;
  }).join("");

  // Pizza + legenda
  const fatias = fatiasFaturas(doMes);
  grafico("pizza-faturas").setOption(opcaoPizza(fatias, total, filtroNome), true);
  renderLegenda($("legenda-faturas"), fatias, total, estado.filtroBanco, "data-banco");

  // Linha
  const meses = mesesDoGrafico();
  const bancos = estado.filtroBanco
    ? [bancoPorId(estado.filtroBanco)]
    : BANCOS.filter((b) => faturas.some((f) => f.banco === b.id && meses.includes(mesDaFatura(f))));
  const series = bancos.map((b) => ({
    nome: b.nome,
    cor: b.cor,
    valores: meses.map((m) => somar(faturas.filter((f) => f.banco === b.id && mesDaFatura(f) === m))),
  }));
  grafico("linha-faturas").setOption(opcaoLinha(meses, estado.mes, series), true);

  const chip = $("filtro-faturas");
  chip.hidden = !estado.filtroBanco;
  $("hint-linha-faturas").hidden = !!estado.filtroBanco;
  if (estado.filtroBanco) {
    chip.style.borderColor = bancoPorId(estado.filtroBanco).cor;
    chip.innerHTML = `Filtrando: ${filtroNome} <button type="button" aria-label="Limpar filtro">✕</button>`;
  }

  // Lista
  const lista = doMes
    .filter((f) => !estado.filtroBanco || f.banco === estado.filtroBanco)
    .sort((a, b) => b.criadoEm - a.criadoEm);
  $("lista-faturas-titulo").textContent =
    `Faturas de ${nomeMes(estado.mes).split(" de ")[0]}` + (filtroNome ? ` · ${filtroNome}` : "");
  $("lista-faturas").innerHTML = lista
    .map((f) => {
      const b = bancoPorId(f.banco);
      const corCat = corCategoria(f.categoria);
      return `<li class="item">
        <div class="item-icone" style="--c:${b.cor}">${b.letra}</div>
        <div class="item-info">
          <div class="item-titulo">${escapar(f.descricao || f.categoria)}</div>
          <div class="item-meta"><span class="tag" style="--c:${b.cor}">${b.nome}</span><span class="tag" style="--c:${corCat}">${escapar(f.categoria)}</span></div>
        </div>
        <div class="item-valor">${moeda.format(f.valor)}</div>
        <button class="btn-excluir" type="button" data-id="${f.id}" aria-label="Excluir lançamento"><svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
      </li>`;
    })
    .join("");
  $("vazio-faturas").hidden = lista.length > 0;

  // Formulário
  $("seg-bancos").innerHTML = BANCOS.map(
    (b) => `<button type="button" class="seg-banco ${estado.bancoFatura === b.id ? "ativo" : ""}" data-banco="${b.id}" style="--c:${b.cor}">
      <span class="chip-dot"></span>${b.nome}</button>`
  ).join("");
  renderChips($("chips-fatura"), estado.categoriaFatura, (cat) => {
    estado.categoriaFatura = cat;
    renderFaturas();
  });
  if (!$("f-mes").value) $("f-mes").value = estado.mes;

  // Alertas
  renderAlertas(
    $("alertas-faturas"),
    calcularAlertas("fatura", faturas, mesDaFatura, (f) => f.banco, (id) => `Fatura ${bancoPorId(id).nome}`),
    "A fatura ficou em"
  );
}

function alternarFiltroBanco(id) {
  estado.filtroBanco = estado.filtroBanco === id ? null : id;
  renderFaturas();
}

/* ================= Navegação e mês ================= */
function render() {
  $("mes-texto").textContent = capitalizar(nomeMes(estado.mes));
  $("mes-input").value = estado.mes;
  $("mes-hoje").hidden = estado.mes === mesDeHoje();
  if (estado.pagina === "inicio") renderInicio();
  else renderFaturas();
}

function mudarMes(mes) {
  if (!mes || mes === estado.mes) return;
  estado.mes = mes;
  $("f-mes").value = mes;
  render();
}

function irParaPagina() {
  const pagina = location.hash.replace("#/", "") === "faturas" ? "faturas" : "inicio";
  estado.pagina = pagina;
  $("page-inicio").hidden = pagina !== "inicio";
  $("page-faturas").hidden = pagina !== "faturas";
  document.querySelectorAll(".nav-link").forEach((a) => a.classList.toggle("ativo", a.dataset.page === pagina));
  $("titulo-pagina").textContent = pagina === "inicio" ? "Visão geral" : "Faturas";
  $("sub-pagina").textContent =
    pagina === "inicio" ? "Seus gastos por categoria, mês a mês" : "PicPay, Inter e C6 Bank num lugar só";
  document.title = pagina === "inicio" ? "Controle de Finanças" : "Faturas · Controle de Finanças";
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

window.addEventListener("hashchange", irParaPagina);
window.addEventListener("resize", () => Object.values(graficos).forEach((g) => g.resize()));

/* ================= Eventos: Início ================= */
grafico("pizza-inicio").on("click", (p) => p.name && alternarFiltroCategoria(p.name));
ligarCliqueNoMes("linha-inicio", mesesDoGrafico);
$("legenda-inicio").onclick = (e) => {
  const item = e.target.closest(".leg-item");
  if (item) alternarFiltroCategoria(item.dataset.cat);
};
$("filtro-inicio").onclick = (e) => {
  if (e.target.closest("button")) alternarFiltroCategoria(estado.filtroCategoria);
};

$("form-gasto").addEventListener("submit", (e) => {
  e.preventDefault();
  const campos = { descricao: $("g-descricao"), valor: $("g-valor"), data: $("g-data") };
  Object.values(campos).forEach((c) => c.classList.remove("invalido"));
  $("chips-gasto").classList.remove("invalido");

  const valor = lerValor(campos.valor.value);
  const erros = [];
  if (!estado.categoriaGasto) erros.push($("chips-gasto"));
  if (!campos.descricao.value.trim()) erros.push(campos.descricao);
  if (!(valor > 0)) erros.push(campos.valor);
  if (!campos.data.value) erros.push(campos.data);

  if (erros.length) {
    erros.forEach((el) => el.classList.add("invalido"));
    $("g-erro").textContent = !estado.categoriaGasto
      ? "Escolha uma categoria."
      : erros.includes(campos.valor) && campos.valor.value.trim()
        ? "Informe um valor maior que zero."
        : "Preencha os campos destacados.";
    return;
  }
  $("g-erro").textContent = "";

  gastos.push({
    id: novoId(),
    categoria: estado.categoriaGasto,
    descricao: campos.descricao.value.trim(),
    valor,
    data: campos.data.value,
    criadoEm: Date.now(),
  });
  gravar(CHAVES.gastos, gastos);

  const mesLancado = campos.data.value.slice(0, 7);
  campos.descricao.value = "";
  campos.valor.value = "";
  if (mesLancado !== estado.mes) {
    mostrarToast(`Gasto cadastrado em ${nomeMes(mesLancado)}.`);
    estado.mes = mesLancado;
  } else {
    mostrarToast("Gasto cadastrado!");
  }
  render();
  campos.descricao.focus();
});

$("lista-inicio").onclick = (e) => {
  const btn = e.target.closest(".btn-excluir");
  if (!btn || !confirm("Excluir este gasto?")) return;
  gastos = gastos.filter((g) => g.id !== btn.dataset.id);
  gravar(CHAVES.gastos, gastos);
  render();
  mostrarToast("Gasto excluído.");
};

/* ================= Eventos: Faturas ================= */
grafico("pizza-faturas").on("click", (p) => {
  const b = BANCOS.find((x) => x.nome === p.name);
  if (b) alternarFiltroBanco(b.id);
});
ligarCliqueNoMes("linha-faturas", mesesDoGrafico);
$("legenda-faturas").onclick = (e) => {
  const item = e.target.closest(".leg-item");
  if (item) alternarFiltroBanco(item.dataset.banco);
};
$("bancos-cards").onclick = (e) => {
  const card = e.target.closest(".banco-card");
  if (card) alternarFiltroBanco(card.dataset.banco);
};
$("filtro-faturas").onclick = (e) => {
  if (e.target.closest("button")) alternarFiltroBanco(estado.filtroBanco);
};
$("seg-bancos").onclick = (e) => {
  const btn = e.target.closest(".seg-banco");
  if (!btn) return;
  estado.bancoFatura = btn.dataset.banco;
  $("seg-bancos").classList.remove("invalido");
  renderFaturas();
};

$("form-fatura").addEventListener("submit", (e) => {
  e.preventDefault();
  const campos = { descricao: $("f-descricao"), valor: $("f-valor"), mes: $("f-mes") };
  Object.values(campos).forEach((c) => c.classList.remove("invalido"));
  $("chips-fatura").classList.remove("invalido");
  $("seg-bancos").classList.remove("invalido");

  const valor = lerValor(campos.valor.value);
  const erros = [];
  if (!estado.bancoFatura) erros.push($("seg-bancos"));
  if (!estado.categoriaFatura) erros.push($("chips-fatura"));
  if (!campos.descricao.value.trim()) erros.push(campos.descricao);
  if (!(valor > 0)) erros.push(campos.valor);
  if (!campos.mes.value) erros.push(campos.mes);

  if (erros.length) {
    erros.forEach((el) => el.classList.add("invalido"));
    $("f-erro").textContent = !estado.bancoFatura
      ? "Escolha o banco."
      : !estado.categoriaFatura
        ? "Escolha uma categoria."
        : "Preencha os campos destacados.";
    return;
  }
  $("f-erro").textContent = "";

  faturas.push({
    id: novoId(),
    banco: estado.bancoFatura,
    categoria: estado.categoriaFatura,
    descricao: campos.descricao.value.trim(),
    valor,
    mes: campos.mes.value,
    criadoEm: Date.now(),
  });
  gravar(CHAVES.faturas, faturas);

  campos.descricao.value = "";
  campos.valor.value = "";
  if (campos.mes.value !== estado.mes) estado.mes = campos.mes.value;
  mostrarToast(`Lançado na fatura ${bancoPorId(estado.bancoFatura).nome}!`);
  render();
  campos.descricao.focus();
});

$("lista-faturas").onclick = (e) => {
  const btn = e.target.closest(".btn-excluir");
  if (!btn || !confirm("Excluir este lançamento da fatura?")) return;
  faturas = faturas.filter((f) => f.id !== btn.dataset.id);
  gravar(CHAVES.faturas, faturas);
  render();
  mostrarToast("Lançamento excluído.");
};

/* ================= Início ================= */
$("g-data").value = hojeISO();
$("f-mes").value = estado.mes;
irParaPagina();
