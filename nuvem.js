/* ================= Conta e sincronização (Supabase) =================
   Os lançamentos ficam na tabela "registros" do Supabase, um por linha, e cada conta só
   enxerga as próprias linhas (regra no banco). O navegador guarda uma cópia para o site abrir
   rápido e para não perder nada se a internet cair: o que faltou enviar sobe depois. */
const Nuvem = (() => {
  const URL_PROJETO = "https://vvnaobxwsaajdhtgmhqd.supabase.co";
  // Chave publicável: é feita para ficar no site. Quem protege os dados é o login + a regra do banco.
  const CHAVE_PUBLICAVEL = "sb_publishable_tYxH1PyMzN9nWEhhTvKD6A_kU2AlZWO";
  const POR_PAGINA = 1000;
  const ATUALIZAR_A_CADA = 60000;

  const el = (id) => document.getElementById(id);
  let cliente = null;
  let app = null; // { lerRegistros, aplicarRegistros, lerLegado, apagarLegado, iniciar }
  let usuario = null;
  let local = {}; // estado atual: { "tipo|id": conteudo }
  let base = {}; // última versão confirmada pelo banco
  let fila = Promise.resolve();
  let pronto = false;
  let saindo = false;

  /* ---------- Cópia no navegador ---------- */
  const chave = (nome) => `controle-financas:${usuario.id}:${nome}`;
  function lerCopia(nome) {
    try {
      return JSON.parse(localStorage.getItem(chave(nome)));
    } catch {
      return null;
    }
  }
  function guardarCopia() {
    try {
      localStorage.setItem(chave("dados"), JSON.stringify(local));
      localStorage.setItem(chave("base"), JSON.stringify(base));
      return true;
    } catch {
      return false; // navegador sem espaço ou bloqueado: segue só com a nuvem
    }
  }

  /* ---------- Comparação ---------- */
  // O banco devolve os campos em outra ordem, então compara com as chaves ordenadas
  function texto(v) {
    if (Array.isArray(v)) return `[${v.map(texto).join(",")}]`;
    if (v && typeof v === "object")
      return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${texto(v[k])}`).join(",")}}`;
    return JSON.stringify(v ?? null);
  }
  function diferencas(de, para) {
    const salvar = Object.keys(para).filter((k) => !(k in de) || texto(de[k]) !== texto(para[k]));
    const apagar = Object.keys(de).filter((k) => !(k in para));
    return { salvar, apagar, total: salvar.length + apagar.length };
  }
  function separar(k) {
    const i = k.indexOf("|");
    return { tipo: k.slice(0, i), id: k.slice(i + 1) };
  }

  /* ---------- Banco ---------- */
  async function buscarTudo() {
    const tudo = {};
    for (let inicio = 0; ; inicio += POR_PAGINA) {
      const { data, error } = await cliente
        .from("registros")
        .select("tipo,id,conteudo")
        .order("atualizado_em")
        .order("tipo")
        .order("id")
        .range(inicio, inicio + POR_PAGINA - 1);
      if (error) throw error;
      data.forEach((r) => (tudo[`${r.tipo}|${r.id}`] = r.conteudo));
      if (data.length < POR_PAGINA) return tudo;
    }
  }

  async function enviar(conta) {
    const dif = diferencas(base, local);
    if (!dif.total) return;
    const enviados = Object.fromEntries(dif.salvar.map((k) => [k, JSON.parse(JSON.stringify(local[k]))]));
    for (let i = 0; i < dif.salvar.length; i += 500) {
      const linhas = dif.salvar.slice(i, i + 500).map((k) => ({ user_id: conta, ...separar(k), conteudo: enviados[k] }));
      const { error } = await cliente.from("registros").upsert(linhas, { onConflict: "user_id,tipo,id" });
      if (error) throw error;
    }
    for (const k of dif.apagar) {
      const { tipo, id } = separar(k);
      const { error } = await cliente.from("registros").delete().eq("tipo", tipo).eq("id", id);
      if (error) throw error;
    }
    if (usuario?.id !== conta) return;
    base = { ...base, ...enviados };
    dif.apagar.forEach((k) => delete base[k]);
    guardarCopia();
  }

  // Junta o que veio do banco com o que ainda não foi enviado daqui, e envia
  async function sincronizarAgora() {
    if (!usuario) return;
    const conta = usuario.id;
    situacao("enviando");
    try {
      const remoto = await buscarTudo();
      if (usuario?.id !== conta) return;
      const pendente = diferencas(base, local);
      const junto = { ...remoto };
      pendente.salvar.forEach((k) => (junto[k] = local[k]));
      pendente.apagar.forEach((k) => delete junto[k]);
      const mudou = diferencas(local, junto).total > 0;
      base = remoto;
      local = junto;
      guardarCopia();
      if (mudou) app.aplicarRegistros(local);
      // Se algo for lançado durante o envio, a volta seguinte pega
      while (usuario?.id === conta && diferencas(base, local).total) await enviar(conta);
      situacao("ok");
      return true;
    } catch (erro) {
      console.error("Falha ao sincronizar:", erro);
      situacao("pendente");
      return false;
    }
  }
  function sincronizar() {
    fila = fila.then(sincronizarAgora);
    return fila;
  }

  function situacao(qual) {
    const faltam = diferencas(base, local).total;
    const textos = {
      enviando: faltam ? "Salvando…" : "Atualizando…",
      ok: "Salvo na sua conta",
      pendente: faltam ? "Sem conexão: falta enviar" : "Sem conexão",
    };
    el("conta-situacao").textContent = textos[qual];
    el("conta").dataset.situacao = qual;
    el("conta").title = textos[qual];
  }

  /* ---------- Tela de login ---------- */
  function mensagem(textoMsg, ok = false) {
    el("login-msg").textContent = textoMsg;
    el("login-msg").classList.toggle("ok", ok);
  }
  function traduzir(erro) {
    const codigo = erro?.code || "";
    if (codigo === "invalid_credentials") return "E-mail ou senha incorretos.";
    if (codigo === "email_not_confirmed") return "Esse e-mail ainda não foi confirmado.";
    if (codigo === "weak_password") return "Senha fraca. Use pelo menos 8 caracteres, com letras e números.";
    if (codigo === "same_password") return "A nova senha precisa ser diferente da atual.";
    if (codigo.includes("rate_limit") || erro?.status === 429) return "Muitas tentativas. Espere alguns minutos e tente de novo.";
    if (erro?.name === "AuthRetryableFetchError" || !navigator.onLine) return "Sem conexão com o servidor. Confira a internet e tente de novo.";
    return "Não deu certo agora. Tente de novo em instantes.";
  }
  // modo: "entrar" ou "nova-senha"
  function mostrarLogin(modo = "entrar") {
    const nova = modo === "nova-senha";
    el("login").dataset.modo = modo;
    el("login-titulo").textContent = nova ? "Crie uma nova senha" : "Entrar";
    el("login-sub").textContent = nova ? "Ela vale para todos os aparelhos." : "Seus lançamentos em qualquer aparelho.";
    el("login-campo-email").hidden = nova;
    el("login-esqueci").hidden = nova;
    el("login-senha").autocomplete = nova ? "new-password" : "current-password";
    el("login-botao").textContent = nova ? "Salvar nova senha" : "Entrar";
    el("carregando").hidden = true;
    el("app").hidden = true;
    el("login").hidden = false;
  }

  async function aoEnviarLogin(e) {
    e.preventDefault();
    const nova = el("login").dataset.modo === "nova-senha";
    const email = el("login-email").value.trim();
    const senha = el("login-senha").value;
    if ((!nova && !email) || !senha) return mensagem(nova ? "Digite a nova senha." : "Preencha o e-mail e a senha.");
    if (nova && senha.length < 8) return mensagem("Use pelo menos 8 caracteres.");
    const botao = el("login-botao");
    botao.disabled = true;
    mensagem("");
    try {
      const { data, error } = nova
        ? await cliente.auth.updateUser({ password: senha })
        : await cliente.auth.signInWithPassword({ email, password: senha });
      if (error) return mensagem(traduzir(error));
      el("login-senha").value = "";
      await entrar(data.user);
    } finally {
      botao.disabled = false;
    }
  }

  async function aoEsquecer() {
    const email = el("login-email").value.trim();
    if (!email) {
      mensagem("Digite seu e-mail primeiro e clique de novo.");
      return el("login-email").focus();
    }
    const { error } = await cliente.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error) return mensagem(traduzir(error));
    mensagem("Se esse e-mail tiver conta, o link para trocar a senha chega em instantes.", true);
  }

  async function sair() {
    if (diferencas(base, local).total) await sincronizar();
    const faltam = diferencas(base, local).total;
    if (faltam && !confirm("Há lançamentos que ainda não foram enviados para a sua conta. Se sair agora, eles serão perdidos. Sair mesmo assim?")) return;
    saindo = true;
    const { error } = await cliente.auth.signOut({ scope: "local" });
    if (error) console.error("Falha ao encerrar a sessão:", error);
    encerrar(true);
  }
  // Volta para o login e tira a cópia dos dados deste navegador. Se a sessão caiu sozinha com algo
  // ainda não enviado, a cópia fica guardada e sobe no próximo login.
  function encerrar(descartar = false) {
    if (usuario && (descartar || !diferencas(base, local).total)) {
      localStorage.removeItem(chave("dados"));
      localStorage.removeItem(chave("base"));
    }
    usuario = null;
    location.replace(location.pathname);
  }

  /* ---------- Entrada ---------- */
  async function entrar(novoUsuario) {
    if (pronto) return;
    pronto = true;
    usuario = novoUsuario;
    const copia = lerCopia("dados");
    local = copia || {};
    base = (copia && lerCopia("base")) || {};

    // Lançamentos feitos neste navegador antes de existir login entram na conta
    const legado = app.lerLegado();
    local = { ...legado, ...local };
    const guardou = guardarCopia();
    if (guardou) app.apagarLegado(); // já está na cópia da conta, que sobe na sincronização

    el("conta-email").textContent = usuario.email;
    // Com cópia local abre na hora; sem cópia, espera a nuvem para não mostrar tudo zerado
    let chegou = true;
    if (!copia) {
      el("login").hidden = true;
      el("carregando").hidden = false;
      chegou = await sincronizar();
    }
    el("login").hidden = true;
    el("carregando").hidden = true;
    el("app").hidden = false;
    app.aplicarRegistros(local);
    app.iniciar();
    if (copia) await sincronizar();
    else if (!chegou) app.avisar("Sem conexão: seus lançamentos aparecem assim que a internet voltar.");
    if (!guardou && !diferencas(base, local).total) app.apagarLegado();

    const atualizar = () => document.visibilityState === "visible" && sincronizar();
    document.addEventListener("visibilitychange", atualizar);
    window.addEventListener("online", atualizar);
    setInterval(atualizar, ATUALIZAR_A_CADA);
  }

  async function iniciar(integracao) {
    app = integracao;
    const retorno = new URLSearchParams(location.hash.slice(1));
    const recuperando = retorno.get("type") === "recovery";
    const linkInvalido = retorno.has("error");
    if (!window.supabase) {
      mostrarLogin();
      return mensagem("O site não carregou por completo. Atualize a página.");
    }
    cliente = window.supabase.createClient(URL_PROJETO, CHAVE_PUBLICAVEL);
    el("form-login").addEventListener("submit", aoEnviarLogin);
    el("login-esqueci").addEventListener("click", aoEsquecer);
    el("conta-sair").addEventListener("click", sair);
    // Saiu em outra aba: encerra aqui também
    cliente.auth.onAuthStateChange((evento) => {
      if (evento === "SIGNED_OUT" && usuario && !saindo) setTimeout(() => encerrar(), 0);
    });

    const { data, error } = await cliente.auth.getSession();
    if (recuperando && data.session) return mostrarLogin("nova-senha");
    if (data.session) return entrar(data.session.user);
    mostrarLogin();
    if (error) mensagem(traduzir(error));
    if (linkInvalido || recuperando) mensagem("Esse link expirou ou já foi usado. Peça outro em \"Esqueci a senha\".");
  }

  // Chamado a cada lançamento ou exclusão
  function salvar() {
    local = app.lerRegistros();
    guardarCopia();
    sincronizar();
  }

  return { iniciar, salvar };
})();
