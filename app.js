"use strict";

const CONFIG = window.EBD_CONFIG || {};
const API_URL = String(CONFIG.API_URL || "").trim();
const MODO_DEMO = !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec(?:\?.*)?$/.test(API_URL);
const CHAVE_SESSAO = "ebd:sessao:v1";
const CHAVE_DEMO = "ebd:demonstracao:v1";
const CHAVE_PENDENCIAS = "ebd:pendencias:v1";

const estado = {
  sessao: null,
  dados: null,
  aba: "inicio",
  carregando: true,
  erro: "",
  mostrarReflexao: false,
  classeRelatorio: null,
  classeAberta: null,
  transferencia: null,
  chamada: null,
  instalacao: null,
  sincronizando: false,
};

const $app = document.querySelector("#app");
const $toast = document.querySelector("#toast");
let toastTimer = null;

function escapar(valor) {
  return String(valor ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function hojeISO() {
  const agora = new Date();
  const local = new Date(agora.getTime() - agora.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function isoParaBR(iso) {
  const [ano, mes, dia] = String(iso).split("-");
  return dia && mes && ano ? `${dia}/${mes}/${ano}` : String(iso || "");
}

function brParaISO(br) {
  const partes = String(br || "").trim().split("/");
  if (partes.length !== 3) return "";
  const [dia, mes, ano] = partes;
  return `${ano}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}`;
}

function dataBRDeISODate(data) {
  return isoParaBR(data.toISOString().slice(0, 10));
}

function somarDiasISO(iso, dias) {
  const data = new Date(`${iso}T12:00:00`);
  data.setDate(data.getDate() + dias);
  return data.toISOString().slice(0, 10);
}

function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function parseMoeda(texto) {
  const limpo = String(texto || "")
    .trim()
    .replace(/R\$\s?/gi, "")
    .replace(/\s/g, "");
  if (!limpo) return 0;
  const normalizado = limpo.includes(",")
    ? limpo.replaceAll(".", "").replace(",", ".")
    : limpo;
  const numero = Number(normalizado);
  return Number.isFinite(numero) ? numero : NaN;
}

function mostrarToast(mensagem, erro = false) {
  window.clearTimeout(toastTimer);
  $toast.textContent = mensagem;
  $toast.className = `toast${erro ? " error-toast" : ""}`;
  $toast.hidden = false;
  toastTimer = window.setTimeout(() => { $toast.hidden = true; }, 5200);
}

function lerJSON(chave, padrao) {
  try {
    const texto = localStorage.getItem(chave);
    return texto ? JSON.parse(texto) : padrao;
  } catch {
    return padrao;
  }
}

function gravarJSON(chave, valor) {
  localStorage.setItem(chave, JSON.stringify(valor));
}

/* ------------------------------------------------------------------ */
/* Dados fictícios do modo demonstração                                */
/* ------------------------------------------------------------------ */

function domingosAnteriores(quantidade) {
  const hoje = new Date(`${hojeISO()}T12:00:00`);
  const deslocamento = hoje.getDay() === 0 ? 7 : hoje.getDay();
  const ultimoDomingo = new Date(hoje);
  ultimoDomingo.setDate(hoje.getDate() - deslocamento);
  return Array.from({ length: quantidade }, (_, indice) => {
    const data = new Date(ultimoDomingo);
    data.setDate(ultimoDomingo.getDate() - (quantidade - 1 - indice) * 7);
    return dataBRDeISODate(data);
  });
}

function criarBancoDemo() {
  const datas = domingosAnteriores(3);
  const classes = [
    { id_classe: 1, nome_classe: "Jovens (demonstração)", professor: "Professora Exemplo", faixa_etaria: "15 a 25 anos", ativa: 1 },
    { id_classe: 2, nome_classe: "Adultos (demonstração)", professor: "Professor Exemplo", faixa_etaria: "26 anos ou mais", ativa: 1 },
    { id_classe: 3, nome_classe: "Juniores (demonstração)", professor: "Professora Exemplo", faixa_etaria: "9 a 14 anos", ativa: 1 },
  ];
  const nomes = [
    [1, "Aluno Exemplo 01"], [1, "Aluna Exemplo 02"], [1, "Aluno Exemplo 03"], [1, "Aluna Exemplo 04"],
    [2, "Aluno Exemplo 05"], [2, "Aluna Exemplo 06"], [2, "Aluno Exemplo 07"], [2, "Aluna Exemplo 08"],
    [3, "Aluno Exemplo 09"], [3, "Aluna Exemplo 10"], [3, "Aluno Exemplo 11"], [3, "Aluna Exemplo 12"],
  ];
  const alunos = nomes.map(([idClasse, nome], indice) => ({
    id_aluno: indice + 1,
    id_classe: idClasse,
    nome_aluno: nome,
    data_matricula: datas[0],
    status: "ativo",
  }));
  const padraoPresenca = [
    [1, 1, 1, 0], [1, 1, 0, 1], [0, 0, 0, 0],
    [1, 0, 1, 1], [1, 1, 1, 0], [1, 1, 1, 1],
    [1, 1, 0, 1], [0, 0, 0, 0], [1, 1, 1, 0],
  ];
  const presencas = [];
  datas.forEach((data, indiceData) => {
    alunos.forEach((aluno, indiceAluno) => {
      const presente = padraoPresenca[indiceData][indiceAluno % 4];
      presencas.push({
        data,
        id_classe: aluno.id_classe,
        id_aluno: aluno.id_aluno,
        presente,
        biblia: presente && indiceAluno % 3 !== 0 ? 1 : 0,
        revista: presente && indiceAluno % 2 === 0 ? 1 : 0,
        observacao: "",
      });
    });
  });
  const chamadas = [];
  datas.forEach((data, indiceData) => {
    classes.forEach((classe, indiceClasse) => {
      chamadas.push({
        data,
        id_classe: classe.id_classe,
        oferta: 35 + indiceData * 7 + indiceClasse * 11,
        professor_do_dia: classe.professor,
        observacao: indiceData === 0 ? "Lançamento fictício de demonstração" : "",
        lancado_por: "Demonstração",
        lancado_em: `${data} 10:00`,
      });
    });
  });

  return {
    classes,
    alunos,
    presencas,
    chamadas,
    visitantes: [
      { data: datas[2], id_classe: 1, nome_visitante: "Visitante Exemplo", telefone: "", convidado_por: "Aluno Exemplo 01", virou_membro: 0 },
    ],
    devocionais: [
      {
        data: isoParaBR(hojeISO()),
        versiculo: "Lâmpada para os meus pés é a tua palavra, e luz para o meu caminho.",
        referencia: "Salmos 119.105",
        reflexao: "Texto fictício de demonstração: a Palavra ilumina o próximo passo. Na versão real, este conteúdo vem da aba Devocionais da planilha.",
      },
    ],
  };
}

function bancoDemo() {
  let banco = lerJSON(CHAVE_DEMO, null);
  if (!banco || !Array.isArray(banco.classes)) {
    banco = criarBancoDemo();
    gravarJSON(CHAVE_DEMO, banco);
  }
  return banco;
}

function salvarBancoDemo(banco) {
  gravarJSON(CHAVE_DEMO, banco);
}

const ACESSOS_DEMO = {
  "ALUNO-DEMO": { perfil: "aluno", idClasse: "1", nome: "Classe Jovens (demonstração)" },
  "PROF-DEMO": { perfil: "professor", idClasse: "1", nome: "Professora Exemplo" },
  "COORD-DEMO": { perfil: "coordenacao", idClasse: "todas", nome: "Coordenação (demonstração)" },
  "VISUAL-DEMO": { perfil: "visualizador", idClasse: "todas", nome: "Visualização (demonstração)" },
};

function filtrarDados(sessao, banco) {
  const copia = structuredClone(banco);
  const restringir = sessao.perfil === "aluno" || (sessao.perfil === "professor" && sessao.idClasse !== "todas");
  if (restringir) {
    const id = String(sessao.idClasse);
    for (const chave of ["classes", "alunos", "presencas", "chamadas", "visitantes"]) {
      copia[chave] = (copia[chave] || []).filter((item) => String(item.id_classe) === id);
    }
  }
  copia.classes = (copia.classes || []).filter((classe) => String(classe.ativa) === "1");
  const hoje = isoParaBR(hojeISO());
  const devocional = (copia.devocionais || []).find((item) => item.data === hoje) || (copia.devocionais || [])[0] || null;
  return {
    ok: true,
    sessao,
    classes: copia.classes,
    alunos: copia.alunos || [],
    presencas: copia.presencas || [],
    chamadas: copia.chamadas || [],
    visitantes: copia.visitantes || [],
    devocional,
    hoje,
  };
}

/* ------------------------------------------------------------------ */
/* Comunicação com Apps Script / demonstração                          */
/* ------------------------------------------------------------------ */

async function chamarAPI(corpo) {
  const controlador = new AbortController();
  const limite = window.setTimeout(() => controlador.abort(), 25000);
  try {
    const resposta = await fetch(API_URL, {
      method: "POST",
      // text/plain evita o preflight de CORS que o Apps Script não responde.
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(corpo),
      signal: controlador.signal,
      redirect: "follow",
    });
    if (!resposta.ok) throw new Error(`A planilha respondeu com erro ${resposta.status}.`);
    const dados = await resposta.json();
    if (!dados || typeof dados !== "object") throw new Error("Resposta inválida da planilha.");
    return dados;
  } catch (erro) {
    if (erro.name === "AbortError") throw new Error("A planilha demorou demais para responder. Confira a internet e tente de novo.");
    throw erro;
  } finally {
    window.clearTimeout(limite);
  }
}

async function apiLogin(codigo) {
  const codigoLimpo = String(codigo || "").trim().toUpperCase();
  if (!codigoLimpo) return { ok: false, erro: "Digite o código de acesso." };
  if (MODO_DEMO) {
    const acesso = ACESSOS_DEMO[codigoLimpo];
    if (!acesso) return { ok: false, erro: "Código de demonstração não encontrado. Use um dos códigos mostrados abaixo." };
    return { ok: true, sessao: { ...acesso, codigo: codigoLimpo, demo: true } };
  }
  const resposta = await chamarAPI({ acao: "login", codigo: codigoLimpo });
  if (resposta.ok && resposta.sessao) resposta.sessao = { ...resposta.sessao, codigo: codigoLimpo, demo: false };
  return resposta;
}

async function apiDados(sessao) {
  if (MODO_DEMO) return filtrarDados(sessao, bancoDemo());
  const resposta = await chamarAPI({ acao: "dados", codigo: sessao.codigo });
  if (resposta.ok) resposta.sessao = { ...resposta.sessao, codigo: sessao.codigo, demo: false };
  return resposta;
}

async function apiSalvarChamada(sessao, lancamento) {
  if (sessao?.perfil === "visualizador") return { ok: false, erro: "Seu acesso é somente para visualização." };
  if (!MODO_DEMO) return chamarAPI({ acao: "salvarChamada", codigo: sessao.codigo, ...lancamento });

  const banco = bancoDemo();
  const mesmaChave = (item) => item.data === lancamento.data && String(item.id_classe) === String(lancamento.idClasse);
  banco.presencas = banco.presencas.filter((item) => !mesmaChave(item));
  banco.chamadas = banco.chamadas.filter((item) => !mesmaChave(item));
  banco.visitantes = banco.visitantes.filter((item) => !mesmaChave(item));
  for (const presenca of lancamento.presencas) {
    banco.presencas.push({
      data: lancamento.data,
      id_classe: lancamento.idClasse,
      id_aluno: presenca.idAluno,
      presente: presenca.presente ? 1 : 0,
      biblia: presenca.presente && presenca.biblia ? 1 : 0,
      revista: presenca.presente && presenca.revista ? 1 : 0,
      observacao: presenca.observacao || "",
    });
  }
  banco.chamadas.push({
    data: lancamento.data,
    id_classe: lancamento.idClasse,
    oferta: lancamento.oferta,
    professor_do_dia: lancamento.professorDoDia,
    observacao: lancamento.observacao,
    lancado_por: sessao.nome,
    lancado_em: new Date().toLocaleString("pt-BR"),
  });
  for (const visitante of lancamento.visitantes) {
    banco.visitantes.push({
      data: lancamento.data,
      id_classe: lancamento.idClasse,
      nome_visitante: visitante.nome,
      telefone: visitante.telefone || "",
      convidado_por: visitante.convidadoPor || "",
      virou_membro: 0,
    });
  }
  salvarBancoDemo(banco);
  return { ok: true, mensagem: "Chamada de demonstração salva neste navegador." };
}

async function apiMatricular(sessao, idClasse, nome) {
  if (sessao?.perfil === "visualizador") return { ok: false, erro: "Seu acesso é somente para visualização." };
  if (!MODO_DEMO) return chamarAPI({ acao: "matricularAluno", codigo: sessao.codigo, idClasse, nome });
  const banco = bancoDemo();
  const novoId = Math.max(0, ...banco.alunos.map((aluno) => Number(aluno.id_aluno) || 0)) + 1;
  banco.alunos.push({
    id_aluno: novoId,
    id_classe: idClasse,
    nome_aluno: nome,
    data_matricula: isoParaBR(hojeISO()),
    status: "ativo",
  });
  salvarBancoDemo(banco);
  return { ok: true, idAluno: novoId };
}

function normalizarNome(nome) {
  return String(nome || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

async function apiTransferir(sessao, idAluno, idClasseDestino) {
  if (!MODO_DEMO) {
    return chamarAPI({ acao: "transferirAluno", codigo: sessao.codigo, idAluno, idClasseDestino });
  }
  if (sessao.perfil === "visualizador") {
    return { ok: false, erro: "Seu acesso é somente para visualização." };
  }
  if (sessao.perfil !== "coordenacao") {
    return { ok: false, erro: "Somente a coordenação pode transferir alunos de sala. Peça para a secretaria ou para a coordenação fazer a transferência." };
  }
  const banco = bancoDemo();
  const aluno = banco.alunos.find((item) => String(item.id_aluno) === String(idAluno));
  if (!aluno) return { ok: false, erro: "Aluno não encontrado." };
  if (String(aluno.status).toLowerCase() !== "ativo") {
    return { ok: false, erro: "Este aluno não está ativo, então não pode ser transferido." };
  }
  const destino = banco.classes.find((classe) =>
    String(classe.id_classe) === String(idClasseDestino) && String(classe.ativa) === "1");
  if (!destino) return { ok: false, erro: "Sala de destino não encontrada ou inativa." };
  if (String(aluno.id_classe) === String(idClasseDestino)) {
    return { ok: false, erro: "O aluno já está nesta sala. Escolha uma sala de destino diferente." };
  }
  const duplicado = banco.alunos.some((item) =>
    String(item.id_aluno) !== String(idAluno) &&
    String(item.id_classe) === String(idClasseDestino) &&
    normalizarNome(item.nome_aluno) === normalizarNome(aluno.nome_aluno) &&
    String(item.status).toLowerCase() === "ativo");
  if (duplicado) return { ok: false, erro: "Já existe aluno ativo com este nome na sala de destino." };
  const idOrigem = aluno.id_classe;
  aluno.id_classe = destino.id_classe;
  salvarBancoDemo(banco);
  return { ok: true, idAluno, idClasseOrigem: idOrigem, idClasseDestino: destino.id_classe, mensagem: "Aluno transferido de sala." };
}

function pendencias() {
  const lista = lerJSON(CHAVE_PENDENCIAS, []);
  return Array.isArray(lista) ? lista : [];
}

function guardarPendencia(lancamento) {
  const lista = pendencias().filter((item) => !(
    item.lancamento.data === lancamento.data &&
    String(item.lancamento.idClasse) === String(lancamento.idClasse)
  ));
  lista.push({ lancamento, guardadoEm: new Date().toISOString() });
  gravarJSON(CHAVE_PENDENCIAS, lista);
}

async function sincronizarPendencias(mostrarResultado = true) {
  if (MODO_DEMO || !estado.sessao || estado.sincronizando) return;
  if (estado.sessao.perfil === "visualizador") return; // somente leitura: nada a enviar
  const lista = pendencias();
  if (!lista.length) {
    if (mostrarResultado) mostrarToast("Não há chamada pendente para enviar.");
    return;
  }
  if (!navigator.onLine) {
    if (mostrarResultado) mostrarToast("Sem internet. A chamada continua guardada neste aparelho.", true);
    return;
  }
  estado.sincronizando = true;
  const restantes = [];
  let enviadas = 0;
  for (const item of lista) {
    try {
      const resposta = await apiSalvarChamada(estado.sessao, item.lancamento);
      if (!resposta.ok) throw new Error(resposta.erro || "A planilha recusou o lançamento.");
      enviadas += 1;
    } catch {
      restantes.push(item);
    }
  }
  gravarJSON(CHAVE_PENDENCIAS, restantes);
  estado.sincronizando = false;
  if (enviadas) await recarregarDados(false);
  if (mostrarResultado) {
    mostrarToast(
      restantes.length
        ? `${enviadas} chamada(s) enviada(s); ${restantes.length} continua(m) pendente(s).`
        : "Chamada pendente enviada para a planilha.",
      restantes.length > 0
    );
  }
  renderizar(false);
}

/* ------------------------------------------------------------------ */
/* Renderização                                                        */
/* ------------------------------------------------------------------ */

function alunosAtivos(dados = estado.dados) {
  return (dados?.alunos || []).filter((aluno) => String(aluno.status).toLowerCase() === "ativo");
}

function classePorId(id) {
  return (estado.dados?.classes || []).find((classe) => String(classe.id_classe) === String(id));
}

function somenteVisualizacao() {
  return estado.sessao?.perfil === "visualizador";
}

function rotuloPerfil(perfil) {
  return {
    aluno: "Aluno",
    professor: "Professor",
    coordenacao: "Coordenação",
    visualizador: "Visualização",
  }[perfil] || perfil;
}

function podeLancar(idClasse) {
  if (!estado.sessao) return false;
  if (estado.sessao.perfil === "coordenacao") return true;
  return estado.sessao.perfil === "professor" &&
    (estado.sessao.idClasse === "todas" || String(estado.sessao.idClasse) === String(idClasse));
}

function abasDisponiveis() {
  if (estado.sessao?.perfil === "aluno") {
    return [["inicio", "Início", "⌂"], ["classes", "Classe", "👥"]];
  }
  return [
    ["inicio", "Início", "⌂"],
    ["chamada", "Chamada", "☑"],
    ["relatorio", "Relatório", "▥"],
    ["classes", "Classes", "👥"],
  ];
}

function tituloAba() {
  return {
    inicio: "Escola Bíblica Dominical",
    chamada: "Chamada",
    relatorio: "Relatório",
    classes: estado.sessao?.perfil === "aluno" ? "Minha classe" : "Classes",
  }[estado.aba] || "EBD";
}

function renderizar(moverFoco = true) {
  $app.setAttribute("aria-busy", estado.carregando ? "true" : "false");
  if (estado.carregando) {
    $app.innerHTML = `<main class="loading-screen" id="conteudo"><div class="brand-mark" aria-hidden="true">EBD</div><p>Carregando…</p></main>`;
    return;
  }
  if (!estado.sessao) {
    $app.innerHTML = telaLogin();
    ligarLogin();
    return;
  }
  if (!estado.dados) {
    $app.innerHTML = `
      <main class="login-wrap" id="conteudo">
        <section class="login-card" aria-labelledby="titulo-erro">
          <div class="brand-mark" aria-hidden="true">EBD</div>
          <h1 id="titulo-erro">Não foi possível carregar</h1>
          <p class="subtitle">${escapar(estado.erro || "Confira a internet e tente novamente.")}</p>
          <div class="btn-row">
            <button class="btn btn-primary" type="button" data-acao="recarregar">Tentar de novo</button>
            <button class="btn btn-secondary" type="button" data-acao="sair">Sair</button>
          </div>
        </section>
      </main>`;
    ligarAcoesGerais();
    return;
  }

  const conteudo = {
    inicio: telaInicio,
    chamada: telaChamada,
    relatorio: telaRelatorio,
    classes: telaClasses,
  }[estado.aba]();

  $app.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="topbar-inner">
          <div class="logo" aria-hidden="true">EBD</div>
          <div>
            <h1>${escapar(tituloAba())}</h1>
            <p>${escapar(estado.sessao.nome || "EBD")} · ${escapar(rotuloPerfil(estado.sessao.perfil))}${CONFIG.NOME_IGREJA ? ` · ${escapar(CONFIG.NOME_IGREJA)}` : ""}</p>
          </div>
          <div class="top-actions">
            <button class="icon-button" type="button" data-acao="recarregar" aria-label="Atualizar dados" title="Atualizar dados">↻</button>
            <button class="icon-button" type="button" data-acao="sair" aria-label="Sair" title="Sair">Sair</button>
          </div>
        </div>
        ${MODO_DEMO ? `<div class="mode-banner"><strong>Modo demonstração</strong> · dados fictícios, nada é enviado para a planilha.</div>` : ""}
        ${!navigator.onLine ? `<div class="mode-banner"><strong>Sem internet</strong> · você pode consultar o que já carregou; chamadas novas ficam pendentes.</div>` : ""}
      </header>
      <main class="content" id="conteudo" tabindex="-1">${conteudo}</main>
      <nav class="bottom-nav" aria-label="Navegação principal">
        <div class="bottom-nav-inner">
          ${abasDisponiveis().map(([id, rotulo, icone]) => `
            <button class="nav-btn" type="button" data-aba="${id}" ${estado.aba === id ? 'aria-current="page"' : ""}>
              <span class="nav-icon" aria-hidden="true">${icone}</span>${rotulo}
            </button>`).join("")}
        </div>
      </nav>
    </div>`;

  ligarAcoesGerais();
  if (estado.aba === "chamada") ligarChamada();
  if (estado.aba === "classes") ligarClasses();
  if (estado.aba === "relatorio") ligarRelatorio();
  if (moverFoco) document.querySelector("#conteudo")?.focus({ preventScroll: true });
}

function ligarAcoesGerais() {
  document.querySelectorAll("[data-aba]").forEach((botao) => {
    botao.addEventListener("click", () => {
      estado.aba = botao.dataset.aba;
      if (estado.aba === "chamada") prepararChamada();
      renderizar();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
  document.querySelectorAll("[data-acao='recarregar']").forEach((botao) => {
    botao.addEventListener("click", async () => {
      await recarregarDados(true);
      renderizar(false);
    });
  });
  document.querySelectorAll("[data-acao='sair']").forEach((botao) => {
    botao.addEventListener("click", sair);
  });
  document.querySelector("[data-acao='reflexao']")?.addEventListener("click", () => {
    estado.mostrarReflexao = !estado.mostrarReflexao;
    renderizar(false);
  });
  document.querySelector("[data-acao='instalar']")?.addEventListener("click", instalarApp);
  document.querySelector("[data-acao='sincronizar']")?.addEventListener("click", () => sincronizarPendencias(true));
  document.querySelector("[data-acao='reiniciar-demo']")?.addEventListener("click", () => {
    if (!window.confirm("Apagar as alterações da demonstração e voltar aos dados fictícios iniciais?")) return;
    localStorage.removeItem(CHAVE_DEMO);
    estado.chamada = null;
    recarregarDados(false).then(() => {
      mostrarToast("Demonstração reiniciada.");
      renderizar(false);
    });
  });
}

function telaLogin() {
  return `
    <main class="login-wrap" id="conteudo">
      <div class="login-hero">
        <p class="eyebrow">Estudo da Palavra de Deus</p>
        <h1 id="titulo-login">Escola Bíblica<br>Dominical</h1>
        <p class="tagline">Presença, cuidado e crescimento na Palavra — domingo após domingo, classe por classe.</p>
      </div>
      <section class="login-card" aria-labelledby="titulo-login">
        <div class="brand-mark" aria-hidden="true">EBD</div>
        <h2>Bem-vindo(a) à EBD</h2>
        <p class="subtitle">Entre com o código de acesso da sua classe ou o seu código de professor/coordenação.</p>
        ${estado.erro ? `<p class="error" role="alert">${escapar(estado.erro)}</p>` : ""}
        <form id="form-login">
          <div class="field">
            <label for="codigo">Código de acesso</label>
            <input id="codigo" name="codigo" autocomplete="one-time-code" autocapitalize="characters"
              spellcheck="false" required maxlength="40" placeholder="Digite seu código"
              aria-describedby="ajuda-codigo">
            <span class="hint" id="ajuda-codigo">Não compartilhe código de professor ou coordenação.</span>
          </div>
          <button class="btn btn-primary btn-block" type="submit" id="botao-entrar">Entrar</button>
        </form>
        ${MODO_DEMO ? `
          <div class="demo-codes" aria-label="Códigos de demonstração">
            <p>Modo demonstração — toque para testar:</p>
            <div class="demo-code-row">
              <button class="demo-code" type="button" data-codigo-demo="ALUNO-DEMO">Aluno</button>
              <button class="demo-code" type="button" data-codigo-demo="PROF-DEMO">Professor</button>
              <button class="demo-code" type="button" data-codigo-demo="COORD-DEMO">Coordenação</button>
              <button class="demo-code" type="button" data-codigo-demo="VISUAL-DEMO">Visualização</button>
            </div>
            <p class="small muted" style="margin:.65rem 0 0">Os nomes e números são fictícios e ficam só neste navegador.</p>
          </div>` : ""}
      </section>
    </main>`;
}

function ligarLogin() {
  const formulario = document.querySelector("#form-login");
  const campo = document.querySelector("#codigo");
  formulario?.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    await entrar(campo.value);
  });
  document.querySelectorAll("[data-codigo-demo]").forEach((botao) => {
    botao.addEventListener("click", () => entrar(botao.dataset.codigoDemo));
  });
  campo?.focus();
}

async function entrar(codigo) {
  const botao = document.querySelector("#botao-entrar");
  if (botao) { botao.disabled = true; botao.textContent = "Entrando…"; }
  estado.erro = "";
  try {
    const resposta = await apiLogin(codigo);
    if (!resposta.ok) {
      estado.erro = resposta.erro || "Não foi possível entrar.";
      renderizar(false);
      return;
    }
    estado.sessao = resposta.sessao;
    gravarJSON(CHAVE_SESSAO, estado.sessao);
    estado.aba = "inicio";
    await recarregarDados(false);
    if (estado.dados) mostrarToast(`Bem-vindo(a), ${estado.sessao.nome}.`);
    renderizar();
    sincronizarPendencias(false);
  } catch (erro) {
    estado.erro = erro.message || "Sem conexão. Confira a internet e tente de novo.";
    estado.sessao = null;
    renderizar(false);
  }
}

async function recarregarDados(avisar) {
  if (!estado.sessao) return;
  try {
    const resposta = await apiDados(estado.sessao);
    if (!resposta.ok) {
      estado.erro = resposta.erro || "Seu código não está mais ativo.";
      estado.sessao = null;
      estado.dados = null;
      localStorage.removeItem(CHAVE_SESSAO);
      return;
    }
    estado.sessao = resposta.sessao || estado.sessao;
    gravarJSON(CHAVE_SESSAO, estado.sessao);
    estado.dados = resposta;
    estado.erro = "";
    if (!estado.classeRelatorio && resposta.classes?.length) {
      estado.classeRelatorio = String(resposta.classes[0].id_classe);
    }
    if (avisar) mostrarToast("Dados atualizados.");
  } catch (erro) {
    estado.erro = erro.message || "Sem conexão com a planilha.";
    if (avisar) mostrarToast(estado.erro, true);
  }
}

function sair() {
  const lista = pendencias();
  if (!MODO_DEMO && lista.length && !window.confirm(
    `Há ${lista.length} chamada(s) ainda não enviada(s) neste aparelho. Sair mesmo assim? Ela continuará guardada para enviar quando você entrar de novo.`
  )) return;
  estado.sessao = null;
  estado.dados = null;
  estado.chamada = null;
  estado.transferencia = null;
  estado.erro = "";
  localStorage.removeItem(CHAVE_SESSAO);
  renderizar();
}

function cartaoInstalacao() {
  const instalado = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
  if (instalado) return "";
  const iphone = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (estado.instalacao) {
    return `<section class="card pending-card" style="margin-top:1rem">
      <p class="strong" style="margin-top:0">Instale o EBD no celular</p>
      <p class="muted">Ele abre como aplicativo, sem passar pelo navegador.</p>
      <button class="btn btn-gold" type="button" data-acao="instalar">Instalar aplicativo</button>
    </section>`;
  }
  if (iphone) {
    return `<section class="card pending-card" style="margin-top:1rem">
      <p class="strong" style="margin-top:0">Para instalar no iPhone</p>
      <p class="muted" style="margin-bottom:0">No Safari, toque em <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>.</p>
    </section>`;
  }
  return "";
}

async function instalarApp() {
  if (!estado.instalacao) return;
  estado.instalacao.prompt();
  await estado.instalacao.userChoice;
  estado.instalacao = null;
  renderizar(false);
}

function telaInicio() {
  const dados = estado.dados;
  const devocional = dados.devocional;
  const totalAlunos = alunosAtivos().length;
  const datas = [...new Set((dados.presencas || []).map((item) => item.data))].sort((a, b) => brParaISO(a).localeCompare(brParaISO(b)));
  const ultimaData = datas.at(-1);
  const presentesUltimo = ultimaData
    ? (dados.presencas || []).filter((item) => item.data === ultimaData && Number(item.presente) === 1).length
    : 0;
  const listaPendencias = pendencias();

  return `
    <section class="verse-card" aria-labelledby="titulo-versiculo">
      <p class="eyebrow" id="titulo-versiculo">Versículo do dia</p>
      ${devocional ? `
        <blockquote class="verse" style="margin:0">“${escapar(devocional.versiculo)}”</blockquote>
        <p class="verse-ref">${escapar(devocional.referencia)}</p>
        ${devocional.reflexao ? `
          <div class="btn-row">
            <button class="btn btn-gold" type="button" data-acao="reflexao" aria-expanded="${estado.mostrarReflexao}">
              ${estado.mostrarReflexao ? "Fechar devocional" : "Ler devocional"}
            </button>
          </div>
          ${estado.mostrarReflexao ? `<div class="reflection">${escapar(devocional.reflexao)}</div>` : ""}` : ""}
      ` : `<p class="verse">Cadastre um texto na aba Devocionais da planilha.</p>`}
    </section>

    <div class="stats" aria-label="Resumo da EBD">
      <div class="stat"><strong>${dados.classes.length}</strong><span>classes</span></div>
      <div class="stat"><strong>${totalAlunos}</strong><span>alunos ativos</span></div>
      <div class="stat ok"><strong>${presentesUltimo}</strong><span>presentes no último lançamento</span></div>
    </div>

    <section class="card community-card" style="margin-top:1rem" aria-labelledby="titulo-comunidade">
      <figure>
        <img src="assets/classe-ebd.webp" alt="Ilustração de uma classe da Escola Bíblica Dominical estudando a Bíblia ao redor da mesa" loading="lazy">
        <figcaption class="community-caption">
          <h3 id="titulo-comunidade">Aprendendo juntos, na Palavra</h3>
          <p>Cada domingo é uma oportunidade de abrir a Bíblia em comunidade, acolher quem chega e cuidar de quem faltou.</p>
        </figcaption>
      </figure>
    </section>

    ${listaPendencias.length && !somenteVisualizacao() ? `
      <section class="card pending-card" style="margin-top:1rem" aria-labelledby="titulo-pendencia">
        <h2 class="section-title" id="titulo-pendencia" style="margin-top:0">Chamada aguardando envio</h2>
        <p>Há ${listaPendencias.length} lançamento(s) guardado(s) neste aparelho por falta de conexão.</p>
        <button class="btn btn-gold" type="button" data-acao="sincronizar">Enviar agora</button>
      </section>` : ""}

    <h2 class="section-title">Hoje</h2>
    <section class="card">
      <p class="strong" style="margin-top:0">${escapar(dados.hoje || isoParaBR(hojeISO()))}</p>
      <p class="muted" style="margin-bottom:0">
        ${estado.sessao.perfil === "aluno"
          ? "Acompanhe sua classe e o devocional por aqui."
          : somenteVisualizacao()
            ? "Seu acesso é somente para visualização: acompanhe as classes, as chamadas e os relatórios por aqui."
            : "Use a aba Chamada para registrar presença, visitantes e oferta do domingo."}
      </p>
    </section>

    <h2 class="section-title">Avisos</h2>
    <section class="card">
      ${MODO_DEMO
        ? `<p class="strong" style="margin-top:0">Aviso de demonstração</p><p class="muted" style="margin-bottom:0">Na implantação real, combinem como os avisos serão atualizados: nesta primeira versão gratuita eles não vêm da planilha.</p>`
        : `<p class="muted" style="margin:0">Nesta primeira versão gratuita, avisos e lições continuam sendo comunicados pelos canais habituais da igreja.</p>`}
    </section>
    ${cartaoInstalacao()}`;
}

function prepararChamada(idClassePreferida = null, dataISO = hojeISO()) {
  const classes = estado.dados?.classes || [];
  // Visualizador consulta a chamada de qualquer sala (sem salvar).
  const permitidas = somenteVisualizacao()
    ? classes
    : classes.filter((classe) => podeLancar(classe.id_classe));
  const idClasse = String(
    idClassePreferida ||
    (estado.sessao.perfil === "professor" && estado.sessao.idClasse !== "todas"
      ? estado.sessao.idClasse
      : permitidas[0]?.id_classe || "")
  );
  const data = isoParaBR(dataISO);
  const alunos = alunosAtivos().filter((aluno) => String(aluno.id_classe) === idClasse);
  const marcas = {};
  for (const aluno of alunos) {
    const registro = (estado.dados.presencas || []).find((item) =>
      item.data === data && String(item.id_classe) === idClasse && String(item.id_aluno) === String(aluno.id_aluno));
    if (registro) {
      marcas[aluno.id_aluno] = {
        presente: Number(registro.presente) === 1,
        biblia: Number(registro.biblia) === 1,
        revista: Number(registro.revista) === 1,
        observacao: registro.observacao || "",
      };
    }
  }
  const chamadaExistente = (estado.dados.chamadas || []).find((item) =>
    item.data === data && String(item.id_classe) === idClasse);
  const visitantes = (estado.dados.visitantes || [])
    .filter((item) => item.data === data && String(item.id_classe) === idClasse)
    .map((item) => ({
      nome: item.nome_visitante || item.nome || "",
      telefone: item.telefone || "",
      convidadoPor: item.convidado_por || item.convidadoPor || "",
    }));

  estado.chamada = {
    idClasse,
    dataISO,
    marcas,
    visitantes,
    oferta: chamadaExistente ? String(chamadaExistente.oferta).replace(".", ",") : "",
    professorDoDia: chamadaExistente?.professor_do_dia || estado.sessao.nome,
    observacao: chamadaExistente?.observacao || "",
    jaExistia: Boolean(chamadaExistente),
    salvando: false,
  };
}

function faltasSeguidas(idAluno) {
  const registros = (estado.dados.presencas || [])
    .filter((item) => String(item.id_aluno) === String(idAluno))
    .sort((a, b) => brParaISO(a.data).localeCompare(brParaISO(b.data)))
    .slice(-3);
  return registros.length === 3 && registros.every((item) => Number(item.presente) === 0);
}

function telaChamada() {
  if (!estado.chamada) prepararChamada();
  const chamada = estado.chamada;
  const somenteLeitura = somenteVisualizacao();
  const classes = somenteLeitura
    ? (estado.dados.classes || [])
    : (estado.dados.classes || []).filter((classe) => podeLancar(classe.id_classe));
  if (!classes.length) {
    return `<section class="card empty">Seu código não tem permissão para lançar chamada.</section>`;
  }
  const classe = classePorId(chamada.idClasse) || classes[0];
  const alunos = alunosAtivos().filter((aluno) => String(aluno.id_classe) === String(classe.id_classe));
  const presentes = alunos.filter((aluno) => chamada.marcas[aluno.id_aluno]?.presente === true).length;
  const ausentes = alunos.filter((aluno) => chamada.marcas[aluno.id_aluno]?.presente === false).length;
  const semMarcar = alunos.length - presentes - ausentes;

  return `
    <div class="toolbar">
      <div class="field">
        <label for="classe-chamada">Classe</label>
        <select id="classe-chamada" ${classes.length === 1 ? "disabled" : ""}>
          ${classes.map((item) => `<option value="${escapar(item.id_classe)}" ${String(item.id_classe) === String(classe.id_classe) ? "selected" : ""}>${escapar(item.nome_classe)}</option>`).join("")}
        </select>
      </div>
      <div class="field">
        <label for="data-chamada">Data da aula</label>
        <input id="data-chamada" type="date" value="${escapar(chamada.dataISO)}" max="${somarDiasISO(hojeISO(), 7)}">
        ${somenteLeitura ? "" : `<span class="hint">Salvar de novo na mesma data e classe substitui o lançamento anterior.</span>`}
      </div>
    </div>

    ${somenteLeitura ? `<p class="readonly-banner" role="status">👁 Acesso somente para visualização — você pode consultar a chamada, sem alterar nada.</p>` : ""}
    ${chamada.jaExistia && !somenteLeitura ? `<p class="success" role="status">Já existe lançamento para esta classe nesta data. Você está revisando/corrigindo esse registro.</p>` : ""}
    ${chamada.jaExistia && somenteLeitura ? `<p class="success" role="status">Lançamento registrado para esta classe nesta data.</p>` : ""}

    <div class="stats" aria-label="Resumo da chamada">
      <div class="stat ok"><strong>${presentes}</strong><span>presentes</span></div>
      <div class="stat bad"><strong>${ausentes}</strong><span>ausentes</span></div>
      <div class="stat"><strong>${semMarcar}</strong><span>sem marcar</span></div>
    </div>

    <h2 class="section-title">Alunos — ${escapar(classe.nome_classe)}</h2>
    ${alunos.length ? `<div class="student-list">
      ${alunos.map((aluno) => {
        const marca = chamada.marcas[aluno.id_aluno] || {};
        return `<article class="card student-card">
          <div class="student-head">
            <h3 class="student-name">${escapar(aluno.nome_aluno)}</h3>
            ${faltasSeguidas(aluno.id_aluno) ? `<span class="badge badge-warning">3 faltas seguidas</span>` : ""}
          </div>
          <div class="attendance-actions" role="group" aria-label="Presença de ${escapar(aluno.nome_aluno)}">
            <button class="mark-btn present" type="button" data-marcar="presente" data-aluno="${escapar(aluno.id_aluno)}" aria-pressed="${marca.presente === true}" ${somenteLeitura ? "disabled" : ""}>✓ Presente</button>
            <button class="mark-btn absent" type="button" data-marcar="ausente" data-aluno="${escapar(aluno.id_aluno)}" aria-pressed="${marca.presente === false}" ${somenteLeitura ? "disabled" : ""}>× Ausente</button>
          </div>
          <div class="toggle-row" role="group" aria-label="Materiais de ${escapar(aluno.nome_aluno)}">
            <button class="toggle-btn" type="button" data-alternar="biblia" data-aluno="${escapar(aluno.id_aluno)}" aria-pressed="${Boolean(marca.biblia)}" ${somenteLeitura || marca.presente === false ? "disabled" : ""}>📖 Bíblia</button>
            <button class="toggle-btn" type="button" data-alternar="revista" data-aluno="${escapar(aluno.id_aluno)}" aria-pressed="${Boolean(marca.revista)}" ${somenteLeitura || marca.presente === false ? "disabled" : ""}>📰 Revista</button>
          </div>
        </article>`;
      }).join("")}
    </div>` : `<section class="card empty">Nenhum aluno ativo nesta classe.${somenteLeitura ? "" : " Matricule na aba Classes."}</section>`}

    <h2 class="section-title">Visitantes</h2>
    <section class="card">
      ${chamada.visitantes.length ? `<ul class="visitor-list">
        ${chamada.visitantes.map((visitante, indice) => `<li class="visitor-item">
          <div><strong>${escapar(visitante.nome)}</strong>
            ${visitante.telefone || visitante.convidadoPor ? `<br><span class="muted small">${escapar([visitante.telefone, visitante.convidadoPor && `convidado por ${visitante.convidadoPor}`].filter(Boolean).join(" · "))}</span>` : ""}
          </div>
          ${somenteLeitura ? "" : `<button class="remove-btn" type="button" data-remover-visitante="${indice}" aria-label="Remover visitante ${escapar(visitante.nome)}">×</button>`}
        </li>`).join("")}
      </ul>` : `<p class="muted">Nenhum visitante registrado ainda.</p>`}
      ${somenteLeitura ? "" : `<form id="form-visitante">
        <div class="form-grid">
          <div class="field">
            <label for="visitante-nome">Nome do visitante</label>
            <input id="visitante-nome" maxlength="100" autocomplete="off" placeholder="Nome completo">
          </div>
          <div class="field">
            <label for="visitante-telefone">Telefone <span class="hint">(opcional)</span></label>
            <input id="visitante-telefone" maxlength="30" inputmode="tel" autocomplete="off" placeholder="Telefone opcional">
          </div>
          <div class="field">
            <label for="visitante-convidado">Convidado por <span class="hint">(opcional)</span></label>
            <input id="visitante-convidado" maxlength="100" autocomplete="off">
          </div>
        </div>
        <button class="btn btn-secondary" type="submit">Adicionar visitante</button>
        <p class="small muted">Colete telefone somente se a pessoa autorizar contato posterior.</p>
      </form>`}
    </section>

    <h2 class="section-title">Oferta e observações</h2>
    <section class="card">
      <div class="form-grid">
        <div class="field">
          <label for="oferta">Oferta da classe (R$)</label>
          <input id="oferta" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${escapar(chamada.oferta)}" ${somenteLeitura ? "readonly" : ""}>
        </div>
        <div class="field">
          <label for="professor-dia">Professor do dia</label>
          <input id="professor-dia" maxlength="100" value="${escapar(chamada.professorDoDia || estado.sessao.nome)}" ${somenteLeitura ? "readonly" : ""}>
        </div>
      </div>
      <div class="field">
        <label for="observacao-chamada">Observação <span class="hint">(opcional)</span></label>
        <textarea id="observacao-chamada" maxlength="500" placeholder="Ex.: lição aplicada, visita, motivo de cancelamento" ${somenteLeitura ? "readonly" : ""}>${escapar(chamada.observacao)}</textarea>
      </div>
      ${somenteLeitura ? "" : `<button class="btn btn-primary btn-block" type="button" id="salvar-chamada" ${chamada.salvando ? "disabled" : ""}>
        ${chamada.salvando ? "Salvando…" : MODO_DEMO ? "Salvar chamada de demonstração" : "Salvar chamada na planilha"}
      </button>`}
    </section>`;
}

function capturarCamposChamada() {
  if (!estado.chamada) return;
  estado.chamada.oferta = document.querySelector("#oferta")?.value ?? estado.chamada.oferta;
  estado.chamada.observacao = document.querySelector("#observacao-chamada")?.value ?? estado.chamada.observacao;
  estado.chamada.professorDoDia = document.querySelector("#professor-dia")?.value?.trim() || estado.sessao.nome;
}

function ligarChamada() {
  const somenteLeitura = somenteVisualizacao();
  document.querySelector("#classe-chamada")?.addEventListener("change", (evento) => {
    capturarCamposChamada();
    prepararChamada(evento.target.value, estado.chamada.dataISO);
    renderizar(false);
  });
  document.querySelector("#data-chamada")?.addEventListener("change", (evento) => {
    if (!evento.target.value) return;
    prepararChamada(estado.chamada.idClasse, evento.target.value);
    renderizar(false);
  });
  document.querySelectorAll("[data-marcar]").forEach((botao) => {
    botao.addEventListener("click", () => {
      if (somenteLeitura) return;
      capturarCamposChamada();
      const id = botao.dataset.aluno;
      const atual = estado.chamada.marcas[id] || {};
      const presente = botao.dataset.marcar === "presente";
      estado.chamada.marcas[id] = {
        ...atual,
        presente,
        biblia: presente ? Boolean(atual.biblia) : false,
        revista: presente ? Boolean(atual.revista) : false,
      };
      renderizar(false);
    });
  });
  document.querySelectorAll("[data-alternar]").forEach((botao) => {
    botao.addEventListener("click", () => {
      if (somenteLeitura) return;
      capturarCamposChamada();
      const id = botao.dataset.aluno;
      const campo = botao.dataset.alternar;
      const atual = estado.chamada.marcas[id] || { presente: true };
      estado.chamada.marcas[id] = { ...atual, presente: true, [campo]: !atual[campo] };
      renderizar(false);
    });
  });
  document.querySelector("#form-visitante")?.addEventListener("submit", (evento) => {
    evento.preventDefault();
    if (somenteLeitura) return;
    capturarCamposChamada();
    const nome = document.querySelector("#visitante-nome").value.trim();
    if (!nome) {
      mostrarToast("Digite o nome do visitante.", true);
      document.querySelector("#visitante-nome").focus();
      return;
    }
    estado.chamada.visitantes.push({
      nome,
      telefone: document.querySelector("#visitante-telefone").value.trim(),
      convidadoPor: document.querySelector("#visitante-convidado").value.trim(),
    });
    renderizar(false);
  });
  document.querySelectorAll("[data-remover-visitante]").forEach((botao) => {
    botao.addEventListener("click", () => {
      capturarCamposChamada();
      estado.chamada.visitantes.splice(Number(botao.dataset.removerVisitante), 1);
      renderizar(false);
    });
  });
  document.querySelector("#salvar-chamada")?.addEventListener("click", salvarChamadaAtual);
}

async function salvarChamadaAtual() {
  if (somenteVisualizacao()) {
    mostrarToast("Seu acesso é somente para visualização.", true);
    return;
  }
  capturarCamposChamada();
  const chamada = estado.chamada;
  const alunos = alunosAtivos().filter((aluno) => String(aluno.id_classe) === String(chamada.idClasse));
  const semMarcar = alunos.filter((aluno) => chamada.marcas[aluno.id_aluno]?.presente === undefined).length;
  if (semMarcar && !window.confirm(`${semMarcar} aluno(s) ainda sem marcação. Salvar assim mesmo? Eles serão registrados como ausentes.`)) return;
  const oferta = parseMoeda(chamada.oferta);
  if (!Number.isFinite(oferta) || oferta < 0 || oferta > 100000) {
    mostrarToast("Confira o valor da oferta. Use um valor entre R$ 0 e R$ 100.000.", true);
    document.querySelector("#oferta")?.focus();
    return;
  }

  const lancamento = {
    data: isoParaBR(chamada.dataISO),
    idClasse: chamada.idClasse,
    professorDoDia: chamada.professorDoDia || estado.sessao.nome,
    oferta,
    observacao: chamada.observacao.trim(),
    presencas: alunos.map((aluno) => ({
      idAluno: aluno.id_aluno,
      presente: chamada.marcas[aluno.id_aluno]?.presente === true,
      biblia: Boolean(chamada.marcas[aluno.id_aluno]?.biblia),
      revista: Boolean(chamada.marcas[aluno.id_aluno]?.revista),
      observacao: chamada.marcas[aluno.id_aluno]?.observacao || "",
    })),
    visitantes: chamada.visitantes,
  };

  chamada.salvando = true;
  renderizar(false);
  try {
    const resposta = await apiSalvarChamada(estado.sessao, lancamento);
    if (!resposta.ok) throw new Error(resposta.erro || "A planilha recusou o lançamento.");
    await recarregarDados(false);
    prepararChamada(chamada.idClasse, chamada.dataISO);
    mostrarToast(resposta.mensagem || "Chamada salva.");
  } catch (erro) {
    if (!MODO_DEMO && (!navigator.onLine || erro instanceof TypeError)) {
      guardarPendencia(lancamento);
      mostrarToast("Sem conexão: chamada guardada neste aparelho para enviar depois.", true);
    } else {
      mostrarToast(erro.message || "Não foi possível salvar a chamada.", true);
    }
  } finally {
    if (estado.chamada) estado.chamada.salvando = false;
    renderizar(false);
  }
}


function painelTransferencia(aluno, classeAtual) {
  const t = estado.transferencia;
  const abertaAqui = t && String(t.idAluno) === String(aluno.id_aluno);
  if (!abertaAqui) {
    return `<div class="transfer-row">
      <button class="btn btn-secondary" type="button" data-transferir="${escapar(aluno.id_aluno)}"
        aria-label="Transferir ${escapar(aluno.nome_aluno)} de sala">Transferir de sala</button>
    </div>`;
  }
  const destinos = (estado.dados.classes || [])
    .filter((classe) => String(classe.id_classe) !== String(classeAtual.id_classe));
  if (!destinos.length) {
    return `<div class="transfer-panel">
      <p class="muted" style="margin-top:0">Não há outra sala ativa para transferir.</p>
      <button class="btn btn-secondary" type="button" data-cancelar-transferencia>Fechar</button>
    </div>`;
  }
  if (t.revisando) {
    const destino = classePorId(t.destino);
    return `<div class="transfer-panel" role="group" aria-label="Confirmar transferência de ${escapar(aluno.nome_aluno)}">
      <p style="margin-top:0"><strong>Confirmar transferência?</strong></p>
      <p>Transferir <strong>${escapar(aluno.nome_aluno)}</strong> de
        <strong>${escapar(classeAtual.nome_classe)}</strong> para
        <strong>${escapar(destino?.nome_classe || "sala escolhida")}</strong>?</p>
      <p class="small muted">O histórico de presenças do aluno é mantido.</p>
      <div class="btn-row">
        <button class="btn btn-primary" type="button" data-confirmar-transferencia ${t.salvando ? "disabled" : ""}>
          ${t.salvando ? "Transferindo…" : "Confirmar transferência"}</button>
        <button class="btn btn-secondary" type="button" data-voltar-transferencia ${t.salvando ? "disabled" : ""}>Voltar</button>
      </div>
    </div>`;
  }
  return `<form class="transfer-panel" data-form-transferencia>
    <div class="field">
      <label for="destino-transferencia">Transferir ${escapar(aluno.nome_aluno)} para</label>
      <select id="destino-transferencia" required>
        <option value="">Escolha a sala de destino…</option>
        ${destinos.map((classe) => `<option value="${escapar(classe.id_classe)}" ${String(t.destino) === String(classe.id_classe) ? "selected" : ""}>${escapar(classe.nome_classe)}</option>`).join("")}
      </select>
      <span class="hint">Sala atual: ${escapar(classeAtual.nome_classe)}. Nada muda até você confirmar na próxima tela.</span>
    </div>
    <div class="btn-row">
      <button class="btn btn-primary" type="submit">Revisar transferência</button>
      <button class="btn btn-secondary" type="button" data-cancelar-transferencia>Cancelar</button>
    </div>
  </form>`;
}

function telaClasses() {
  const classes = estado.dados.classes || [];
  const aberta = classePorId(estado.classeAberta);
  if (aberta) {
    const alunos = alunosAtivos().filter((aluno) => String(aluno.id_classe) === String(aberta.id_classe));
    return `
      <button class="btn btn-secondary" type="button" data-voltar-classes>← Todas as classes</button>
      <h2 class="section-title">${escapar(aberta.nome_classe)}</h2>
      <section class="card">
        <p style="margin-top:0"><strong>Professor(a):</strong> ${escapar(aberta.professor || "Não informado")}</p>
        <p class="muted" style="margin-bottom:0">${escapar(aberta.faixa_etaria || "")} · ${alunos.length} aluno(s) ativo(s)</p>
      </section>
      <h2 class="section-title">Alunos</h2>
      ${alunos.length ? `<div class="student-list">${alunos.map((aluno) => `
        <article class="card student-card">
          <div class="student-head">
            <h3 class="student-name">${escapar(aluno.nome_aluno)}</h3>
            <span class="badge badge-ok">Ativo</span>
          </div>
          ${faltasSeguidas(aluno.id_aluno) ? `<p><span class="badge badge-warning">3 faltas seguidas — vale procurar</span></p>` : ""}
          ${estado.sessao.perfil === "coordenacao" ? painelTransferencia(aluno, aberta) : ""}
        </article>`).join("")}</div>`
        : `<section class="card empty">Nenhum aluno ativo nesta classe.</section>`}
      ${podeLancar(aberta.id_classe) ? `
        <h2 class="section-title">Matricular aluno</h2>
        <section class="card">
          <form id="form-matricula">
            <div class="field">
              <label for="novo-aluno">Nome completo</label>
              <input id="novo-aluno" maxlength="100" autocomplete="off" required placeholder="Nome do aluno">
              <span class="hint">Cadastre somente dados necessários e com ciência do responsável quando for menor.</span>
            </div>
            <button class="btn btn-primary" type="submit" id="botao-matricular">Matricular nesta classe</button>
          </form>
        </section>` : ""}
      ${cartaoConta()}`;
  }

  return `
    <p class="muted">Toque numa classe para ver os alunos${estado.sessao.perfil === "aluno" || somenteVisualizacao() ? "" : " e matricular"}.</p>
    ${classes.length ? `<div class="class-grid">${classes.map((classe) => {
      const total = alunosAtivos().filter((aluno) => String(aluno.id_classe) === String(classe.id_classe)).length;
      return `<button class="card class-card" type="button" data-abrir-classe="${escapar(classe.id_classe)}">
        <h2>${escapar(classe.nome_classe)}</h2>
        <p>${escapar(classe.professor || "Professor não informado")}</p>
        <p>${escapar(classe.faixa_etaria || "")} · ${total} aluno(s)</p>
      </button>`;
    }).join("")}</div>` : `<section class="card empty">Nenhuma classe ativa disponível para este código.</section>`}
    ${cartaoConta()}`;
}

function cartaoConta() {
  return `
    <h2 class="section-title">Conta e aparelho</h2>
    <section class="card">
      <p style="margin-top:0"><strong>${escapar(estado.sessao.nome)}</strong><br>
      <span class="muted">${escapar(rotuloPerfil(estado.sessao.perfil))}${somenteVisualizacao() ? " · somente leitura" : ""}${MODO_DEMO ? " · demonstração" : ""}</span></p>
      <div class="btn-row">
        <button class="btn btn-secondary" type="button" data-acao="sair">Sair neste aparelho</button>
        ${MODO_DEMO ? `<button class="btn btn-danger" type="button" data-acao="reiniciar-demo">Reiniciar demonstração</button>` : ""}
      </div>
      <p class="small muted">Em aparelho compartilhado, saia ao terminar. O código fica guardado neste navegador para facilitar o próximo acesso.</p>
    </section>`;
}

function ligarClasses() {
  document.querySelectorAll("[data-abrir-classe]").forEach((botao) => {
    botao.addEventListener("click", () => {
      estado.classeAberta = botao.dataset.abrirClasse;
      estado.transferencia = null;
      renderizar();
    });
  });
  document.querySelector("[data-voltar-classes]")?.addEventListener("click", () => {
    estado.classeAberta = null;
    estado.transferencia = null;
    renderizar();
  });

  document.querySelectorAll("[data-transferir]").forEach((botao) => {
    botao.addEventListener("click", () => {
      estado.transferencia = { idAluno: botao.dataset.transferir, destino: "", revisando: false, salvando: false };
      renderizar(false);
      document.querySelector("#destino-transferencia")?.focus();
    });
  });
  document.querySelector("[data-cancelar-transferencia]")?.addEventListener("click", () => {
    estado.transferencia = null;
    renderizar(false);
  });
  document.querySelector("[data-form-transferencia]")?.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const destino = document.querySelector("#destino-transferencia")?.value || "";
    if (!destino) {
      mostrarToast("Escolha a sala de destino.", true);
      return;
    }
    estado.transferencia.destino = destino;
    estado.transferencia.revisando = true;
    renderizar(false);
    document.querySelector("[data-confirmar-transferencia]")?.focus();
  });
  document.querySelector("[data-voltar-transferencia]")?.addEventListener("click", () => {
    if (estado.transferencia) estado.transferencia.revisando = false;
    renderizar(false);
  });
  document.querySelector("[data-confirmar-transferencia]")?.addEventListener("click", async () => {
    const t = estado.transferencia;
    if (!t || t.salvando) return;
    const aluno = alunosAtivos().find((item) => String(item.id_aluno) === String(t.idAluno));
    const destino = classePorId(t.destino);
    t.salvando = true;
    renderizar(false);
    try {
      const resposta = await apiTransferir(estado.sessao, t.idAluno, t.destino);
      if (!resposta.ok) throw new Error(resposta.erro || "Não foi possível transferir o aluno.");
      estado.transferencia = null;
      await recarregarDados(false);
      mostrarToast(`${aluno?.nome_aluno || "Aluno"} foi transferido(a) para ${destino?.nome_classe || "a nova sala"}.`);
      renderizar(false);
    } catch (erro) {
      if (estado.transferencia) {
        estado.transferencia.salvando = false;
        estado.transferencia.revisando = false;
      }
      mostrarToast(erro.message || "Não foi possível transferir. Confira a internet.", true);
      renderizar(false);
    }
  });
  document.querySelector("#form-matricula")?.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const campo = document.querySelector("#novo-aluno");
    const botao = document.querySelector("#botao-matricular");
    const nome = campo.value.trim().replace(/\s+/g, " ");
    if (nome.length < 3) {
      mostrarToast("Digite o nome completo do aluno.", true);
      campo.focus();
      return;
    }
    botao.disabled = true;
    botao.textContent = "Matriculando…";
    try {
      const resposta = await apiMatricular(estado.sessao, estado.classeAberta, nome);
      if (!resposta.ok) throw new Error(resposta.erro || "Não foi possível matricular.");
      await recarregarDados(false);
      mostrarToast(`${nome} foi matriculado(a).`);
      renderizar(false);
    } catch (erro) {
      mostrarToast(erro.message || "Não foi possível matricular. Confira a internet.", true);
      botao.disabled = false;
      botao.textContent = "Matricular nesta classe";
    }
  });
}

function telaRelatorio() {
  const classes = estado.dados.classes || [];
  if (!classes.length) return `<section class="card empty">Nenhuma classe disponível para relatório.</section>`;
  if (!classePorId(estado.classeRelatorio)) estado.classeRelatorio = String(classes[0].id_classe);
  const idClasse = String(estado.classeRelatorio);
  const classe = classePorId(idClasse);
  const datas = [...new Set((estado.dados.presencas || [])
    .filter((item) => String(item.id_classe) === idClasse)
    .map((item) => item.data))]
    .sort((a, b) => brParaISO(a).localeCompare(brParaISO(b)));
  const alunos = alunosAtivos().filter((aluno) => String(aluno.id_classe) === idClasse);

  const seletor = `<div class="pill-row" role="group" aria-label="Escolher classe do relatório">
    ${classes.map((item) => `<button class="pill" type="button" data-classe-relatorio="${escapar(item.id_classe)}" aria-pressed="${String(item.id_classe) === idClasse}">${escapar(item.nome_classe)}</button>`).join("")}
  </div>`;

  if (!datas.length) {
    return `${seletor}<section class="card empty">Ainda não há chamadas lançadas para ${escapar(classe.nome_classe)}. Os números aparecem após o primeiro domingo salvo.</section>`;
  }

  const registroPresenca = (idAluno, data) => (estado.dados.presencas || []).find((item) =>
    String(item.id_aluno) === String(idAluno) && String(item.id_classe) === idClasse && item.data === data);
  const resumo = datas.map((data) => {
    const linhas = (estado.dados.presencas || []).filter((item) => item.data === data && String(item.id_classe) === idClasse);
    const presentes = linhas.filter((item) => Number(item.presente) === 1).length;
    const visitantes = (estado.dados.visitantes || []).filter((item) => item.data === data && String(item.id_classe) === idClasse).length;
    const chamada = (estado.dados.chamadas || []).find((item) => item.data === data && String(item.id_classe) === idClasse);
    return {
      data,
      presentes,
      ausentes: linhas.length - presentes,
      visitantes,
      assistencia: presentes + visitantes,
      biblias: linhas.filter((item) => Number(item.biblia) === 1).length,
      revistas: linhas.filter((item) => Number(item.revista) === 1).length,
      oferta: Number(chamada?.oferta) || 0,
    };
  });
  const totalOfertaClasse = resumo.reduce((soma, item) => soma + item.oferta, 0);
  const linhasResumo = [
    ["Presentes", "presentes"], ["Ausentes", "ausentes"], ["Visitantes", "visitantes"],
    ["Assistência", "assistencia"], ["Bíblias", "biblias"], ["Revistas", "revistas"],
  ];

  return `
    ${seletor}
    <p class="muted">${datas.length} domingo(s) lançado(s) · ${escapar(classe.nome_classe)}</p>

    <h2 class="section-title">Frequência por aluno</h2>
    ${alunos.length ? `<div class="table-wrap" tabindex="0" aria-label="Tabela de frequência; deslize para ver todos os domingos">
      <table>
        <caption>Presença nos domingos lançados</caption>
        <thead><tr><th scope="col">Nome</th>${datas.map((data) => `<th scope="col" title="${escapar(data)}">${escapar(data.slice(0, 5))}</th>`).join("")}<th scope="col">%</th></tr></thead>
        <tbody>${alunos.map((aluno) => {
          const marcas = datas.map((data) => registroPresenca(aluno.id_aluno, data));
          const validas = marcas.filter(Boolean);
          const percentual = validas.length
            ? Math.round(validas.filter((item) => Number(item.presente) === 1).length / validas.length * 100)
            : 0;
          return `<tr><th scope="row">${escapar(aluno.nome_aluno)}</th>${marcas.map((marca) => {
            if (!marca) return `<td><span class="dot dot-none" aria-hidden="true"></span><span class="sr-only">Sem registro</span></td>`;
            const presente = Number(marca.presente) === 1;
            return `<td><span class="dot ${presente ? "dot-present" : "dot-absent"}" aria-hidden="true"></span><span class="sr-only">${presente ? "Presente" : "Ausente"}</span></td>`;
          }).join("")}<td><strong>${percentual}%</strong></td></tr>`;
        }).join("")}</tbody>
      </table>
    </div>` : `<section class="card empty">Esta classe ainda não tem alunos ativos.</section>`}

    <h2 class="section-title">Resumo da classe</h2>
    <div class="table-wrap" tabindex="0" aria-label="Tabela de resumo; deslize para ver todos os domingos">
      <table>
        <caption>Totais por domingo</caption>
        <thead><tr><th scope="col">Indicador</th>${datas.map((data) => `<th scope="col">${escapar(data.slice(0, 5))}</th>`).join("")}<th scope="col">Total</th></tr></thead>
        <tbody>
          ${linhasResumo.map(([rotulo, campo]) => `<tr><th scope="row">${rotulo}</th>${resumo.map((item) => `<td>${item[campo]}</td>`).join("")}<td><strong>${resumo.reduce((soma, item) => soma + item[campo], 0)}</strong></td></tr>`).join("")}
          <tr><th scope="row">Ofertas</th>${resumo.map((item) => `<td>${item.oferta ? formatarMoeda(item.oferta) : "—"}</td>`).join("")}<td><strong>${formatarMoeda(totalOfertaClasse)}</strong></td></tr>
        </tbody>
      </table>
    </div>

    ${estado.sessao.perfil === "coordenacao" || somenteVisualizacao() ? `
      <h2 class="section-title">Ofertas de todas as classes</h2>
      <section class="card">
        ${classes.map((item) => {
          const total = (estado.dados.chamadas || [])
            .filter((chamada) => String(chamada.id_classe) === String(item.id_classe))
            .reduce((soma, chamada) => soma + (Number(chamada.oferta) || 0), 0);
          return `<div class="offer-row"><span>${escapar(item.nome_classe)}</span><strong>${formatarMoeda(total)}</strong></div>`;
        }).join("")}
        <div class="offer-row offer-total"><span>Total geral</span><span>${formatarMoeda((estado.dados.chamadas || []).reduce((soma, chamada) => soma + (Number(chamada.oferta) || 0), 0))}</span></div>
      </section>` : ""}
    <p class="small muted" style="text-align:center;margin-top:1rem">Os mesmos dados ficam na planilha do Drive, que pode alimentar o Power BI.</p>`;
}

function ligarRelatorio() {
  document.querySelectorAll("[data-classe-relatorio]").forEach((botao) => {
    botao.addEventListener("click", () => {
      estado.classeRelatorio = botao.dataset.classeRelatorio;
      renderizar(false);
    });
  });
}

/* ------------------------------------------------------------------ */
/* Inicialização                                                       */
/* ------------------------------------------------------------------ */

window.addEventListener("beforeinstallprompt", (evento) => {
  evento.preventDefault();
  estado.instalacao = evento;
  if (estado.sessao && estado.dados) renderizar(false);
});
window.addEventListener("appinstalled", () => {
  estado.instalacao = null;
  mostrarToast("EBD instalado neste aparelho.");
});
window.addEventListener("online", () => {
  mostrarToast("Internet de volta.");
  sincronizarPendencias(false);
  if (estado.sessao && estado.dados) renderizar(false);
});
window.addEventListener("offline", () => {
  mostrarToast("Você ficou sem internet. O que já carregou continua visível.", true);
  if (estado.sessao && estado.dados) renderizar(false);
});

async function iniciar() {
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {
      // O app continua funcionando sem instalação/offline se o registro falhar.
    });
  }
  const sessaoSalva = lerJSON(CHAVE_SESSAO, null);
  if (sessaoSalva?.codigo && Boolean(sessaoSalva.demo) === MODO_DEMO) {
    estado.sessao = sessaoSalva;
    await recarregarDados(false);
  }
  estado.carregando = false;
  renderizar(false);
  sincronizarPendencias(false);
}

iniciar();
