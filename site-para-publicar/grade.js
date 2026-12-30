// Lista de fotos e visor, usados pela galeria e pelo portal dos noivos.

const POR_VEZ = 30;
const LINK_SEGUNDOS = 60 * 60; // validade dos links das fotos

let envios = [];
let haMais = false;
let indiceAberto = -1;
let filtro = ""; // a galeria usa para mostrar só uma pessoa

// O portal troca estas duas funções.
let obterToken = async () => null;
let aoAbrirNoVisor = () => {};

// ---------- Supabase ----------
async function api(caminho, { metodo = "GET", corpo, cabecalhos = {} } = {}) {
  const token = await obterToken();
  const resposta = await fetch(SUPABASE_URL + caminho, {
    method: metodo,
    headers: {
      apikey: SUPABASE_CHAVE,
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(corpo && { "Content-Type": "application/json" }),
      ...cabecalhos,
    },
    body: corpo && JSON.stringify(corpo),
  });
  const texto = await resposta.text();
  if (!resposta.ok) throw Object.assign(new Error(texto), { status: resposta.status });
  return { dados: texto ? JSON.parse(texto) : null, resposta };
}

async function galeriaLiberada() {
  const { dados } = await api("/rest/v1/config?select=galeria_liberada");
  return dados[0].galeria_liberada;
}

// Do mais novo para o mais antigo; "antes" continua de onde a lista parou.
async function buscarEnvios(limite, antes) {
  const corte = antes ? `&criado_em=lt.${encodeURIComponent(antes)}` : "";
  const { dados, resposta } = await api(
    `/rest/v1/envios?select=*&order=criado_em.desc&limit=${limite}${corte}${filtro}`,
    { cabecalhos: { Prefer: "count=exact" } },
  );
  const total = Number(resposta.headers.get("content-range")?.split("/")[1]) || dados.length;
  return { dados, total };
}

// As fotos são privadas: cada uma precisa de um link temporário.
async function assinar(caminhos) {
  if (caminhos.length === 0) return new Map();
  const { dados } = await api("/storage/v1/object/sign/fotos", {
    metodo: "POST",
    corpo: { expiresIn: LINK_SEGUNDOS, paths: caminhos },
  });
  return new Map(dados.filter((d) => d.signedURL).map((d) => [d.path, `${SUPABASE_URL}/storage/v1${d.signedURL}`]));
}

// ---------- Grade ----------
function criarQuadro(envio) {
  const quadro = document.createElement("button");
  quadro.type = "button";
  quadro.className = "quadro";
  quadro.dataset.id = envio.id;
  quadro.setAttribute("aria-label", `${envio.tipo === "video" ? "Vídeo" : "Foto"}: ${envio.desafio}`);
  if (envio.link) {
    const imagem = document.createElement("img");
    imagem.src = envio.link;
    imagem.alt = "";
    imagem.loading = "lazy";
    quadro.append(imagem);
  }
  if (envio.tipo === "video") {
    const icone = document.createElement("span");
    icone.className = "play";
    quadro.append(icone);
  }
  quadro.addEventListener("click", () => abrirVisor(envios.indexOf(envio)));
  return quadro;
}

// Devolve o total de envios que existem além dos já mostrados nesta página.
async function carregarMais() {
  const lista = envios;
  const { dados, total } = await buscarEnvios(POR_VEZ, envios.at(-1)?.criado_em);
  const links = await assinar(dados.map((e) => e.caminho_miniatura).filter(Boolean));
  if (lista !== envios) return total; // a lista recomeçou enquanto esta parte chegava
  for (const envio of dados) envio.link = links.get(envio.caminho_miniatura);
  haMais = total > dados.length;
  envios.push(...dados);
  $("grade").append(...dados.map(criarQuadro));
  $("mais").hidden = !haMais;
  return total;
}

async function recomecar() {
  envios = [];
  $("grade").replaceChildren();
  return carregarMais();
}

$("mais").addEventListener("click", async () => {
  $("mais").disabled = true;
  $("aviso").textContent = "";
  try {
    await carregarMais();
  } catch {
    $("aviso").textContent = "Não deu para carregar mais fotos. Tente de novo.";
  }
  $("mais").disabled = false;
});

// ---------- Baixar um arquivo ----------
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

// ---------- Visor ----------
const visor = $("visor");

function abrirVisor(indice) {
  if (!visor.open) {
    visor.showModal();
    history.pushState({ visor: true }, ""); // o botão voltar do celular fecha a foto
  }
  mostrarNoVisor(indice);
}

async function mostrarNoVisor(indice) {
  const envio = envios[indice];
  indiceAberto = indice;
  $("palco").replaceChildren();
  $("visor-desafio").textContent = envio.desafio;
  $("visor-nome").textContent = envio.nome ? `Por ${envio.nome}` : "";
  $("visor-aviso").textContent = "Abrindo…";
  $("anterior").disabled = indice === 0;
  $("proxima").disabled = indice === envios.length - 1 && !haMais;
  aoAbrirNoVisor(envio);

  const aindaAqui = () => visor.open && envios[indiceAberto] === envio;
  const falhou = () => { if (aindaAqui()) $("visor-aviso").textContent = "Não deu para abrir. Tente de novo."; };
  try {
    const link = (await assinar([envio.caminho_foto])).get(envio.caminho_foto);
    if (!aindaAqui()) return;
    if (!link) return falhou();

    // O vídeo só é baixado aqui, quando a pessoa toca nele.
    const ehVideo = envio.tipo === "video";
    const elemento = document.createElement(ehVideo ? "video" : "img");
    const pronto = () => { if (aindaAqui()) $("visor-aviso").textContent = ""; };
    elemento.onerror = falhou;
    if (ehVideo) {
      elemento.controls = true;
      elemento.playsInline = true;
      elemento.preload = "metadata";
      if (envio.link) elemento.poster = envio.link;
      elemento.onloadedmetadata = pronto;
    } else {
      elemento.alt = envio.desafio;
      elemento.onload = pronto;
    }
    elemento.src = link;
    $("palco").append(elemento);
  } catch {
    falhou();
  }
}

async function andar(passo) {
  const destino = indiceAberto + passo;
  if (destino < 0) return;
  if (destino >= envios.length) {
    if (!haMais) return;
    try { await carregarMais(); } catch { /* tratado abaixo */ }
    if (destino >= envios.length) {
      $("visor-aviso").textContent = "Não deu para carregar a próxima.";
      return;
    }
  }
  if (visor.open) mostrarNoVisor(destino);
}

$("anterior").addEventListener("click", () => andar(-1));
$("proxima").addEventListener("click", () => andar(1));
$("fechar").addEventListener("click", () => visor.close());
visor.addEventListener("keydown", (evento) => {
  if (evento.target.tagName === "VIDEO") return; // no vídeo, as setas avançam o tempo
  if (evento.key === "ArrowLeft") andar(-1);
  if (evento.key === "ArrowRight") andar(1);
});
visor.addEventListener("close", () => {
  $("palco").replaceChildren(); // para o vídeo
  if (history.state?.visor) history.back();
});
window.addEventListener("popstate", () => { if (visor.open) visor.close(); });
if (history.state?.visor) history.replaceState(null, "");
