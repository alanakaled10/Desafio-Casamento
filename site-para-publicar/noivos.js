// Portal dos noivos: login, liberação da galeria, link, download, ocultar e apagar.

document.title = `Portal: ${NOIVOS.join(" e ")}`;
document.querySelectorAll(".nomes").forEach((n) => { n.textContent = NOIVOS.join(" e "); });

// ---------- Login ----------
const CHAVE_SESSAO = "sessao-noivos";
let sessao = null;
let renovando = null;
try { sessao = JSON.parse(localStorage.getItem(CHAVE_SESSAO)); } catch { /* entra de novo */ }

function guardarSessao(dados) {
  sessao = dados && {
    acesso: dados.access_token,
    renovacao: dados.refresh_token,
    vence: Date.now() + dados.expires_in * 1000,
  };
  try {
    if (sessao) localStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao));
    else localStorage.removeItem(CHAVE_SESSAO);
  } catch { /* vale só para esta visita */ }
}

async function pedirSessao(tipo, corpo) {
  const resposta = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=${tipo}`, {
    method: "POST",
    headers: { apikey: SUPABASE_CHAVE, "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const dados = await resposta.json();
  if (!resposta.ok) throw Object.assign(new Error(dados.msg), { status: resposta.status, codigo: dados.error_code });
  guardarSessao(dados);
}

// O acesso dura cerca de uma hora; renova um minuto antes de vencer.
obterToken = async () => {
  if (!sessao) throw Object.assign(new Error("sem login"), { status: 401 });
  if (Date.now() > sessao.vence - 60_000) {
    renovando ??= pedirSessao("refresh_token", { refresh_token: sessao.renovacao })
      .catch((erro) => {
        // Só esquece o login se o Supabase recusou; sem internet, tenta de novo depois.
        if (erro.status >= 400 && erro.status < 500 && erro.status !== 429) {
          guardarSessao(null);
          erro.status = 401;
        }
        throw erro;
      })
      .finally(() => { renovando = null; });
    await renovando;
  }
  return sessao.acesso;
};

function mostrarLogin(recado = "") {
  if (visor.open) visor.close();
  $("tela-portal").hidden = true;
  $("tela-login").hidden = false;
  $("aviso-login").textContent = recado;
}

// Mensagem para um erro; se o login venceu, volta para a entrada.
function explicar(erro, texto) {
  if (erro.status === 401) {
    mostrarLogin("Seu acesso venceu. Entre de novo.");
    return "";
  }
  return texto;
}

$("form-login").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  $("entrar").disabled = true;
  $("aviso-login").textContent = "Entrando…";
  try {
    await pedirSessao("password", { email: $("email").value.trim(), password: $("senha").value });
    $("senha").value = "";
    await abrirPortal();
  } catch (erro) {
    $("aviso-login").textContent = {
      invalid_credentials: "E-mail ou senha não conferem.",
      email_not_confirmed: "Esse e-mail ainda não foi confirmado no Supabase.",
      over_request_rate_limit: "Muitas tentativas. Espere um pouco e tente de novo.",
    }[erro.codigo] ?? "Não deu para entrar. Confira a internet e tente de novo.";
  } finally {
    $("entrar").disabled = false;
  }
});

$("sair").addEventListener("click", async () => {
  try { await api("/auth/v1/logout?scope=local", { metodo: "POST" }); } catch { /* sai deste aparelho mesmo assim */ }
  guardarSessao(null);
  envios = [];
  $("grade").replaceChildren();
  mostrarLogin();
});

// ---------- Lista ----------
let total = 0;

async function abrirPortal() {
  $("tela-login").hidden = true;
  $("tela-portal").hidden = false;
  await atualizar();
}

function mostrarTotal() {
  $("recado").textContent = total === 0 ? "Ainda não chegou nenhum envio." : `${total} ${total === 1 ? "envio" : "envios"}`;
  $("baixar-tudo").hidden = total === 0;
}

async function atualizar() {
  $("atualizar").disabled = true;
  $("recado").textContent = "Carregando…";
  try {
    liberada = await galeriaLiberada();
    total = await recomecar();
    envios.forEach(pintarSelo);
    mostrarGaleria();
    mostrarTotal();
    // Lista vazia pode ser falta de permissão: o Supabase não avisa, só não devolve nada.
    if (total === 0 && !(await gravarLiberada(liberada))) {
      $("recado").textContent = "Este login não tem acesso ao portal. Rode o arquivo 2-login-dos-noivos.sql com este e-mail.";
    }
  } catch (erro) {
    $("recado").textContent = explicar(erro, "Não deu para carregar. Confira a internet e toque em Atualizar.");
  } finally {
    $("atualizar").disabled = false;
  }
}
$("atualizar").addEventListener("click", atualizar);
new MutationObserver(() => envios.forEach(pintarSelo)).observe($("grade"), { childList: true });

function pintarSelo(envio) {
  const quadro = document.querySelector(`.quadro[data-id="${envio.id}"]`);
  if (!quadro) return;
  quadro.querySelector(".selo")?.remove();
  quadro.classList.toggle("oculta", envio.oculta);
  const texto = !envio.publica ? "Só noivos" : envio.oculta ? "Oculta" : "";
  if (!texto) return;
  const selo = document.createElement("span");
  selo.className = "selo";
  selo.textContent = texto;
  quadro.append(selo);
}

// ---------- Liberar a galeria e copiar o link ----------
let liberada = false;

function mostrarGaleria() {
  $("estado-galeria").textContent = liberada ? "A galeria está aberta" : "A galeria está fechada";
  $("explica-galeria").textContent = liberada
    ? "Quem tiver o link vê as fotos marcadas como “Todos podem ver”."
    : "Os convidados ainda não veem nenhuma foto.";
  $("liberar").textContent = liberada ? "Fechar galeria" : "Liberar galeria";
}

async function gravarLiberada(valor) {
  const { dados } = await api("/rest/v1/config?id=eq.true", {
    metodo: "PATCH",
    corpo: { galeria_liberada: valor },
    cabecalhos: { Prefer: "return=representation" },
  });
  return dados.length === 1;
}

$("liberar").addEventListener("click", async () => {
  $("liberar").disabled = true;
  $("aviso-galeria").textContent = "";
  try {
    if (!(await gravarLiberada(!liberada))) throw new Error("sem permissão");
    liberada = !liberada;
    mostrarGaleria();
  } catch (erro) {
    $("aviso-galeria").textContent = explicar(erro, "Não deu para mudar a galeria. Tente de novo.");
  }
  $("liberar").disabled = false;
});

$("copiar").addEventListener("click", async () => {
  const link = new URL("galeria.html", location.href).href;
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  try {
    await navigator.clipboard.writeText(link);
    $("aviso-galeria").textContent = local
      ? "Link copiado, mas ele só abre neste computador até o site ser publicado."
      : "Link copiado.";
  } catch {
    $("aviso-galeria").textContent = `Copie o link: ${link}`;
  }
});

// ---------- Ações em uma foto ----------
aoAbrirNoVisor = (envio) => {
  $("visor-quem").textContent = envio.publica ? (envio.oculta ? "Oculta dos convidados" : "Todos podem ver") : "Só os noivos";
  $("ocultar").hidden = !envio.publica; // as outras os convidados já não veem
  $("ocultar").textContent = envio.oculta ? "Mostrar" : "Ocultar";
  $("apagar").textContent = "Apagar";
};

function travarAcoes(travar) {
  for (const id of ["baixar", "ocultar", "apagar", "anterior", "proxima"]) $(id).disabled = travar;
  if (!travar) {
    $("anterior").disabled = indiceAberto <= 0;
    $("proxima").disabled = indiceAberto >= envios.length - 1 && !haMais;
  }
}

async function agir(texto, falha, acao) {
  const envio = envios[indiceAberto];
  travarAcoes(true);
  $("visor-aviso").textContent = texto;
  try {
    await acao(envio);
    $("visor-aviso").textContent = "";
  } catch (erro) {
    $("visor-aviso").textContent = explicar(erro, falha);
  }
  travarAcoes(false);
}

$("baixar").addEventListener("click", () => agir("Baixando…", "Não deu para baixar. Tente de novo.", async (envio) => {
  salvar(await buscarArquivo(envio), nomeDoArquivo(envio));
}));

$("ocultar").addEventListener("click", () => agir("Salvando…", "Não deu para salvar. Tente de novo.", async (envio) => {
  const { dados } = await api(`/rest/v1/envios?id=eq.${envio.id}`, {
    metodo: "PATCH",
    corpo: { oculta: !envio.oculta },
    cabecalhos: { Prefer: "return=representation" },
  });
  if (dados.length !== 1) throw new Error("sem permissão");
  envio.oculta = dados[0].oculta;
  pintarSelo(envio);
  aoAbrirNoVisor(envio);
}));

$("apagar").addEventListener("click", () => {
  // O segundo toque confirma.
  if ($("apagar").textContent === "Apagar") {
    $("apagar").textContent = "Confirmar";
    $("visor-aviso").textContent = "Apagar para sempre? Não dá para desfazer.";
    return;
  }
  agir("Apagando…", "Não deu para apagar. Tente de novo.", async (envio) => {
    await api("/storage/v1/object/fotos", {
      metodo: "DELETE",
      corpo: { prefixes: [envio.caminho_foto, envio.caminho_miniatura].filter(Boolean) },
    });
    const { dados } = await api(`/rest/v1/envios?id=eq.${envio.id}`, {
      metodo: "DELETE",
      cabecalhos: { Prefer: "return=representation" },
    });
    if (dados.length !== 1) throw new Error("sem permissão");
    envios.splice(envios.indexOf(envio), 1);
    document.querySelector(`.quadro[data-id="${envio.id}"]`)?.remove();
    total -= 1;
    mostrarTotal();
    visor.close();
  });
});

// ---------- Baixar ----------
async function buscarArquivo(envio) {
  const link = (await assinar([envio.caminho_foto])).get(envio.caminho_foto);
  if (!link) throw new Error("arquivo não encontrado");
  const resposta = await fetch(link);
  if (!resposta.ok) throw new Error(`download ${resposta.status}`);
  return resposta.blob();
}

function nomeDoArquivo(envio) {
  const d = new Date(envio.criado_em);
  const dois = (n) => String(n).padStart(2, "0");
  const quando = `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())} ${dois(d.getHours())}h${dois(d.getMinutes())}m${dois(d.getSeconds())}`;
  const limpo = [quando, envio.nome, envio.desafio].filter(Boolean).join(" - ").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").slice(0, 120).trim();
  return `${limpo} (${envio.id.slice(0, 4)}).${envio.caminho_foto.split(".").pop()}`;
}

function salvar(blob, nome) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

$("baixar-tudo").addEventListener("click", async () => {
  const aviso = $("aviso-baixar");
  $("baixar-tudo").disabled = true;
  aviso.textContent = "Preparando…";
  try {
    const todos = [];
    for (;;) {
      const { dados, total: restantes } = await buscarEnvios(500, todos.at(-1)?.criado_em);
      todos.push(...dados);
      if (dados.length === 0 || restantes <= dados.length) break;
    }
    const arquivos = [];
    let falhas = 0;
    for (const [i, envio] of todos.entries()) {
      aviso.textContent = `Baixando ${i + 1} de ${todos.length}. Não feche esta página.`;
      try {
        arquivos.push({ nome: nomeDoArquivo(envio), data: new Date(envio.criado_em), blob: await buscarArquivo(envio) });
      } catch (erro) {
        if (erro.status === 401) throw erro;
        falhas += 1;
      }
    }
    if (arquivos.length === 0) throw new Error("nenhum arquivo");
    salvar(await criarZip(arquivos), `Fotos ${NOIVOS.join(" e ")}.zip`);
    aviso.textContent = falhas
      ? `Atenção: ${falhas} de ${todos.length} não baixaram e ficaram fora do arquivo. Tente de novo.`
      : `Pronto: ${arquivos.length} de ${todos.length} no arquivo .zip.`;
  } catch (erro) {
    aviso.textContent = explicar(erro, "Não deu para baixar tudo. Confira a internet e tente de novo.");
  }
  $("baixar-tudo").disabled = false;
});

// Monta um .zip sem compactar, já que fotos e vídeos quase não diminuem.
const TABELA_CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k += 1) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

async function criarZip(arquivos) {
  const partes = [];
  const indice = [];
  let posicao = 0;
  let tamanhoIndice = 0;
  for (const { nome, data, blob } of arquivos) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let crc = ~0;
    for (const b of bytes) crc = TABELA_CRC[(crc ^ b) & 255] ^ (crc >>> 8);
    const nomeBytes = new TextEncoder().encode(nome);

    // Campos iguais no cabeçalho do arquivo e no índice.
    const comum = new DataView(new ArrayBuffer(26));
    comum.setUint16(0, 20, true);
    comum.setUint16(2, 0x0800, true); // nomes com acento (UTF-8)
    comum.setUint16(6, (data.getHours() << 11) | (data.getMinutes() << 5) | (data.getSeconds() >> 1), true);
    comum.setUint16(8, ((data.getFullYear() - 1980) << 9) | ((data.getMonth() + 1) << 5) | data.getDate(), true);
    comum.setUint32(10, ~crc >>> 0, true);
    comum.setUint32(14, bytes.length, true);
    comum.setUint32(18, bytes.length, true);
    comum.setUint16(22, nomeBytes.length, true);

    const fim = new DataView(new ArrayBuffer(14));
    fim.setUint32(10, posicao, true);
    partes.push(new Uint8Array([0x50, 0x4b, 3, 4]), comum, nomeBytes, blob);
    indice.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), comum, fim, nomeBytes);
    posicao += 30 + nomeBytes.length + bytes.length;
    tamanhoIndice += 46 + nomeBytes.length;
  }
  const final = new DataView(new ArrayBuffer(22));
  final.setUint32(0, 0x06054b50, true);
  final.setUint16(8, arquivos.length, true);
  final.setUint16(10, arquivos.length, true);
  final.setUint32(12, tamanhoIndice, true);
  final.setUint32(16, posicao, true);
  return new Blob([...partes, ...indice, final], { type: "application/zip" });
}

// ---------- Início ----------
if (sessao) abrirPortal();
else mostrarLogin();
