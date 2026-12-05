const CHAVE = "controle-financas:gastos";

const icones = {
  "Alimentação": "🛒",
  "Moradia": "🏠",
  "Transporte": "🚗",
  "Saúde": "💊",
  "Educação": "📚",
  "Lazer": "🎬",
  "Compras": "🛍️",
  "Contas e serviços": "💡",
  "Outros": "📌",
};

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const form = document.getElementById("form-gasto");
const campos = {
  descricao: document.getElementById("descricao"),
  valor: document.getElementById("valor"),
  data: document.getElementById("data"),
  categoria: document.getElementById("categoria"),
  pagamento: document.getElementById("pagamento"),
  observacao: document.getElementById("observacao"),
};
const erro = document.getElementById("erro");
const lista = document.getElementById("lista-gastos");
const vazio = document.getElementById("vazio");
const toast = document.getElementById("toast");

function carregar() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE)) || [];
  } catch {
    return [];
  }
}

function salvar(gastos) {
  localStorage.setItem(CHAVE, JSON.stringify(gastos));
}

let gastos = carregar();

function hojeISO() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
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
  div.textContent = texto;
  return div.innerHTML;
}

function render() {
  const ordenados = [...gastos].sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm - a.criadoEm);

  lista.innerHTML = ordenados
    .map(
      (g) => `
      <li class="item">
        <div class="item-icon">${icones[g.categoria] || "📌"}</div>
        <div class="item-info">
          <div class="item-titulo">${escapar(g.descricao)}</div>
          <div class="item-meta">${formatarData(g.data)} · ${escapar(g.categoria)} · ${escapar(g.pagamento)}</div>
          ${g.observacao ? `<div class="item-obs">${escapar(g.observacao)}</div>` : ""}
        </div>
        <div class="item-valor">- ${moeda.format(g.valor)}</div>
        <button class="btn-excluir" data-id="${g.id}" title="Excluir gasto" aria-label="Excluir gasto">✕</button>
      </li>`
    )
    .join("");

  vazio.classList.toggle("oculto", gastos.length > 0);

  const total = gastos.reduce((s, g) => s + g.valor, 0);
  const mesAtual = hojeISO().slice(0, 7);
  const totalMes = gastos.filter((g) => g.data.startsWith(mesAtual)).reduce((s, g) => s + g.valor, 0);

  document.getElementById("total").textContent = moeda.format(total);
  document.getElementById("total-mes").textContent = moeda.format(totalMes);
  document.getElementById("qtde").textContent = gastos.length;
}

function mostrarToast(texto) {
  toast.textContent = texto;
  toast.classList.add("show");
  clearTimeout(mostrarToast.t);
  mostrarToast.t = setTimeout(() => toast.classList.remove("show"), 2200);
}

function validar() {
  Object.values(campos).forEach((c) => c.classList.remove("invalido"));
  const faltando = [];

  if (!campos.descricao.value.trim()) faltando.push(campos.descricao);
  const valor = lerValor(campos.valor.value);
  if (!(valor > 0)) faltando.push(campos.valor);
  if (!campos.data.value) faltando.push(campos.data);
  if (!campos.categoria.value) faltando.push(campos.categoria);
  if (!campos.pagamento.value) faltando.push(campos.pagamento);

  faltando.forEach((c) => c.classList.add("invalido"));
  if (faltando.length) {
    erro.textContent = faltando.includes(campos.valor) && campos.valor.value.trim()
      ? "Informe um valor maior que zero."
      : "Preencha os campos destacados.";
    faltando[0].focus();
    return null;
  }
  erro.textContent = "";
  return valor;
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const valor = validar();
  if (valor === null) return;

  gastos.push({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    descricao: campos.descricao.value.trim(),
    valor,
    data: campos.data.value,
    categoria: campos.categoria.value,
    pagamento: campos.pagamento.value,
    observacao: campos.observacao.value.trim(),
    criadoEm: Date.now(),
  });
  salvar(gastos);
  render();

  form.reset();
  campos.data.value = hojeISO();
  campos.descricao.focus();
  mostrarToast("Gasto cadastrado!");
});

lista.addEventListener("click", (e) => {
  const btn = e.target.closest(".btn-excluir");
  if (!btn) return;
  if (!confirm("Excluir este gasto?")) return;
  gastos = gastos.filter((g) => g.id !== btn.dataset.id);
  salvar(gastos);
  render();
  mostrarToast("Gasto excluído.");
});

Object.values(campos).forEach((c) =>
  c.addEventListener("input", () => c.classList.remove("invalido"))
);

campos.data.value = hojeISO();
render();
